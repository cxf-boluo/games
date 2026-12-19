// 游戏控制器：状态机屏幕切换、网络事件→提示/语音、按钮动作编排。
import { Net } from "./net/net.js";
import { AudioManager, Haptic } from "./audio.js";
import { UI, COLOR } from "./ui.js";
import { FX, Ease } from "./fx.js";
import { buildPoster, savePoster, quipFor } from "./poster.js";
import { CARD_NAMES, personaLine } from "./net/protocol.js";
import Director from "./director.js";
import Social, { ACTIONS, REACTIONS } from "./social.js";
import sprite3d from "./sprite3d.js";
import {
  STORY_OPENING_MS,
  storyIntro,
  storyLine,
  storyMoment,
  storyOpeningHook,
  storyReactionClose,
} from "./story.js";
import {
  CHAL_HOLD_MS,
  CHAL_SHAKE_MS,
  CHAL_FLIP_MS,
  CHAL_STAMP_MS,
  CHAL_TOTAL_MS,
  IGNITE_MS,
  LAST_IGNITE_MS,
  EXPLODE_MS,
  PUFF_MS,
} from "./fx.js";

const STORAGE_KEY = "bieniu_profile_v1";

/** 动作栏演出的生肖口吻；真人和未知角色继续用 social.js 的通用短句。 */
const ACT_PERSONA_BUBBLES = {
  slap: {
    laodun: "俺听着呢！这桌得讲个理。",
    huniu: "啪！都给老娘坐稳！",
    houqi: "哎哟——谁急啦？",
  },
  toast: {
    laodun: "这一杯，敬老街坊。",
    huniu: "都满上！过年不许空杯。",
    houqi: "先干为敬，彩头随后到。",
  },
};

function actPersonaBubble(actionId, pid) {
  return (pid && ACT_PERSONA_BUBBLES[actionId] && ACT_PERSONA_BUBBLES[actionId][pid]) || "";
}

function actPerformerLabel(actionId, pid) {
  const bubble = actPersonaBubble(actionId, pid);
  if (bubble) {
    if (actionId === "slap") {
      if (pid === "laodun") return "这桌得讲理！";
      if (pid === "huniu") return "都坐稳！";
      if (pid === "houqi") return "谁急啦？";
    }
    if (actionId === "toast") {
      if (pid === "laodun") return "敬老街坊！";
      if (pid === "huniu") return "过年不许空杯！";
      if (pid === "houqi") return "先干为敬！";
    }
  }
  return actionId === "slap" ? "拍桌！" : actionId === "toast" ? "举杯！" : "";
}

/** 服务端 ignite/pop 均带绝对 ms 时间与时长；同一时钟域下按已过时间恢复剩余进度。 */
function eventTiming(ev, fallbackDur = IGNITE_MS, now = Date.now()) {
  const rawDur = Number(ev && ev.dur);
  const dur = Number.isFinite(rawDur) && rawDur > 0 ? rawDur : fallbackDur;
  const rawAt = Number(ev && ev.at);
  let elapsed = 0;
  if (Number.isFinite(rawAt) && rawAt > 0) {
    const diff = now - rawAt;
    if (diff >= 0 && diff < 60_000) elapsed = Math.min(dur, diff);
  }
  return { dur, elapsed, left: Math.max(1, dur - elapsed), startAt: rawAt > 0 ? rawAt : now };
}

function loadProfile() {
  try {
    const raw = wx.getStorageSync(STORAGE_KEY);
    if (raw && typeof raw === "object") return raw;
  } catch {
    /* ignore */
  }
  return { name: "", tk: "", size: 4 };
}

function saveProfile(p) {
  try {
    wx.setStorageSync(STORAGE_KEY, p);
  } catch {
    /* ignore */
  }
}

export class App {
  constructor(canvas, ctx, W, H, safeTop) {
    this.canvas = canvas;
    this.ctx = ctx;
    this.W = W;
    this.H = H;
    this.net = new Net();
    this.audio = new AudioManager();
    this.fx = new FX();
    // 导演层负责慢→静→爆节拍与关键动作锁；社交层负责动作冷却与收尾三选一。
    this.director = new Director({
      now: () => Date.now(),
      // Director 会在连续事件或 buffered 事件补包/宽限放行时回调；副作用只在这里执行一次。
      onAccepted: (ev) => this.applyEvent(ev),
    });
    this.social = new Social({ now: () => Date.now() });
    this.reactRoundKey = "";
    this.reactOpenLast = false;
    this.pendingReactPlan = null;
    this.suppressReactErrorUntil = 0;
    this.actCooldownAt = 0;
    this.lastDirectorPh = "";
    this.directorWasLocked = false;
    this.ui = new UI();
    this.ui.resize(W, H, safeTop);

    const profile = loadProfile();
    this.name = profile.name || "玩家";
    this.size = profile.size || 4;
    this.codeInput = "";
    this.tk = profile.tk || "";
    this.accountUid = "";

    this.screen = "lobby";
    this.view = null;
    this.selected = [];
    this.actions = [];
    this.notice = null;
    this.remainMs = null;
    this.remainDeadline = 0;
    this.viewReceivedAt = 0;
    this.online = false;
    this.serverUrl = "";
    this.serverUrlIssue = "";
    this.socketErrorText = "";
    this.t0 = Date.now();
    this.dirty = true;
    this.lastKey = "";
    this.lastDrawAt = 0;
    this.lastRoomKey = "";
    this.lastEvent = null;
    this.revealUsed = false;
    this.fuseState = null;
    this.pendingPop = 0;
    this.pendingPopAt = 0;
    this.pendingPopDur = 0;
    // 点燃引线的悬念展示（进度由服务端 ignite/pop 事件驱动）
    this.igniteUntil = 0;
    this.playLog = [];
    this.lastRemainSec = -1;
    this.pendingInvite = "";
    this.chalPending = false;
    this.pendingPunishVoice = false;
    this.pendingPunishPerformer = null;
    this.reactionCloseTimer = 0;
    // 真玩家被拆穿/点灯时的大号主演：不冒充生肖，只演“我自己”的喜剧反应。
    this.selfPunishPerformer = null;
    this.lastSentSelection = [];
    this.lastActionAt = 0;
    this.rulesOpen = !profile.rulesSeen;
    this.rulesSeen = !!profile.rulesSeen;
    this.storyOpen = false;
    this.storyIntroUntil = 0;
    this.storyIntroKey = "";
    this.storyIntroWasLive = false;
    try {
      const opt = wx.getLaunchOptionsSync ? wx.getLaunchOptionsSync() : null;
      const q = opt && opt.query ? opt.query.c || opt.query.code : "";
      if (q) this.pendingInvite = String(q).toUpperCase().slice(0, 4);
    } catch {
      /* ignore */
    }
    try {
      wx.showShareMenu && wx.showShareMenu({ withShareTicket: false, menus: ["shareAppMessage"] });
      wx.onShareAppMessage &&
        wx.onShareAppMessage(() => {
          const v = this.view;
          const code = v && v.cd ? v.cd : "";
          return {
            title: code
              ? `我在《年关酒馆·十二生肖局》开了一桌，邀请码 ${code}，敢来吹两句吗？`
              : "年关酒馆·十二生肖局：福禄寿喜，拍桌抓包点守岁灯！",
            query: code ? `c=${code}` : "",
          };
        });
    } catch {
      /* ignore */
    }

    this.bindNet();
    this.bindInput();
  }

  start() {
    // 音频必须在首次触摸手势后解锁（iOS/微信自动播放限制）
    this.net.setUrl(this.serverUrl || "");
    this.socketErrorText = this.serverUrlIssue || "";
    // 顶部连接条常驻显示具体原因；不再叠加会遮住标题的 toast。
    if (this.tk) this.net.tk = this.tk;
    this.net.connect(this.name);
  }

  bindInput() {
    wx.onTouchStart((e) => {
      const t = e.touches && e.touches[0];
      if (!t) return;
      const wasLocked = !this.audio.unlocked;
      this.audio.unlock();
      if (wasLocked && this.screen === "lobby" && !this.view) this.audio.say("welcome", { interrupt: true });
      if (this.pendingInvite && this.net.connected && this.screen === "lobby" && !this.view) {
        const code = this.pendingInvite;
        this.pendingInvite = "";
        this.codeInput = code;
        this.net.send({ t: "join", d: { c: code } });
      }
      // 触屏涟漪特效
      this.fx.touchPulse = { x: t.clientX, y: t.clientY, start: Date.now() };
      this.ui.handleTouch(t.clientX, t.clientY, "start");
      this.dirty = true;
    });
    wx.onTouchMove((e) => {
      const t = e.touches && e.touches[0];
      if (!t) return;
      this.ui.handleTouch(t.clientX, t.clientY, "move");
      this.dirty = true;
    });
    wx.onTouchEnd((e) => {
      const t = e.changedTouches && e.changedTouches[0];
      if (!t) return;
      this.ui.handleTouch(t.clientX, t.clientY, "end");
      this.dirty = true;
    });
    wx.onTouchCancel(() => {
      this.ui.handleTouch(0, 0, "cancel");
      this.dirty = true;
    });
  }

  bindNet() {
    this.net.on("open", () => {
      this.online = true;
      this.socketErrorText = "";
      this.dirty = true;
    });
    this.net.on("close", () => {
      this.online = false;
      if (!this.socketErrorText && !this.net.url) {
        this.socketErrorText = this.serverUrlIssue || "WebSocket 服务地址未配置";
      }
      // 断线后丢弃未演完的旧节拍，避免重连时补播历史演出
      this.director.clear("reconnect");
      this.dirty = true;
    });
    this.net.on("open", () => {
      if (this.socketErrorText) this.showNotice("已连接牌桌服务", 1000);
    });
    this.net.on("socket_error", (err) => {
      const detail = (err && (err.errMsg || err.message)) || "";
      this.socketErrorText = this.serverUrlIssue ||
        (this.net.url ? `无法连接牌桌服务：${detail || this.net.url}` : "WebSocket 服务地址未配置");
      this.dirty = true;
    });
    this.net.on("hello", (d) => {
      this.tk = d.tk;
      // 新 uid 说明服务端新实例/新会话；旧房间的 eid 去重水位不能沿用。
      if (this.accountUid && d.u && d.u !== this.accountUid) this.resetRoomRuntime();
      if (d.u) this.accountUid = d.u;
      this.persistProfile();
      if (d.n && this.name === "玩家") this.name = d.n;
      // 从分享卡片进入：自动用邀请码加入房间
      if (this.pendingInvite && !this.view) {
        const code = this.pendingInvite;
        this.pendingInvite = "";
        this.codeInput = code;
        this.net.send({ t: "join", d: { c: code } });
      }
    });
    this.net.on("room", (v) => {
      this.handleRoom(v);
    });
    this.net.on("ev", (ev) => {
      this.handleEvent(ev);
    });
    this.net.on("err", (e) => {
      this.audio.play("click");
      if (e && e.c === "BAD_PLAY" && this.lastSentSelection.length > 0 && this.view) {
        // 服务端拒绝出牌（如超时换局）：把刚清空的选牌恢复回来
        const n = this.view.hand.length;
        const kept = this.lastSentSelection.filter((i) => i < n);
        if (kept.length > 0) {
          this.selected = kept;
          this.rebuildActions();
        }
      }
      this.lastSentSelection = [];
      this.chalPending = false;
      if (e && e.c === "BAD_POP") {
        this.pendingPop = 0;
        this.fuseState = null;
        this.igniteUntil = 0;
        this.fx.endIgnite();
        this.audio.stopFuse();
      }
      this.rebuildActions();
      this.showNotice(this.errText(e));
    });
    this.net.on("left", () => {
      this.clearTransientFx();
      this.resetRoomRuntime();
      this.view = null;
      this.screen = "lobby";
      this.storyOpen = false;
      this.storyIntroUntil = 0;
      this.actions = [];
      this.selected = [];
      this.playLog = [];
      this.rebuildActions();
      this.dirty = true;
    });
  }

  /** 换房/新会话：丢弃旧节拍、表态窗口与 eid 水位，避免新房间从 eid=1 开始时被误判重复。 */
  resetRoomRuntime() {
    this.director.reset();
    sprite3d.clearAll();
    this.social.endRound();
    this.reactRoundKey = "";
    this.reactOpenLast = false;
    this.pendingReactPlan = null;
    this.pendingPunishPerformer = null;
    this.selfPunishPerformer = null;
    this.lastDirectorPh = "";
    this.lastRoomKey = "";
    this.actCooldownAt = 0;
    this.storyIntroUntil = 0;
    this.storyIntroKey = "";
  }

  /**
   * 所有会影响对局的操作统一过这道闸门。
   * 演出导演锁只覆盖一个节拍；开牌 FX、开局剧情卷轴由别的状态持有，
   * 如果各回调各自只查 director，就会出现“画面上还在演，手已经发出去”的穿透。
   */
  isInteractionLocked(now = Date.now()) {
    return (
      this.director.inputLocked(now) ||
      this.fx.revealActive(now) ||
      (this.screen === "game" && now < this.storyIntroUntil)
    );
  }

  errText(e) {
    const map = {
      NO_ROOM: "房间不存在或已解散",
      READY: "还有玩家没准备",
      HOST: "只有房主可以开始",
      PLAYERS: "至少要 2 人才能开桌",
      BAD_PLAY: "出牌不合法，选 1–3 张",
      BAD_CHAL: "现在不能质疑",
      BAD_POP: "不能点这里",
      BAD_ACT: "动作还没缓过来",
      BAD_REACT: "这回只能认栽啦",
      NO_LOGIN: "还没登录，请重连",
    };
    return map[e && e.c] || (e && e.m) || "操作失败";
  }

  socialError(code, fallback) {
    const now = Date.now();
    if (code === "BAD_REACT" && now < this.suppressReactErrorUntil) return;
    this.audio.play("click");
    this.showNotice(fallback || "现在不能这么做", 1000);
  }

  showNotice(text, ms = 1600) {
    this.notice = { text, expires: Date.now() + ms };
    this.dirty = true;
  }

  retryConnection() {
    if (this.serverUrlIssue) {
      this.showNotice(this.serverUrlIssue, 3000);
      return;
    }
    if (!this.net.url) {
      this.socketErrorText = "WebSocket 服务地址未配置";
      return;
    }
    this.socketErrorText = "正在重新连接牌桌服务…";
    this.net.shouldReconnect = true;
    this.net.retryNow();
    this.dirty = true;
  }

  // ---------------- 服务端视图处理 ----------------

  handleRoom(v) {
    const prev = this.view;
    const receivedAt = Date.now();
    const roomChanged = !!prev && !!v && v.id && prev.id !== v.id;
    this.view = v;
    if (roomChanged) {
      // 新房间是独立 eid 序列（从 1 重新计数），必须重置导演层去重水位。
      this.clearTransientFx();
      this.resetRoomRuntime();
      this.lastDirectorPh = "";
    }
    // 新小局/重新进房：从当前现场重建出牌记录，后续由 play 事件追加
    const viewLog = Array.isArray(v.plog) ? v.plog : null;
    if (!prev || prev.id !== v.id || prev.rn !== v.rn || prev.ph !== v.ph || (viewLog && viewLog.length > this.playLog.length)) {
      // 本小局公开出牌记录（断线重连/中途进入/阶段切换也能恢复桌面记录）
      this.playLog = viewLog && viewLog.length > 0
        ? viewLog.map((x) => ({ s: x.s, c: x.c }))
        : v.lp
          ? [{ s: v.lp.s, c: v.lp.c }]
          : [];
    }
    this.viewReceivedAt = receivedAt;
    this.viewReceivedAt = receivedAt;
    if (v.ph === "PLAYER_TURN" || v.ph === "FORCE_CHALLENGE" || v.ph === "PUNISH_FIRECRACKER") {
      // 倒计时同样跨设备：用服务端下发的相对余量本地锚定，绝不把手机时钟
      // 直接减服务端绝对 dl（快/慢 10 分钟会让倒计时提前结束或多出十分钟）。
      if (Number.isFinite(v.dlRemaining) && v.dlRemaining > 0) {
        this.remainDeadline = receivedAt + v.dlRemaining;
        this.remainMs = v.dlRemaining;
      } else if (Number.isFinite(v.dlRemaining) && v.dlRemaining === 0 && v.ph === "PUNISH_FIRECRACKER") {
        this.remainDeadline = 0;
        this.remainMs = 0;
      } else if (v.dl > 0 && Math.abs(receivedAt - v.dl) < 60_000) {
        this.remainDeadline = v.dl;
        this.remainMs = Math.max(0, v.dl - receivedAt);
      } else {
        this.remainDeadline = 0;
        this.remainMs = null;
      }
    } else {
      this.remainDeadline = 0;
      this.remainMs = null;
    }
    if (v.ph === "LOBBY") {
      this.screen = "room";
      this.selected = [];
      if (prev && prev.ph !== "LOBBY") {
        this.clearTransientFx();
      }
    } else if (v.ph === "GAME_SETTLE") {
      this.screen = "settle";
      this.selected = [];
      if (!prev || prev.ph !== "GAME_SETTLE") {
        // 清掉残留特效，避免结算页上叠印章/爆炸
        this.clearTransientFx();
        this.audio.play("winchime");
        if (v.wn !== v.me) this.audio.say("lose", { interrupt: true });
        else this.audio.say("win", { interrupt: true });
        this.fx.goldBurst(this.W / 2, this.H * 0.3, 30);
        Haptic.light();
      }
    } else {
      this.screen = "game";
      // 换局或轮不到我选牌/接着出牌时清空选牌高亮，避免旧选牌带进新一局
      if (!prev || prev.id !== v.id || prev.rn !== v.rn) this.selected = [];
      const canPickNow = v.ph === "PLAYER_TURN" && v.cs === v.ys;
      if (!canPickNow) this.selected = [];
    }

    // 断线重连/中途进入时落在点火悬念中：按视图 ig 恢复聚光与进度
    if (v.ph === "PUNISH_FIRECRACKER" && v.ig && (!this.fx.ignite || this.fx.ignite.index !== v.ig.i)) {
      const timing = eventTiming(v.ig, IGNITE_MS, Date.now());
      if (timing.elapsed < timing.dur) {
        this.fx.startIgnite(v.ig.s, v.ig.i, timing.dur, timing.elapsed);
        this.igniteUntil = Date.now() + timing.left;
        // 重连恢复引线悬念时交回导演层，确保与 ignite/pop 锁输入一致
        this.director.applyView(v, Date.now());
      } else {
        this.fx.endIgnite();
        this.igniteUntil = 0;
      }
    }
    // 阶段切换时以服务端快照为当前现场：清掉上一阶段残留节拍，避免跨阶段锁输入。
    // 但 chal 广播后紧接着的 PUNISH 快照不是“新现场”：此时开牌剧情正在演，
    // 清掉导演锁会让动作先于开牌结果发出。保留同一局的开牌节拍直到它自然演完。
    const activeKind = this.director.current()?.kind;
    const preserveChal = v.ph === "PUNISH_FIRECRACKER" && activeKind === "chal";
    if (v.ph !== this.lastDirectorPh) {
      this.lastDirectorPh = v.ph;
      if (!(v.ph === "PUNISH_FIRECRACKER" && (v.ig || preserveChal))) this.director.applyView(v, Date.now());
    }
    this.syncReactWindow(v, Date.now());

    this.chalPending = false;
    // 阶段进入钩子：只触发一次（用 key 判断）
    const key = `${v.id}:${v.rn}:${v.ph}:${v.cs}:${v.ps}:${v.rv ? v.rv.ok : ""}:${v.rv ? v.rv.cards.join(",") : ""}`;
    const changed = key !== this.lastRoomKey;
    if (changed) {
      this.lastRoomKey = key;
      this.onPhaseEnter(v, prev);
      // 快照先行到达（或重连/预览缺 chal 广播）时也要补出“我”的主演：
      // 只有受罚者就是我（ps===ys）且没有生肖 pid 才启用，绝不抢 AI 受罚的 3D 演出。
      if (this.screen === "game" && v.ph === "PUNISH_FIRECRACKER" && v.ps === v.ys && !v.pl[v.ys]?.pid && !this.selfPunishPerformer) {
        // 若同一稳定批次的前序 chal 广播已排好强制戏，这里只补缺，不覆盖。
        this.startSelfPerformance("ignite", 1600, "该我点灯！", 0, v.ys);
      }
    }

    // 开牌悬念期间不显示操作按钮，等动画结束
    this.rebuildActions();
    this.dirty = true;
  }

  clearTransientFx() {
    this.audio.stopVoice();
    if (this.reactionCloseTimer) {
      clearTimeout(this.reactionCloseTimer);
      this.reactionCloseTimer = 0;
    }
    sprite3d.clearAll();
    this.fx.reveal = null;
    this.fx.explodeFx = null;
    this.fx.puffFx = null;
    this.fx.floaters = [];
    this.fx.particles = [];
    this.fx.fly = [];
    this.fx.bubbles = [];
    this.fx.ignite = null;
    this.fx.shakes = [];
    this.fx.vignette = 0;
    this.fx.setVignette(0);
    this.audio.stopFuse();
    this.fuseState = null;
    this.pendingPop = 0;
    this.pendingPopAt = 0;
    this.pendingPopDur = 0;
    this.igniteUntil = 0;
    if (this.fx.ignite) this.fx.endIgnite();
    this.pendingPunishVoice = false;
    this.pendingPunishPerformer = null;
    this.selfPunishPerformer = null;
    this.chalPending = false;
    this.lastSentSelection = [];
  }

  /**
   * 与服务端相对窗口（reactDelay / reactRemaining / reactDur）对齐，兼容旧版只发 ps 的服务端。
   * 时序：先等导演层的开牌节拍（chal=1620ms）解锁，再开 1.2 秒的「认栽/甩锅/装傻」窗口。
   * 绝不把手机 Date.now 与服务端绝对时间裸露比较：手机快/慢 10 分钟也必须一致。
   */
  syncReactWindow(v, now) {
    if (!v || v.ph !== "PUNISH_FIRECRACKER" || v.ps !== v.ys) {
      this.pendingReactPlan = null;
      if (this.reactRoundKey || this.social.pendingReactUntil) this.social.endRound();
      this.reactRoundKey = "";
      return;
    }
    const roundKey = `${v.id}:${v.rn}:${v.ps}`;
    if (roundKey === this.reactRoundKey) {
      // 同一局收到后续快照：局部重播绝不可把“已答应表态”的窗口重新打开。
      if (this.social.reactedRoundKey === roundKey) {
        this.pendingReactPlan = null;
        return;
      }
      return;
    }

    const duration = Number.isFinite(v.reactDur) && v.reactDur > 0 ? v.reactDur : 1200;
    // 有相对字段时直接以“收到快照的本地时刻”为锚。
    // 同时保留旧版 reactAt 的兼容，但只用其“小于 1e12 的相对偏移”；
    // 绝对毫秒字段不跨设备时钟域，避免手机快慢导致永不出现/BAD_REACT。
    let serverOpenAt = now;
    let hasServerTiming = false;
    if (v.reactDelay === -1) {
      this.pendingReactPlan = null;
      return;
    }
    if (Number.isFinite(v.reactDelay) && v.reactDelay >= 0) {
      serverOpenAt = now + v.reactDelay;
      hasServerTiming = true;
    } else if (Number.isFinite(v.reactAt) && v.reactAt > 0 && v.reactAt < 1_000_000_000_000) {
      serverOpenAt = now + v.reactAt;
      hasServerTiming = true;
    }
    const remaining =
      Number.isFinite(v.reactRemaining) && v.reactRemaining > 0
        ? v.reactRemaining
        : hasServerTiming
          ? Math.max(0, serverOpenAt + duration - now)
          : duration;
    // 服务端窗口已关闭：不要用“当前快照晚到”误开一个本地窗口。
    if (v.reactRemaining === 0 && v.reactDelay === 0) {
      this.pendingReactPlan = null;
      return;
    }
    // 先确定“本地开牌节拍解锁点”：导演锁或正在播放的开牌慢动作动画，二者取较晚者。
    let localOpenAt = now + Math.max(0, this.director.lockRemainingMs(now));
    const revealLeft = this.fx.reveal ? Math.max(0, this.fx.reveal.start + CHAL_TOTAL_MS - now) : 0;
    if (revealLeft > 0) localOpenAt = Math.max(localOpenAt, now + revealLeft);

    let openAt = localOpenAt;
    if (hasServerTiming) {
      openAt = Math.max(localOpenAt, serverOpenAt);
    }
    // 开牌进行中绝不提前显示三选一。
    if (this.director.inputLocked(now)) openAt = Math.max(openAt, now + this.director.lockRemainingMs(now));
    this.pendingReactPlan = { roundKey, openAt, dur: Math.min(duration, Math.max(0, remaining)), started: false };
    if (openAt <= now) this.openReactWindow(now);
  }

  openReactWindow(now) {
    const plan = this.pendingReactPlan;
    if (!plan || plan.started) return;
    if (now < plan.openAt) return;
    if (this.isInteractionLocked(now)) return;
    plan.started = true;
    this.reactRoundKey = plan.roundKey;
    this.social.beginReactWindow(plan.roundKey, now, plan.dur);
    this.reactOpenLast = true;
    if (this.view && this.view.ph === "PUNISH_FIRECRACKER" && this.view.ps === this.view.ys && !this.view.pl[this.view.ys]?.pid) {
      this.startSelfPerformance("shock", Math.max(1200, plan.dur + 180), "被拆穿啦！", 0, this.view.ys);
    }
    // 三选一窗口是收尾必演节拍：开窗期间先锁住引线按钮，避免手快跳过认栽/甩锅/装傻。
    this.rebuildActions();
    this.dirty = true;
  }

  onPhaseEnter(v, prev) {
    if (v.ph !== "PUNISH_FIRECRACKER") this.selfPunishPerformer = null;
    if (v.ph === "PLAYER_TURN") {
      if (prev && prev.ph !== "PLAYER_TURN" && v.rn > 0) {
        // 新小局发牌：手牌从桌心飞入
        if (prev.ph !== "FORCE_CHALLENGE" && prev.ph !== "PUNISH_FIRECRACKER" && prev.ph !== "RESOLVE") {
          this.fx = this.fx || new FX();
        }
      }
      if (v.cs === v.ys) {
        Haptic.light();
      }
    } else if (v.ph === "FORCE_CHALLENGE") {
      if (v.cs === v.ys) Haptic.light();
    } else if (v.ph === "PUNISH_FIRECRACKER") {
      this.revealUsed = false;
      this.pendingPop = 0;
      this.audio.stopFuse();
      this.fuseState = null;
      if (v.ps === v.ys && !this.fx.revealActive()) this.audio.say("punish", { interrupt: true });
    } else if (v.ph === "RESOLVE") {
      this.audio.stopFuse();
      this.fuseState = null;
      this.pendingPop = 0;
      this.pendingPopDur = 0;
      this.igniteUntil = 0;
      if (this.fx.ignite) this.fx.endIgnite();
    }
  }

  handleEvent(ev) {
    if (!ev || typeof ev !== "object") return;
    // 连续/无 eid 事件会同步触发 applyEvent；乱序事件先缓冲，补包或宽限放行时由同一条
    // onAccepted 回调重放，绝不能只推进节拍却吞掉气泡、音效或开牌副作用。
    this.director.ingestEvent(ev);
  }

  applyEvent(ev) {
    this.dirty = true;
    switch (ev.k) {
      case "join":
        if (ev.u !== this.view?.me) this.showNotice(`${ev.n} 来了`);
        break;
      case "leave":
        if (this.view) this.showNotice(`${ev.n} 离开了`);
        break;
      case "ready":
        break;
      case "start":
        this.clearTransientFx();
        this.selfPunishPerformer = null;
        this.selected = [];
        this.playLog = [];
        this.storyOpen = false;
        this.storyIntroUntil = Date.now() + STORY_OPENING_MS;
        this.storyIntroKey = "start";
        this.audio.say("start");
        break;
      case "round":
        this.selfPunishPerformer = null;
        this.playLog = [];
        if (ev.rn > 1) this.audio.say("new_round");
        this.audio.say(`target_${ev.tc}`);
        this.audio.play("deal");
        this.showNotice(`第 ${ev.rn} 小局 · 牌令：${CARD_NAMES[ev.tc] || ""}`, 1400);
        // 发牌飞入手牌区（发牌动画：从桌心飞向我手牌）
        {
          const to = this.lastHandAnchor || { x: this.W / 2, y: this.H - 210 };
          const from = { x: this.W / 2 - 60, y: this.H * 0.44, w: 60, h: 82 };
          this.fx.flyCards([null, null, null, null, null], from, to, { back: true });
        }
        break;
      case "turn":
        if (this.view && ev.s === this.view.ys) {
          this.audio.say("your_turn");
          Haptic.light();
        }
        {
          const seat = this.view?.pl?.find((p) => p.s === ev.s);
          if (seat && seat.b) {
            this.fx.mood(ev.s, "smug", 2000);
            this.sayPersona(ev.s, "turn");
          }
        }
        break;
      case "play":
        this.playLog.push({ s: ev.s, c: ev.c });
        if (this.playLog.length > 12) this.playLog.splice(0, this.playLog.length - 12);
        if (this.view && ev.s === this.view.ys) this.lastSentSelection = [];
        this.fx.mood(ev.s, "laugh", 1600);
        this.sayPersona(ev.s, "play");
        // 自己的出牌已在 actPlay 做过飞牌动画，别重复播放
        if (!this.view || ev.s !== this.view.ys) {
          this.audio.play("paper");
          this.audio.play("sweep");
          const seat = this.lastSeatAnchor(ev.s);
          const table = { x: this.W / 2, y: this.H * 0.44 };
          if (seat) this.fx.flyCards([null, null, null], { x: seat.x - 20, y: seat.y - 10, w: 40, h: 56 }, table, { back: true });
        }
        break;
      case "force":
        this.audio.say("force", { interrupt: true });
        if (this.view && ev.s === this.view.ys) Haptic.light();
        this.fx.shake(4, 220);
        break;
      case "chal": {
        // 开牌慢动作悬念 + 大印章 + 震动/音效
        this.startRevealSequence(ev);
        // 抓包者与被抓者各自表态（文字气泡；有专属语音则同步出声）
        this.sayPersona(ev.s, ev.ok ? "chalOk" : "chalFail");
        if (ev.ok) this.sayPersona(ev.ps, "caught");
        const caughtPid = this.view?.pl?.find((p) => p.s === ev.ps)?.pid;
        if (ev.ok && caughtPid) {
          // 848ms 内牌还在摇/翻，UI 此时故意不画主演；破功 10 帧@12fps≈833ms，
          // 若从事件到达立即计时，等画面允许出场时已经只剩终帧。
          // 把起点排在翻牌落定之后，观众才能完整看到“强撑→惊雷→冷汗→塌肩”。
          this.selfPunishPerformer = null;
          sprite3d.trigger(
            caughtPid,
            "breakdown",
            CHAL_TOTAL_MS + 450,
            "破功！",
            CHAL_SHAKE_MS + CHAL_FLIP_MS,
            ev.ps,
            { priority: 5, force: true },
          );
        } else if (ev.ok && this.view && ev.ps === this.view.ys) {
          // 被拆穿的人就是屏幕前的“我”：等大印章落定后放大号真人主演破功。
          this.startSelfPerformance("shock", CHAL_TOTAL_MS + 950, "破功！", CHAL_TOTAL_MS, ev.ps);
        } else {
          this.selfPunishPerformer = null;
        }
        break;
      }
      case "punish": {
        const punishedPid = this.view?.pl?.find((p) => p.s === ev.s)?.pid;
        const selfPunished = !!this.view && ev.s === this.view.ys;
        if (selfPunished) {
          // 三生肖退场，把舞台交给“我”。若翻牌仍在演，等印落下再接受罚态。
          sprite3d.clearAll();
          const delay = this.fx.revealActive() ? Math.max(0, this.fx.reveal.start + CHAL_TOTAL_MS - Date.now()) : 0;
          if (!this.selfPunishPerformer || this.selfPunishPerformer.state !== "shock") {
            this.startSelfPerformance("ignite", 1800, "该我点灯！", delay, ev.s);
          }
        } else if (punishedPid) {
          if (this.fx.revealActive()) {
            // 先让“翻牌→破功”的因果演完，开牌宣布后才切成受罚态；
            // 否则 chal/punish 连发会在同一帧覆盖掉破功序列。
            this.pendingPunishPerformer = { pid: punishedPid, seat: ev.s, durationMs: 1600, label: "该我点灯！" };
          } else {
            sprite3d.trigger(punishedPid, "punished", 1600, "该我点灯！", 0, ev.s, {
              priority: 4,
            });
          }
        }
        if (this.view && ev.s === this.view.ys) {
          if (this.fx.revealActive()) this.pendingPunishVoice = true;
          else this.audio.say("punish", { interrupt: true });
        }
        {
          const seat = this.lastSeatAnchor(ev.s);
          if (seat) this.fx.mood(ev.s, "shock", 2200);
        }
        break;
      }
      case "ignite":
        this.onIgnite(ev);
        break;
      case "pop":
        this.onPop(ev);
        break;
      case "dead":
        this.fx.mood(ev.s, "shock", 1800);
        this.sayPersona(ev.s, "boom");
        break;
      case "win":
        this.sayPersona(ev.s, "win");
        break;
      case "reset":
        this.playLog = [];
        this.showNotice("房主结束了对局，回到房间");
        break;
      case "act": {
        const d = this.social.describeEvent(ev);
        if (!d) break;
        const actorPid = this.view?.pl?.find((p) => p.s === ev.s)?.pid;
        const personaBubble = actPersonaBubble(ev.a, actorPid);
        const bubble = personaBubble || d.bubble;
        if (actorPid && (ev.a === "slap" || ev.a === "toast")) {
          // 牌桌上的互演不能只有气泡：把拍桌/举杯映射到该角色的 3D 主演态。
          // 招牌动作已随主包加载：拍桌/举杯优先演角色原创 12 帧招牌戏，
          // 其余动作才退回六态里的得意/庆祝，避免拍桌千篇一律只是“晃一下”。
          const canSignature = typeof sprite3d.signature === "function" && !!sprite3d.signature(actorPid);
          sprite3d.trigger(
            actorPid,
            canSignature ? "signature" : ev.a === "slap" ? "smug" : "celebrate",
            1000,
            canSignature
              ? (actorPid === "laodun" ? "敲锣自吓！" : actorPid === "huniu" ? "叉腰拍桌！" : "翻跟头递酒！")
              : actPerformerLabel(ev.a, actorPid),
            0,
            ev.s,
          );
        }
        this.fx.bubble(d.seat, bubble, d.dur);
        this.fx.mood(d.seat, d.mood, 1600);
        if (ev.s !== this.view?.ys) this.audio.play("click");
        if (d.action && (d.action.id === "slap" || d.action.id === "fist")) this.fx.shake(2.5, 160);
        break;
      }
      case "react": {
        const d = this.social.describeEvent(ev);
        if (!d) break;
        const pid = this.view?.pl?.find((p) => p.s === d.seat)?.pid;
        const baseBubble = d.personaId ? d.bubble : this.social.describeEvent({ ...ev, pid })?.bubble || d.bubble;
        // 第一次表态给“嘴硬”的主台词；稍后补一拍收尾余韵，让三选一有后果，
        // 不是点完按钮就消失在结算里。
        const storyBubble = pid ? storyLine(pid, ev.r) : null;
        const bubble = storyBubble || baseBubble;
        const dur = Math.max(1200, d.dur);
        if (pid) {
          const state = ev.r === "admit" ? "breakdown" : ev.r === "blame" ? "nervous" : "smug";
          sprite3d.trigger(
            pid,
            state,
            dur,
            ev.r === "admit" ? "认栽！" : ev.r === "blame" ? "甩锅！" : "装傻！",
            0,
            d.seat,
            { priority: 6 },
          );
        } else if (this.view && d.seat === this.view.ys) {
          const st = ev.r === "admit" ? "shock" : ev.r === "blame" ? "blame" : "fool";
          const label = ev.r === "admit" ? "认栽！" : ev.r === "blame" ? "甩锅！" : "装傻！";
          this.startSelfPerformance(st, dur, label, 0, d.seat);
        }
        this.fx.bubble(d.seat, bubble, dur);
        this.fx.mood(d.seat, d.mood, dur);
        if (pid) {
          const closeLine = storyReactionClose(pid, ev.r);
          if (closeLine && closeLine !== bubble) {
            if (this.reactionCloseTimer) clearTimeout(this.reactionCloseTimer);
            const seat = d.seat;
            const reaction = ev.r;
            const roundKey = this.view ? `${this.view.id}:${this.view.rn}:${this.view.ps}` : "";
            this.reactionCloseTimer = setTimeout(() => {
              this.reactionCloseTimer = 0;
              if (!this.view || this.view.ys === seat || this.view.ps !== seat) return;
              if (roundKey && `${this.view.id}:${this.view.rn}:${this.view.ps}` !== roundKey) return;
              const live = storyReactionClose(pid, reaction);
              if (live) {
                this.fx.bubble(seat, live, 1700);
                this.dirty = true;
              }
            }, 1050);
          }
        }
        break;
      }
      default:
        break;
    }
  }

  /** 当前真玩家自己的大号主演；到期自动清掉，绝不污染下一小局。 */
  currentSelfPerformance(now = Date.now()) {
    const p = this.selfPunishPerformer;
    if (!p) return null;
    if (p.startAt && now < p.startAt) return null;
    if (p.until && now >= p.until) {
      this.selfPunishPerformer = null;
      return null;
    }
    return p;
  }

  startSelfPerformance(state, durationMs, label = "", delayMs = 0, seat = -1) {
    const now = Date.now();
    const wait = Math.max(0, Number(delayMs) || 0);
    const dur = Math.max(300, Number(durationMs) || 1200);
    this.selfPunishPerformer = {
      kind: "self",
      state,
      label,
      seat,
      startedAt: now + wait,
      until: now + wait + dur,
    };
    this.dirty = true;
  }

  lastSeatAnchor(seat) {
    return this.ui && this.ui.anchors && this.ui.anchors.seats[seat]
      ? this.ui.anchors.seats[seat]
      : { x: this.W / 2, y: this.H * 0.3 };
  }

  startRevealSequence(ev) {
    // 牌先抖动 0.4s → 3D 翻转 → 盖大印章
    this.fx.startReveal(ev.cards || [], ev.ok, (ok) => {
      this.audio.say(ok ? "chal_ok" : "chal_fail", { interrupt: true });
      if (this.pendingPunishVoice) {
        this.pendingPunishVoice = false;
        this.audio.say("punish");
      }
      this.audio.play(ok ? "stamp" : "thump");
      Haptic.heavy();
    });
    this.fx.shake(5, 260);
    this.fx.setVignette(0.85);
    // 立刻锁定按钮：悬念期间不可操作
    this.rebuildActions();
    this.dirty = true;
  }

  onIgnite(ev) {
    // 服务端权威点火：所有玩家同屏看到同一根引线开始燃烧，倒计时进度走完才出 pop
    const timing = eventTiming(ev, IGNITE_MS, Date.now());
    this.igniteUntil = Date.now() + timing.left;
    this.fx.startIgnite(ev.s, ev.i, timing.dur, timing.elapsed);
    if (this.view && ev.s === this.view.ys && !this.view.pl[this.view.ys]?.pid) {
      this.startSelfPerformance("ignite", timing.left + 350, "该我点灯！", 0, ev.s);
    }
    if (this.view && ev.s === this.view.ys) {
      // 自己被点：没点过就当自己点的，锁住按钮并启动导火索
      if (!this.fuseState) {
        this.pendingPop = ev.i + 1;
        this.pendingPopAt = Date.now();
        this.fuseState = {
          start: Date.now() - timing.elapsed,
          index: ev.i,
          active: true,
          dur: timing.dur,
          until: this.igniteUntil,
          deadline: this.remainDeadline || 0,
        };
        this.audio.startFuse(timing.left + 400);
        Haptic.light();
        this.rebuildActions();
      }
    } else {
      this.sayPersona(ev.s, "fuse");
    }
    this.dirty = true;
  }

  onPop(ev) {
    // 哑炮 → 白烟「噗嗤」；炸药 → 闪白 + 冲击波 + 震飞 + 爆炸头定格
    this.audio.stopFuse();
    this.fuseState = null;
    this.pendingPop = 0;
    this.igniteUntil = 0;
    if (this.fx.ignite) this.fx.endIgnite();
    // 自己被炸时用桌面中心做锚点，避免盖住尚在显示的引线按钮
    const seat =
      this.view && ev.s === this.view.ys && this.ui.anchors.table
        ? { x: this.ui.anchors.table.x, y: this.ui.anchors.table.y, w: 60, h: 80 }
        : this.lastSeatAnchor(ev.s);
    const popDur = Number.isFinite(Number(ev.dur)) && Number(ev.dur) > 0
      ? Number(ev.dur)
      : ev.boom ? EXPLODE_MS : PUFF_MS;
    const poppedPid = this.view?.pl?.find((p) => p && p.s === ev.s)?.pid;
    if (poppedPid) {
      // 点灯揭晓必须接上角色反应，不能还停在“该我点灯”的受罚循环里。
      // 炸药用 breakdown 做夸张破功，哑炮用 celebrate 松一口大气；表演故意比
      // 粒子/烟幕略长，让玩家先看清是谁炸锅/逃过一劫，再落回座位状态。
      this.selfPunishPerformer = null;
      sprite3d.trigger(
        poppedPid,
        ev.boom ? "breakdown" : "celebrate",
        popDur + 260,
        ev.boom ? "炸出锅啦！" : "哑炮逃过一劫！",
        0,
        ev.s,
        { priority: 8, force: true },
      );
    } else if (this.view && ev.s === this.view.ys) {
      this.startSelfPerformance(
        ev.boom ? "boom" : "safe",
        popDur + 260,
        ev.boom ? "炸出锅啦！" : "哑炮！逃过一劫！",
        0,
        ev.s,
      );
    }
    if (ev.boom) {
      this.audio.play("boom");
      this.audio.say("boom", { interrupt: true });
      Haptic.long();
      // 震屏/闪屏/抽帧式再震：先虚张声势，再炸开
      this.fx.explosion(ev.s, seat, popDur);
      this.fx.debris(seat.x, seat.y - 6, 26);
      this.fx.goldBurst(seat.x, seat.y - 10, 16);
      this.fx.mood(ev.s, "shock", 2600);
      this.sayPersona(ev.s, "boom");
    } else {
      this.audio.play("puff");
      this.audio.say("safe", { interrupt: true });
      this.fx.puff(ev.s, seat, popDur);
      this.fx.mood(ev.s, "laugh", 2000);
      Haptic.light();
      this.sayPersona(ev.s, "safe");
    }
    this.dirty = true;
  }

  /** AI 生肖按人物档案说话：有专属语音时语音+气泡同步，没有则只出文字气泡。 */
  sayPersona(seatIdx, key) {
    if (this.view && seatIdx === this.view.ys) return;
    const p = this.view && this.view.pl ? this.view.pl.find((x) => x.s === seatIdx) : null;
    if (!p || !p.b) return;
    const voiceKey = `p_${p.pid}_${key}`;
    const voiced = this.audio.voiceExists(voiceKey);
    const line = (!voiced && key === "caught" ? storyLine(p.pid, key) : null) || personaLine(p.pid, key, voiced);
    if (!line) return;
    this.fx.bubble(seatIdx, line, 1900);
    if (voiced) this.audio.say(voiceKey);
  }

  // ---------------- 底部 2 个超大按钮 ----------------

  rebuildActions() {
    const v = this.view;
    const acts = [];
    if (!v) {
      this.actions = [];
      return;
    }
    if (this.screen === "game") {
      const claim = v.tc ? CARD_NAMES[v.tc] || "" : "";
      if (this.fx.revealActive() || this.chalPending) {
        // 开牌悬念动画进行中 / 已发出抓包等回包，暂时不放按钮，避免连点重复发送
      } else if (v.ph === "FORCE_CHALLENGE" && v.cs === v.ys) {
        acts.push({
          label: "开牌！",
          sub: "只剩你还有牌，必须开牌验证",
          color: COLOR.red,
          onTap: () => this.actChal(),
        });
      } else if (v.ph === "PLAYER_TURN" && v.cs === v.ys) {
        const sel = this.selected.length;
        const canChal = !!v.lp && v.lp.s !== v.ys;
        acts.push({
          label: sel > 0 ? `出牌（${sel} 张）` : "出牌",
          sub: sel > 0
            ? canChal ? `喊「全是${claim}」，接着吹` : `扣到桌上，喊「全是${claim}」`
            : canChal ? "点手牌选 1–3 张接着吹，或直接抓包" : `先点下面的牌，选 1–3 张，喊「全是${claim}」`,
          color: COLOR.jade,
          enabled: sel >= 1 && sel <= 3,
          onTap: () => this.actPlay(),
        });
        if (canChal) {
          acts.push({
            label: "拍桌抓包！",
            sub: "不信他，翻牌验真假",
            color: COLOR.red,
            onTap: () => this.actChal(),
          });
        } else {
          acts.push({ label: "重选", sub: "清空已选牌", color: COLOR.red, onTap: () => this.actClear() });
        }
      } else if (v.ph === "PUNISH_FIRECRACKER" && v.ps === v.ys) {
        const n = v.pl[v.ys]?.f || 0;
        const busy = this.fx.revealActive();
        const choosingReact = this.social.canReact(Date.now());
        for (let i = 0; i < n; i++) {
          acts.push({
            label: `第 ${i + 1} 根`,
            sub: busy ? "等他开牌…" : `1/${n} 会炸`,
            color: i % 2 === 0 ? COLOR.red : "#c81f1a",
            enabled: !busy && this.pendingPop === 0 && !choosingReact,
            onTap: () => this.actPop(i),
          });
        }
      }
    } else if (this.screen === "settle") {
      acts.push({ label: "生成海报", sub: "《年度鉴定书》保存发朋友圈", color: COLOR.gold, onTap: () => this.actPoster() });
      acts.push({ label: "再来一局", sub: "同样的人马，再战", color: COLOR.jade, enabled: true, onTap: () => this.net.send({ t: "start" }) });
      acts.push({ label: "离开房间", sub: "回大厅", color: COLOR.red, onTap: () => this.net.send({ t: "leave" }) });
    }
    this.actions = acts;
  }

  isHost() {
    return this.view && this.view.me === this.view.ht;
  }

  // ---------------- 动作 ----------------

  actSocial(actionId) {
    if (this.isInteractionLocked(Date.now())) return;
    const v = this.view;
    if (!v || this.screen !== "game" || v.ph === "LOBBY" || v.ph === "GAME_SETTLE") return;
    const me = v.pl && v.pl[v.ys];
    if (!me || me.a === 0) return;
    if (v.ph === "PUNISH_FIRECRACKER" && this.social.canReact(Date.now())) return;
    const r = this.social.tryAct(actionId, Date.now());
    if (!r.ok) {
      if (r.reason === "cooldown") this.showNotice(`动作冷却中… ${Math.ceil(r.remainingMs / 1000)}s`, 900);
      return;
    }
    this.actCooldownAt = Date.now() + 2000;
    this.audio.play("click");
    this.net.send(r.msg);
    this.dirty = true;
  }

  actReact(reactionId) {
    if (this.isInteractionLocked(Date.now())) return;
    if (this.view && !(this.view.ph === "PUNISH_FIRECRACKER" && this.view.ps === this.view.ys)) return;
    const r = this.social.tryReact(reactionId, Date.now());
    if (!r.ok) return;
    this.reactOpenLast = false;
    if (this.view && this.view.ps === this.view.ys && !this.view.pl[this.view.ys]?.pid) {
      const id = r.reaction && r.reaction.id;
      const st = id === "blame" ? "blame" : id === "fool" ? "fool" : "shock";
      const label = id === "blame" ? "甩锅！" : id === "fool" ? "装傻！" : "认栽！";
      this.startSelfPerformance(st, 1200, label, 0, this.view.ys);
    }
    this.rebuildActions();
    this.audio.play("click");
    this.net.send(r.msg);
    this.dirty = true;
  }

  actPlay() {
    if (this.isInteractionLocked(Date.now())) return;
    const v = this.view;
    if (!v || this.selected.length < 1 || this.selected.length > 3) return;
    const canPlay = v.ph === "PLAYER_TURN" && v.cs === v.ys;
    if (!canPlay) return;
    if (this.fx.revealActive()) return;
    this.lastSentSelection = [...this.selected];
    this.audio.play("paper");
    Haptic.light();
    // 甩牌飞向桌心：从最后一张选中牌位置出发，随机旋转
    const cards = this.selected.map((i) => v.hand[i]);
    const a = this.ui.anchors.hand[this.selected[0]];
    const from = a ? { x: a.x, y: a.y, w: a.w, h: a.h } : { x: this.W / 2 - 30, y: this.H - 220, w: 60, h: 82 };
    this.fx.flyCards(cards, from, { x: this.W / 2, y: this.H * 0.44 }, {});
    this.net.send({ t: "play", d: { i: [...this.selected] } });
    this.selected = [];
    this.rebuildActions();
    this.dirty = true;
  }

  actClear() {
    if (this.isInteractionLocked(Date.now())) return;
    this.selected = [];
    this.rebuildActions();
    this.audio.play("click");
    this.dirty = true;
  }

  actChal() {
    if (this.isInteractionLocked(Date.now())) return;
    const v = this.view;
    const canChal = v && (v.ph === "PLAYER_TURN" || v.ph === "FORCE_CHALLENGE") && v.cs === v.ys && !!v.lp;
    if (!canChal) return;
    if (this.chalPending || this.fx.revealActive()) return;
    if (Date.now() - this.lastActionAt < 250) return;
    this.lastActionAt = Date.now();
    this.chalPending = true;
    this.audio.play("thump");
    Haptic.heavy();
    this.fx.shake(7, 260);
    this.selected = [];
    this.rebuildActions();
    this.net.send({ t: "chal" });
  }

  actAbort() {
    if (this.isInteractionLocked(Date.now())) return;
    if (!this.view) return;
    wx.showModal({
      title: "结束对局？",
      content: "回到房间大厅，大家可重新准备开局。",
      confirmText: "结束",
      cancelText: "继续玩",
      success: (r) => {
        if (r.confirm) this.net.send({ t: "abort" });
      },
    });
  }

  actPop(i) {
    if (this.isInteractionLocked(Date.now())) return;
    if (this.pendingPop) return;
    const v = this.view;
    if (!v || v.ph !== "PUNISH_FIRECRACKER" || v.ps !== v.ys) return;
    if (this.fx.revealActive()) return;
    // 三选一收尾窗口优先：开窗期间不能直接点灯跳过认栽/甩锅/装傻。
    if (this.social.canReact(Date.now())) return;
    this.audio.play("click");
    this.pendingPop = i + 1;
    this.pendingPopAt = Date.now();
    // 本地先点亮引线（不等服务端回包，手感零延迟）；权威 ignite 事件随后按实际 1050/1800ms 校准。
    const remainCrackers = v.pl && v.pl[v.ys] ? v.pl[v.ys].f || 0 : 0;
    const predictedDur = remainCrackers === 1 ? LAST_IGNITE_MS : IGNITE_MS;
    this.pendingPopDur = predictedDur;
    const dl = this.remainDeadline ? this.remainDeadline - Date.now() : 8000;
    this.audio.startFuse(Math.max(predictedDur, Math.min(6000, dl - 200)));
    this.fuseState = { start: Date.now(), index: i, active: true, dur: predictedDur, until: Date.now() + predictedDur, deadline: v.dl || 0 };
    this.fx.startIgnite(v.ps, i, predictedDur);
    this.igniteUntil = Date.now() + predictedDur;
    Haptic.light();
    this.net.send({ t: "pop", d: { i } });
    this.highlightFuse = i;
    this.rebuildActions();
    this.dirty = true;
  }

  async actPoster() {
    this.audio.play("click");
    Haptic.light();
    if (!this.view) return;
    try {
      const info = { name: this.name, date: "2027 春节", quip: quipFor(this.view) };
      this.showNotice("正在生成《年度鉴定书》…", 2000);
      const path = await buildPoster(this.view, info);
      await savePoster(path);
      this.showNotice("已保存到相册，快去发朋友圈吧！", 2200);
    } catch (e) {
      const msg = e && e.errMsg ? e.errMsg : "保存失败";
      if (/auth|deny|denied/i.test(msg)) {
        wx.showModal({
          title: "需要相册权限",
          content: "保存海报需要访问相册，请在设置中开启。",
          confirmText: "去设置",
          success: (r) => {
            if (r.confirm) wx.openSetting({});
          },
        });
      } else {
        this.showNotice("生成海报失败，请重试", 1800);
      }
    }
  }

  persistProfile() {
    saveProfile({ name: this.name, tk: this.tk, size: this.size, rulesSeen: this.rulesSeen });
  }

  closeRules() {
    this.rulesOpen = false;
    this.rulesSeen = true;
    this.persistProfile();
    this.audio.play("click");
    this.dirty = true;
  }

  openRules() {
    this.storyOpen = false;
    this.rulesOpen = true;
    this.audio.play("click");
    this.dirty = true;
  }

  openStory() {
    this.rulesOpen = false;
    this.storyOpen = true;
    this.audio.play("click");
    this.dirty = true;
  }

  closeStory() {
    this.storyOpen = false;
    this.audio.play("click");
    this.dirty = true;
  }

  onToggleCard(i) {
    if (this.isInteractionLocked(Date.now())) return;
    const v = this.view;
    if (!v) return;
    const canPick = v.ph === "PLAYER_TURN" && v.cs === v.ys;
    if (!canPick) return;
    const idx = this.selected.indexOf(i);
    if (idx >= 0) {
      this.selected.splice(idx, 1);
    } else {
      if (this.selected.length >= 3) {
        this.showNotice("最多选 3 张牌");
        return;
      }
      this.selected.push(i);
    }
    this.audio.play("paper");
    Haptic.light();
    this.fx.kickCard(i);
    this.rebuildActions();
    this.dirty = true;
  }

  // ---------------- 大厅动作 ----------------

  editText(initial, maxlength, onDone) {
    // wx.showModal 的 editable 输入（基础库 2.17.1+）
    try {
      if (wx.showModal && wx.canIUse && wx.canIUse("showModal.editable")) {
        wx.showModal({
          title: "输入",
          editable: true,
          placeholderText: initial || "",
          content: initial || "",
          success: (res) => {
            if (res.confirm) onDone(String(res.content || "").trim().slice(0, maxlength));
          },
        });
        return;
      }
    } catch {
      /* fallback 下方 */
    }
    // 兼容兜底：键盘原生输入
    wx.showKeyboard({
      defaultValue: initial || "",
      maxLength: maxlength,
      multiple: false,
      confirmHold: false,
      confirmType: "done",
      success: () => {},
      fail: () => {},
    });
    const off = wx.onKeyboardConfirm((res) => {
      if (off) off();
      onDone(String(res.value || "").trim().slice(0, maxlength));
    });
  }

  lobbyActions() {
    return {
      onSize: (n) => {
        this.size = n;
        this.persistProfile();
        this.audio.play("click");
        this.dirty = true;
      },
      onQuick: () => {
        this.audio.play("click");
        this.audio.say("quick");
        this.showNotice(`正在匹配 ${this.size} 人桌…`);
        this.net.send({ t: "quick", d: { s: this.size } });
      },
      onCreate: () => {
        this.audio.play("click");
        this.net.send({ t: "create", d: { s: this.size } });
      },
      onJoin: () => {
        if (this.codeInput.length !== 4) return;
        this.audio.play("click");
        this.net.send({ t: "join", d: { c: this.codeInput.toUpperCase() } });
      },
      onEditName: () => {
        this.editText(this.name, 8, (val) => {
          if (!val) return;
          this.name = val;
          this.persistProfile();
          if (this.net.connected) {
            // 重连式登录刷新昵称
            this.net.send({ t: "login", d: { n: this.name, tk: this.tk } });
          }
          this.dirty = true;
        });
      },
      onEditCode: () => {
        this.editText(this.codeInput, 4, (val) => {
          this.codeInput = val.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);
          this.dirty = true;
        });
      },
    };
  }

  roomActions() {
    const v = this.view;
    const me = v?.pl.find((p) => p.u === v.me);
    return {
      onStart: () => {
        this.audio.play("click");
        this.net.send({ t: "start" });
      },
      onReady: () => {
        this.audio.play("click");
        this.net.send({ t: "ready", d: { r: me && me.r ? 0 : 1 } });
      },
      onShare: () => {
        this.audio.play("click");
        const code = v.cd;
        if (wx.shareAppMessage) {
          try {
            wx.shareAppMessage({
              title: `我在《年关酒馆·十二生肖局》开了一桌，邀请码 ${code}，敢来吹两句吗？`,
              query: `c=${code}`,
            });
            this.showNotice(`已发起分享，邀请码 ${code}`);
            return;
          } catch {
            /* fallthrough */
          }
        }
        wx.setClipboardData({
          data: code,
          success: () => this.showNotice(`邀请码 ${code} 已复制，发给朋友吧`),
        });
      },
      onLeave: () => {
        this.audio.play("click");
        this.net.send({ t: "leave" });
      },
    };
  }

  // ---------------- 渲染循环 ----------------

  draw() {
    const now = Date.now();
    this.director.tick(now);
    const reactExpired = this.social.expireReact(now);
    if (reactExpired && reactExpired.ok && this.net.connected) {
      // 与服务端 1.2s 默认认栽同步兜底；若服务端广播先到，迟到包会被服务端忽略。
      this.suppressReactErrorUntil = now + 600;
      this.net.send(reactExpired.msg);
    }
    if (reactExpired && reactExpired.ok) {
      this.reactOpenLast = false;
      this.rebuildActions();
    }
    // 三选一 1.2 秒窗口自然过去后，重新放出点引线按钮（无服务端广播时也能继续）。
    if (this.view && this.view.ph === "PUNISH_FIRECRACKER" && this.view.ps === this.view.ys) {
      const fuseLocked = this.actions.some((a) => /^第 \d+ 根$/.test(a.label) && a.enabled === false);
      if (fuseLocked && !this.social.canReact(now) && !this.isInteractionLocked(now)) this.rebuildActions();
    }
    // 倒计时动态刷新
    if (this.view && this.remainDeadline) {
      this.remainMs = Math.max(0, this.remainDeadline - now);
    } else if (this.view && this.view.ph === "PUNISH_FIRECRACKER" && this.remainMs != null) {
      this.remainMs = 0;
    }
    const noticeLive = this.notice && this.notice.expires > now;
    if (!noticeLive && this.notice) this.notice = null;
    const storyLeft = Math.max(0, this.storyIntroUntil - now);
    const storyLive = storyLeft > 0 && this.screen === "game";
    const storyData = storyLive
      ? { ...storyIntro(), leftMs: storyLeft, elapsedMs: STORY_OPENING_MS - storyLeft, progress: 1 - storyLeft / STORY_OPENING_MS }
      : null;
    const interactionLocked = this.isInteractionLocked(now);
    const state = {
      // 统一使用绝对时间戳（Date.now()），与 FX 内部时间基准一致
      t: now,
      screen: this.screen,
      view: this.view,
      name: this.name,
      size: this.size,
      codeInput: this.codeInput,
      selected: this.selected,
      actions: this.actions,
      remainMs: this.remainMs,
      notice: this.notice,
      online: this.net.connected,
      connectionMessage: this.socketErrorText || "",
      fx: this.fx,
      fuse: this.fuseState,
      playLog: this.playLog,
      rulesOpen: this.rulesOpen,
      storyOpen: this.storyOpen,
      storyIntro: storyData,
      storyHook: this.view ? storyMoment(this.view, storyOpeningHook(this.view)) : storyOpeningHook(this.view),
      directorLocked: this.director.inputLocked(now),
      interactionLocked,
      actCooldownMs: Math.max(0, this.actCooldownAt - now),
      // 开牌慢动作与引线悬念期间不叠加收尾窗，避免抢掉拍桌/点火的主表演。
      reactOpen: this.screen === "game" && !this.fx.revealActive() && !this.fx.ignite && !this.fuseState && this.social.canReact(now),
      actActions: ACTIONS,
      reactActions: REACTIONS,
      selfPerformance: this.currentSelfPerformance(now),
    };
    if (this.rulesOpen) state.onCloseRules = () => this.closeRules();
    if (this.storyOpen) state.onCloseStory = () => this.closeStory();
    if (this.screen === "lobby") Object.assign(state, { ...this.lobbyActions(), onRules: () => this.openRules(), onStory: () => this.openStory(), onRetry: () => this.retryConnection() });
    else if (this.screen === "room") Object.assign(state, this.roomActions(), { onStory: () => this.openStory() });
    else if (this.screen === "game") {
      Object.assign(state, {
        onToggleCard: (i) => this.onToggleCard(i),
        onAct: (id) => this.actSocial(id),
        onReact: (id) => this.actReact(id),
      });
      if (this.isHost() && this.view && !this.fx.revealActive()) state.onAbort = () => this.actAbort();
    } else if (this.screen === "settle") {
      // 结算按钮在 rebuildActions 中已带回调
    }
    this.ctx.clearRect(0, 0, this.W, this.H);
    this.ui.draw(this.ctx, state);
    // 记录手牌锚点，供下一帧飞牌使用
    const handAnchor = this.ui.anchors.hand;
    const keys = Object.keys(handAnchor);
    if (keys.length > 0) {
      const last = handAnchor[keys[keys.length - 1]];
      if (last) this.lastHandAnchor = { x: last.x + last.w / 2, y: last.y + last.h / 2 };
    }
    this.lastDrawAt = now;
  }

  tick() {
    const now = Date.now();
    let directorChanged = this.director.tick(now);
    if (this.pendingReactPlan && !this.pendingReactPlan.started) {
      this.openReactWindow(now);
      directorChanged = directorChanged || this.reactOpenLast;
    }
    const reactExpired = this.social.expireReact(now);
    if (reactExpired && reactExpired.ok && this.net.connected) {
      this.suppressReactErrorUntil = now + 600;
      this.net.send(reactExpired.msg);
    }
    const lockedNow = this.isInteractionLocked(now);
    if (directorChanged || lockedNow !== this.directorWasLocked) {
      this.directorWasLocked = lockedNow;
      this.rebuildActions();
      this.dirty = true;
    }
    const reactOpenNow = this.screen === "game" && !this.fx.revealActive() && !this.fx.ignite && !this.fuseState && this.social.canReact(now);
    if (reactOpenNow !== this.reactOpenLast) {
      this.reactOpenLast = reactOpenNow;
      if (!reactOpenNow) this.rebuildActions();
      this.dirty = true;
    }
    if (this.actCooldownAt && now >= this.actCooldownAt) {
      this.actCooldownAt = 0;
      this.dirty = true;
    }
    const noticeExpired = this.notice && this.notice.expires <= now;
    const storyIntroLive = this.screen === "game" && now < this.storyIntroUntil;
    if (storyIntroLive !== this.storyIntroWasLive) {
      this.storyIntroWasLive = storyIntroLive;
      this.dirty = true;
    }
    const hasCountdown = this.view && this.remainMs != null && this.remainMs > 0 && this.remainMs < 12000;
    this.fx.prune(now);
    this.fx.consumeStamp();
    // 开牌悬念刚结束 → 重新放出按钮（进入惩罚点引线）
    const revealNow = this.fx.revealActive();
    if (this.revealWasActive && !revealNow) {
      if (this.pendingPunishPerformer) {
        const p = this.pendingPunishPerformer;
        this.pendingPunishPerformer = null;
        sprite3d.trigger(p.pid, "punished", p.durationMs, p.label, 0, p.seat, {
          priority: 4,
        });
      }
      this.rebuildActions();
      this.dirty = true;
    }
    // 点引线回包丢失（如重连后仍在同一受罚阶段）：超时自动解锁，避免按钮永久禁用
    if (this.pendingPop && this.pendingPopAt && now - this.pendingPopAt > Math.max(2600, (this.pendingPopDur || IGNITE_MS) + 1400)) {
      this.pendingPop = 0;
      this.pendingPopAt = 0;
      this.fuseState = null;
      this.igniteUntil = 0;
      if (this.fx.ignite) this.fx.endIgnite();
      this.audio.stopFuse();
      this.rebuildActions();
      this.dirty = true;
    }
    this.revealWasActive = revealNow;
    // 断线/换阶段没等到 reveal 结束：只要已不在开牌 FX 中，就补开挂起的受罚表演。
    if (!revealNow && this.pendingPunishPerformer) {
      const p = this.pendingPunishPerformer;
      this.pendingPunishPerformer = null;
      sprite3d.trigger(p.pid, "punished", p.durationMs, p.label, 0, p.seat, {
        priority: 4,
      });
    }
    const animating =
      revealNow ||
      this.fx.particles.length > 0 ||
      this.fx.floaters.length > 0 ||
      this.fx.fly.length > 0 ||
      (this.fx.explodeFx && now - this.fx.explodeFx.start < (this.fx.explodeFx.dur || EXPLODE_MS)) ||
      (this.fx.puffFx && now - this.fx.puffFx.start < (this.fx.puffFx.dur || PUFF_MS)) ||
      this.fx.shakes.length > 0 ||
      this.fx.vignette > 0.01 ||
      this.fx.vignetteTarget > 0.01 ||
      storyIntroLive ||
      !!this.fuseState ||
      this.fx.bubbles.length > 0 ||
      !!this.fx.ignite ||
      (this.fx.kicks && this.fx.kicks.size > 0) ||
      (this.ui && this.ui.buttons && this.ui.buttons.some((b) => b.pressed));
    // 动画期间锁帧到 ~30fps；静止时按需或 1s 保活
    const frameGap = animating ? 33 : 90;
    const need =
      this.dirty ||
      noticeExpired ||
      animating ||
      (hasCountdown && now - this.lastDrawAt > frameGap) ||
      now - this.lastDrawAt > 120;
    if (need && (this.dirty || now - this.lastDrawAt >= frameGap || noticeExpired)) {
      this.dirty = false;
      try {
        this.draw();
      } catch (e) {
        console.error("[app] draw error", e);
      }
    }
    // 引线燃烧：火花粒子 + 高频轻微屏幕抖动
    if (this.fuseState && this.fuseState.active) {
      const f = this.fuseState;
      const anchor = this.ui.anchors.fuse && this.ui.anchors.fuse[f.index];
      if (anchor && now - (f.lastSpark || 0) > 55) {
        f.lastSpark = now;
        const near = this.fx.igniteProgress(now);
        this.fx.sparks(anchor.x, anchor.y, 2 + Math.floor(near * 4));
        this.fx.shake(1.4 + near * 2.6 + Math.random() * 1.6, 90);
        this.dirty = true;
      }
    }
    // 引线悬念进度归零后清理聚光（pop 事件可能因丢包没到，由 igniteUntil 兜底）
    if (this.igniteUntil && now >= this.igniteUntil && this.fx.ignite && now - this.fx.ignite.start >= this.fx.ignite.dur) {
      this.igniteUntil = 0;
      this.fx.endIgnite();
      this.dirty = true;
    }
    // 倒计时秒数变化时才触发震动（最后 3 秒每秒一拍）
    if (this.remainMs != null) {
      const sec = Math.ceil(this.remainMs / 1000);
      if (sec !== this.lastRemainSec && sec > 0 && sec <= 3 && this.view && (this.view.cs === this.view.ys || this.view.ps === this.view.ys)) {
        Haptic.light();
        this.audio.play("heart");
      }
      this.lastRemainSec = sec;
    }
  }
}

export { CARD_NAMES };
