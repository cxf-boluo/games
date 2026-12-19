// 《年关酒馆·十二生肖局》通信协议与领域常量（客户端/服务端共享契约）
// V1.0 使用精简字段单字母 JSON。

export const CARD_DUMPLING = 1; // 福 ×6
export const CARD_TANGYUAN = 2; // 禄 ×6
export const CARD_NIAN_GAO = 3; // 寿 ×6
export const CARD_HONGBAO = 4; // 喜（万能）×2

export type CardId = 1 | 2 | 3 | 4;
export type TargetCard = 1 | 2 | 3;

export const CARD_NAMES: Record<CardId, string> = {
  1: "福",
  2: "禄",
  3: "寿",
  4: "喜",
};

export const HAND_SIZE = 5;
export const MIN_PLAYERS = 2;
// 首发人物池固定三位原创生肖（另有一位真人房主），因此正式桌型只开放 2–4 人。
// 这样任何合法房间 1 个真人 + 3 位生肖守夜人都能补满，不会产生无头像/无台词的替身。
export const MAX_PLAYERS = 4;
export const DEFAULT_ROOM_SIZE = 4;
export const TABLE_SIZE_HINT = `首发桌型只支持 ${MIN_PLAYERS}–${MAX_PLAYERS} 人`;
export const QUICK_MATCH_WAIT_MS = 1000; // 单人 1 秒匹配 生肖守夜人
export const ROOM_TTL_MS = 10 * 60 * 1000; // 全员离线后房间保留时长

export type Phase =
  | "LOBBY"
  | "PLAYER_TURN"
  | "FORCE_CHALLENGE" // 只剩最后 1 个有牌的人：他必须开牌验证上一手
  | "PUNISH_FIRECRACKER"
  | "RESOLVE" // 开牌/点爆后的展示停顿（2 秒动画）
  | "GAME_SETTLE";

/** 玩家动作：全桌可见的纯演出，不改变牌局结果。 */
export const ACT_IDS = ["slap", "shrug", "fist", "eyeroll", "seeds", "toast", "cough"] as const;
export type ActId = (typeof ACT_IDS)[number];
export const ACT_NAMES: Record<ActId, string> = {
  slap: "拍桌",
  shrug: "摊手",
  fist: "抱拳",
  eyeroll: "翻白眼",
  seeds: "磕瓜子",
  toast: "举杯",
  cough: "假装咳嗽",
};
export const ACT_COUNT = ACT_IDS.length;

/** 被拆穿后的收尾表态：认栽 / 甩锅 / 装傻。 */
export const REACTION_IDS = ["admit", "blame", "fool"] as const;
export type ReactionId = (typeof REACTION_IDS)[number];
export const REACTION_NAMES: Record<ReactionId, string> = {
  admit: "认栽",
  blame: "甩锅",
  fool: "装傻",
};
export const REACTION_COUNT = REACTION_IDS.length;
export type ReactionCode = ReactionId;

export function isActId(value: unknown): value is ActId {
  return typeof value === "string" && (ACT_IDS as readonly string[]).includes(value);
}

export function isReactionId(value: unknown): value is ReactionId {
  return typeof value === "string" && (REACTION_IDS as readonly string[]).includes(value);
}

// ---------- 客户端 → 服务端 ----------

export type C2S =
  | { t: "login"; d: { n?: string; tk?: string } }
  | { t: "quick"; d?: { s?: number } }
  | { t: "create"; d?: { s?: number } }
  | { t: "join"; d: { c: string } }
  | { t: "ready"; d: { r: 0 | 1 } }
  | { t: "start" }
  | { t: "play"; d: { i: number[] } }
  | { t: "chal" }
  | { t: "pop"; d: { i: number } }
  | { t: "act"; d: { a: ActId } }
  | { t: "react"; d: { r: ReactionId } }
  | { t: "abort" }
  | { t: "leave" }
  | { t: "ping" };

// ---------- 服务端 → 客户端 ----------

export interface PlayerView {
  u: string; // uid
  n: string; // 昵称
  pid?: string; // 生肖守夜人人物 id（真人为空）
  s: number; // 座位号 0..sz-1
  a: 0 | 1; // 存活
  b: 0 | 1; // 是否 生肖守夜人
  o: 0 | 1; // 在线
  c: number; // 手牌数
  f: number; // 剩余引线数
  r: 0 | 1; // 准备状态
}

export interface RankRow {
  u: string;
  n: string;
  pl: number; // 名次 1..N
}

export interface RoomView {
  id: string; // 房间 id
  cd: string; // 邀请码
  ph: Phase;
  sz: number; // 当前已入座人数
  cap: number; // 房间容量（桌位上限）
  tc: CardId | 0; // 本轮真心牌
  rn: number; // 小局序号
  cs: number; // 当前行动座位（PLAYER_TURN/FORCE_CHALLENGE，-1 无）
  ps: number; // 受罚座位（-1 无）
  dl: number; // 当前阶段截止时间戳（ms，0 不限时；仅同源调试/兼容）
  dlRemaining?: number; // 相对时间：距离当前阶段截止还剩多少 ms（0 表示当前无倒计时）
  lp: { s: number; c: number } | null; // 上一手出牌（只含座位与张数，不含牌面）
  plog?: Array<{ s: number; c: number }>; // 本小局公开出牌记录（座位 + 张数）
  rv: { s: number; cards: CardId[]; ok: 0 | 1 } | null; // 质疑结果摊牌（s=出牌座位）
  reactAt?: number; // 受罚表态窗口开启时间（服务端绝对 ms，仅调试/兼容）
  reactDur?: number; // 受罚表态窗口总时长（ms，默认 1200）
  reactDelay?: number; // 相对时间：距窗口开启还剩多少 ms；-1 表示当前无窗口
  reactRemaining?: number; // 相对时间：距窗口关闭还剩多少 ms（0 表示当前无窗口）
  ig?: { s: number; i: number; at: number; dur: number } | null; // 正在燃烧中的引线（受罚座位 + 引线序号 + 服务端时间/时长），断线重连可恢复
  ys: number; // 你的座位（-1 表示吃瓜席）
  me: string; // 你的 uid
  hand: CardId[]; // 仅自己的手牌
  pl: PlayerView[];
  sp: { u: string; n: string }[]; // 吃瓜席
  wn?: string; // 获胜者 uid（结算时）
  rk?: RankRow[]; // 完整名次（结算时）
  ht?: string; // 房主 uid
}

export type GameEvent =
  | { k: "join"; u: string; n: string; s: number }
  | { k: "leave"; u: string; n: string }
  | { k: "ready"; u: string; n: string; r: 0 | 1 }
  | { k: "start"; sz: number }
  | { k: "round"; rn: number; tc: TargetCard; seats: number[] }
  | { k: "turn"; s: number }
  | { k: "play"; s: number; n: string; c: number; left: number }
  | { k: "force"; s: number; n: string }
  | { k: "chal"; s: number; n: string; ps: number; ok: 0 | 1; cards: CardId[] }
  | { k: "punish"; s: number; n: string }
  | { k: "ignite"; s: number; n: string; i: number; at: number; dur: number }
  | { k: "pop"; s: number; n: string; i: number; boom: 0 | 1; left: number; at: number; dur: number }
  | { k: "act"; s: number; a: ActId }
  | { k: "react"; s: number; r: ReactionId }
  | { k: "dead"; s: number; n: string; alive: number }
  | { k: "win"; s: number; n: string }
  | { k: "reset"; u: string };

export type S2C =
  | { t: "hello"; d: { tk: string; u: string; n: string } }
  | { t: "room"; d: RoomView }
  | { t: "ev"; eid: number; at: number; d: GameEvent }
  | { t: "err"; d: { c: string; m: string } }
  | { t: "pong" }
  | { t: "left" };

/** 生肖人设：身份、造型、打法、记仇与思考节奏绑定在同一角色上。 */
export interface PersonaDef {
  id: string;
  n: string;
  tag: string;
  truth: number; // 说真话倾向
  aggression: number; // 抓包积极性
  grudge: number; // 抓包质疑记忆权重
  think: number; // AI 思考时长 ms
  react: ReactionId; // 被当场拆穿后的默认表演反应
}

export const PERSONAS: PersonaDef[] = [
  { id: "laodun", n: "老墩", tag: "守夜更夫·耳背慢半拍", truth: 0.7, aggression: 0.85, grudge: 0.1, think: 880, react: "admit" },
  { id: "huniu", n: "虎妞", tag: "酒馆老板娘·爱拍桌护短", truth: 0.58, aggression: 1.25, grudge: 0.08, think: 600, react: "blame" },
  { id: "houqi", n: "猴七", tag: "跑堂杂耍·爱起哄", truth: 0.45, aggression: 1.35, grudge: 0.03, think: 430, react: "fool" },
];

export const AI_NAMES = PERSONAS.map((p) => p.n);

// 简化的事件名，便于日志与测试断言
export function eventLabel(ev: GameEvent): string {
  return ev.k;
}
