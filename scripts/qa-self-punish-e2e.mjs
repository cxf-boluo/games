// 真实 Room + App 的「自己被拆穿 → 三选一 → 点引线 → 揭晓」全链路验收。
// 运行：node scripts/qa-self-punish-e2e.mjs
// 参数：QA_PLAYERS=2|3|4、QA_BRANCH=boom|safe、QA_W/QA_H/QA_SAFE_TOP、QA_OUT。
// 不依赖真实网络/真机；用同一份 Room 状态机 + 同一份 App 控制器，假时钟只驱动服务端定时器。
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const BASE = 6_000_000_000_000;
let cnow = BASE;
const realNow = Date.now;
Date.now = () => cnow;

const W = Number(process.env.QA_W || 390);
const H = Number(process.env.QA_H || 844);
const safeTop = Number(process.env.QA_SAFE_TOP || 44);
const PLAYERS = Math.max(2, Math.min(4, Number(process.env.QA_PLAYERS || 4)));
const BRANCH = process.env.QA_BRANCH === "safe" ? "safe" : "boom";
const grad = { addColorStop() {} };
let stack = [{ tx: 0, ty: 0 }];
let imgs = [];
let texts = [];
const cur = () => stack[stack.length - 1];
const ctx = {
  fillStyle: "", strokeStyle: "", lineWidth: 0, font: "", textAlign: "", textBaseline: "",
  globalAlpha: 1, shadowColor: "", shadowBlur: 0, shadowOffsetY: 0,
  scale() {}, clearRect() {}, fillRect() {}, beginPath() {}, closePath() {}, fill() {}, stroke() {},
  moveTo() {}, lineTo() {}, arcTo() {}, arc() {}, ellipse() {}, quadraticCurveTo() {},
  bezierCurveTo() {}, setLineDash() {}, clip() {}, createPattern() { return null; },
  translate(x, y) { cur().tx += x; cur().ty += y; }, rotate() {},
  fillText(s, x, y) { texts.push({ s: String(s), x: x + cur().tx, y: y + cur().ty }); }, strokeText() {},
  measureText(s) { return { width: String(s).length * 10 }; },
  createLinearGradient() { return grad; }, createRadialGradient() { return grad; },
  save() { stack.push({ ...cur() }); }, restore() { if (stack.length > 1) stack.pop(); },
  drawImage(img, ...a) {
    // 8 参数形式：源图裁剪(x,y,w,h) + 目标位置(dx,dy,dw,dh)
    if (a.length === 8) imgs.push({ x: a[4] + cur().tx, y: a[5] + cur().ty, w: a[6], h: a[7], src: img._src });
  },
};
const makeImg = () => ({
  width: 384, height: 480, onload: null, onerror: null,
  set src(v) { this._src = v; if (this.onload) this.onload(); },
  get src() { return this._src; },
});
const touch = {};
const sent = [];
globalThis.wx = {
  createCanvas() { return { getContext() { return ctx; } }; },
  getWindowInfo() { return { screenWidth: W, screenHeight: H, pixelRatio: 2, safeArea: { top: safeTop } }; },
  getAppBaseInfo() { return { platform: "devtools" }; },
  getMenuButtonBoundingClientRect() { return { bottom: safeTop + 24 }; },
  onTouchStart(fn) { touch.start = fn; },
  onTouchMove(fn) { touch.move = fn; },
  onTouchEnd(fn) { touch.end = fn; },
  onTouchCancel(fn) { touch.cancel = fn; },
  onShow() {}, getLaunchOptionsSync() { return {}; }, showShareMenu() {}, onShareAppMessage() {},
  getStorageSync() { return {}; }, setStorageSync() {}, setClipboardData() {}, showModal() {},
  createInnerAudioContext() {
    return { src: "", loop: false, currentTime: 0, volume: 1, stop() {}, play() {}, onError() {}, destroy() {} };
  },
  vibrateShort() {}, vibrateLong() {},
  createImage() { return makeImg(); },
  connectSocket() {
    return { onOpen() {}, onClose() {}, onError() {}, onMessage() {}, send() {}, close() {} };
  },
};
globalThis.requestAnimationFrame = () => 0;

const { Room } = await import("../server/src/room.ts");
const { App } = await import("../js/app.js");
const sprite3d = (await import("../js/sprite3d.js")).default;

function overlap(a, b) {
  return !!a && !!b && a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function screenButtons() {
  return (app.ui.buttons || []).filter((b) => b.color !== "transparent" && b.rect);
}

function tap(label) {
  const b = screenButtons().find((x) => x.label === label && x.enabled !== false);
  assert.ok(b, `按钮不存在或禁用：${label}`);
  const x = b.rect.x + b.rect.w / 2;
  const y = b.rect.y + b.rect.h / 2;
  // 与真实 UI.handleTouch 一致：从后往前取最上层命中（后绘制者覆盖先绘制者）。
  const top = [...app.ui.buttons].reverse().find((q) => q.rect && x >= q.rect.x && x <= q.rect.x + q.rect.w && y >= q.rect.y && y <= q.rect.y + q.rect.h);
  assert.ok(top, `点 ${label} 没有命中任何按钮`);
  assert.equal(top.label, label, `点 ${label} 的实际落点被 ${top.label} 抢走`);
  assert.notEqual(top.enabled, false, `按钮 ${label} 实际禁用`);
  touch.start({ touches: [{ clientX: x, clientY: y }] });
  app.tick();
  touch.end({ changedTouches: [{ clientX: x, clientY: y }] });
  return b;
}

function drawFrame() {
  stack = [{ tx: 0, ty: 0 }];
  imgs = [];
  texts = [];
  app.tick();
  app.draw();
}

const app = new App(wx.createCanvas(), ctx, W, H, safeTop);
app.start();
app.rulesOpen = false;
app.rulesSeen = true;
app.net.connected = true;
app.net.ws = {
  readyState: 1,
  send(o) {
    const msg = JSON.parse(o.data);
    sent.push(msg);
    const uid = "u0";
    if (msg.t === "react") room.react(uid, msg.d?.r);
    if (msg.t === "pop") room.pop(uid, msg.d?.i);
  },
};
await new Promise((r) => setTimeout(r, 5));
sprite3d.reset();

const timers = [];
const clock = {
  now: () => cnow,
  setTimer(ms, fn) {
    const t = { at: cnow + ms, fn, dead: false };
    timers.push(t);
    return () => { t.dead = true; };
  },
};
function advance(ms) {
  const end = cnow + ms;
  let guard = 0;
  while (guard++ < 1000) {
    const due = timers.filter((t) => !t.dead && t.at <= end).sort((a, b) => a.at - b.at)[0];
    if (!due) break;
    cnow = Math.max(cnow, due.at);
    due.dead = true;
    timers.splice(timers.indexOf(due), 1);
    due.fn();
    drawFrame();
  }
  cnow = end;
  drawFrame();
}

let serverEid = 0;
const eventLog = [];
let room;
const roomSink = {
  event(r, e) {
    serverEid++;
    const wrapped = { ...e, t: "ev", eid: serverEid, at: cnow };
    eventLog.push({ k: e.k, at: cnow - BASE, eid: serverEid });
    app.net.emit("ev", wrapped);
  },
  snapshot(r) { app.net.emit("room", r.viewFor("u0")); },
  settled() {},
};
room = new Room({
  id: "r-qa-self",
  code: "QA01",
  size: PLAYERS,
  hostUid: "u0",
  rng: () => 0.1,
  clock,
  lastLightMs: 1800,
  sink: roomSink,
});
room.addPlayer("u0", "我", { ai: false, online: true });
const roster = [
  ["u1", "老墩", "laodun"],
  ["u2", "虎妞", "huniu"],
  ["u3", "猴七", "houqi"],
];
for (let i = 1; i < PLAYERS; i++) {
  const [uid, name, pid] = roster[i - 1];
  room.addPlayer(uid, name, { ai: true, online: true, pid });
}
for (const s of room.seats) s.auto = false;
assert.equal(room.startGame("u0"), true, "真实 Room 开局成功");
room.clearTimers();
// 开局卷轴 3 秒只用于叙事；对局仍真实存在。推进到卷轴结束，避免假时钟脚本在叙事展示中误判“锁输入”。
advance(3200);
app.storyIntroUntil = 0;
// 稳定地造“我吹假牌被老墩抓包”的惩罚场景：
// 真实经过 u0 play（假牌）→ 当前轮到 u1 → 老墩 chal；惩罚位必须是 u0（ps === ys）。
room.phase = "PLAYER_TURN";
room.currentSeat = 0;
room.deadline = cnow + 8000;
const badIdx = room.seats[0].hand.findIndex((c) => c !== room.targetCard && c !== 4);
assert.ok(badIdx >= 0, "初始手牌里存在可用来吹牛的假牌");
sent.length = 0;
room.play("u0", [badIdx]);
room.clearTimers();
advance(700);
// 老墩（AI 座位 1）真实抓包，抓包对象是刚出假牌的我。
assert.equal(room.currentSeat, 1, "出牌后轮到老墩");
const t0 = cnow;
assert.equal(room.chal("u1"), true, "老墩抓包成功调用");
drawFrame();
advance(1619);
assert.equal(app.view.ph, "PUNISH_FIRECRACKER", "chal 后进入惩罚阶段");
assert.equal(app.view.ps, app.view.ys, "ps === ys：玩家自己是 punished seat");
assert.equal(app.view.rv && app.view.rv.ok, 1, "抓包揭晓抓个正着");
assert.ok(app.fx.reveal != null || app.director.current()?.kind === "punish", "翻牌后仍有破功演出节拍");

advance(201); // t0 + 1820ms：服务端 react window 开启
assert.ok(app.social.canReact(cnow), "1820ms 后我方三选一窗口开启");
drawFrame();
const reactButtons = screenButtons().filter((b) => ["认栽", "甩锅", "装傻"].includes(b.label));
assert.equal(reactButtons.length, 3, "三选一按钮全部出现");
assert.equal(screenButtons().filter((b) => ["拍桌", "摊手", "抱拳", "瞪眼", "瓜子", "举杯", "咳嗽"].includes(b.label)).length, 0, "三选一期间动作栏退出，不留下重叠命中区");
assert.ok(screenButtons().filter((b) => /^第 \d+ 根$/.test(b.label)).every((b) => b.enabled === false), "三选一期间引线按钮先锁住，不能抢点");
const reactBounds = { x: reactButtons[0].rect.x, y: Math.min(...reactButtons.map((b) => b.rect.y)), w: reactButtons[2].rect.x + reactButtons[2].rect.w - reactButtons[0].rect.x, h: reactButtons[0].rect.h };
const reactTop = Math.min(...reactButtons.map((b) => b.rect.y));
const reactBottom = Math.max(...reactButtons.map((b) => b.rect.y + b.rect.h));
for (const [seat, r] of Object.entries(app.ui.anchors.seats)) {
  if (Number(seat) === app.view.ys) continue; // 0 号是我自己的角色落点锚（不是对手座位卡）
  assert.equal(overlap(reactBounds, r), false, `${W}x${H} 三选一面板与座位 ${seat} 重叠`);
}
const screenState = {
  t: cnow - BASE,
  ph: app.view.ph,
  ps: app.view.ps,
  ys: app.view.ys,
  reactBounds,
  seatRects: Object.fromEntries(Object.entries(app.ui.anchors.seats).map(([k, v]) => [k, v])),
  buttons: screenButtons().map((b) => ({ label: b.label, rect: b.rect })),
};
const report = { target: { room: "r-qa-self", seat: "u0", ps: 0, ys: 0, players: PLAYERS, branch: BRANCH }, snapshots: {}, steps: {} };
report.snapshots.reactOpen = screenState;

// 三选一：点击真实的「甩锅」命中区
sent.length = 0;
tap("甩锅");
const reactMsg = sent.find((m) => m.t === "react");
assert.ok(reactMsg && reactMsg.d.r === "blame", "点击三选一发送 react/blame");
assert.equal(room.reactState?.r, "blame", "服务端接受甩锅表态");
assert.equal(app.social.canReact(cnow), false, "提交后三选一窗口立即关闭");
advance(500);
assert.equal(room.reactState.r, "blame", "服务端广播 react 后状态保持甩锅");
assert.ok(screenButtons().filter((b) => /^第 \d+ 根$/.test(b.label)).every((b) => b.enabled === true), "提交表态后引线按钮恢复可用");
report.steps.react = { label: "甩锅", event: reactMsg.d.r, server: room.reactState?.r, openAfter: app.social.canReact(cnow) };

// 点引线前先确认 6 个按钮布局与命中
const beforePop = room.reactState;
advance(850);
drawFrame();
const fuseBtns = screenButtons().filter((b) => /^第 \d+ 根$/.test(b.label));
assert.equal(fuseBtns.length, 6, "自己受罚时有 6 根引线");
for (let i = 0; i < fuseBtns.length; i++) {
  for (let j = i + 1; j < fuseBtns.length; j++) {
    assert.equal(overlap(fuseBtns[i].rect, fuseBtns[j].rect), false, `引线按钮 ${i} 与 ${j} 不相撞`);
  }
}
const fuseBounds = { x: Math.min(...fuseBtns.map((b) => b.rect.x)), y: Math.min(...fuseBtns.map((b) => b.rect.y)), w: Math.max(...fuseBtns.map((b) => b.rect.x + b.rect.w)) - Math.min(...fuseBtns.map((b) => b.rect.x)), h: Math.max(...fuseBtns.map((b) => b.rect.y + b.rect.h)) - Math.min(...fuseBtns.map((b) => b.rect.y)) };
for (const [seat, r] of Object.entries(app.ui.anchors.seats)) {
  if (Number(seat) === app.view.ys) continue;
  assert.equal(overlap(fuseBounds, r), false, `${W}x${H} 引线网格与座位 ${seat} 重叠`);
}
report.snapshots.beforePop = {
  t: cnow - BASE,
  ph: app.view.ph,
  fuses: fuseBtns.map((b) => ({ label: b.label, rect: b.rect, enabled: b.enabled })),
  table: app.ui.anchors.table,
  stage: app.ui.anchors.stage,
  fuseBounds,
  seatRects: Object.fromEntries(Object.entries(app.ui.anchors.seats).map(([k, v]) => [k, v])),
  perfActive: sprite3d.currentPerformance("laodun")?.state || null,
};

sent.length = 0;
const boomIdx = room.seats[0].firecrackers.indexOf(1);
const safeIdx = room.seats[0].firecrackers.indexOf(0);
assert.ok(boomIdx >= 0, "真实 firecrackers 中存在炸药索引");
assert.ok(safeIdx >= 0, "真实 firecrackers 中存在哑炮索引");
const clickIdx = BRANCH === "boom" ? boomIdx : safeIdx;
const clickLabel = `第 ${clickIdx + 1} 根`;
tap(clickLabel);
const popMsg = sent.find((m) => m.t === "pop");
assert.ok(popMsg && popMsg.d.i === clickIdx, `点击 ${clickLabel} 发送 pop i=${clickIdx}`);
assert.ok(app.pendingPop > 0 && app.fx.ignite, "本地立即进入引线悬念（零延迟手感）");
assert.ok(room["pendingPop"] || room.deadline >= cnow, "服务端已锁定 pendingPop");
advance(550);
assert.ok(app.fx.ignite && app.fuseState?.active, "燃烧中火花/引线仍活跃");
// 燃烧阶段允许主角表演退场，但引线按钮必须仍锁定、不能二次点击。
assert.ok(screenButtons().filter((b) => /^第 \d+ 根$/.test(b.label)).every((b) => b.enabled === false), "燃烧中引线网格锁住防连点");
report.snapshots.burning = {
  t: cnow - BASE,
  ignite: app.fx.ignite && { index: app.fx.ignite.index, dur: app.fx.ignite.dur },
  fuse: app.fuseState && { index: app.fuseState.index, active: app.fuseState.active },
  pendingPop: app.pendingPop,
  perf: sprite3d.currentPerformance("laodun")?.state || null,
};

// 等 ignite 到点 -> pop 事件；QA_BRANCH 决定走真实炸药或哑炮索引。
advance(1100); // 越普通 1050ms 到点，先确认 pop 能按时发生
report.steps.pop = { requested: clickIdx, clickLabel, expectedBranch: BRANCH, serverPhaseAfter: room.phase, aliveAfter: room.seats[0].alive };
report.steps.afterPop = {
  t: cnow - BASE,
  alive: room.seats[0].alive,
  pl: app.view.pl.find((p) => p.s === 0),
  fuseState: app.fuseState,
  explode: !!app.fx.explodeFx,
  puff: !!app.fx.puffFx,
  ignite: !!app.fx.ignite,
  director: app.director.current()?.kind || null,
};
assert.ok(app.fx.explodeFx || app.fx.puffFx, "pop 后出现爆炸或哑炮烟幕视觉");
assert.equal(!!app.fx.explodeFx, BRANCH === "boom", `揭晓视觉与 ${BRANCH} 分支一致`);
assert.equal(!!app.fx.puffFx, BRANCH === "safe", `哑炮烟幕与 ${BRANCH} 分支一致`);
assert.equal(room.seats[0].alive, BRANCH === "safe", `玩家存活与服务端 ${BRANCH} 结果一致`);
assert.equal(app.fx.ignite, null, "pop 后引线聚光收起");
assert.equal(app.fuseState, null, "pop 后引线按钮解锁/清理");

// 到 RESOLVE 结束：若我活着 → 自动进入下一小局；若我出局 → 观战/结算，不能卡死。
advance(2500);
assert.ok(["PLAYER_TURN", "FORCE_CHALLENGE", "GAME_SETTLE", "RESOLVE"].includes(app.view.ph), "揭晓后进入下一状态，不卡在 PUNISH");
if (BRANCH === "boom" && PLAYERS === 2) assert.equal(app.view.ph, "GAME_SETTLE", "2 人桌：我出局后立即结算");
else assert.equal(room.roundNo, 2, `揭晓后进入下一小局（${PLAYERS} 人桌 ${BRANCH}）`);
report.steps.resolved = {
  t: cnow - BASE,
  ph: room.phase,
  clientPh: app.view.ph,
  roundNo: room.roundNo,
  alive: room.seats.map((s) => s.alive),
  screen: app.screen,
};

Date.now = realNow;
mkdirSync(resolve("tmp"), { recursive: true });
const out = resolve("tmp/self-punish-e2e.json");
const finalOut = process.env.QA_OUT ? resolve(process.env.QA_OUT) : out;
writeFileSync(finalOut, JSON.stringify({ ...report, eventLog }, null, 2));
console.log(JSON.stringify({ ok: true, players: PLAYERS, branch: BRANCH, w: W, h: H, out: finalOut, react: report.steps.react, pop: report.steps.pop, afterPop: report.steps.afterPop, resolved: report.steps.resolved, eventLogTail: eventLog.slice(-10) }, null, 2));
