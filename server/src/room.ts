// 房间与对局状态机（服务端权威）。
import {
  CARD_HONGBAO,
  PERSONAS,
  isActId,
  isReactionId,
  type CardId,
  type GameEvent,
  type PersonaDef,
  type Phase,
  type PlayerView,
  type ReactionId,
  type RankRow,
  type RoomView,
  type TargetCard,
} from "./protocol.ts";
import {
  aiChooseReact,
  aiChooseChallenge,
  aiChoosePlay,
  aiChoosePop,
  aiReactionDelay,
  challengeSucceeds,
  clampRoomSize,
  dealRound,
  firecrackersFor,
  newFirecrackers,
  takeCards,
  validatePlayIndices,
} from "./rules.ts";

export interface Clock {
  now(): number;
  setTimer(ms: number, fn: () => void): () => void;
}

export const realClock: Clock = {
  now: () => Date.now(),
  setTimer: (ms, fn) => {
    const t = setTimeout(fn, ms);
    return () => clearTimeout(t);
  },
};

export interface Seat {
  uid: string;
  n: string;
  ai: boolean;
  /** 生肖守夜人人物档案 id；真人无 */
  pid?: string;
  online: boolean;
  ready: boolean;
  alive: boolean;
  hand: CardId[];
  firecrackers: number[];
  /** 离线后由服务端代管操作，重连即恢复人工控制 */
  auto: boolean;
}

export interface Spectator {
  uid: string;
  n: string;
}

export interface RoomSink {
  event(room: Room, ev: GameEvent): void;
  snapshot(room: Room): void;
  settled(room: Room, ranks: RankRow[]): void;
}

const noopSink: RoomSink = {
  event: () => {},
  snapshot: () => {},
  settled: () => {},
};

export const TURN_MS = 20_000;
export const CHALLENGE_MS = 10_000;
export const PUNISH_MS = 8_000;
export const RESOLVE_MS = 2_000;
export const IGNITE_MS = 1_050; // 点燃到揭晓的悬念停顿（服务端权威，所有玩家同步看到）
export const LAST_IGNITE_MS = 1_800; // 最后一盏灯/最后一根引线的强化悬念时长
export const POP_BOOM_MS = 1_400; // 揭晓为年兽眼：爆燃演出时长
export const POP_SAFE_MS = 900; // 揭晓为哑灯：烟幕演出时长
/** 开牌慢动作（导演层 chal 节拍）的权威时长；收尾表态必须等它演完再开窗。 */
export const CHAL_FX_MS = 1_620;
export const REACT_WINDOW_MS = 1_200;
export const REACT_OPEN_DELAY_MS = CHAL_FX_MS + 200;
export const REACT_DEFAULT_DELAY_MS = REACT_OPEN_DELAY_MS + REACT_WINDOW_MS;
const AI_THINK_MS = 650;

export interface RoomOptions {
  id: string;
  code: string;
  size: number;
  hostUid: string;
  rng?: () => number;
  clock?: Clock;
  sink?: RoomSink;
  /** 最后一盏灯的点火悬念时长；默认沿用标准 IGNITE_MS，Hub 房间会启用强化版。 */
  lastLightMs?: number;
}

export class Room {
  readonly id: string;
  readonly code: string;
  readonly size: number;
  hostUid: string;
  readonly rng: () => number;
  readonly clock: Clock;
  sink: RoomSink;
  readonly lastLightMs: number;

  phase: Phase = "LOBBY";
  /** 立座玩家（按座位号索引）；座位在开局后不再变动 */
  seats: Seat[] = [];
  spectators: Spectator[] = [];

  targetCard: CardId | 0 = 0;
  roundNo = 0;
  currentSeat = -1;
  punishSeat = -1;
  deadline = 0;
  /** 最近一次出牌的真实牌面（仅服务端可见） */
  lastPlayed: { seat: number; cards: CardId[] } | null = null;
  reveal: { seat: number; cards: CardId[]; ok: 0 | 1 } | null = null;
  winners: string | null = null;
  ranks: RankRow[] | null = null;
  allOfflineAt = 0;
  createdAt: number;
  private startSeat = -1;
  private forcedStartSeat = -1;
  private starterAfterResolve = -1;
  private deathOrder: number[] = [];
  /** 每个座位被当场抓包的次数，用于 生肖守夜人的质疑记忆 */
  private bluffCaught: number[] = [];
  /** 上一小局目标牌，用于避免目标牌连续重复 */
  private lastTarget: 0 | TargetCard = 0;
  private timers: Array<() => void> = [];
  private aiTimer: (() => void) | null = null;
  /** 已点但尚未揭晓的引线（燃烧悬念期间持有，防连点与重复结算） */
  private pendingPop: { seatIdx: number; index: number; at: number; dur: number } | null = null;
  /** 本小局公开出牌记录（座位 + 张数），随视图下发以便断线恢复桌面记录 */
  private roundPlays: Array<{ s: number; c: number }> = [];
  /** 每个座位最近一次互演动作时间（2 秒冷却） */
  private lastActAt: number[] = [];
  /** 被拆穿后的收尾表态：每阶段只生效一次 */
  private reactState: { seat: number; r: ReactionId; at: number } | null = null;
  private reactTimer: (() => void) | null = null;
  /** AI 的性格收尾计时器；在窗口开启后按人物节奏选择认栽/甩锅/装傻 */
  private aiReactTimer: (() => void) | null = null;
  /** 权威表态窗口：开牌演出落定后开启；重连时由 RoomView 恢复。 */
  private reactWindow: { seat: number; at: number; dur: number; deadline: number } | null = null;
  /** Hub 广播事件序号（每个房间单调递增，客户端去重/保序用） */
  private eventSeq = 0;

  constructor(opts: RoomOptions) {
    this.id = opts.id;
    this.code = opts.code;
    // 即便绕过 Hub 直接构造房间，也守住首发 2–4 人协议不变量。
    this.size = clampRoomSize(opts.size);
    this.hostUid = opts.hostUid;
    this.rng = opts.rng ?? Math.random;
    this.clock = opts.clock ?? realClock;
    this.sink = opts.sink ?? noopSink;
    this.lastLightMs = opts.lastLightMs ?? IGNITE_MS;
    this.createdAt = this.clock.now();
  }

  /** 下一条房间广播事件序号。 */
  nextEventId(): number {
    return ++this.eventSeq;
  }

  // ---------------- 座位管理 ----------------

  findSeat(uid: string): number {
    return this.seats.findIndex((s) => s.uid === uid);
  }

  seatOf(uid: string): Seat | undefined {
    const i = this.findSeat(uid);
    return i >= 0 ? this.seats[i] : undefined;
  }

  private makeSeat(uid: string, name: string, opts: { ai?: boolean; online?: boolean; pid?: string } = {}): Seat {
    return {
      uid,
      n: name,
      ai: !!opts.ai,
      pid: opts.pid,
      online: opts.online !== false,
      ready: !!opts.ai || uid === this.hostUid,
      alive: true,
      hand: [],
      firecrackers: [],
      auto: !!opts.ai,
    };
  }

  /** 加入房间：大厅阶段有空位或 AI 座位时入座，否则进入吃瓜席。返回是否入座。 */
  addPlayer(uid: string, name: string, opts: { ai?: boolean; online?: boolean; pid?: string } = {}): boolean {
    if (this.findSeat(uid) >= 0) return true;
    const existing = this.spectators.findIndex((s) => s.uid === uid);
    if (existing >= 0) this.spectators.splice(existing, 1);
    if (this.phase === "LOBBY" && this.seats.length < this.size) {
      const seat = this.makeSeat(uid, name, opts);
      this.seats.push(seat);
      this.markOnlineState();
      this.sink.event(this, { k: "join", u: uid, n: name, s: this.seats.length - 1 });
      this.push();
      return true;
    }
    if (this.phase === "LOBBY") {
      // 满员的空位被 AI 占着（例如单人开局自动补 AI 后又中止回到大厅）：真人顶替一个 AI 座位
      const aiIdx = this.seats.findIndex((s) => s.ai);
      if (aiIdx >= 0) {
        const old = this.seats[aiIdx]!;
        this.sink.event(this, { k: "leave", u: old.uid, n: old.n });
        this.seats[aiIdx] = this.makeSeat(uid, name, opts);
        this.markOnlineState();
        this.sink.event(this, { k: "join", u: uid, n: name, s: aiIdx });
        this.push();
        return true;
      }
    }
    this.spectators.push({ uid, n: name });
    this.push();
    return false;
  }

  /** 吃瓜席里有真人时优先补进大厅空位。 */
  private promoteSpectators(): void {
    if (this.phase !== "LOBBY") return;
    let guard = 0;
    while (this.seats.length < this.size && this.spectators.length > 0 && guard++ < this.size) {
      const sp = this.spectators.shift()!;
      this.addPlayer(sp.uid, sp.n, { ai: false, online: true });
    }
  }

  /** 用 生肖守夜人补足空位直到指定人数（默认补满房间）。 */
  fillWithAi(names: string[], targetSize = this.size): void {
    if (this.phase !== "LOBBY") return;
    // 目标人数永远不能越过房间容量；外部异常参数归一，避免 while 永远补不满。
    const rawTarget = Number.isFinite(targetSize) ? Math.floor(targetSize) : this.size;
    const want = Math.min(this.size, Math.max(this.seats.length, rawTarget));
    // 优先按人物表选人：同一房间不重复人物，保证一桌人各有脸、各有打法。
    const used = new Set(this.seats.map((s) => s.pid).filter(Boolean));
    let idx = 0;
    while (this.seats.length < want) {
      const free = PERSONAS.find((p) => !used.has(p.id) && names.includes(p.n)) ?? PERSONAS.find((p) => !used.has(p.id));
      // 正式房间容量 2–4 人，人物池足够；宁可停补，也绝不塞入无 pid 的“老墩2”式替身。
      if (!free) break;
      const uid = `ai:${this.id}:${idx}:${Math.floor(this.rng() * 1e6)}`;
      const ok = this.addPlayer(uid, free.n, { ai: true, online: true, pid: free.id });
      if (!ok) break;
      used.add(free.id);
      idx++;
    }
  }

  /** 显式离开：大厅中移除座位；对局中转为离线代管（保留重连可能）。 */
  removePlayer(uid: string): void {
    const idx = this.findSeat(uid);
    const sp = this.spectators.findIndex((s) => s.uid === uid);
    if (sp >= 0) this.spectators.splice(sp, 1);
    if (idx < 0) {
      this.push();
      return;
    }
    const seat = this.seats[idx]!;
    if (this.phase === "LOBBY" || this.phase === "GAME_SETTLE") {
      this.seats.splice(idx, 1);
      this.sink.event(this, { k: "leave", u: uid, n: seat.n });
      if (this.phase === "LOBBY") this.promoteSpectators();
      if (this.hostUid === uid) {
        this.hostUid = this.seats.find((s) => !s.ai && s.online)?.uid ?? this.seats.find((s) => !s.ai)?.uid ?? "";
      }
    } else {
      seat.online = false;
      seat.auto = true;
      // 房主中途离开时，把房主转给下一位在线真人，保证“结束对局/再来一局”可用
      if (this.hostUid === uid) {
        const nextHost = this.seats.find((s) => !s.ai && s.online) ?? this.seats.find((s) => !s.ai);
        this.hostUid = nextHost?.uid ?? "";
      }
      this.markOnlineState();
      this.sink.event(this, { k: "leave", u: uid, n: seat.n });
      // 若正轮到该玩家，立即由 AI 接管推进
      this.scheduleAiIfNeeded();
    }
    this.push();
  }

  setReady(uid: string, ready: 0 | 1): void {
    const seat = this.seatOf(uid);
    if (!seat || this.phase !== "LOBBY") return;
    seat.ready = ready === 1;
    this.sink.event(this, { k: "ready", u: uid, n: seat.n, r: seat.ready ? 1 : 0 });
    this.push();
  }

  onOnline(uid: string, online: boolean, name?: string): void {
    const seat = this.seatOf(uid);
    if (seat) {
      seat.online = online;
      if (!seat.ai) seat.auto = !online;
      if (name) seat.n = name;
    }
    const sp = this.spectators.find((s) => s.uid === uid);
    if (sp && name) sp.n = name;
    this.markOnlineState();
    this.push();
    this.scheduleAiIfNeeded();
  }

  private markOnlineState(): void {
    const anyOnline = this.seats.some((s) => !s.ai && s.online);
    if (anyOnline) this.allOfflineAt = 0;
    else if (!this.allOfflineAt) this.allOfflineAt = this.clock.now();
  }

  /** 全员离线超过 TTL 可回收 */
  isExpired(ttlMs: number): boolean {
    return this.phase === "LOBBY" && this.allOfflineAt > 0 && this.clock.now() - this.allOfflineAt >= ttlMs;
  }

  // ---------------- 开局 ----------------

  canStart(uid: string): { ok: boolean; c?: string } {
    if (this.phase !== "LOBBY" && this.phase !== "GAME_SETTLE") return { ok: false, c: "PHASE" };
    // 结算后任何人都能“再来一局”；大厅阶段仅房主可开
    if (this.phase === "LOBBY" && this.hostUid && uid !== this.hostUid) return { ok: false, c: "HOST" };
    if (this.seats.length < 2) return { ok: false, c: "PLAYERS" };
    const humans = this.seats.filter((s) => !s.ai);
    if (humans.length === 0) return { ok: false, c: "PLAYERS" };
    // 房主默认已就绪：其余真人全部准备即可开局
    if (this.phase === "LOBBY" && humans.some((s) => s.uid !== this.hostUid && !s.ready)) return { ok: false, c: "READY" };
    return { ok: true };
  }

  /** 房主结束当前对局：回到房间大厅，可重新准备开局。 */
  abortGame(uid: string): boolean {
    if (uid !== this.hostUid) return false;
    if (this.phase === "LOBBY") return false;
    this.clearTimers();
    this.resetReaction();
    this.lastActAt = [];
    this.phase = "LOBBY";
    this.roundNo = 0;
    this.targetCard = 0;
    this.currentSeat = -1;
    this.punishSeat = -1;
    this.deadline = 0;
    this.lastPlayed = null;
    this.reveal = null;
    this.winners = null;
    this.ranks = null;
    this.deathOrder = [];
    this.startSeat = -1;
    this.forcedStartSeat = -1;
    this.starterAfterResolve = -1;
    this.bluffCaught = [];
    this.roundPlays = [];
    this.lastTarget = 0;
    for (const s of this.seats) {
      s.alive = true;
      s.hand = [];
      s.firecrackers = newFirecrackers(this.rng, firecrackersFor(this.seats.length));
      s.ready = !!s.ai || s.uid === this.hostUid;
    }
    this.sink.event(this, { k: "reset", u: uid });
    this.push();
    return true;
  }

  startGame(uid: string): boolean {
    const chk = this.canStart(uid);
    if (!chk.ok) return false;
    this.clearTimers();
    this.resetReaction();
    this.lastActAt = [];
    this.roundNo = 0;
    this.targetCard = 0;
    this.currentSeat = -1;
    this.punishSeat = -1;
    this.lastPlayed = null;
    this.reveal = null;
    this.winners = null;
    this.ranks = null;
    this.deathOrder = [];
    this.startSeat = -1;
    this.forcedStartSeat = -1;
    this.starterAfterResolve = -1;
    this.bluffCaught = [];
    this.roundPlays = [];
    this.lastTarget = 0;
    for (const s of this.seats) {
      s.alive = true;
      s.hand = [];
      s.firecrackers = newFirecrackers(this.rng, firecrackersFor(this.seats.length));
      s.ready = true;
    }
    this.sink.event(this, { k: "start", sz: this.seats.length });
    this.beginRound();
    return true;
  }

  private aliveSeats(): number[] {
    const out: number[] = [];
    this.seats.forEach((s, i) => {
      if (s.alive) out.push(i);
    });
    return out;
  }

  private nextAliveAfter(seat: number): number {
    const n = this.seats.length;
    for (let k = 1; k <= n; k++) {
      const i = (seat + k) % n;
      const s = this.seats[i];
      if (s && s.alive) return i;
    }
    return -1;
  }

  /** 下一小局起始座位：优先选受罚者之后的下一个存活座位（若受罚者仍存活则就是其后一位） */
  private pickRoundStarter(afterSeat: number, alive: number[]): number {
    const n = this.seats.length;
    for (let k = 1; k <= n; k++) {
      const i = (afterSeat + k) % n;
      if (alive.includes(i)) return i;
    }
    return alive[0] ?? 0;
  }

  private beginRound(): void {
    this.clearTimers();
    this.resetReaction();
    const alive = this.aliveSeats();
    if (alive.length <= 1) {
      this.settleGame();
      return;
    }
    this.roundNo++;
    // 目标牌不连续两小局重复：撞车时重洗，最多试 4 次；随机数固定等极端情形强制轮换目标牌
    let dealt = dealRound(alive.length, this.rng);
    for (let attempt = 0; attempt < 4 && this.lastTarget !== 0 && dealt.target === this.lastTarget; attempt++) {
      dealt = dealRound(alive.length, this.rng);
    }
    if (this.lastTarget !== 0 && dealt.target === this.lastTarget) {
      const next = ((dealt.target % 3) + 1) as TargetCard;
      dealt = {
        target: next,
        hands: dealt.hands.map((h) => {
          const good = h.filter((c) => c === next || c === CARD_HONGBAO);
          const bad = h.filter((c) => c !== next && c !== CARD_HONGBAO);
          return [...good, ...bad];
        }),
      };
    }
    this.lastTarget = dealt.target;
    const { hands, target } = dealt;
    alive.forEach((seatIdx, k) => {
      this.seats[seatIdx]!.hand = hands[k] ?? [];
    });
    // 非存活玩家手牌清空
    for (const s of this.seats) {
      if (!s.alive) s.hand = [];
    }
    this.targetCard = target;
    this.lastPlayed = null;
    this.reveal = null;
    this.punishSeat = -1;
    this.roundPlays = [];
    let starter: number;
    if (this.forcedStartSeat >= 0 && this.seats[this.forcedStartSeat]?.alive) {
      starter = this.forcedStartSeat;
    } else if (this.startSeat < 0) {
      starter = alive[Math.floor(this.rng() * alive.length)] ?? 0;
    } else {
      starter = this.pickRoundStarter(this.startSeat, alive);
    }
    this.forcedStartSeat = -1;
    this.startSeat = starter;
    this.currentSeat = this.startSeat;
    this.phase = "PLAYER_TURN";
    this.deadline = this.clock.now() + TURN_MS;
    this.sink.event(this, { k: "round", rn: this.roundNo, tc: target as TargetCard, seats: alive });
    this.sink.event(this, { k: "turn", s: this.currentSeat });
    this.push();
    this.armDeadline(() => this.onTurnTimeout());
    this.scheduleAiIfNeeded();
  }

  // ---------------- 玩家动作 ----------------

  /** Liar's Bar 单回合：当前玩家直接出牌（1–3 张），或拍桌抓包上一手。 */
  play(uid: string, indices: unknown): boolean {
    if (this.phase !== "PLAYER_TURN") return false;
    const seatIdx = this.findSeat(uid);
    if (seatIdx < 0 || seatIdx !== this.currentSeat) return false;
    const seat = this.seats[seatIdx]!;
    if (!seat.alive) return false;
    const valid = validatePlayIndices(seat.hand.length, indices);
    if (!valid) return false;
    this.applyPlay(seatIdx, valid);
    return true;
  }

  private applyPlay(seatIdx: number, indices: number[]): void {
    this.clearTimers();
    const seat = this.seats[seatIdx]!;
    const { taken, rest } = takeCards(seat.hand, indices);
    seat.hand = rest;
    this.lastPlayed = { seat: seatIdx, cards: taken };
    this.roundPlays.push({ s: seatIdx, c: taken.length });
    if (this.roundPlays.length > 12) this.roundPlays.splice(0, this.roundPlays.length - 12);
    this.reveal = null;
    this.punishSeat = -1;
    this.sink.event(this, {
      k: "play",
      s: seatIdx,
      n: seat.n,
      c: taken.length,
      left: rest.length,
    });

    // Liar's Bar：手牌出光的人本轮跳过；只剩最后 1 个有牌的人时，他必须开牌验证上一手。
    const leftWithCards = this.aliveSeats().filter((s) => this.seats[s]!.hand.length > 0);
    const forced = leftWithCards.length === 1 && leftWithCards[0] !== seatIdx ? leftWithCards[0]! : -1;
    if (forced >= 0) {
      this.currentSeat = forced;
      this.phase = "FORCE_CHALLENGE";
      this.deadline = this.clock.now() + CHALLENGE_MS;
      this.sink.event(this, { k: "force", s: forced, n: this.seats[forced]?.n ?? "" });
      this.push();
      this.armDeadline(() => this.forceChallenge());
      this.scheduleAiIfNeeded();
      return;
    }
    // 跳过手牌出光的人，把回合交给下一个仍有手牌的玩家。
    const next = this.nextWithCardsAfter(seatIdx);
    this.currentSeat = next;
    this.phase = "PLAYER_TURN";
    this.deadline = this.clock.now() + TURN_MS;
    this.sink.event(this, { k: "turn", s: next });
    this.push();
    this.armDeadline(() => this.onTurnTimeout());
    this.scheduleAiIfNeeded();
  }

  /** 跳过出光/出局的人，找下一个仍持有手牌的存活座位。 */
  private nextWithCardsAfter(seat: number): number {
    const n = this.seats.length;
    for (let k = 1; k <= n; k++) {
      const i = (seat + k) % n;
      const s = this.seats[i];
      if (s && s.alive && s.hand.length > 0) return i;
    }
    return seat;
  }

  /** 超时自动出牌选牌：优先丢一张真心牌/万能牌，手牌全是假牌时才随机，避免把好牌白白打丢。 */
  private pickTimeoutCard(seat: Seat): number {
    const good = seat.hand.findIndex((c) => c === this.targetCard || c === CARD_HONGBAO);
    if (good >= 0) return good;
    return Math.floor(this.rng() * seat.hand.length);
  }

  /** 超时：未出牌自动打 1 张。 */
  private onTurnTimeout(): void {
    if (this.phase !== "PLAYER_TURN") return;
    const seat = this.seats[this.currentSeat];
    if (!seat || seat.hand.length === 0) return;
    this.applyPlay(this.currentSeat, [this.pickTimeoutCard(seat)]);
  }

  /** Liar's Bar：当前玩家可在自己的回合拍桌抓包上一手（FORCE_CHALLENGE 时只能开牌）。 */
  chal(uid: string): boolean {
    if (this.phase !== "PLAYER_TURN" && this.phase !== "FORCE_CHALLENGE") return false;
    const seatIdx = this.findSeat(uid);
    if (seatIdx < 0 || seatIdx !== this.currentSeat) return false;
    // 不能抓包自己上一手
    if (!this.lastPlayed || this.lastPlayed.seat === seatIdx) return false;
    this.applyChallenge();
    return true;
  }

  private forceChallenge(): void {
    if (this.phase !== "FORCE_CHALLENGE") return;
    this.applyChallenge();
  }

  private applyChallenge(): void {
    this.clearTimers();
    const lp = this.lastPlayed;
    if (!lp) return;
    const challenger = this.currentSeat;
    const cards = lp.cards;
    const ok = challengeSucceeds(cards, this.targetCard as TargetCard);
    const punished = ok ? lp.seat : challenger;
    if (ok) this.bluffCaught[lp.seat] = (this.bluffCaught[lp.seat] ?? 0) + 1;
    // Liar's Bar：哑炮全部点完后再受罚，剩下的一根必是炸药（不重新装弹）。
    const punishedSeat = this.seats[punished];
    if (punishedSeat && punishedSeat.firecrackers.length === 0) {
      punishedSeat.firecrackers = [1];
    }
    // 下一小局先手：吹牛被抓的人（若抓包失败则下一位存活玩家）
    this.starterAfterResolve = ok ? lp.seat : this.nextAliveAfter(challenger);
    this.reveal = { seat: lp.seat, cards, ok: ok ? 1 : 0 };
    this.punishSeat = punished;
    this.currentSeat = -1;
    this.sink.event(this, {
      k: "chal",
      s: challenger,
      n: this.seats[challenger]?.n ?? "",
      ps: punished,
      ok: ok ? 1 : 0,
      cards,
    });
    this.phase = "PUNISH_FIRECRACKER";
    this.deadline = this.clock.now() + PUNISH_MS;
    this.sink.event(this, { k: "punish", s: punished, n: this.seats[punished]?.n ?? "" });
    this.armDefaultReact(punished);
    this.push();
    this.armDeadline(() => this.onPunishTimeout());
    this.scheduleAiIfNeeded();
  }

  private onPunishTimeout(): void {
    if (this.phase !== "PUNISH_FIRECRACKER" || this.pendingPop) return;
    const seat = this.seats[this.punishSeat];
    const n = seat ? seat.firecrackers.length : 0;
    // 超时随机点一根，避免固定点第一根被记住；同样走点火悬念再揭晓
    this.armIgnite(this.punishSeat, n > 0 ? aiChoosePop(n, this.rng) : 0);
  }

  pop(uid: string, index: unknown): boolean {
    if (this.phase !== "PUNISH_FIRECRACKER" || this.pendingPop) return false;
    const seatIdx = this.findSeat(uid);
    if (seatIdx < 0 || seatIdx !== this.punishSeat) return false;
    const seat = this.seats[seatIdx]!;
    const i = typeof index === "number" && Number.isInteger(index) ? index : 0;
    if (i < 0 || i >= seat.firecrackers.length) return false;
    this.armIgnite(seatIdx, i);
    return true;
  }

  /**
   * 全桌可见的互演动作：纯演出不改变规则。仅存活/在座玩家有效，同一座位 2 秒冷却。
   */
  act(uid: string, a: unknown): boolean {
    if (this.phase === "LOBBY" || this.phase === "GAME_SETTLE") return false;
    const seatIdx = this.findSeat(uid);
    if (seatIdx < 0) return false;
    const seat = this.seats[seatIdx]!;
    if (!seat.alive) return false;
    if (!isActId(a)) return false;
    const now = this.clock.now();
    const last = this.lastActAt[seatIdx];
    if (last !== undefined && now - last < 2_000) return false;
    this.lastActAt[seatIdx] = now;
    this.sink.event(this, { k: "act", s: seatIdx, a });
    return true;
  }

  /**
   * 被拆穿后的收尾表态：仅当前受罚者、惩罚阶段、每阶段一次有效。
   */
  react(uid: string, r: unknown): boolean {
    if (this.phase !== "PUNISH_FIRECRACKER") return false;
    const seatIdx = this.findSeat(uid);
    if (seatIdx < 0 || seatIdx !== this.punishSeat) return false;
    if (this.reactState) return false;
    if (!isReactionId(r)) return false;
    const win = this.reactWindow;
    if (!win || seatIdx !== win.seat) return false;
    const now = this.clock.now();
    if (now < win.at || now >= win.deadline) return false;
    this.commitReact(seatIdx, r);
    return true;
  }

  /** 开牌演出结束后开 1.2 秒窗口；仍无表态则自动广播默认「认栽」。 */
  private armDefaultReact(seatIdx: number): void {
    this.resetReaction();
    const now = this.clock.now();
    const at = now + REACT_OPEN_DELAY_MS;
    this.reactWindow = { seat: seatIdx, at, dur: REACT_WINDOW_MS, deadline: at + REACT_WINDOW_MS };
    const seat = this.seats[seatIdx];
    if (seat && seat.ai) {
      // 生肖人物不是三秒后统一认栽：老墩慢半拍，虎妞先瞪再甩锅，猴七嘴快装傻。
      const delay = Math.max(0, REACT_OPEN_DELAY_MS + aiReactionDelay(seat.pid));
      this.aiReactTimer = this.clock.setTimer(delay, () => {
        this.aiReactTimer = null;
        if (this.reactState || this.punishSeat !== seatIdx || this.phase !== "PUNISH_FIRECRACKER") return;
        const current = this.reactWindow;
        if (!current || current.seat !== seatIdx || this.clock.now() >= current.deadline) return;
        this.commitReact(seatIdx, aiChooseReact(seat.pid, this.rng));
      });
      // 兜底：任何异常都不让 AI 的收尾窗口悬空；窗口截止时仍由默认认栽落地。
      this.reactTimer = this.clock.setTimer(REACT_DEFAULT_DELAY_MS, () => {
        this.reactTimer = null;
        if (this.reactState || this.punishSeat !== seatIdx || this.phase !== "PUNISH_FIRECRACKER") return;
        this.commitReact(seatIdx, "admit");
      });
    } else {
      this.reactTimer = this.clock.setTimer(REACT_DEFAULT_DELAY_MS, () => {
        this.reactTimer = null;
        if (this.reactState || this.punishSeat !== seatIdx || this.phase !== "PUNISH_FIRECRACKER") return;
        this.commitReact(seatIdx, "admit");
      });
    }
  }

  private commitReact(seatIdx: number, r: ReactionId): void {
    this.clearReactTimer();
    this.reactState = { seat: seatIdx, r, at: this.clock.now() };
    // 一旦手动表态（或超时默认认栽），窗口立即关闭；后续 RoomView 不能再把旧窗口发给客户端。
    this.reactWindow = null;
    this.sink.event(this, { k: "react", s: seatIdx, r });
  }

  private clearReactTimer(): void {
    if (this.reactTimer) {
      this.reactTimer();
      this.reactTimer = null;
    }
    if (this.aiReactTimer) {
      this.aiReactTimer();
      this.aiReactTimer = null;
    }
  }

  private resetReaction(): void {
    this.clearReactTimer();
    this.reactState = null;
    this.reactWindow = null;
  }

  /** 点火悬念：先广播“正在烧”，停顿 IGNITE_MS 再揭晓 pop，让全场跟着屏息。 */
  private armIgnite(seatIdx: number, index: number): void {
    this.clearTimers();
    const seat = this.seats[seatIdx];
    // 只剩最后一盏灯时强化悬念到 1.8 秒；其余保持原有 1050ms。
    const dur = seat && seat.firecrackers.length === 1 ? this.lastLightMs : IGNITE_MS;
    const at = this.clock.now();
    this.pendingPop = { seatIdx, index, at, dur };
    this.deadline = at + dur;
    this.sink.event(this, { k: "ignite", s: seatIdx, n: seat?.n ?? "", i: index, at, dur });
    this.push();
    this.armDeadline(() => {
      const pending = this.pendingPop;
      this.pendingPop = null;
      if (pending) this.popFirecracker(pending.seatIdx, pending.index);
    });
  }

  private popFirecracker(seatIdx: number, index: number): void {
    this.clearTimers();
    const seat = this.seats[seatIdx]!;
    if (seat.firecrackers.length === 0) seat.firecrackers = [1];
    const i = Math.max(0, Math.min(index, seat.firecrackers.length - 1));
    const val = seat.firecrackers.splice(i, 1)[0] ?? 0;
    const boom = val === 1;
    const at = this.clock.now();
    const dur = boom ? POP_BOOM_MS : POP_SAFE_MS;
    this.sink.event(this, {
      k: "pop",
      s: seatIdx,
      n: seat.n,
      i,
      boom: boom ? 1 : 0,
      left: seat.firecrackers.length,
      at,
      dur,
    });

    if (!boom) {
      // 哑炮：存活，进入 2 秒火花展示后开下一局
      this.phase = "RESOLVE";
      this.deadline = this.clock.now() + RESOLVE_MS;
      this.push();
      this.armDeadline(() => this.afterResolve(false));
      return;
    }

    seat.alive = false;
    seat.hand = [];
    this.deathOrder.push(seatIdx);
    const alive = this.aliveSeats();
    this.sink.event(this, { k: "dead", s: seatIdx, n: seat.n, alive: alive.length });
    this.phase = "RESOLVE";
    this.deadline = this.clock.now() + RESOLVE_MS;
    this.push();
    this.armDeadline(() => this.afterResolve(true));
  }

  private afterResolve(_boom: boolean): void {
    if (this.phase !== "RESOLVE") return;
    if (this.aliveSeats().length <= 1) {
      this.settleGame();
      return;
    }
    // Liar's Bar：吹牛被抓的人下一小局先手；抓包失败则顺延到挑战者的下一位
    const starter = this.starterAfterResolve;
    this.starterAfterResolve = -1;
    if (starter >= 0 && this.seats[starter]?.alive) this.forcedStartSeat = starter;
    else this.startSeat = this.punishSeat >= 0 ? this.punishSeat : this.startSeat;
    this.beginRound();
  }

  private settleGame(): void {
    this.clearTimers();
    this.resetReaction();
    const alive = this.aliveSeats();
    const winner = alive.length === 1 ? this.seats[alive[0]!] : undefined;
    const rankRows: RankRow[] = [];
    if (winner) rankRows.push({ u: winner.uid, n: winner.n, pl: 1 });
    const losers = [...this.deathOrder].reverse();
    losers.forEach((seatIdx, k) => {
      const s = this.seats[seatIdx];
      if (s) rankRows.push({ u: s.uid, n: s.n, pl: k + 2 });
    });
    this.ranks = rankRows;
    this.winners = winner?.uid ?? null;
    this.phase = "GAME_SETTLE";
    this.deadline = 0;
    this.currentSeat = -1;
    this.punishSeat = -1;
    if (winner) this.sink.event(this, { k: "win", s: alive[0]!, n: winner.n });
    this.push();
    this.sink.settled(this, rankRows);
  }

  // ---------------- 定时器与 AI ----------------

  private armDeadline(fn: () => void): void {
    const ms = Math.max(0, this.deadline - this.clock.now());
    const cancel = this.clock.setTimer(ms, () => {
      this.timers = this.timers.filter((c) => c !== cancel);
      fn();
    });
    this.timers.push(cancel);
  }

  private clearTimers(): void {
    for (const c of this.timers.splice(0)) c();
    if (this.aiTimer) {
      this.aiTimer();
      this.aiTimer = null;
    }
    this.pendingPop = null;
  }

  private scheduleAiIfNeeded(): void {
    if (this.aiTimer) {
      this.aiTimer();
      this.aiTimer = null;
    }
    // 点火悬念期间已锁定结果，不再让 AI 或掉线代管重复触发
    if (this.pendingPop) return;
    let seatIdx = -1;
    if (this.phase === "PLAYER_TURN" || this.phase === "FORCE_CHALLENGE") seatIdx = this.currentSeat;
    else if (this.phase === "PUNISH_FIRECRACKER") seatIdx = this.punishSeat;
    if (seatIdx < 0) return;
    const seat = this.seats[seatIdx];
    if (!seat || !seat.auto) return;
    // 思考时长按人物浮动：猴七抢着出，老墩慢半拍，节奏本身也是人设。
    const delay = seat.ai ? this.aiStyle(seatIdx).think : AI_THINK_MS;
    const armAt = this.deadline > 0 ? Math.min(delay, Math.max(0, this.deadline - this.clock.now() - 50)) : delay;
    this.aiTimer = this.clock.setTimer(armAt, () => {
      this.aiTimer = null;
      this.aiAct(seatIdx);
    });
  }

  /** 取座位绑定的生肖人物档案；未知/真人座位按首位人物兜底。 */
  private personaOfSeat(seat: Seat): PersonaDef {
    return PERSONAS.find((p) => p.id === seat.pid) ?? PERSONAS[0]!;
  }

  /** AI 性格来自绑定的人物档案（不再按座位轮转）。 */
  private aiStyle(seatIdx: number): { truth: number; aggression: number; grudge: number; think: number } {
    const seat = this.seats[seatIdx];
    const p = seat ? this.personaOfSeat(seat) : PERSONAS[0]!;
    return { truth: p.truth, aggression: p.aggression, grudge: p.grudge, think: p.think };
  }

  private aiAct(seatIdx: number): void {
    const seat = this.seats[seatIdx];
    if (!seat || !seat.auto) return;
    const style = this.aiStyle(seatIdx);
    if (this.phase === "FORCE_CHALLENGE" && seatIdx === this.currentSeat) {
      this.applyChallenge();
    } else if (this.phase === "PLAYER_TURN" && seatIdx === this.currentSeat) {
      // 有上一手可抓包时，先决定是否拍桌；不抓包就自己出牌接着吹。
      if (this.lastPlayed) {
        const count = this.lastPlayed.cards.length;
        const suspect = this.lastPlayed.seat;
        // 记仇按人物权重：虎妞/老墩会记住被同一个人抓包，猴七转头就忘。
        const suspicion = Math.min(0.3, (this.bluffCaught[suspect] ?? 0) * style.grudge);
        const wantChal = aiChooseChallenge(count, this.targetCard as TargetCard, seat.hand, this.rng, style.aggression, suspicion, this.aliveSeats().length);
        if (wantChal) {
          this.applyChallenge();
          return;
        }
      }
      const choice = aiChoosePlay(seat.hand, this.targetCard as TargetCard, this.rng, style.truth);
      this.applyPlay(seatIdx, choice.indices);
    } else if (this.phase === "PUNISH_FIRECRACKER" && seatIdx === this.punishSeat) {
      const i = aiChoosePop(Math.max(1, seat.firecrackers.length), this.rng);
      this.armIgnite(seatIdx, i);
    }
  }

  /** 测试辅助：推进AI（测试中通过手动时钟驱动） */

  // ---------------- 视图与快照 ----------------

  private playerViews(): PlayerView[] {
    return this.seats.map((s, i) => ({
      u: s.uid,
      n: s.n,
      pid: s.pid,
      s: i,
      a: s.alive ? 1 : 0,
      b: s.ai ? 1 : 0,
      o: s.online ? 1 : 0,
      c: s.hand.length,
      f: s.firecrackers.length,
      r: s.ready ? 1 : 0,
    }));
  }

  viewFor(uid: string): RoomView {
    const seatIdx = this.findSeat(uid);
    const seat = seatIdx >= 0 ? this.seats[seatIdx] : undefined;
    const now = this.clock.now();
    const view: RoomView = {
      id: this.id,
      cd: this.code,
      ph: this.phase,
      sz: this.seats.length,
      cap: this.size,
      tc: this.phase === "LOBBY" || this.phase === "GAME_SETTLE" ? 0 : this.targetCard,
      rn: this.roundNo,
      cs: this.phase === "PLAYER_TURN" || this.phase === "FORCE_CHALLENGE" ? this.currentSeat : -1,
      ps: this.punishSeat,
      dl: this.deadline,
      dlRemaining: this.deadline > 0 ? Math.max(0, this.deadline - now) : -1,
      lp: this.lastPlayed ? { s: this.lastPlayed.seat, c: this.lastPlayed.cards.length } : null,
      plog: this.phase === "LOBBY" || this.phase === "GAME_SETTLE" ? [] : this.roundPlays.slice(-8),
      rv: this.reveal ? { s: this.reveal.seat, cards: this.reveal.cards, ok: this.reveal.ok } : null,
      reactAt: this.reactWindow ? this.reactWindow.at : 0,
      reactDur: this.reactWindow ? this.reactWindow.dur : 0,
      reactDelay: this.reactWindow ? Math.max(0, this.reactWindow.at - now) : -1,
      reactRemaining: this.reactWindow ? Math.max(0, this.reactWindow.deadline - now) : 0,
      ig: this.pendingPop
        ? { s: this.pendingPop.seatIdx, i: this.pendingPop.index, at: this.pendingPop.at, dur: this.pendingPop.dur }
        : null,
      ys: seatIdx,
      me: uid,
      hand: seat ? [...seat.hand] : [],
      pl: this.playerViews(),
      sp: this.spectators.map((s) => ({ u: s.uid, n: s.n })),
      ht: this.hostUid,
    };
    if (this.phase === "GAME_SETTLE") {
      if (this.winners) view.wn = this.winners;
      if (this.ranks) view.rk = this.ranks;
    }
    return view;
  }

  snapshot(): Record<string, unknown> {
    return {
      id: this.id,
      cd: this.code,
      sz: this.size,
      ht: this.hostUid,
      ph: this.phase,
      tc: this.targetCard,
      rn: this.roundNo,
      cs: this.currentSeat,
      ps: this.punishSeat,
      dl: this.deadline,
      last: this.lastPlayed,
      plays: this.roundPlays,
      rev: this.reveal,
      react: this.reactState,
      seats: this.seats.map((s) => ({ ...s })),
      sp: this.spectators,
      wn: this.winners,
      rk: this.ranks,
      death: this.deathOrder,
      startSeat: this.startSeat,
      createdAt: this.createdAt,
    };
  }

  push(): void {
    this.sink.snapshot(this);
  }

  dispose(): void {
    this.clearTimers();
    this.resetReaction();
  }
}
