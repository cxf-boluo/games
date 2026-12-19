import test from "node:test";
import assert from "node:assert/strict";
import WebSocket from "ws";
import { startServer, type RunningServer } from "../src/main.ts";
import { MemoryStore } from "../src/store.ts";
import type { RoomView, S2C } from "../src/protocol.ts";

interface Client {
  ws: WebSocket;
  msgs: S2C[];
  view(): RoomView | undefined;
  send(msg: unknown): void;
  waitFor(pred: (v: RoomView) => boolean, timeoutMs?: number): Promise<RoomView>;
  close(): void;
}

async function connect(port: number, name: string, tk?: string): Promise<Client> {
  const ws = new WebSocket(`ws://127.0.0.1:${port}`);
  const msgs: S2C[] = [];
  const waiters: Array<{ pred: (v: RoomView) => boolean; resolve: (v: RoomView) => void }> = [];
  ws.on("message", (raw) => {
    const msg = JSON.parse(String(raw)) as S2C;
    msgs.push(msg);
    if (msg.t === "room") {
      for (let i = waiters.length - 1; i >= 0; i--) {
        const w = waiters[i]!;
        if (w.pred(msg.d)) {
          waiters.splice(i, 1);
          w.resolve(msg.d);
        }
      }
    }
  });
  await new Promise<void>((resolve) => ws.once("open", () => resolve()));
  const client: Client = {
    ws,
    msgs,
    view() {
      for (let i = msgs.length - 1; i >= 0; i--) {
        const m = msgs[i]!;
        if (m.t === "room") return m.d;
      }
      return undefined;
    },
    send(msg) {
      ws.send(JSON.stringify(msg));
    },
    waitFor(pred, timeoutMs = 3000) {
      const existing = client.view();
      if (existing && pred(existing)) return Promise.resolve(existing);
      const deferred = Promise.withResolvers<RoomView>();
      waiters.push({ pred, resolve: deferred.resolve });
      const timer = setTimeout(() => {
        const idx = waiters.findIndex((w) => w.resolve === deferred.resolve);
        if (idx >= 0) waiters.splice(idx, 1);
        deferred.reject(new Error("waitFor timeout"));
      }, timeoutMs);
      return deferred.promise.finally(() => clearTimeout(timer));
    },
    close() {
      ws.close();
    },
  };
  client.send({ t: "login", d: { n: name, tk } });
  await waitForMsg(client, (m) => m.t === "hello");
  return client;
}

function waitForMsg(client: Client, pred: (m: S2C) => boolean, timeoutMs = 3000): Promise<S2C> {
  const start = client.msgs.length;
  return new Promise((resolve, reject) => {
    const timer = setInterval(() => {
      for (let i = 0; i < client.msgs.length; i++) {
        const m = client.msgs[i]!;
        if (i >= start - 1 && pred(m)) {
          clearInterval(timer);
          resolve(m);
          return;
        }
      }
    }, 10);
    setTimeout(() => {
      clearInterval(timer);
      reject(new Error("waitForMsg timeout"));
    }, timeoutMs);
  });
}

let server: RunningServer;
let port: number;

test.before(async () => {
  server = await startServer({ port: 0, store: new MemoryStore() });
  port = server.port;
});

test.after(async () => {
  await server.close();
});

test("health 接口", async () => {
  const res = await fetch(`http://127.0.0.1:${port}/health`);
  const data = (await res.json()) as { ok: boolean };
  assert.equal(data.ok, true);
});

test("完整联机流程：建房/加入/准备/开局/出牌/质疑/点爆/结算/吃瓜席", async () => {
  const a = await connect(port, "阿大");
  const b = await connect(port, "阿二");
  const c = await connect(port, "阿三");

  a.send({ t: "create", d: { s: 2 } });
  const va = await a.waitFor((v) => v.sz === 1 && v.ht !== undefined);
  const code = va.cd;
  assert.equal(code.length, 4);

  b.send({ t: "join", d: { c: code } });
  await b.waitFor((v) => v.sz === 2);
  await a.waitFor((v) => v.sz === 2);

  // 第三人满员 → 吃瓜席
  c.send({ t: "join", d: { c: code } });
  const vc = await c.waitFor((v) => v.sp.length === 1 && v.ys === -1);
  assert.equal(vc.ys, -1);

  // 未准备不能开
  a.send({ t: "start" });
  await waitForMsg(a, (m) => m.t === "err" && m.d.c === "READY");

  a.send({ t: "ready", d: { r: 1 } });
  b.send({ t: "ready", d: { r: 1 } });
  await a.waitFor((v) => v.pl.every((p) => p.r === 1));

  b.send({ t: "start" });
  await waitForMsg(b, (m) => m.t === "err" && m.d.c === "HOST");
  a.send({ t: "start" });

  const started = await a.waitFor((v) => v.ph === "PLAYER_TURN");
  assert.equal(started.hand.length, 5);
  assert.ok(started.tc >= 1 && started.tc <= 3);
  assert.equal(started.pl.length, 2);

  // 等当前行动玩家视角（a 或 b）
  const clients = [a, b];
  let cur = started.cs;
  let curClient = cur === started.ys ? a : b;
  // 找当前玩家的客户端：view.ys === cs
  for (const cl of clients) {
    const v = await cl.waitFor((v) => v.ph === "PLAYER_TURN");
    if (v.ys === v.cs) {
      curClient = cl;
      cur = v.cs;
    }
  }
  const curView = curClient.view()!;
  assert.equal(curView.ys, curView.cs);
  const otherClient = curClient === a ? b : a;

  // 出 1 张牌
  curClient.send({ t: "play", d: { i: [0] } });
  const chalView = await otherClient.waitFor((v) => (v.ph === "PLAYER_TURN" || v.ph === "FORCE_CHALLENGE") && v.cs === v.ys && v.lp?.c === 1);
  assert.equal(chalView.lp?.c, 1);
  assert.equal(chalView.cs, chalView.ys);

  // 广播事件中不含真实牌面
  const playEv = a.msgs.find((m) => m.t === "ev" && m.d.k === "play");
  assert.ok(playEv && playEv.t === "ev" && playEv.d.k === "play");
  assert.equal("cards" in playEv.d, false);

  // 出牌者已交回合，不能替下家抓包
  curClient.send({ t: "chal" });
  await waitForMsg(curClient, (m) => m.t === "err" && m.d.c === "BAD_CHAL");

  if (chalView.ph === "FORCE_CHALLENGE") {
    await waitForMsg(otherClient, (m) => m.t === "ev" && m.d.k === "force");
  }
  otherClient.send({ t: "chal" });
  await otherClient.waitFor((v) => v.ph === "PUNISH_FIRECRACKER");

  const punishView = await a.waitFor((v) => v.ph === "PUNISH_FIRECRACKER");
  const ps = punishView.ps;
  assert.notEqual(ps, -1);
  const punishMe = punishView.pl.find((p) => p.s === ps)?.u;
  const punishClient = punishMe === a.view()!.me ? a : b;
  const pv = await punishClient.waitFor((v) => v.ph === "PUNISH_FIRECRACKER" && v.ps === v.ys);
  assert.equal(pv.pl.find((p) => p.s === pv.ys)?.f, 6);

  // 非受罚者不能点
  const notPunish = punishClient === a ? b : a;
  notPunish.send({ t: "pop", d: { i: 0 } });
  await waitForMsg(notPunish, (m) => m.t === "err" && m.d.c === "BAD_POP");

  const roundBefore = pv.rn;
  punishClient.send({ t: "pop", d: { i: 0 } });
  const afterPop = await a.waitFor((v) => v.ph === "PUNISH_FIRECRACKER" || v.ph === "RESOLVE");
  // 继续等待 RESOLVE 或下一小局
  const popEv = await waitForMsg(punishClient, (m) => m.t === "ev" && m.d.k === "pop");
  assert.ok(popEv.t === "ev" && popEv.d.k === "pop");
  assert.equal(popEv.d.left, 5);
  assert.equal(popEv.d.s, ps);

  // 若没炸：进入 RESOLVE → 下一小局；若炸并且只剩 1 人：直接 GAME_SETTLE
  if (popEv.d.boom === 0) {
    const next = await a.waitFor((v) => v.rn === roundBefore + 1 && v.ph === "PLAYER_TURN", 5000);
    assert.equal(next.hand.length, 5);
    for (const p of next.pl) {
      assert.equal(p.a, 1);
    }
    // 小局开始了，测试结束前双方离开
    a.send({ t: "leave" });
    b.send({ t: "leave" });
    await waitForMsg(c, (m) => m.t === "ev" && m.d.k === "leave");
  } else {
    const over = await a.waitFor((v) => v.ph === "GAME_SETTLE", 5000);
    assert.ok(over.wn);
    assert.equal(over.rk?.length, 2);
    assert.equal(over.rk?.find((r) => r.pl === 1)?.u, over.wn);
  }
  void afterPop;
  a.close();
  b.close();
  c.close();
});

test("协议边界：旧客户端请求 5/6 人房返回 BAD_SIZE，不进入匹配/开房", async () => {
  const a = await connect(port, "旧客户端");
  a.send({ t: "quick", d: { s: 5 } });
  await waitForMsg(a, (m) => m.t === "err" && m.d.c === "BAD_SIZE");
  a.send({ t: "create", d: { s: 6 } });
  await waitForMsg(a, (m) => m.t === "err" && m.d.c === "BAD_SIZE");
  a.send({ t: "quick", d: { s: 4 } });
  const v = await a.waitFor((v) => v.ph === "PLAYER_TURN", 4000);
  assert.equal(v.cap, 4);
  assert.equal(v.pl.filter((p) => p.b === 1).length, 3);
  assert.deepEqual(new Set(v.pl.filter((p) => p.b === 1).map((p) => p.pid)), new Set(["laodun", "huniu", "houqi"]));
  a.close();
});

test("邀请码加入不存在的房间返回 NO_ROOM；非法 JSON 返回 BAD_JSON", async () => {
  const a = await connect(port, "路人甲");
  a.send({ t: "join", d: { c: "ZZZZ" } });
  await waitForMsg(a, (m) => m.t === "err" && m.d.c === "NO_ROOM");
  a.ws.send("not-json");
  await waitForMsg(a, (m) => m.t === "err" && m.d.c === "BAD_JSON");
  a.close();
});

test("单人 1 秒匹配生肖守夜人并自动开局", async () => {
  const a = await connect(port, "单人");
  const t0 = Date.now();
  a.send({ t: "quick", d: { s: 4 } });
  const v = await a.waitFor((v) => v.ph === "PLAYER_TURN", 4000);
  const elapsed = Date.now() - t0;
  assert.ok(elapsed >= 950 && elapsed < 3500, `elapsed=${elapsed}`);
  assert.equal(v.sz, 4);
  assert.equal(v.cap, 4);
  assert.equal(v.pl.filter((p) => p.b === 1).length, 3, "3 个生肖守夜人补齐");
  assert.equal(v.hand.length, 5);
  a.close();
});

test("房主单人开桌自动补 AI；结束对局回 LOBBY 可重开", async () => {
  const a = await connect(port, "单人房主");
  a.send({ t: "create", d: { s: 4 } });
  await a.waitFor((v) => v.sz === 1);
  a.send({ t: "start" });
  const started = await a.waitFor((v) => v.ph === "PLAYER_TURN");
  assert.equal(started.pl.length, 4);
  assert.equal(started.pl.filter((p) => p.b === 1).length, 3);
  a.send({ t: "abort" });
  await a.waitFor((v) => v.ph === "LOBBY");
  a.send({ t: "start" });
  const again = await a.waitFor((v) => v.ph === "PLAYER_TURN");
  assert.equal(again.rn, 1);
  a.close();
});

test("断线重连：同一 token 重新登录恢复到原房间与小局", async () => {
  const store = new MemoryStore();
  const s2 = await startServer({ port: 0, store });
  try {
    const a = await connect(s2.port, "重连者");
    a.send({ t: "create", d: { s: 4 } });
    const va = await a.waitFor((v) => v.sz === 1);
    const hello = a.msgs.find((m) => m.t === "hello");
    assert.ok(hello && hello.t === "hello");
    const tk = hello.d.tk;
    const rid = va.id;
    a.send({ t: "ready", d: { r: 1 } });
    const readyView = await a.waitFor((v) => v.pl.some((p) => p.u === hello.d.u && p.r === 1));
    assert.equal(readyView.ys, 0);
    // 补满 AI 并开局
    const room = s2.hub.rooms.get(rid)!;
    s2.hub.fillAi(room, 4);
    assert.equal(room.startGame(hello.d.u), true);
    const before = await a.waitFor((v) => v.ph === "PLAYER_TURN");
    const handBefore = [...before.hand];
    const roundBefore = before.rn;
    // 模拟网络掉线（不发送 leave）
    a.close();
    await new Promise((r) => setTimeout(r, 150));
    assert.equal(room.seatOf(hello.d.u)?.online, false);
    assert.equal(room.seatOf(hello.d.u)?.auto, true);
    // 用同一 token 重连
    const a2 = await connect(s2.port, "重连者", tk);
    const back = await a2.waitFor((v) => v.id === rid);
    assert.equal(back.me, hello.d.u);
    assert.equal(room.seatOf(hello.d.u)?.online, true);
    assert.equal(room.seatOf(hello.d.u)?.auto, false);
    // AI 可能在掉线期间出手，牌面可能变化；但若还处于首局同一轮且未轮到，应保持或至少结构一致
    assert.ok(back.rn >= roundBefore);
    if (back.rn === roundBefore) assert.equal(back.hand.length, handBefore.length);
    a2.close();
  } finally {
    await s2.close();
  }
});

test("act/react：非对局阶段返回明确错误码，非法字段不崩溃", async () => {
  const a = await connect(port, "社交校验");
  a.send({ t: "create", d: { s: 2 } });
  await a.waitFor((v) => v.sz === 1);
  a.send({ t: "act", d: { a: "slap" } });
  await waitForMsg(a, (m) => m.t === "err" && m.d.c === "BAD_ACT");
  a.send({ t: "react", d: { r: "blame" } });
  await waitForMsg(a, (m) => m.t === "err" && m.d.c === "BAD_REACT");
  a.ws.send(JSON.stringify({ t: "act", d: null }));
  await waitForMsg(a, (m) => m.t === "err" && m.d.c === "BAD_ACT");
  a.close();
});
