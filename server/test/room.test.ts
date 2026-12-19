import test from "node:test";
import assert from "node:assert/strict";
import { Room, RESOLVE_MS, TURN_MS, CHALLENGE_MS, PUNISH_MS, IGNITE_MS, type Clock } from "../src/room.ts";
import type { GameEvent, RankRow } from "../src/protocol.ts";

class FakeClock implements Clock {
  t = 0;
  private timers: Array<{ at: number; fn: () => void; cancelled: boolean }> = [];
  now(): number {
    return this.t;
  }
  setTimer(ms: number, fn: () => void): () => void {
    const timer = { at: this.t + ms, fn, cancelled: false };
    this.timers.push(timer);
    return () => {
      timer.cancelled = true;
    };
  }
  advance(ms: number): void {
    const target = this.t + ms;
    for (;;) {
      const next = this.timers
        .filter((x) => !x.cancelled && x.at <= target)
        .sort((a, b) => a.at - b.at)[0];
      if (!next) break;
      this.timers = this.timers.filter((x) => x !== next);
      this.t = next.at;
      next.fn();
    }
    this.t = target;
  }
}

function makeRoom(n = 2, size = 4): { room: Room; events: GameEvent[]; settled: RankRow[][]; clock: FakeClock } {
  const clock = new FakeClock();
  const events: GameEvent[] = [];
  const settled: RankRow[][] = [];
  const room = new Room({
    id: "r1",
    code: "ABCD",
    size,
    hostUid: "u0",
    clock,
    rng: () => 0.1,
    sink: {
      event: (_r, ev) => events.push(ev),
      snapshot: () => {},
      settled: (_r, ranks) => settled.push(ranks),
    },
  });
  for (let i = 0; i < n; i++) room.addPlayer(`u${i}`, `玩家${i}`);
  return { room, events, settled, clock };
}

function startReady(room: Room): void {
  for (const s of room.seats) room.setReady(s.uid, 1);
}

test("大厅：准备后才能开局，非房主不能开", () => {
  const { room } = makeRoom(2);
  assert.equal(room.startGame("u0"), false, "未准备不可开");
  startReady(room);
  assert.equal(room.startGame("u1"), false, "非房主不可开");
  assert.equal(room.startGame("u0"), true);
  assert.equal(room.phase, "PLAYER_TURN");
  assert.ok(room.roundNo === 1);
  assert.ok(room.targetCard >= 1 && room.targetCard <= 3);
  for (const s of room.seats) {
    assert.equal(s.hand.length, 5);
    assert.equal(s.firecrackers.length, 6);
  }
});

test("PLAYER_TURN：只能当前座位出牌；广播只给张数不给牌面", () => {
  const { room, events } = makeRoom(2);
  startReady(room);
  room.startGame("u0");
  const cur = room.currentSeat;
  const other = (cur + 1) % 2;
  assert.equal(room.play(room.seats[other]!.uid, [0]), false);
  assert.equal(room.play(room.seats[cur]!.uid, []), false);
  assert.equal(room.play(room.seats[cur]!.uid, [0, 1, 2, 3]), false);
  assert.equal(room.play(room.seats[cur]!.uid, [9]), false);

  const before = room.seats[cur]!.hand.map((c) => c);
  assert.equal(room.play(room.seats[cur]!.uid, [0, 1]), true);
  assert.equal(room.seats[cur]!.hand.length, 3);
  assert.equal(room.phase, "PLAYER_TURN");
  assert.equal(room.currentSeat, other);
  const playEv = events.filter((e) => e.k === "play").at(-1);
  assert.ok(playEv && playEv.k === "play");
  assert.equal(playEv.c, 2);
  assert.equal(playEv.left, 3);
  assert.equal("cards" in playEv, false, "不能泄露真实牌面");
  // 视图里也不含对手牌
  const view = room.viewFor(room.seats[other]!.uid);
  assert.equal(view.lp?.c, 2);
  assert.deepEqual(view.hand, room.seats[other]!.hand);
  assert.equal(new Set(room.seats[cur]!.hand).size >= 0, true);
  assert.equal(before.length, 5);
});

test("PLAYER_TURN 超时：自动随机打 1 张", () => {
  const { room, clock } = makeRoom(2);
  startReady(room);
  room.startGame("u0");
  const cur = room.currentSeat;
  const before = room.seats[cur]!.hand.length;
  clock.advance(TURN_MS + 1);
  assert.equal(room.seats[cur]!.hand.length, before - 1);
  assert.equal(room.phase, "PLAYER_TURN");
});

test("自己的回合超时：自动出 1 张，回合继续交给下家", () => {
  const { room, clock } = makeRoom(2);
  startReady(room);
  room.startGame("u0");
  const first = room.currentSeat;
  const second = (first + 1) % 2;
  room.play(room.seats[first]!.uid, [0]);
  assert.equal(room.phase, "PLAYER_TURN");
  assert.equal(room.currentSeat, second);
  const handBefore = room.seats[second]!.hand.length;
  clock.advance(TURN_MS + 1);
  assert.equal(room.phase, "PLAYER_TURN");
  assert.equal(room.seats[second]!.hand.length, handBefore - 1, "超时自动出 1 张");
  assert.equal(room.lastPlayed?.seat, second);
  assert.equal(room.currentSeat, first);
});

test("下家可以直接出牌接着吹（接受上一手），无需先点信他", () => {
  const { room } = makeRoom(2);
  room.seats[0]!.ready = true;
  room.setReady("u1", 1);
  room.startGame("u0");
  const first = room.currentSeat;
  const second = (first + 1) % 2;
  room.play(room.seats[first]!.uid, [0]);
  assert.equal(room.phase, "PLAYER_TURN");
  assert.equal(room.currentSeat, second);
  assert.equal(room.play(room.seats[first]!.uid, [0]), false, "出牌者本人不能直接出");
  assert.equal(room.play(room.seats[second]!.uid, [0, 1]), true);
  assert.equal(room.phase, "PLAYER_TURN");
  assert.equal(room.seats[second]!.hand.length, 3);
  assert.equal(room.lastPlayed?.cards.length, 2);
  assert.equal(room.lastPlayed?.seat, second);
});

test("拍桌抓包成功：吹牛者受罚", () => {
  const { room } = makeRoom(2);
  startReady(room);
  room.startGame("u0");
  const cur = room.currentSeat;
  const other = (cur + 1) % 2;
  const target = room.targetCard as 1 | 2 | 3;
  // 强制给当前玩家一张非真心牌放在索引 0
  const wrong = ([1, 2, 3] as const).find((c) => c !== target) ?? 1;
  room.seats[cur]!.hand = [wrong, target, target, 4, target];
  room.play(room.seats[cur]!.uid, [0]);
  assert.equal(room.chal(room.seats[other]!.uid), true);
  assert.equal(room.phase, "PUNISH_FIRECRACKER");
  assert.equal(room.punishSeat, cur);
  assert.equal(room.reveal?.ok, 1);
  assert.equal(room.viewFor(room.seats[other]!.uid).rv?.cards[0], wrong);
});

test("拍桌质疑失败：质疑者受罚（出的是真心牌或赖子）", () => {
  const { room } = makeRoom(2);
  startReady(room);
  room.startGame("u0");
  const cur = room.currentSeat;
  const other = (cur + 1) % 2;
  room.seats[cur]!.hand = [4, room.targetCard as 1, 1, 2, 3];
  room.play(room.seats[cur]!.uid, [0]); // 喜 万能
  assert.equal(room.chal(room.seats[other]!.uid), true);
  assert.equal(room.punishSeat, other);
  assert.equal(room.reveal?.ok, 0);
});

test("只剩最后一人有牌 FORCE_CHALLENGE：必须开牌，不能再出牌", () => {
  const { room } = makeRoom(2);
  startReady(room);
  room.startGame("u0");
  const cur = room.currentSeat;
  const other = (cur + 1) % 2;
  // 只剩一张非真心牌 → 打出后手牌为 0
  const wrong = ([1, 2, 3] as const).find((c) => c !== room.targetCard) ?? 1;
  room.seats[cur]!.hand = [wrong];
  assert.equal(room.play(room.seats[cur]!.uid, [0]), true);
  assert.equal(room.seats[cur]!.hand.length, 0);
  assert.equal(room.phase, "FORCE_CHALLENGE");
  assert.equal(room.play(room.seats[other]!.uid, [0]), false, "强制开牌阶段不能出牌");
  assert.equal(room.chal(room.seats[other]!.uid), true);
  assert.equal(room.phase, "PUNISH_FIRECRACKER");
  assert.equal(room.punishSeat, cur, "空手吹牛被抓");
});

test("FORCE_CHALLENGE 超时自动开牌", () => {
  const { room, clock } = makeRoom(2);
  startReady(room);
  room.startGame("u0");
  const cur = room.currentSeat;
  room.seats[cur]!.hand = [1, 2, 3];
  room.play(room.seats[cur]!.uid, [0, 1, 2]);
  assert.equal(room.phase, "FORCE_CHALLENGE");
  clock.advance(CHALLENGE_MS + 1);
  assert.equal(room.phase, "PUNISH_FIRECRACKER");
});

test("惩罚点爆：哑炮 → RESOLVE → 下一小局，剩余引线 -1", () => {
  const { room, events, clock } = makeRoom(2);
  startReady(room);
  room.startGame("u0");
  const cur = room.currentSeat;
  const other = (cur + 1) % 2;
  const wrong = ([1, 2, 3] as const).find((c) => c !== room.targetCard) ?? 1;
  room.seats[cur]!.hand = [wrong];
  room.play(room.seats[cur]!.uid, [0]);
  room.chal(room.seats[other]!.uid);
  assert.equal(room.phase, "PUNISH_FIRECRACKER");
  // 保证第一根是哑炮
  room.seats[cur]!.firecrackers = [0, 1, 0, 0, 0, 0];
  assert.equal(room.pop(room.seats[other]!.uid, 0), false, "非受罚者不能点");
  assert.equal(room.pop(room.seats[cur]!.uid, 99), false);
  const rn = room.roundNo;
  assert.equal(room.pop(room.seats[cur]!.uid, 0), true);
  assert.equal(room.seats[cur]!.firecrackers.length, 6, "点火悬念期间还没真正扣引线");
  assert.equal(room.phase, "PUNISH_FIRECRACKER");
  assert.ok(events.some((e) => e.k === "ignite" && e.i === 0), "先广播 ignite 悬念");
  assert.equal(room.pop(room.seats[cur]!.uid, 1), false, "悬念期间不能重复点");
  clock.advance(IGNITE_MS + 1);
  assert.equal(room.seats[cur]!.firecrackers.length, 5);
  assert.equal(room.phase, "RESOLVE");
  const popEv = events.filter((e) => e.k === "pop").at(-1);
  assert.ok(popEv && popEv.k === "pop" && popEv.boom === 0);
  assert.equal(room.seats[cur]!.alive, true);
  clock.advance(RESOLVE_MS + 1);
  assert.equal(room.phase, "PLAYER_TURN");
  assert.equal(room.roundNo, rn + 1);
  for (const s of room.seats) assert.equal(s.hand.length, 5, "新小局重新发 5 张");
});

test("惩罚点爆：真炸药 → DEAD 移入吃瓜席，仅剩 1 人进入 GAME_SETTLE 并生成名次", () => {
  const { room, settled, clock } = makeRoom(2);
  startReady(room);
  room.startGame("u0");
  const cur = room.currentSeat;
  const other = (cur + 1) % 2;
  const wrong = ([1, 2, 3] as const).find((c) => c !== room.targetCard) ?? 1;
  room.seats[cur]!.hand = [wrong];
  room.play(room.seats[cur]!.uid, [0]);
  room.chal(room.seats[other]!.uid);
  room.seats[cur]!.firecrackers = [1, 0, 0, 0, 0, 0];
  room.pop(room.seats[cur]!.uid, 0);
  clock.advance(IGNITE_MS + 1);
  assert.equal(room.seats[cur]!.alive, false);
  assert.equal(room.phase, "RESOLVE");
  clock.advance(RESOLVE_MS + 1);
  assert.equal(room.phase, "GAME_SETTLE");
  assert.equal(room.winners, room.seats[other]!.uid);
  assert.equal(settled.length, 1);
  assert.deepEqual(
    settled[0]?.map((r) => [r.u, r.pl]),
    [
      [room.seats[other]!.uid, 1],
      [room.seats[cur]!.uid, 2],
    ],
  );
  // 结算阶段新玩家自动进吃瓜席
  assert.equal(room.addPlayer("u9", "路人"), false);
  assert.ok(room.spectators.some((s) => s.uid === "u9"));
  const view = room.viewFor("u9");
  assert.equal(view.ys, -1);
  assert.equal(view.pl.find((p) => p.s === 0)?.a, 0);
});

test("Liar's Bar 左轮：弹巢为空时只剩最后一根必炸，不重新装弹", () => {
  const { room, clock } = makeRoom(4);
  for (const s of room.seats) room.setReady(s.uid, 1);
  room.startGame("u0");
  const cur = room.currentSeat;
  const other = (cur + 1) % 4;
  const wrong = ([1, 2, 3] as const).find((c) => c !== room.targetCard) ?? 1;
  room.seats[cur]!.hand = [wrong];
  room.seats[cur]!.firecrackers = [];
  room.play(room.seats[cur]!.uid, [0]);
  assert.equal(room.chal(room.seats[other]!.uid), true);
  assert.equal(room.phase, "PUNISH_FIRECRACKER");
  assert.equal(room.seats[cur]!.firecrackers.length, 1, "只剩最后一根");
  assert.equal(room.seats[cur]!.firecrackers[0], 1, "最后一根必为炸药");
  assert.equal(room.pop(room.seats[cur]!.uid, 0), true);
  clock.advance(IGNITE_MS + 1);
  assert.equal(room.seats[cur]!.alive, false, "最后一根必炸出局");
});

test("惩罚超时自动选剩余第一根", () => {
  const { room, clock } = makeRoom(2);
  startReady(room);
  room.startGame("u0");
  const cur = room.currentSeat;
  const other = (cur + 1) % 2;
  const wrong = ([1, 2, 3] as const).find((c) => c !== room.targetCard) ?? 1;
  room.seats[cur]!.hand = [wrong];
  room.play(room.seats[cur]!.uid, [0]);
  room.chal(room.seats[other]!.uid);
  room.seats[cur]!.firecrackers = [0, 1, 0, 0, 0, 0];
  clock.advance(PUNISH_MS + 1);
  // 超时点引线同样经过 ignite 悬念再揭晓
  assert.equal(room.seats[cur]!.firecrackers.length, 6);
  assert.equal(room.phase, "PUNISH_FIRECRACKER");
  clock.advance(IGNITE_MS + 1);
  assert.equal(room.seats[cur]!.firecrackers.length, 5);
  assert.equal(room.phase, "RESOLVE");
});

test("生肖人物绑定：同一房间人物不重复，视图下发 pid，造型/打法来自人物而非座位", () => {
  const { room } = makeRoom(1, 4);
  room.fillWithAi(["老墩", "虎妞", "猴七"], 4);
  assert.equal(room.seats.length, 4);
  const pids = room.seats.filter((s) => s.ai).map((s) => s.pid);
  assert.equal(new Set(pids).size, 3, "3 个补位生肖人物互不相同");
  for (const pid of pids) assert.ok(pid, "AI 座位都绑定人物 id");
  const v = room.viewFor("u0");
  const aiViews = v.pl.filter((p) => p.b === 1);
  assert.equal(aiViews.length, 3);
  assert.equal(new Set(aiViews.map((p) => p.pid)).size, 3, "视图下发互不相同的人物 id");
  assert.equal(aiViews[0]?.n, "老墩", "人物名字来自人物表");
});

test("人数不变量：直接构造 5/6 人房与越界 fillWithAi 都收敛 2–4，不生成替身", () => {
  const { room } = makeRoom(1, 6);
  assert.equal(room.size, 4, "房间构造时人数钳制到 4");
  room.fillWithAi(["老墩", "虎妞", "猴七"], 99);
  assert.equal(room.seats.length, 4, "AI 不会越过房间容量死循环");
  const ai = room.seats.filter((s) => s.ai);
  assert.equal(ai.length, 3);
  assert.deepEqual(ai.map((s) => s.n), ["老墩", "虎妞", "猴七"], "没有 老墩2/虎妞2 替身");
  assert.deepEqual(new Set(ai.map((s) => s.pid)), new Set(["laodun", "huniu", "houqi"]));
});

test("房主默认已准备：其他真人都准备即可开局", () => {
  const { room } = makeRoom(3);
  // 房主 u0 不点准备，仅 u1、u2 准备
  room.setReady("u0", 0);
  room.setReady("u1", 1);
  assert.equal(room.canStart("u0").ok, false);
  room.setReady("u2", 1);
  assert.equal(room.startGame("u0"), true);
  assert.equal(room.phase, "PLAYER_TURN");
});

test("房主结束对局：回到 LOBBY，可重新开局", () => {
  const { room, events } = makeRoom(2);
  room.seats[0]!.ready = true;
  room.setReady("u1", 1);
  assert.equal(room.startGame("u0"), true);
  assert.equal(room.abortGame("u1"), false, "非房主不能结束");
  assert.equal(room.abortGame("u0"), true);
  assert.equal(room.phase, "LOBBY");
  assert.equal(room.roundNo, 0);
  assert.equal(room.seats.every((s) => s.alive && s.hand.length === 0), true);
  assert.equal(room.seats.every((s) => s.firecrackers.length === 6), true);
  assert.ok(events.some((e) => e.k === "reset" && e.u === "u0"));
  // 房主默认已准备，u1 需要准备
  assert.equal(room.canStart("u0").ok, false);
  room.setReady("u1", 1);
  assert.equal(room.startGame("u0"), true);
});

test("结算后任何人可再来一局", () => {
  const { room } = makeRoom(2);
  room.seats[0]!.ready = true;
  room.setReady("u1", 1);
  room.startGame("u0");
  // 直接推到结算：把 u0 炸死
  room.phase = "RESOLVE";
  (room as unknown as { deathOrder: number[] }).deathOrder.push(0);
  room.seats[0]!.alive = false;
  (room as unknown as { settleGame(): void }).settleGame();
  assert.equal(room.phase, "GAME_SETTLE");
  assert.equal(room.canStart("u1").ok, true, "非房主在结算页也能重开");
  assert.equal(room.startGame("u1"), true);
  assert.equal(room.phase, "PLAYER_TURN");
});

test("房主中途离开：房主转给下一位在线真人", () => {
  const { room } = makeRoom(3);
  room.seats[0]!.ready = true;
  room.setReady("u1", 1);
  room.setReady("u2", 1);
  room.startGame("u0");
  room.removePlayer("u0");
  assert.equal(room.hostUid, "u1");
  assert.equal(room.seats[0]!.auto, true);
});

test("掉线代管：离线玩家由 AI 自动推进；重连恢复人工", () => {
  const { room, clock } = makeRoom(2);
  startReady(room);
  room.startGame("u0");
  const cur = room.currentSeat;
  const seat = room.seats[cur]!;
  room.onOnline(seat.uid, false);
  assert.equal(seat.auto, true);
  // AI 思考后自动出牌并把回合交给下家
  clock.advance(1000);
  assert.equal(room.phase, "PLAYER_TURN");
  assert.notEqual(room.currentSeat, cur);
  // 重连
  room.onOnline(seat.uid, true);
  assert.equal(seat.auto, false);
  assert.equal(seat.online, true);
});

test("满员后新玩家进入吃瓜席，观战视角 ys=-1", () => {
  const { room } = makeRoom(2, 2);
  const joined = room.addPlayer("u9", "吃瓜");
  assert.equal(joined, false);
  assert.equal(room.spectators.length, 1);
  const v = room.viewFor("u9");
  assert.equal(v.ys, -1);
  assert.equal(v.sp.length, 1);
});

test("AI 房自动对局直到结算（确定性随机）", () => {
  const clock = new FakeClock();
  let seed = 12345;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const settled: RankRow[][] = [];
  const room = new Room({
    id: "r2",
    code: "WXYZ",
    size: 4,
    hostUid: "u0",
    clock,
    rng,
    sink: { event: () => {}, snapshot: () => {}, settled: (_r, ranks) => settled.push(ranks) },
  });
  room.addPlayer("u0", "房主");
  room.setReady("u0", 1);
  room.fillWithAi(["老墩", "虎妞", "猴七"], 4);
  assert.equal(room.startGame("u0"), true);
  // 所有座位都设 auto 让 AI 走完整局
  for (const s of room.seats) s.auto = true;
  let guard = 0;
  while (room.phase !== "GAME_SETTLE" && guard++ < 5000) clock.advance(500);
  assert.equal(room.phase, "GAME_SETTLE");
  assert.equal(settled.length, 1);
  assert.equal(settled[0]?.length, 4);
  assert.equal(room.ranks?.[0]?.pl, 1);
  assert.equal(room.seats.filter((s) => s.alive).length, 1);
});

test("出牌/接受上一手超时：优先自动打出真心牌或万能牌", () => {
  const { room, clock } = makeRoom(2);
  startReady(room);
  room.startGame("u0");
  const cur = room.currentSeat;
  const target = room.targetCard as 1 | 2 | 3;
  const wrong = ([1, 2, 3] as const).find((c) => c !== target) ?? 1;
  // 索引 0 是假牌；固定 rng 0.1 若走随机也会选 0，验证优先出真心牌
  room.seats[cur]!.hand = [wrong, target, target, 4, target];
  clock.advance(TURN_MS + 1);
  assert.equal(room.lastPlayed?.cards[0], target);
  // 下家超时接受上一手：同样优先出真心牌/万能牌
  const next = room.currentSeat;
  const tw = room.targetCard as 1 | 2 | 3;
  const w2 = ([1, 2, 3] as const).find((c) => c !== tw) ?? 1;
  room.seats[next]!.hand = [w2, tw, w2, 4, w2];
  clock.advance(TURN_MS + 1);
  assert.equal(room.seats[next]!.hand.length, 4);
  assert.equal(room.lastPlayed?.seat, next);
  const played = Number(room.lastPlayed?.cards[0]);
  assert.ok(played === tw || played === 4);
});

test("目标牌不连续两小局重复（随机数固定时也强制轮换并重排手牌）", () => {
  const { room, clock } = makeRoom(2);
  startReady(room);
  room.startGame("u0");
  const firstTarget = room.targetCard;
  const cur = room.currentSeat;
  const other = (cur + 1) % 2;
  const wrong = ([1, 2, 3] as const).find((c) => c !== firstTarget) ?? 1;
  // 空手出假牌 → 强制开牌 → 吹牛被抓
  room.seats[cur]!.hand = [wrong];
  room.play(room.seats[cur]!.uid, [0]);
  assert.equal(room.chal(room.seats[other]!.uid), true);
  assert.equal(room.punishSeat, cur);
  room.seats[cur]!.firecrackers = [0, 1];
  room.pop(room.seats[cur]!.uid, 0);
  clock.advance(IGNITE_MS + 1);
  clock.advance(RESOLVE_MS + 1);
  assert.equal(room.phase, "PLAYER_TURN");
  const secondTarget = room.targetCard as 1 | 2 | 3;
  assert.notEqual(secondTarget, firstTarget);
  for (const s of room.seats) {
    let seenBad = false;
    for (const c of s.hand) {
      if (c === secondTarget || c === 4) assert.equal(seenBad, false);
      else seenBad = true;
    }
  }
});

test("公开出牌记录 plog 随视图下发，新小局清空，大厅为空", () => {
  const { room } = makeRoom(2);
  startReady(room);
  room.startGame("u0");
  const cur = room.currentSeat;
  const other = (cur + 1) % 2;
  room.play(room.seats[cur]!.uid, [0]);
  assert.deepEqual(room.viewFor(room.seats[other]!.uid).plog, [{ s: cur, c: 1 }]);
  room.play(room.seats[other]!.uid, [0]);
  assert.deepEqual(room.viewFor(room.seats[cur]!.uid).plog, [
    { s: cur, c: 1 },
    { s: other, c: 1 },
  ]);
  assert.equal(room.abortGame("u0"), true);
  assert.deepEqual(room.viewFor("u0").plog, []);
});

test("大厅满员 AI 座位可被真人顶替；真人离开吃瓜席自动补位", () => {
  const { room } = makeRoom(1, 2);
  room.fillWithAi(["老墩"], 2);
  assert.equal(room.seats.length, 2);
  assert.equal(room.seats[1]!.ai, true);
  assert.equal(room.addPlayer("u5", "新玩家"), true);
  assert.equal(room.seats[1]!.uid, "u5");
  assert.equal(room.seats[1]!.ai, false);
  assert.equal(room.spectators.length, 0);
  // 2 个真人坐满 → 第三位进吃瓜席
  assert.equal(room.addPlayer("u6", "吃瓜"), false);
  assert.equal(room.spectators[0]?.uid, "u6");
  // u5 离开 → 吃瓜席 u6 自动补进空位
  room.removePlayer("u5");
  assert.equal(room.seats.length, 2);
  assert.ok(room.seats.some((s) => s.uid === "u6"));
  assert.equal(room.spectators.length, 0);
});
