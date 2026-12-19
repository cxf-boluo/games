// 演出导演层（纯逻辑，无 wx/Canvas 依赖）：
// 把服务端事件排成“节拍（beat）队列”，按优先级依次演出，演出期间锁输入，超时自动释放。
// 目标：慢 → 静 → 爆 → 收尾，同时保证乱序/丢包/重连不会永久锁屏。
//
// 兼容两种事件形状：
//   1) 裸事件：{ k: "chal", eid?, at?, ... }
//   2) 信封：  { t: "ev", eid, at, d: { k: "chal", ... } }

export const DIRECTOR_BEATS = {
  start: { dur: 500, lock: false, priority: 3 },
  round: { dur: 520, lock: false, priority: 2 },
  turn: { dur: 0, lock: false, priority: 0 },
  play: { dur: 620, lock: false, priority: 2 },
  force: { dur: 700, lock: false, priority: 3 },
  chal: { dur: 1620, lock: true, priority: 6 }, // 抖动→翻牌→盖印→定格
  punish: { dur: 320, lock: false, priority: 4 },
  ignite: { dur: 1050, lock: true, priority: 8 }, // 点燃悬念：先静，再爆
  pop: { dur: 1400, lock: true, priority: 8 }, // 揭晓：爆炸 1400 / 哑炮 900
  dead: { dur: 600, lock: false, priority: 5 },
  act: { dur: 850, lock: false, priority: 1 }, // 玩家动作/表情（全桌可见）
  react: { dur: 1200, lock: false, priority: 1 }, // 认栽/甩锅/装傻
  win: { dur: 900, lock: false, priority: 5 },
  join: { dur: 400, lock: false, priority: 1 },
  leave: { dur: 400, lock: false, priority: 1 },
  ready: { dur: 0, lock: false, priority: 0 },
  reset: { dur: 0, lock: false, priority: 0 },
};

const STALE_SAME_CLOCK_MS = 60_000; // 只在客户端/服务端时间明显同源时才用 at 对齐，避免手机时钟偏差误判
const MIN_ALIGNED_DUR_MS = 120;

function num(v) {
  return typeof v === "number" && Number.isFinite(v) ? v : 0;
}

/** 归一化事件：兼容裸事件与 {t:"ev", eid, at, d} 信封。 */
export function normalizeEvent(raw) {
  if (!raw || typeof raw !== "object") return null;
  if (typeof raw.k === "string") return raw;
  if (raw.d && typeof raw.d === "object" && typeof raw.d.k === "string") {
    return { ...raw.d, eid: raw.eid ?? raw.d.eid, at: raw.at ?? raw.d.at };
  }
  return null;
}

function priorityOf(kind) {
  const spec = DIRECTOR_BEATS[kind];
  return spec ? spec.priority : 1;
}

function baseDur(kind, ev) {
  if (kind === "pop") return ev && ev.boom ? 1400 : 900;
  if (kind === "ignite" && ev && num(ev.dur) > 0) return num(ev.dur);
  const spec = DIRECTOR_BEATS[kind];
  return spec ? spec.dur : 0;
}

export class Director {
  /**
   * @param {{now?:()=>number, onBeat?:(beat:object)=>void, onBeatEnd?:(beat:object, reason:string)=>void,
   *          onAccepted?:(ev:object, status:string)=>void,
   *          reorderGraceMs?:number}} opts
   */
  constructor(opts = {}) {
    this.now = opts.now || (() => Date.now());
    this.onBeat = opts.onBeat || null;
    this.onBeatEnd = opts.onBeatEnd || null;
    // 事件真正通过去重/保序闸门时回调（包括宽限期结束强制放行的 buffered 事件），
    // 供控制器重放气泡、音效、开牌等副作用；仅生成节拍而不通知调用方会吞事件。
    this.onAccepted = opts.onAccepted || null;
    this.reorderGraceMs = opts.reorderGraceMs ?? 180;

    this.queue = []; // 尚未开始的节拍（按 priority desc, seq asc 排序）
    this.active = null; // 当前正在演的节拍
    this.seq = 0;

    // eid 去重 / 乱序缓冲
    this.lastEid = 0;
    this.seen = new Map(); // eid -> true（Map 保持插入序，便于裁剪）
    this.seenCap = 512;
    this.hold = new Map(); // eid -> ev（等待前置 eid 的乱序事件）
    this.holdSince = 0;
  }

  // ---------------- eid 去重 / 排序 ----------------

  _markSeen(eid) {
    this.seen.set(eid, true);
    if (this.seen.size > this.seenCap) {
      const first = this.seen.keys().next().value;
      this.seen.delete(first);
    }
  }

  /**
   * 投递事件。返回投递状态：
   *   "accepted" | "duplicate" | "stale" | "buffered"
   * 无 eid 的事件直接接受（兼容旧服务端）。
   */
  ingestEvent(raw) {
    const ev = normalizeEvent(raw);
    if (!ev) return "stale";
    const eid = num(ev.eid);
    if (!eid) {
      const beat = this._beatFromEvent(ev);
      if (beat) this._pushBeat(beat);
      if (this.onAccepted) this.onAccepted(ev, "accepted");
      return beat ? "accepted" : "stale";
    }
    if (this.seen.has(eid)) return "duplicate";
    if (eid < this.lastEid) {
      // 迟到的旧事件：不重放已过去的节拍，只记去重
      this._markSeen(eid);
      return "duplicate";
    }
    if (eid > this.lastEid + 1) {
      // 有缺口：先缓冲，等一小会儿补齐；tick 中超过宽限则强制放行，避免永久卡住
      if (this.hold.size === 0) this.holdSince = this.now();
      this.hold.set(eid, ev);
      return "buffered";
    }
    this._acceptEid(eid, ev);
    return "accepted";
  }

  _acceptEid(eid, ev) {
    this._markSeen(eid);
    this.lastEid = eid;
    const beat = this._beatFromEvent(ev);
    if (beat) this._pushBeat(beat);
    if (this.onAccepted) this.onAccepted(ev, "accepted");
    this._flushConsecutive();
    return beat && beat._stale ? "stale" : "accepted";
  }

  _flushConsecutive() {
    while (this.hold.size > 0) {
      const nextEid = this.lastEid + 1;
      const ev = this.hold.get(nextEid);
      if (!ev) break;
      this.hold.delete(nextEid);
      this._acceptEid(nextEid, ev);
    }
    if (this.hold.size === 0) this.holdSince = 0;
  }

  _releaseHoldAfterGrace(t) {
    if (this.hold.size === 0) return;
    if (!this.holdSince) this.holdSince = t;
    if (t - this.holdSince < this.reorderGraceMs) return;
    // 缺口一直没补上：取最小 eid 强制放行，跳过的号以后到达按旧事件丢弃
    const eids = [...this.hold.keys()].sort((a, b) => a - b);
    const eid = eids[0];
    const ev = this.hold.get(eid);
    this.hold.delete(eid);
    this.lastEid = eid - 1;
    this._acceptEid(eid, ev);
    this._flushConsecutive();
    this.holdSince = this.hold.size > 0 ? t : 0;
  }

  // ---------------- 节拍构建 ----------------

  _beatFromEvent(ev) {
    const kind = ev.k;
    const spec = DIRECTOR_BEATS[kind];
    if (!spec) return null;
    const t = this.now();
    let dur = baseDur(kind, ev);
    if (dur <= 0) return null;

    // 服务端时间对齐（仅当时间基准看起来同源）：迟到事件只演剩余时长，过期则跳过
    const at = num(ev.at);
    if (at > 0 && Math.abs(t - at) < STALE_SAME_CLOCK_MS) {
      const elapsed = t - at;
      if (elapsed >= dur) return { kind, event: ev, dur: 0, lock: false, priority: 0, _stale: true };
      if (elapsed > 0) dur = Math.max(MIN_ALIGNED_DUR_MS, dur - elapsed);
    }

    return {
      kind,
      event: ev,
      dur,
      lock: !!spec.lock,
      priority: spec.priority,
      seq: ++this.seq,
    };
  }

  _pushBeat(beat) {
    if (!beat || beat._stale) return;
    if (this.active) {
      this.queue.push(beat);
      this.queue.sort((a, b) => b.priority - a.priority || a.seq - b.seq);
      return;
    }
    this._startBeat(beat);
  }

  _startBeat(beat) {
    const t = this.now();
    beat.startAt = t;
    beat.endAt = t + Math.max(1, beat.dur);
    this.active = beat;
    if (this.onBeat) this.onBeat(beat);
  }

  // ---------------- 时钟推进 / 超时兜底 ----------------

  /** 每帧调用。到点自动结束当前节拍并启动下一个；每拍都有 endAt，所以永远不会永久锁输入。 */
  tick(now = this.now()) {
    this._releaseHoldAfterGrace(now);
    let changed = false;
    if (this.active && now >= this.active.endAt) {
      const done = this.active;
      this.active = null;
      changed = true;
      if (this.onBeatEnd) this.onBeatEnd(done, "done");
    }
    if (!this.active && this.queue.length > 0) {
      this._startBeat(this.queue.shift());
      changed = true;
    }
    return changed;
  }

  /** 当前是否应当锁住玩家输入（节拍进行中且该节拍要求锁）。 */
  inputLocked(now = this.now()) {
    if (!this.active || !this.active.lock) return false;
    return now < this.active.endAt;
  }

  /** 当前锁定剩余毫秒；未锁返回 0。 */
  lockRemainingMs(now = this.now()) {
    if (!this.inputLocked(now)) return 0;
    return Math.max(0, this.active.endAt - now);
  }

  /** 当前节拍进度 0..1。 */
  activeProgress(now = this.now()) {
    const b = this.active;
    if (!b) return 0;
    return Math.max(0, Math.min(1, (now - b.startAt) / Math.max(1, b.dur)));
  }

  current() {
    return this.active;
  }

  queued() {
    return this.queue.slice();
  }

  /** 清空当前与排队的节拍（不重置 eid 去重状态）。 */
  clear(reason = "clear") {
    if (this.active && this.onBeatEnd) this.onBeatEnd(this.active, reason);
    this.active = null;
    this.queue.length = 0;
  }

  // ---------------- 重连 / 断线裁剪 ----------------

  /**
   * 收到一份 RoomView（尤其是重连后的首帧）：
   *  - 丢掉旧的节拍队列，避免把重连前错过的戏补播一遍；
   *  - 若正处在点灯悬念（ig），只恢复当前这一根引线，并按服务端 duration 对齐剩余时间；
   *  - 若已在开牌结果（rv）展示阶段，则跳过翻牌节拍，直接回到可操作状态。
   */
  applyView(view, now = this.now()) {
    this.clear("reconnect");
    if (!view || typeof view !== "object") return null;

    const ph = view.ph;
    if (ph === "PUNISH_FIRECRACKER" && view.ig && typeof view.ig === "object") {
      let dur = num(view.ig.dur) > 0 ? num(view.ig.dur) : DIRECTOR_BEATS.ignite.dur;
      const at = num(view.ig.at);
      if (at > 0 && Math.abs(now - at) < STALE_SAME_CLOCK_MS) {
        const elapsed = now - at;
        if (elapsed >= dur) return null; // 悬念已被服务端揭晓，等 pop/room 更新
        dur = Math.max(MIN_ALIGNED_DUR_MS, dur - elapsed);
      }
      const beat = {
        kind: "ignite",
        event: { k: "ignite", s: view.ig.s, i: view.ig.i, dur },
        dur,
        lock: true,
        priority: DIRECTOR_BEATS.ignite.priority,
        seq: ++this.seq,
        restored: true,
      };
      this._startBeat(beat);
      return beat;
    }

    // 其余阶段（LOBBY/PLAYER_TURN/FORCE/PUNISH/RESOLVE/GAME_SETTLE）：
    // 重连时不再补播旧节拍，直接保持可操作；开牌结果由 UI 的 showRv 静态展示。
    return null;
  }

  /** 供测试与调试：清空全部状态。 */
  reset() {
    this.active = null;
    this.queue.length = 0;
    this.hold.clear();
    this.holdSince = 0;
    this.lastEid = 0;
    this.seen.clear();
    this.seq = 0;
  }
}

export default Director;
