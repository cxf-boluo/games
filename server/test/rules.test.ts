import test from "node:test";
import assert from "node:assert/strict";
import {
  buildDeck,
  challengeSucceeds,
  clampRoomSize,
  dealRound,
  firecrackersFor,
  newFirecrackers,
  takeCards,
  validatePlayIndices,
  aiChoosePlay,
  aiChooseReact,
  aiChallengeChance,
  aiReactionDelay,
} from "../src/rules.ts";
import { CARD_DUMPLING, CARD_HONGBAO, CARD_NIAN_GAO, CARD_TANGYUAN, type CardId } from "../src/protocol.ts";

function seq(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

test("buildDeck：首发 2–4 人固定使用 20 张标准牌库", () => {
  const expected: Record<number, [number, number, number, number, number]> = {
    2: [20, 6, 6, 6, 2],
    3: [20, 6, 6, 6, 2],
    4: [20, 6, 6, 6, 2],
  };
  for (const [nStr, want] of Object.entries(expected)) {
    const n = Number(nStr);
    const deck = buildDeck(n);
    assert.equal(deck.length, want[0], `len n=${n}`);
    const counts = [0, 0, 0, 0];
    for (const c of deck) counts[c - 1] = (counts[c - 1] ?? 0) + 1;
    assert.deepEqual(counts, want.slice(1), `counts n=${n}`);
  }
});

test("4 人局就是标准 20 张牌库", () => {
  const deck = buildDeck(4);
  assert.equal(deck.filter((c) => c === CARD_DUMPLING).length, 6);
  assert.equal(deck.filter((c) => c === CARD_TANGYUAN).length, 6);
  assert.equal(deck.filter((c) => c === CARD_NIAN_GAO).length, 6);
  assert.equal(deck.filter((c) => c === CARD_HONGBAO).length, 2);
});

test("clampRoomSize 限定 2~4，缺省 4；非法 5/6 人协议值降为 4", () => {
  assert.equal(clampRoomSize(0), 2);
  assert.equal(clampRoomSize(9), 4);
  assert.equal(clampRoomSize(undefined), 4);
  assert.equal(clampRoomSize(5), 4);
  assert.equal(clampRoomSize(6), 4);
});

test("dealRound 每人 5 张，2–3 人局余牌置底不可见", () => {
  for (const n of [2, 3, 4, 5, 6]) {
    const { hands, target } = dealRound(n, seq(42 + n));
    assert.equal(hands.length, n);
    for (const h of hands) assert.equal(h.length, 5);
    assert.ok(target >= 1 && target <= 3);
    const total = hands.flat().length;
    assert.equal(total, n * 5);
    if (n < 4) {
      // 剩余牌不在任何人手里，也不进入视图
      const deckSize = buildDeck(n).length;
      assert.ok(deckSize > total, "2-3 人应有未发的余牌");
    }
  }
});

test("质疑判定公式：全真心牌/万能赖子 → 质疑失败", () => {
  assert.equal(challengeSucceeds([2, 2, CARD_HONGBAO], 2), false);
  assert.equal(challengeSucceeds([2], 2), false);
  assert.equal(challengeSucceeds([CARD_HONGBAO], 2), false);
  assert.equal(challengeSucceeds([1, 2], 2), true);
  assert.equal(challengeSucceeds([3], 2), true);
  assert.equal(challengeSucceeds([1], 1), false);
});

test("validatePlayIndices 只接受 1~3 个不重复且越界为空的索引", () => {
  assert.deepEqual(validatePlayIndices(5, [0]), [0]);
  assert.deepEqual(validatePlayIndices(5, [1, 3, 4]), [1, 3, 4]);
  assert.equal(validatePlayIndices(5, []), null);
  assert.equal(validatePlayIndices(5, [0, 1, 2, 3]), null);
  assert.equal(validatePlayIndices(5, [1, 1]), null);
  assert.equal(validatePlayIndices(5, [5]), null);
  assert.equal(validatePlayIndices(5, [-1]), null);
  assert.equal(validatePlayIndices(5, [1.5]), null);
  assert.equal(validatePlayIndices(5, "1"), null);
  assert.equal(validatePlayIndices(2, [0, 1, 2]), null);
});

test("takeCards 按索引取牌且不改原手牌", () => {
  const hand: CardId[] = [1, 2, 3, 4, 2];
  const { taken, rest } = takeCards(hand, [0, 2]);
  assert.deepEqual(taken, [1, 3]);
  assert.deepEqual(rest, [2, 4, 2]);
  assert.deepEqual(hand, [1, 2, 3, 4, 2]);
});

test("弹巢初始化：1 根炸药其余哑炮（随机顺序），引线数按人数收敛", () => {
  const fc = newFirecrackers(seq(7));
  assert.equal(fc.length, 6);
  assert.equal(fc.filter((x) => x === 1).length, 1);
  assert.equal(fc.filter((x) => x === 0).length, 5);
  assert.equal(firecrackersFor(2), 6);
  assert.equal(firecrackersFor(3), 6);
  assert.equal(firecrackersFor(4), 6);
  assert.equal(firecrackersFor(5), 6);
  assert.equal(firecrackersFor(6), 6);
  const fc4 = newFirecrackers(seq(8), 3);
  assert.equal(fc4.length, 3);
  assert.equal(fc4.filter((x) => x === 1).length, 1);
  assert.equal(fc4.filter((x) => x === 0).length, 2);
});

test("AI 出牌索引合法且张数 1~3（吹牛不空手、全真手牌直接清空）", () => {
  const rng = seq(99);
  for (let i = 0; i < 100; i++) {
    const hand: CardId[] = [1, 2, 3, 4, 2];
    const choice = aiChoosePlay(hand, 2, rng);
    assert.ok(choice.indices.length >= 1 && choice.indices.length <= 3);
    assert.equal(new Set(choice.indices).size, choice.indices.length);
    for (const idx of choice.indices) assert.ok(idx >= 0 && idx < hand.length);
  }
  // 全是假牌：每次只丢 1 张，且绝不清空
  for (let i = 0; i < 40; i++) {
    const choice = aiChoosePlay([CARD_DUMPLING, CARD_NIAN_GAO, CARD_DUMPLING], CARD_TANGYUAN, rng, 0);
    assert.equal(choice.indices.length, 1);
  }
  // 全真/万能且 ≤3 张：直接清空逼下家开牌
  for (const hand of [[CARD_TANGYUAN], [CARD_TANGYUAN, CARD_HONGBAO], [CARD_TANGYUAN, CARD_HONGBAO, CARD_TANGYUAN]] as CardId[][]) {
    const choice = aiChoosePlay(hand, CARD_TANGYUAN, seq(3), 0);
    assert.equal(choice.indices.length, hand.length);
  }
  // 混合手牌吹牛（truthRate=0）：永不清空
  for (let i = 0; i < 60; i++) {
    const hand: CardId[] = [CARD_TANGYUAN, CARD_DUMPLING, CARD_TANGYUAN, CARD_NIAN_GAO, CARD_HONGBAO];
    const choice = aiChoosePlay(hand, CARD_TANGYUAN, rng, 0);
    assert.ok(choice.indices.length < hand.length);
  }
});

test("dealRound 手牌排序：真心牌/喜排在假牌之前", () => {
  for (const n of [2, 3, 4, 5, 6]) {
    const { hands, target } = dealRound(n, seq(200 + n));
    for (const h of hands) {
      let seenBad = false;
      for (const c of h) {
        const good = c === target || c === CARD_HONGBAO;
        if (!good) seenBad = true;
        else assert.equal(seenBad, false, "好牌不应出现在坏牌之后");
      }
    }
  }
});

test("AI 抓包：出牌张数越多概率越高；自己手里真心牌越多，对方越可疑", () => {
  const fewGood: CardId[] = [CARD_DUMPLING, CARD_NIAN_GAO, CARD_DUMPLING, CARD_NIAN_GAO, CARD_DUMPLING];
  const manyGood: CardId[] = [CARD_TANGYUAN, CARD_TANGYUAN, CARD_TANGYUAN, CARD_HONGBAO, CARD_TANGYUAN];
  assert.ok(aiChallengeChance(3, CARD_TANGYUAN, fewGood, 1, 0, 4) > aiChallengeChance(1, CARD_TANGYUAN, fewGood, 1, 0, 4));
  // 手里握着多张真心牌 → 牌库外剩余真心牌变少 → 对方吹牛概率更高
  assert.ok(aiChallengeChance(2, CARD_TANGYUAN, manyGood, 1, 0, 4) > aiChallengeChance(2, CARD_TANGYUAN, fewGood, 1, 0, 4));
  for (const c of [1, 2, 3]) {
    const p = aiChallengeChance(c, 1, fewGood, 1, 0, 6);
    assert.ok(p >= 0.04 && p <= 0.95);
  }
});

test("AI 收尾反应按生肖性格分布：老墩偏认栽、虎妞偏甩锅、猴七偏装傻", () => {
  for (const seed of [0.05, 0.2, 0.5]) {
    assert.equal(aiChooseReact("laodun", () => seed), "admit");
    assert.equal(aiChooseReact("huniu", () => seed), "blame");
    assert.equal(aiChooseReact("houqi", () => seed), "fool");
  }
  const varied = new Set<string>();
  const rolls = [0.05, 0.4, 0.7];
  for (const second of rolls) {
    let turn = 0;
    varied.add(aiChooseReact("houqi", () => (turn++ === 0 ? 0.9 : second)));
  }
  assert.ok(varied.size >= 2, "猴七的反应有变化，不机械固定");
  assert.equal(aiReactionDelay("houqi") < aiReactionDelay("huniu"), true);
  assert.equal(aiReactionDelay("huniu") < aiReactionDelay("laodun"), true);
});
