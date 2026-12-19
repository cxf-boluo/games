// 导演层 + 社交演出的纯逻辑冒烟测试（无 wx / Canvas 依赖）。
// 覆盖：eid 去重/乱序/缓冲、优先级队列、输入锁与超时释放、服务端时间对齐、重连恢复 ig、动作冷却、收尾三选一。
import assert from "node:assert/strict";
import { Director, DIRECTOR_BEATS, normalizeEvent } from "../js/director.js";
import {
  Social,
  ACTIONS,
  QUICK_PHRASES,
  REACTIONS,
  actionById,
  reactionById,
  phraseById,
  actBubble,
  reactBubble,
} from "../js/social.js";

let fake = 1000;
const now = () => fake;

// ---------- 1. eid 去重 / 保序 ----------
{
  const beats = [];
  const d = new Director({ now, onBeat: (b) => beats.push(b) });
  // 信封事件：{t:"ev", eid, at, d:{k}} 与裸事件都要支持
  assert.equal(d.ingestEvent({ t: "ev", eid: 1, at: 0, d: { k: "play", s: 1, c: 1 } }), "accepted");
  assert.equal(d.ingestEvent({ t: "ev", eid: 1, at: 0, d: { k: "play", s: 1, c: 1 } }), "duplicate", "同 eid 去重");
  assert.equal(d.ingestEvent({ k: "play", eid: 2, s: 2, c: 2 }), "accepted", "连续 eid 直接接受");
  assert.equal(d.ingestEvent({ k: "play", eid: 4, s: 2, c: 2 }), "buffered", "跳号先缓冲");
  assert.equal(d.ingestEvent({ k: "play", eid: 5, s: 2, c: 2 }), "buffered", "更后的号也缓冲");
  assert.equal(d.ingestEvent({ k: "turn", eid: 3, s: 3 }), "accepted", "补上 3 后接续");
  // 3 接受后会 flush 4、5（3→4→5 连续）
  assert.equal(d.lastEid, 5, "应按顺序推进到 5");
  // 迟到旧事件丢弃
  assert.equal(d.ingestEvent({ k: "play", eid: 2, s: 9 }), "duplicate", "迟到的旧 eid 不重放");
  d.clear();
  assert.equal(beats.length > 0, true);
  assert.equal(normalizeEvent({ t: "ev", eid: 5, d: { k: "win", s: 0 } }).k, "win");
}

// ---------- 2. 乱序缺口超过宽限强制放行，不永久卡死 ----------
{
  fake = 5000;
  const beats = [];
  const accepted = [];
  const d = new Director({
    now,
    reorderGraceMs: 180,
    onBeat: (b) => beats.push(b),
    onAccepted: (ev, status) => accepted.push({ k: ev.k, eid: ev.eid, status }),
  });
  assert.equal(d.ingestEvent({ k: "play", eid: 1 }), "accepted");
  assert.equal(d.ingestEvent({ k: "chal", eid: 3 }), "buffered");
  assert.deepEqual(accepted.map((x) => x.eid), [1], "缓冲事件放行前不触发副作用");
  d.tick(fake);
  assert.equal(d.queued().some((b) => b.kind === "chal"), false, "宽限期内不乱序放行");
  assert.equal(d.hold.size, 1, "缺口事件仍在缓冲");
  fake += 200;
  d.tick(fake);
  assert.equal(d.queued().some((b) => b.kind === "chal"), true, "缺口超时后强制放行进队列");
  assert.deepEqual(accepted.map((x) => x.eid), [1, 3], "宽限强制放行必须重放 accepted 副作用");
  assert.equal(d.hold.size, 0, "缓冲已清空");
  // 当前 play 结束后轮到 chal（chal 优先级高于队列里的其他事件）
  fake += DIRECTOR_BEATS.play.dur;
  d.tick(fake);
  assert.equal(d.active.kind, "chal", "被放行的是缓冲的最小 eid 事件");
}

// ---------- 2b. 缺口补齐：连续放行每个事件，副作用按 eid 顺序各触发一次 ----------
{
  fake = 6500;
  const accepted = [];
  const d = new Director({ now, onAccepted: (ev) => accepted.push(ev.eid) });
  assert.equal(d.ingestEvent({ k: "play", eid: 1 }), "accepted");
  assert.equal(d.ingestEvent({ k: "act", eid: 3, s: 1, a: "slap" }), "buffered");
  assert.equal(d.ingestEvent({ k: "react", eid: 4, s: 2, r: "blame" }), "buffered");
  assert.equal(d.ingestEvent({ k: "turn", eid: 2, s: 2 }), "accepted");
  assert.deepEqual(accepted, [1, 2, 3, 4], "补包后 2/3/4 依次放行，不吞 act/react 副作用");
  assert.equal(d.ingestEvent({ k: "act", eid: 3, s: 1, a: "slap" }), "duplicate");
  assert.deepEqual(accepted, [1, 2, 3, 4], "重复事件不二次触发副作用");
}

// ---------- 3. 节拍优先级：chal 压过 play，且逐个演出 ----------
{
  fake = 10_000;
  const beats = [];
  const d = new Director({ now, onBeat: (b) => beats.push(b) });
  d.ingestEvent({ k: "play", eid: 1 });
  d.ingestEvent({ k: "act", eid: 2, s: 1, a: "slap" });
  d.ingestEvent({ k: "chal", eid: 3, s: 1, ps: 2, ok: 1, cards: [1] });
  assert.equal(d.active.kind, "play");
  assert.equal(d.queued().length, 2);
  assert.deepEqual(d.queued().map((b) => b.kind), ["chal", "act"], "chal 优先级高于 act");
  // 推进若干毫秒：play 结束后先上 chal
  fake += DIRECTOR_BEATS.play.dur + 1;
  d.tick(fake);
  assert.equal(d.active.kind, "chal");
  assert.equal(d.inputLocked(fake), true, "开牌节拍锁输入");
  assert.equal(d.lockRemainingMs(fake) > 0, true);
  // 开牌节拍结束自动解锁并继续下一个
  fake += DIRECTOR_BEATS.chal.dur;
  d.tick(fake);
  assert.equal(d.inputLocked(fake), false, "节拍结束自动解锁");
  assert.equal(d.active.kind, "act");
  fake += DIRECTOR_BEATS.act.dur;
  d.tick(fake);
  assert.equal(d.active, null, "队列演完后空闲");
}

// ---------- 4. 超时兜底：pop 丢失不永久锁屏 ----------
{
  fake = 20_000;
  const d = new Director({ now });
  d.ingestEvent({ k: "ignite", eid: 1, s: 1, i: 0, dur: 1050 });
  assert.equal(d.inputLocked(fake), true);
  d.tick(fake + 500);
  assert.equal(d.inputLocked(fake + 500), true);
  d.tick(fake + 1050); // ignite 到点自动结束
  assert.equal(d.inputLocked(fake + 1050), false, "ignite 到点自动解锁，pop 丢了也不会卡死");
  assert.equal(d.active, null);
}

// ---------- 5. 服务端时间对齐：迟到事件只演剩余时长，过期跳过 ----------
{
  fake = 50_000;
  const beats = [];
  const d = new Director({ now, onBeat: (b) => beats.push(b) });
  // 服务端 400ms 前就发了 ignite（总长 1050ms）
  d.ingestEvent({ k: "ignite", eid: 1, s: 1, i: 0, at: fake - 400, dur: 1050 });
  assert.equal(beats.length, 1);
  assert.equal(d.active.dur, 650, "迟到事件只演剩余 650ms");
  d.clear("test");

  // 已经过去 2000ms 的事件：直接跳过，不重演
  const beats2 = [];
  const d2 = new Director({ now, onBeat: (b) => beats2.push(b) });
  d2.ingestEvent({ k: "ig", eid: 1 });
  d2.clear("test");
  d2.ingestEvent({ k: "ignite", eid: 1, s: 1, i: 0, at: fake - 3000, dur: 1050 });
  assert.equal(beats2.length, 0, "过期事件跳过，不重演");
  assert.equal(d2.active, null);
}

// ---------- 6. 重连：applyView 丢弃旧节拍 + 恢复 ig 悬念 ----------
{
  fake = 70_000;
  const beats = [];
  const d = new Director({ now, onBeat: (b) => beats.push(b) });
  d.ingestEvent({ k: "chal", eid: 1 });
  assert.equal(d.active.kind, "chal");
  // 重连落在引线燃烧中：ig 带 at/dur，已经燃了 300ms
  const view = {
    ph: "PUNISH_FIRECRACKER",
    ig: { s: 1, i: 2, at: fake - 300, dur: 1050 },
    pl: [],
  };
  const restored = d.applyView(view, fake);
  assert.ok(restored);
  assert.equal(restored.kind, "ignite");
  assert.equal(restored.restored, true);
  assert.equal(restored.dur, 750, "恢复后按服务端时间只演剩余 750ms");
  assert.equal(d.active.kind, "ignite");
  assert.equal(d.queued().length, 0, "旧的排队节拍被丢弃");
  // 重连在普通阶段：不会补播旧节拍
  const d2 = new Director({ now });
  assert.equal(d2.applyView({ ph: "PLAYER_TURN", cs: 0 }, fake), null);
  assert.equal(d2.active, null);
  // ig 已经过期：不恢复
  const d3 = new Director({ now });
  assert.equal(d3.applyView({ ph: "PUNISH_FIRECRACKER", ig: { s: 0, i: 0, at: fake - 5000, dur: 1050 } }, fake), null);
}

// ---------- 7. 社交：动作列表/冷却 ----------
{
  const social = new Social({ now: () => fake });
  assert.equal(ACTIONS.length, 7, "7 个动作");
  assert.deepEqual(ACTIONS.map((a) => a.id), ["slap", "shrug", "fist", "eyeroll", "seeds", "toast", "cough"]);
  assert.equal(QUICK_PHRASES.length >= 4, true);
  assert.equal(REACTIONS.length, 3, "认栽/甩锅/装傻");
  assert.equal(reactionById("admit").id, "admit");
  assert.equal(actionById("slap").label, "拍桌");
  assert.equal(phraseById("again").text, "再来！");
  fake = 100_000;
  const first = social.tryAct("slap");
  assert.equal(first.ok, true);
  assert.deepEqual(first.msg, { t: "act", d: { a: "slap" } });
  const blocked = social.tryAct("toast");
  assert.equal(blocked.ok, false, "冷却中不能再发");
  assert.equal(blocked.reason, "cooldown");
  assert.equal(blocked.remainingMs > 0, true);
  fake += 2001;
  assert.equal(social.tryAct("toast").ok, true, "冷却后可再发");
  assert.equal(social.tryAct("nope").reason, "unknown");
}

// ---------- 8. 社交：收尾三选一/超时默认认栽 ----------
{
  fake = 200_000;
  const social = new Social({ now: () => fake });
  social.beginReactWindow("r:rn:ps", fake);
  assert.equal(social.canReact(fake), true);
  const r = social.tryReact("blame");
  assert.equal(r.ok, true);
  assert.deepEqual(r.msg, { t: "react", d: { r: "blame" } });
  assert.equal(social.tryReact("admit").ok, false, "只能提交一次");
  assert.equal(social.tryReact("admit").reason, "already");
  // 新窗口 + 超时 → 默认认栽
  social.beginReactWindow("r:rn:ps2", fake);
  fake += 1300;
  assert.equal(social.canReact(fake), false, "超时窗口关闭");
  const expired = social.expireReact(fake);
  assert.ok(expired);
  assert.equal(expired.msg.d.r, "admit", "超时默认认栽");
  assert.equal(social.expireReact(fake), null, "默认只提交一次");
  // 窗口关闭后不再接受手动选择
  assert.equal(social.tryReact("fool").ok, false);
}

// ---------- 9. 社交：广播描述与人物覆盖气泡 ----------
{
  const social = new Social({ now: () => fake });
  const d1 = social.describeEvent({ k: "act", s: 2, a: "slap" });
  assert.equal(d1.kind, "act");
  assert.equal(d1.bubble, "啪！");
  assert.equal(d1.dur > 0, true);
  const d2 = social.describeEvent({ k: "react", s: 1, r: "fool", pid: "laodun" });
  assert.equal(d2.kind, "react");
  assert.equal(d2.bubble, "啊？俺聋，没听清……", "按生肖人物覆盖气泡");
  assert.equal(reactBubble("blame", "houqi"), "是虎妞姐逼我这么说的！");
  assert.equal(reactBubble("blame"), "是他教我的！");
  assert.equal(actBubble("slap", "自定义气泡"), "自定义气泡");
  assert.equal(social.describeEvent({ k: "play", s: 1 }), null);
}

console.log("DIRECTOR SMOKE OK");
