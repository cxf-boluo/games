import test from "node:test";
import assert from "node:assert/strict";
import { Hub, type Conn } from "../src/hub.ts";
import {
  ACT_IDS,
  REACTION_IDS,
  type GameEvent,
  type S2C,
} from "../src/protocol.ts";
import {
  CHAL_FX_MS,
  IGNITE_MS,
  LAST_IGNITE_MS,
  POP_BOOM_MS,
  POP_SAFE_MS,
  PUNISH_MS,
  REACT_DEFAULT_DELAY_MS,
  REACT_OPEN_DELAY_MS,
  REACT_WINDOW_MS,
  RESOLVE_MS,
  Room,
  type Clock,
} from "../src/room.ts";
import { MemoryStore } from "../src/store.ts";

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

interface Fixture {
  room: Room;
  clock: FakeClock;
  events: GameEvent[];
  punished: number;
  challenger: number;
}

function startAndPunish(lastLightMs?: number): Fixture {
  const clock = new FakeClock();
  const events: GameEvent[] = [];
  const sink = {
    event: (_room: Room, ev: GameEvent) => events.push(ev),
    snapshot: () => {},
    settled: () => {},
  };
  const room = new Room(
    lastLightMs === undefined
      ? { id: "r1", code: "ABCD", size: 4, hostUid: "u0", clock, rng: () => 0.1, sink }
      : { id: "r1", code: "ABCD", size: 4, hostUid: "u0", clock, rng: () => 0.1, sink, lastLightMs },
  );
  room.addPlayer("u0", "玩家0");
  room.addPlayer("u1", "玩家1");
  room.setReady("u1", 1);
  assert.equal(room.startGame("u0"), true);
  const challenger = room.currentSeat;
  const punished = (challenger + 1) % 2;
  const wrong = ([1, 2, 3] as const).find((c) => c !== room.targetCard) ?? 1;
  room.seats[challenger]!.hand = [wrong];
  assert.equal(room.play(room.seats[challenger]!.uid, [0]), true);
  assert.equal(room.phase, "FORCE_CHALLENGE");
  assert.equal(room.chal(room.seats[punished]!.uid), true);
  assert.equal(room.phase, "PUNISH_FIRECRACKER");
  assert.equal(room.punishSeat, challenger);
  return { room, clock, events, punished: challenger, challenger: punished };
}

test("act：全桌广播、在座存活校验与 2 秒冷却", () => {
  const { room, clock, events } = startAndPunish();
  assert.deepEqual([...ACT_IDS], ["slap", "shrug", "fist", "eyeroll", "seeds", "toast", "cough"]);
  assert.equal(room.act("u1", "slap"), true);
  assert.deepEqual(events.at(-1), { k: "act", s: 1, a: "slap" });
  assert.equal(room.act("u1", "toast"), false, "同座位 2 秒内冷却");
  assert.equal(room.act("u0", "toast"), true, "其他座位不受冷却影响");
  assert.equal(room.act("outsider", "slap"), false, "不在座拒绝");
  assert.equal(room.act("u0", "dance"), false, "未知动作拒绝");
  assert.equal(room.act("u0", 0), false, "拒绝数字码");
  clock.advance(1_999);
  assert.equal(room.act("u1", "shrug"), false, "冷却未满");
  clock.advance(1);
  assert.equal(room.act("u1", "shrug"), true, "冷却到点恢复");
  assert.equal(room.act("u0", "cough"), true, "动作范围覆盖全部 7 个动作");
  room.seats[0]!.alive = false;
  assert.equal(room.act("u0", "slap"), false, "出局玩家不能演");
  room.seats[1]!.alive = false;
  assert.equal(room.act("u1", "slap"), false, "出局玩家不能做动作");
});

test("react：开牌演出后开窗，仅受罚者、每阶段一次；超时默认认栽", () => {
  const { room, clock, events, punished } = startAndPunish();
  assert.deepEqual([...REACTION_IDS], ["admit", "blame", "fool"]);
  const other = (punished + 1) % 2;
  assert.equal(room.react(room.seats[other]!.uid, "blame"), false, "非受罚者拒绝");
  assert.equal(room.react(room.seats[punished]!.uid, "dance"), false, "未知表态拒绝");
  assert.equal(room.react(room.seats[punished]!.uid, "blame"), false, "开牌演出期间不能提前表态");
  clock.advance(CHAL_FX_MS);
  assert.equal(room.react(room.seats[punished]!.uid, "blame"), false, "开牌刚结束仍在窗口前摇");
  const view = room.viewFor(room.seats[punished]!.uid);
  assert.equal(view.reactAt, REACT_OPEN_DELAY_MS, "视图下发权威开窗时间");
  assert.equal(view.reactDur, REACT_WINDOW_MS, "视图下发权威窗口时长");
  assert.equal(view.reactDelay, REACT_OPEN_DELAY_MS - CHAL_FX_MS, "视图下发相对的待开窗时间");
  assert.equal(view.reactRemaining, REACT_DEFAULT_DELAY_MS - CHAL_FX_MS, "视图下发相对窗口余量");
  clock.advance(REACT_OPEN_DELAY_MS - CHAL_FX_MS);
  const openedView = room.viewFor(room.seats[punished]!.uid);
  assert.equal(openedView.reactDelay, 0, "窗口开启后相对延迟为 0");
  assert.equal(openedView.reactRemaining, REACT_WINDOW_MS, "开窗瞬间剩完整 1.2 秒");
  assert.equal(room.react(room.seats[punished]!.uid, "blame"), true, "开窗内可以手动甩锅");
  assert.equal(room.react(room.seats[punished]!.uid, "fool"), false, "每阶段只一次");
  const closedView = room.viewFor(room.seats[punished]!.uid);
  assert.equal(closedView.reactDelay, -1, "表态后视图明确关闭窗口");
  assert.equal(closedView.reactRemaining, 0, "表态后不再显示相对余量");

  const auto = startAndPunish();
  auto.clock.advance(REACT_DEFAULT_DELAY_MS - 1);
  assert.equal(auto.events.some((e) => e.k === "react"), false, "1.2 秒窗口结束前不自动");
  auto.clock.advance(1);
  assert.deepEqual(auto.events.filter((e) => e.k === "react"), [
    { k: "react", s: auto.punished, r: "admit" },
  ]);
  assert.equal(auto.room.react(auto.room.seats[auto.punished]!.uid, "blame"), false, "默认后不可再改");
  assert.equal(auto.room.react(auto.room.seats[auto.punished]!.uid, "admit"), false, "每阶段只一次");
});

test("react：手动甩锅后默认认栽不会再发；结算/重开清空状态", () => {
  const { room, clock, events, punished } = startAndPunish();
  clock.advance(REACT_OPEN_DELAY_MS);
  assert.equal(room.react(room.seats[punished]!.uid, "blame"), true);
  clock.advance(REACT_WINDOW_MS + 1);
  assert.deepEqual(events.filter((e) => e.k === "react"), [
    { k: "react", s: punished, r: "blame" },
  ]);
  assert.equal(room.react(room.seats[punished]!.uid, "fool"), false);
  assert.equal(room.abortGame("u0"), true);
  room.seats.forEach((s) => assert.equal(s.alive, true));
  assert.equal(room.snapshot().react, null);
  assert.equal(room.act("u0", "slap"), false, "大厅不能做动作");
});

test("默认 react 不阻塞惩罚超时，也不影响点爆/自动推进", () => {
  const { room, clock, events } = startAndPunish();
  clock.advance(REACT_DEFAULT_DELAY_MS);
  assert.equal(events.filter((e) => e.k === "react").length, 1, "开牌后 1.2 秒窗口结束默认认栽");
  assert.equal(room.phase, "PUNISH_FIRECRACKER");
  const punishAt = room.deadline;
  clock.advance(Math.max(0, punishAt - clock.now()));
  assert.equal(events.filter((e) => e.k === "ignite").length, 1, "惩罚超时仍会点火");
  const igniteAt = room.deadline;
  clock.advance(Math.max(0, igniteAt - clock.now()) + IGNITE_MS + 1);
  assert.equal(room.phase, "RESOLVE");
  clock.advance(RESOLVE_MS + 1);
  assert.equal(room.phase === "PLAYER_TURN" || room.phase === "GAME_SETTLE", true);
});

test("ignite/pop 携带服务端 at/dur；最后一盏灯在 Hub 启用 1800ms", () => {
  const { room, clock, events, punished } = startAndPunish();
  room.seats[punished]!.firecrackers = [0, 1, 0];
  const startAt = clock.now();
  assert.equal(room.pop(room.seats[punished]!.uid, 0), true);
  const ignite = events.filter((e) => e.k === "ignite").at(-1);
  assert.ok(ignite && ignite.k === "ignite");
  assert.equal(ignite.at, startAt);
  assert.equal(ignite.dur, IGNITE_MS);
  assert.deepEqual(room.viewFor("u0").ig, { s: punished, i: 0, at: startAt, dur: IGNITE_MS });
  clock.advance(IGNITE_MS + 1);
  const pop = events.filter((e) => e.k === "pop").at(-1);
  assert.ok(pop && pop.k === "pop");
  assert.equal(pop.at, startAt + IGNITE_MS);
  assert.equal(pop.dur, POP_SAFE_MS);

  const last = startAndPunish(LAST_IGNITE_MS);
  last.room.seats[last.punished]!.firecrackers = [1];
  const lastAt = last.clock.now();
  assert.equal(last.room.pop(last.room.seats[last.punished]!.uid, 0), true);
  const lastIgnite = last.events.filter((e) => e.k === "ignite").at(-1);
  assert.ok(lastIgnite && lastIgnite.k === "ignite");
  assert.equal(lastIgnite.at, lastAt);
  assert.equal(lastIgnite.dur, LAST_IGNITE_MS, "最后一盏灯强化到 1800ms");
  assert.deepEqual(last.room.viewFor("u0").ig, {
    s: last.punished,
    i: 0,
    at: lastAt,
    dur: LAST_IGNITE_MS,
  });
  last.clock.advance(LAST_IGNITE_MS - 1);
  assert.equal(last.events.some((e) => e.k === "pop"), false, "1800ms 到点前不揭晓");
  last.clock.advance(1);
  const lastPop = last.events.filter((e) => e.k === "pop").at(-1);
  assert.ok(lastPop && lastPop.k === "pop");
  assert.equal(lastPop.at, lastAt + LAST_IGNITE_MS);
  assert.equal(lastPop.dur, POP_BOOM_MS);

  const hub = new Hub(new MemoryStore());
  const hosted = hub.createRoom(2, { uid: "u0", name: "房主" });
  const clamped = hub.createRoom(6, { uid: "u6", name: "旧客户端" });
  try {
    assert.equal(hosted.lastLightMs, LAST_IGNITE_MS);
    assert.equal(LAST_IGNITE_MS, 1_800);
    assert.equal(clamped.size, 4, "Hub 内部 API 对超限人数仍安全收敛为 4 人");
  } finally {
    hosted.dispose();
    clamped.dispose();
  }
});

test("Hub 广播 ev 带单调 eid 与服务端 at，且动作/表态可全桌收到", () => {
  const hub = new Hub(new MemoryStore());
  const room = hub.createRoom(2, { uid: "u0", name: "房主" });
  try {
    hub.joinRoom(room, {
      id: 1,
      uid: "u0",
      name: "房主",
      roomId: room.id,
      send: () => {},
      close: () => {},
    });
    hub.joinRoom(room, {
      id: 2,
      uid: "u1",
      name: "玩家1",
      roomId: room.id,
      send: () => {},
      close: () => {},
    });
    room.setReady("u1", 1);
    assert.equal(room.startGame("u0"), true);
    const sends: S2C[] = [];
    const fakeAt = room.clock.now();
    const conn: Conn = {
      id: 3,
      uid: "u0",
      name: "房主",
      roomId: room.id,
      send: (msg) => sends.push(msg),
      close: () => {},
    };
    hub.connsByUid.set("u0", new Set([conn]));
    assert.equal(room.act("u0", "toast"), true);
    assert.equal(room.act("u1", "seeds"), true);
    const evs = sends.filter((m): m is Extract<S2C, { t: "ev" }> => m.t === "ev");
    assert.equal(evs.length >= 2, true);
    for (let i = 1; i < evs.length; i++) {
      assert.equal(evs[i]!.eid, evs[i - 1]!.eid + 1, "eid 逐条递增");
      assert.ok(evs[i]!.at >= evs[i - 1]!.at, "at 单调不减");
    }
    assert.ok(evs.every((e) => e.at >= fakeAt && Number.isFinite(e.at)));
    assert.equal(evs.some((e) => e.d.k === "act" && e.d.a === "toast"), true);
    assert.equal(evs.some((e) => e.d.k === "act" && e.d.a === "seeds"), true);
  } finally {
    room.dispose();
  }
});
