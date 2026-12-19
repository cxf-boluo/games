// 纯函数规则引擎：发牌、判定、弹巢、AI 决策。全部可注入 rng，便于测试与回放。
import {
  CARD_DUMPLING,
  CARD_NIAN_GAO,
  CARD_TANGYUAN,
  CARD_HONGBAO,
  HAND_SIZE,
  MAX_PLAYERS,
  MIN_PLAYERS,
  type ReactionId,
  type CardId,
  type TargetCard,
} from "./protocol.ts";

export type Rng = () => number;

export function shuffle<T>(arr: T[], rng: Rng = Math.random): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = tmp;
  }
  return arr;
}

export function clampRoomSize(s: unknown): number {
  const n = typeof s === "number" && Number.isFinite(s) ? Math.floor(s) : 4;
  return Math.min(MAX_PLAYERS, Math.max(MIN_PLAYERS, n));
}

/**
 * 牌库：首发 2–4 人桌统一使用标准 20 张（6/6/6/2），每人发 5 张、剩余置底不可见，
 * 避免 2–3 人局把整副牌发完导致手牌可完全推算、吹牛退化。
 * 规则计算保留 nPlayers 参数，供规则单测与后续桌型扩展使用；正式协议由 clampRoomSize 限定 2–4。
 */
export function buildDeck(nPlayers: number): CardId[] {
  const total = Math.max(20, nPlayers * HAND_SIZE);
  const weights = [3, 3, 3, 1];
  const quotas = weights.map((w) => (total * w) / 10);
  const counts = quotas.map((q) => Math.floor(q));
  let rem = total - counts.reduce((a, b) => a + b, 0);
  const order = [0, 1, 2, 3].sort((a, b) => {
    const ra = (quotas[a] ?? 0) - (counts[a] ?? 0);
    const rb = (quotas[b] ?? 0) - (counts[b] ?? 0);
    return rb - ra || a - b;
  });
  for (let k = 0; rem > 0; k++, rem--) {
    const idx = order[k % 4]!;
    counts[idx] = (counts[idx] ?? 0) + 1;
  }
  const types: CardId[] = [CARD_DUMPLING, CARD_TANGYUAN, CARD_NIAN_GAO, CARD_HONGBAO];
  const deck: CardId[] = [];
  types.forEach((card, i) => {
    for (let c = 0; c < (counts[i] ?? 0); c++) deck.push(card);
  });
  return deck;
}

export function drawTarget(rng: Rng = Math.random): TargetCard {
  const t = Math.floor(rng() * 3) + 1;
  return (t === 1 ? 1 : t === 2 ? 2 : 3) as TargetCard;
}

export interface DealResult {
  hands: CardId[][];
  target: TargetCard;
}

/** 洗牌并发牌：每人 5 张；手牌按「真心牌/万能牌在前」稳定排序，便于辨认。 */
export function dealRound(nPlayers: number, rng: Rng = Math.random): DealResult {
  const deck = shuffle(buildDeck(nPlayers), rng);
  const hands: CardId[][] = [];
  for (let p = 0; p < nPlayers; p++) {
    hands.push(deck.slice(p * HAND_SIZE, (p + 1) * HAND_SIZE));
  }
  const target = drawTarget(rng);
  for (const hand of hands) {
    const good = hand.filter((c) => c === target || c === CARD_HONGBAO);
    const bad = hand.filter((c) => c !== target && c !== CARD_HONGBAO);
    hand.length = 0;
    hand.push(...good, ...bad);
  }
  return { hands, target };
}

/** 判定公式：所有牌均为真心牌或万能赖子 → 质疑失败；否则抓包成功。 */
export function challengeSucceeds(cards: readonly CardId[], targetCard: TargetCard): boolean {
  return cards.some((c) => c !== targetCard && c !== CARD_HONGBAO);
}

/**
 * Liar's Bar 标准左轮：每人 6 根引线，其中 1 根炸药、5 根哑炮，随机打乱。
 * （保留参数签名，方便调用处按人数传入。）
 */
export function firecrackersFor(_nPlayers: number): number {
  return 6;
}

/** 每个玩家进房时初始化弹巢：[0…0,1]（count-1 根哑炮 + 1 根炸药），随机打乱顺序。 */
export function newFirecrackers(rng: Rng = Math.random, count = 6): number[] {
  const n = Math.max(1, Math.floor(count));
  if (n === 1) return [1];
  const arr = Array.from({ length: n }, (_, i) => (i === n - 1 ? 1 : 0));
  return shuffle(arr, rng);
}

/** 校验一次出牌选择的索引，返回合法索引（不改变顺序）或 null。 */
export function validatePlayIndices(handSize: number, indices: unknown): number[] | null {
  if (!Array.isArray(indices)) return null;
  if (indices.length < 1 || indices.length > 3) return null;
  if (indices.length > handSize) return null;
  const seen = new Set<number>();
  const out: number[] = [];
  for (const raw of indices) {
    if (typeof raw !== "number" || !Number.isInteger(raw)) return null;
    if (raw < 0 || raw >= handSize) return null;
    if (seen.has(raw)) return null;
    seen.add(raw);
    out.push(raw);
  }
  return out;
}

/** 按索引取出并移除手牌（返回选出的牌面与剩余手牌）。 */
export function takeCards(
  hand: CardId[],
  indices: number[],
): { taken: CardId[]; rest: CardId[] } {
  const sorted = [...indices].sort((a, b) => b - a);
  const rest = [...hand];
  const taken: CardId[] = [];
  for (const idx of sorted) {
    const card = rest.splice(idx, 1)[0];
    if (card !== undefined) taken.push(card);
  }
  taken.reverse();
  return { taken, rest };
}

// ---------- 生肖守夜人决策 ----------

export interface AiPlayChoice {
  indices: number[];
  truthful: boolean;
}

/** AI 出牌：优先出真心牌/赖子；吹牛时优先丢假牌，且绝不在吹牛时空手（空手必被强制开牌）。 */
export function aiChoosePlay(
  hand: readonly CardId[],
  targetCard: TargetCard,
  rng: Rng = Math.random,
  truthRate = 0.65,
): AiPlayChoice {
  if (hand.length === 0) return { indices: [], truthful: false };
  const good: number[] = [];
  const bad: number[] = [];
  hand.forEach((c, i) => {
    if (c === targetCard || c === CARD_HONGBAO) good.push(i);
    else bad.push(i);
  });
  const maxN = Math.min(3, hand.length);
  // 手牌全是真心牌/赖子且 ≤3 张：直接清空逼下家开牌（必赢），不靠随机
  if (good.length === hand.length && hand.length <= 3) {
    return { indices: good.slice(0, hand.length), truthful: true };
  }
  const tellTruth = good.length > 0 && rng() < truthRate;
  if (tellTruth) {
    const n = Math.min(good.length, 1 + Math.floor(rng() * maxN));
    return { indices: good.slice(0, n), truthful: true };
  }
  // 吹牛时留至少 1 张手牌：整手出光会触发强制开牌，假牌必被抓
  const cap = hand.length > 1 ? Math.min(3, hand.length - 1) : 1;
  // 手中全是假牌：一次只丢 1 张，降低整手造假的暴露面
  const n = bad.length === hand.length ? 1 : 1 + Math.floor(rng() * cap);
  const badPool = shuffle([...bad], rng);
  const goodPool = shuffle([...good], rng);
  const pool = [...badPool, ...goodPool].slice(0, n).sort((a, b) => a - b);
  return { indices: pool, truthful: bad.length === 0 };
}

const AI_REACTION_WEIGHTS: Record<string, Record<ReactionId, number>> = {
  // 人物被拆穿后不只会“认栽”，分别按各自性格选择一个收尾反应。
  laodun: { admit: 0.68, blame: 0.18, fool: 0.14 },
  huniu: { admit: 0.42, blame: 0.46, fool: 0.12 },
  houqi: { admit: 0.16, blame: 0.32, fool: 0.52 },
};

export function aiChooseReact(personaId: string | undefined, rng: Rng = Math.random): ReactionId {
  const weights = (personaId && AI_REACTION_WEIGHTS[personaId]) || AI_REACTION_WEIGHTS.laodun!;
  const order: ReactionId[] = ["admit", "blame", "fool"];
  // 按“固定性格主导 + 少量随机变化”混样：同一生肖每一把的味道可辨，
  // 不会因为 rng 恰好落到别的区间就突然集体认栽。
  const thematic: ReactionId =
    personaId === "huniu" ? "blame" : personaId === "houqi" ? "fool" : "admit";
  if (rng() < 0.62) return thematic;
  const roll = Math.max(0, Math.min(0.999999, rng()));
  let acc = 0;
  for (const r of order) {
    acc += weights[r];
    if (roll < acc) return r;
  }
  return "admit";
}

const AI_REACTION_DELAY: Record<string, number> = {
  laodun: 620, // 耳背慢半拍，停顿后才反应过来
  huniu: 340, // 老板娘先瞪一眼，再把锅推出去
  houqi: 220, // 嘴快、眼神活，先抢先装傻
};

/** AI 收尾反应在表态窗口开启后的延迟（毫秒），让三选一停在“人能读到”的拍点上。 */
export function aiReactionDelay(personaId: string | undefined): number {
  return (personaId && AI_REACTION_DELAY[personaId]) || AI_REACTION_DELAY.laodun!;
}

/**
 * AI 抓包概率：按已知牌库构成 / 自己手牌 / 对方出牌张数做超几何推断，再叠加性格与历史怀疑度。
 * 仅使用公开信息（牌库比例）+ 自己手牌，不偷看对手牌。
 */
export function aiChallengeChance(
  playedCount: number,
  targetCard: TargetCard,
  hand: readonly CardId[],
  aggression = 1,
  suspicion = 0,
  nPlayers = 4,
): number {
  const deck = buildDeck(Math.max(MIN_PLAYERS, Math.min(MAX_PLAYERS, Math.floor(nPlayers) || 4)));
  const goodTotal = deck.filter((c) => c === targetCard || c === CARD_HONGBAO).length;
  const ownGood = hand.filter((c) => c === targetCard || c === CARD_HONGBAO).length;
  const unknown = Math.max(1, deck.length - hand.length);
  const goodUnknown = Math.max(0, goodTotal - ownGood);
  const c = Math.max(1, Math.min(3, Math.floor(playedCount) || 1));
  // 假设对方手牌随机：C(goodUnknown, c) / C(unknown, c) 为「全真」概率
  let allGood = 1;
  for (let k = 0; k < c; k++) allGood *= (goodUnknown - k) / (unknown - k);
  const bluff = Math.min(1, Math.max(0, 1 - allGood));
  // Liar's Bar 节奏：1 张基本不抓，2 张谨慎，3 张才明显提高；让牌局多走几手、多留博弈空间。
  const base = c >= 3 ? 0.3 : c === 2 ? 0.14 : 0.06;
  const p = base + (bluff - 0.5) * 0.55;
  return Math.min(0.92, Math.max(0.02, p * aggression + suspicion));
}

/** AI 质疑：由超几何推断出的抓包概率决定，aggression 为性格系数，suspicion 为历史怀疑度。 */
export function aiChooseChallenge(
  playedCount: number,
  targetCard: TargetCard,
  hand: readonly CardId[],
  rng: Rng = Math.random,
  aggression = 1,
  suspicion = 0,
  nPlayers = 4,
): boolean {
  return rng() < aiChallengeChance(playedCount, targetCard, hand, aggression, suspicion, nPlayers);
}

/** AI 点引线：随机选剩余一根。 */
export function aiChoosePop(remaining: number, rng: Rng = Math.random): number {
  return Math.min(remaining - 1, Math.floor(rng() * remaining));
}
