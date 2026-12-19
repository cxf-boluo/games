// 无真机环境下的客户端冒烟测试：mock wx + Canvas2D 记录绘制调用，驱动大厅/房间/对局/结算渲染与按钮点击。
import assert from "node:assert/strict";

const calls = [];
const texts = [];
const fakeGradient = { addColorStop() {} };
const ctx = {
  fillStyle: "", strokeStyle: "", lineWidth: 0, font: "", textAlign: "", textBaseline: "", globalAlpha: 1,
  shadowColor: "", shadowBlur: 0, shadowOffsetY: 0,
  scale() {}, clearRect() {}, fillRect() {}, beginPath() {}, closePath() {}, fill() {}, stroke() {},
  moveTo() {}, lineTo() {}, arcTo() {}, arc() {}, ellipse() {}, quadraticCurveTo() {}, bezierCurveTo() {}, setLineDash() {}, clip() {}, createPattern() { return null; }, bezierCurveTo() {}, setLineDash() {}, clip() {}, createPattern() { return null; },
  translate() {}, rotate() {},
  fillText(s) { texts.push(String(s)); }, strokeText() {}, measureText(s) { return { width: String(s).length * 7 }; },
  createLinearGradient() { return fakeGradient; }, createRadialGradient() { return fakeGradient; },
  save() {}, restore() {},
};
const touchHandlers = {};
const sent = [];
globalThis.wx = {
  createCanvas() { return { getContext() { return ctx; }, width: 0, height: 0, toTempFilePath() {} }; },
  getWindowInfo() { return { screenWidth: 390, screenHeight: 844, pixelRatio: 3, safeArea: { top: 44 } }; },
  getAppBaseInfo() { return { platform: "devtools" }; },
  getMenuButtonBoundingClientRect() { return { bottom: 80 }; },
  onTouchStart(fn) { touchHandlers.start = fn; },
  onTouchMove(fn) { touchHandlers.move = fn; },
  onTouchEnd(fn) { touchHandlers.end = fn; },
  onTouchCancel(fn) { touchHandlers.cancel = fn; },
  onShow() {},
  getStorageSync() { return ""; },
  setStorageSync() {},
  setClipboardData(o) { o.success && o.success(); },
  showModal() {},
  createInnerAudioContext() {
    return { src: "", loop: false, currentTime: 0, volume: 1, stop() {}, play() {}, onError() {}, destroy() {} };
  },
  vibrateShort() {}, vibrateLong() {},
  canvasToTempFilePath(o) { o && o.success && o.success({ tempFilePath: "/tmp/poster.png" }); },
  saveImageToPhotosAlbum(o) { o && o.success && o.success(); },
  openSetting() {},
  connectSocket(opts) {
    globalThis.__lastSocketUrl = opts && opts.url;
    return { onOpen() {}, onClose() {}, onError() {}, onMessage() {}, send() {}, close() {} };
  },
  getSystemInfoSync() { return { platform: "devtools" }; },
};
globalThis.requestAnimationFrame = () => 0;

const { App } = await import("../js/app.js");
const { COLOR } = await import("../js/ui.js");

// 服务地址解析守卫：模拟器可本地热调；真机未配置生产 WSS 时绝不自连 127.0.0.1。
const mainFns = await import("../js/main.js?smoke-url=" + Date.now());
assert.equal(mainFns.resolveServerUrl({ platform: "devtools" }).url, "ws://127.0.0.1:8080", "开发者工具默认本机地址");
assert.equal(mainFns.resolveServerUrl({ platform: "ios" }).url, "", "真机未配置时不回退 localhost");
assert.equal(mainFns.resolveServerUrl({ platform: "windows" }).url, "", "桌面客户端未配置时不回退 localhost");
assert.match(mainFns.resolveServerUrl({ platform: "android" }).issue, /真机服务地址未配置/, "真机未配置有明确原因");

const app = new App(wx.createCanvas(), ctx, 390, 844, 80);
assert.equal(app.net.url, "", "App 构造本身不隐式决定运行环境地址");
app.serverUrl = mainFns.resolveServerUrl({ platform: "devtools" }).url;
app.start();
assert.equal(globalThis.__lastSocketUrl, "ws://127.0.0.1:8080", "开发工具 socket 使用本机联调地址");
// 手动重连：只发一次新连接，不清重连开关，避免反复失败时空转。
const beforeRetry = app.net.ws;
app.net.retryNow();
assert.notEqual(app.net.ws, beforeRetry, "retryNow 重新触发 connectSocket");
app.net.ws = { readyState: 1, send(o) { sent.push(JSON.parse(o.data)); } };
// 用假 socket 捕获发送消息
app.net.connected = true;
app.net.ws = { readyState: 1, send(o) { sent.push(JSON.parse(o.data)); } };

function tap(x, y) {
  touchHandlers.start({ touches: [{ clientX: x, clientY: y }] });
  // 模拟手指按下与抬起之间隔了一帧重绘（真实运行时 rAF 每帧都会重建按钮）
  app.draw();
  touchHandlers.end({ changedTouches: [{ clientX: x, clientY: y }] });
}

// 1) 首次进入：先弹玩法说明，只有「知道了」按钮，过滤底层误触
texts.length = 0;
app.draw();
assert.equal(app.ui.buttons.length, 1, "规则弹窗时只保留关闭按钮");
assert.ok(texts.some((t) => t.includes("怎么玩")));
tap(app.ui.buttons[0].rect.x + 20, app.ui.buttons[0].rect.y + 20);
assert.equal(app.rulesOpen, false, "点知道了关闭规则");
app.draw();
assert.ok(texts.includes("年关酒馆"), "大厅标题");
assert.ok(texts.includes("十二生肖局"), "大厅副题");
assert.ok(texts.some((t) => t.includes("快速开始")));

// 真机地址未配置时：顶部给出具体原因，并保留可重试入口；不能仍在死转圈。
app.serverUrlIssue = "真机服务地址未配置：请设置 bieniu_ws_url";
app.serverUrl = "";
app.net.connected = false;
app.net.setUrl("");
app.socketErrorText = app.serverUrlIssue;
texts.length = 0;
app.draw();
assert.ok(texts.some((t) => t.includes("真机服务地址未")), "连接失败会展示具体配置原因");
const retryBtn = app.ui.buttons.find((b) => b.label === "立即重连");
assert.ok(retryBtn && retryBtn.enabled, "大厅连接条提供立即重连入口");
tap(retryBtn.rect.x + 20, retryBtn.rect.y + 16);
assert.equal(app.serverUrlIssue, "真机服务地址未配置：请设置 bieniu_ws_url", "无地址时重试只提示原因、不发起空连接");
app.serverUrlIssue = "";
app.net.setUrl("ws://127.0.0.1:8080");
app.net.connected = true;
app.socketErrorText = "";
app.dirty = true;
app.draw();

// 点击「快速开始」→ 发出 quick
const quickBtn = app.ui.buttons.find((b) => b.label === "快速开始");
assert.ok(quickBtn);
tap(quickBtn.rect.x + 20, quickBtn.rect.y + 20);
assert.ok(sent.some((m) => m.t === "quick" && m.d.s === 4), "quick 已发送");

// 首发人物池固定三位：人数选择开放 2–4，不再展示会生成无头像/无台词替身的 5、6 人选项
const fourBtn = app.ui.buttons.find((b) => b.label === "4");
assert.ok(fourBtn);
assert.equal(app.ui.buttons.find((b) => b.label === "5"), undefined, "大厅不提供 5 人选项");
assert.equal(app.ui.buttons.find((b) => b.label === "6"), undefined, "大厅不提供 6 人选项");
tap(fourBtn.rect.x + 10, fourBtn.rect.y + 10);
assert.equal(app.size, 4);

// 2) 房间大厅
const pl = [
  { u: "u0", n: "我", s: 0, a: 1, b: 0, o: 1, c: 0, f: 0, r: 0 },
  { u: "u1", n: "老墩", pid: "laodun", s: 1, a: 1, b: 1, o: 1, c: 0, f: 0, r: 1 },
];
app.net.emit("hello", { tk: "tk1", u: "u0", n: "我" });
app.handleRoom({ id: "r1", cd: "AB12", ph: "LOBBY", sz: 2, cap: 4, tc: 0, rn: 0, cs: -1, ns: -1, ps: -1, dl: 0, lp: null, rv: null, ys: 0, me: "u0", hand: [], pl, sp: [], ht: "u0" });
texts.length = 0;
app.draw();
assert.equal(app.screen, "room");
assert.ok(texts.includes("AB12"));
assert.ok(texts.some((t) => t.includes("桌位 2/4")), "房间显示已入座人数/容量");
assert.ok(texts.some((t) => t.includes("守夜更夫")), "AI 座位显示人物标签而不是 AI·老实");
assert.ok(!texts.some((t) => t.includes("AI·")), "牌桌上不再明牌显示 AI 性格标签");
assert.ok(texts.some((t) => t.includes("空位 3")), "空位用房间容量绘制");
const startBtn = app.ui.buttons.find((b) => b.label === "开始游戏");
assert.ok(startBtn && startBtn.enabled, "房主看到开始游戏");
// 房主单人也能开局（服务端 AI 补位）
app.handleRoom({ id: "r1", cd: "AB12", ph: "LOBBY", sz: 1, cap: 4, tc: 0, rn: 0, cs: -1, ns: -1, ps: -1, dl: 0, lp: null, rv: null, ys: 0, me: "u0", hand: [], pl: [pl[0]], sp: [], ht: "u0" });
app.draw();
const soloBtn = app.ui.buttons.find((b) => b.label === "开始游戏");
assert.ok(soloBtn && soloBtn.enabled, "单人房主可直接开始，由 AI 补位");
sent.length = 0;
tap(soloBtn.rect.x + 20, soloBtn.rect.y + 20);
assert.ok(sent.some((m) => m.t === "start"));
// 有其他真人未准备时，房主开桌按钮必须禁用（与服务端 canStart 一致）
app.handleRoom({
  id: "r1", cd: "AB12", ph: "LOBBY", sz: 2, cap: 4, tc: 0, rn: 0, cs: -1, ns: -1, ps: -1, dl: 0,
  lp: null, rv: null, ys: 0, me: "u0", hand: [], sp: [], ht: "u0",
  pl: [pl[0], { ...pl[1], u: "u2", n: "小姨", b: 0, r: 0 }],
});
app.draw();
const gatedBtn = app.ui.buttons.find((b) => b.label === "开始游戏");
assert.ok(gatedBtn && gatedBtn.enabled === false, "真人未准备时房主不能开桌");

// 3) 对局：轮到我出牌
const hand = [1, 2, 3, 4, 2];
const gameView = {
  id: "r1", cd: "AB12", ph: "PLAYER_TURN", sz: 4, cap: 4, tc: 2, rn: 1, cs: 0, ps: -1,
  dl: Date.now() + 8000, lp: null, rv: null, ys: 0, me: "u0", hand,
  pl: [
    { u: "u0", n: "我", s: 0, a: 1, b: 0, o: 1, c: 5, f: 6, r: 1 },
    { u: "u1", n: "老墩", pid: "laodun", s: 1, a: 1, b: 1, o: 1, c: 5, f: 6, r: 1 },
    { u: "u2", n: "虎妞", pid: "huniu", s: 2, a: 1, b: 1, o: 1, c: 5, f: 6, r: 1 },
    { u: "u3", n: "猴七", pid: "houqi", s: 3, a: 1, b: 1, o: 1, c: 5, f: 6, r: 1 },
  ],
  sp: [], ht: "u0",
};
app.handleRoom(gameView);
texts.length = 0;
app.draw();
assert.equal(app.screen, "game");
assert.ok(texts.some((t) => t.includes("本局牌令：禄")));
assert.ok(texts.some((t) => t.includes("轮到你出牌")));
assert.ok(texts.some((t) => t.includes("牌令共 6 张") && t.includes("你手里 3 张")), "牌池计数提示");
// 玩家也在演：对局内动作栏存在，点击发送 act
const actLabels = app.ui.buttons.map((b) => b.label);
for (const label of ["拍桌", "摊手", "抱拳", "瞪眼", "瓜子", "举杯", "咳嗽"]) {
  const b = app.ui.buttons.find((x) => x.label === label);
  assert.ok(b, `动作按钮 ${label}`);
  assert.ok(label.length <= 3, `动作栏短文案保持可读：${label}`);
  assert.ok(b.rect.w >= 40, `动作按钮 ${label} 保持可点击宽度`);
}
sent.length = 0;
const slapBtn = app.ui.buttons.find((b) => b.label === "拍桌");
tap(slapBtn.rect.x + 10, slapBtn.rect.y + 10);
assert.ok(sent.some((m) => m.t === "act" && m.d.a === "slap"), "动作按钮发送 act/slap");
// 选 2 张牌
const cardButtons = app.ui.buttons.filter((b) => b.color === "transparent");
assert.equal(cardButtons.length, 5, "5 张手牌可点");
tap(cardButtons[0].rect.x + 10, cardButtons[0].rect.y + 20);
tap(cardButtons[1].rect.x + 10, cardButtons[1].rect.y + 20);
assert.deepEqual(app.selected, [0, 1]);
app.draw();
// 重选按钮要同步刷新出牌按钮状态（不能残留「出牌（2 张）」）
const clearBtn = app.ui.buttons.find((b) => b.label === "重选");
assert.ok(clearBtn, "有重选按钮");
tap(clearBtn.rect.x + 10, clearBtn.rect.y + 10);
app.draw();
assert.deepEqual(app.selected, [], "重选清空已选");
assert.equal(app.ui.buttons.find((b) => b.label === "出牌").enabled, false, "重选后出牌按钮禁用");
const reselect = app.ui.buttons.filter((b) => b.color === "transparent");
tap(reselect[0].rect.x + 10, reselect[0].rect.y + 20);
tap(reselect[1].rect.x + 10, reselect[1].rect.y + 20);
app.draw();
assert.deepEqual(app.selected, [0, 1]);
const playBtn = app.ui.buttons.find((b) => b.label.startsWith("出牌"));
assert.ok(playBtn && playBtn.enabled);
sent.length = 0;
tap(playBtn.rect.x + 20, playBtn.rect.y + 20);
assert.ok(sent.some((m) => m.t === "play" && JSON.stringify(m.d.i) === "[0,1]"));

// 4) 对局：轮到我，上一手是猴七的 → 可接着吹也可拍桌抓包（Liar's Bar 单回合）
app.handleRoom({ ...gameView, ph: "PLAYER_TURN", cs: 0, lp: { s: 3, c: 2 } });
app.handleEvent({ k: "play", s: 1, n: "老墩", c: 1, left: 4 });
app.handleEvent({ k: "play", s: 3, n: "猴七", c: 2, left: 3 });
texts.length = 0;
app.draw();
const chalBtn = app.ui.buttons.find((b) => b.label === "拍桌抓包！");
const playOnBtn = app.ui.buttons.find((b) => b.label === "出牌");
assert.ok(chalBtn && playOnBtn, "同一回合内：出牌 + 拍桌抓包两个超大按钮");
assert.equal(playOnBtn.enabled, false, "未选牌时出牌禁用");
assert.ok(texts.some((t) => t.includes("选 1–3 张牌接着吹")));
assert.ok(texts.some((t) => t.includes("出牌：") && t.includes("老墩×1") && t.includes("猴七×2")), "桌面显示本局出牌记录");
// 选 1 张后可直接接着吹
const chalCards = app.ui.buttons.filter((b) => b.color === "transparent");
assert.equal(chalCards.length, 5, "自己回合也能选牌");
tap(chalCards[0].rect.x + 10, chalCards[0].rect.y + 20);
app.draw();
const playOn2 = app.ui.buttons.find((b) => b.label.startsWith("出牌"));
assert.ok(playOn2 && playOn2.enabled);
sent.length = 0;
tap(playOn2.rect.x + 20, playOn2.rect.y + 20);
assert.ok(sent.some((m) => m.t === "play" && JSON.stringify(m.d.i) === "[0]"), "自己回合选牌可直接出牌接着吹");
assert.deepEqual(app.selected, [], "出牌后清空已选");
app.draw();
sent.length = 0;
tap(chalBtn.rect.x + 20, chalBtn.rect.y + 20);
assert.ok(sent.some((m) => m.t === "chal"));

// 4b) 只剩我还有牌 → 强制开牌，只有一个大按钮
app.handleRoom({ ...gameView, ph: "FORCE_CHALLENGE", cs: 0, lp: { s: 3, c: 2 }, pl: gameView.pl.map((p, i) => ({ ...p, c: i === 0 ? 2 : 0 })) });
texts.length = 0;
app.draw();
assert.equal(app.ui.buttons.filter((b) => b.label === "开牌！").length, 1, "强制开牌只有开牌按钮");
assert.equal(app.ui.buttons.filter((b) => b.label.startsWith("出牌")).length, 0, "强制开牌不能出牌");
assert.ok(texts.some((t) => t.includes("只剩你还有牌")));
sent.length = 0;
app.lastActionAt = 0; // 脚本连续点击，跳过 250ms 防连点
tap(app.ui.buttons.find((b) => b.label === "开牌！").rect.x + 20, app.ui.buttons.find((b) => b.label === "开牌！").rect.y + 20);
assert.ok(sent.some((m) => m.t === "chal"));

// 5) 惩罚：标准 6 根引线，网格 2×3
app.handleRoom({ ...gameView, ph: "PUNISH_FIRECRACKER", cs: -1, ps: 0, rv: { s: 3, cards: [1, 2], ok: 1 }, reactDelay: -1 });
texts.length = 0;
app.draw();
const fuses = app.ui.buttons.filter((b) => b.label.startsWith("第"));
assert.equal(fuses.length, 6, "标准 6 根引线按钮");
sent.length = 0;
tap(fuses[2].rect.x + 10, fuses[2].rect.y + 10);
assert.ok(sent.some((m) => m.t === "pop" && m.d.i === 2));
assert.ok(app.fx.ignite, "点火后进入引线悬念");
assert.equal(app.fx.ignite.index, 2, "悬念聚光在被点的那根引线");
// 哑炮后剩 5 根也要正常布局
app.handleRoom({ ...gameView, ph: "PUNISH_FIRECRACKER", cs: -1, ps: 0, pl: gameView.pl.map((p, i) => ({ ...p, f: i === 0 ? 5 : p.f })), rv: null });
app.draw();
const fuses3 = app.ui.buttons.filter((b) => b.label.startsWith("第"));
assert.equal(fuses3.length, 5, "剩 5 根引线按钮");

// 6) 结算
app.handleRoom({
  ...gameView, ph: "GAME_SETTLE", cs: -1, wn: "u0", rk: [{ u: "u0", n: "我", pl: 1 }, { u: "u1", n: "老墩", pl: 2 }],
});
texts.length = 0;
app.draw();
assert.equal(app.screen, "settle");
assert.ok(texts.some((t) => t.includes("酒馆年度赢家")));
const posterBtn = app.ui.buttons.find((b) => b.label === "生成海报");
assert.ok(posterBtn, "结算有生成海报按钮");
const again = app.ui.buttons.find((b) => b.label === "再来一局");
assert.ok(again);
sent.length = 0;
tap(again.rect.x + 20, again.rect.y + 20);
assert.ok(sent.some((m) => m.t === "start"));

// 7) 吃瓜席视角与掉线
app.handleRoom({ ...gameView, ys: -1, sp: [{ u: "u0", n: "我" }], me: "u0" });
app.screen = "game";
texts.length = 0;
app.draw();
assert.ok(texts.some((t) => t.includes("吃瓜席")));
app.net.connected = false;
app.dirty = true;
app.draw();
assert.ok(texts.some((t) => t.includes("重新连接中")));
app.net.connected = true;

// 6 人桌吃瓜席：6 个对手座位位置必须互不重叠
app.handleRoom({
  ...gameView, sz: 6, ys: -1, me: "u0", sp: [{ u: "u0", n: "我" }],
  pl: [
    ...gameView.pl,
    { u: "u4", n: "老墩", pid: "laodun", s: 4, a: 1, b: 1, o: 1, c: 5, f: 3, r: 1 },
    { u: "u5", n: "虎妞", pid: "huniu", s: 5, a: 1, b: 1, o: 1, c: 5, f: 3, r: 0 },
  ],
});
app.draw();
const seatPos = Object.values(app.ui.anchors.seats).map((a) => `${Math.round(a.x)},${Math.round(a.y)}`);
assert.equal(seatPos.length, 6, "观战席画 6 个座位");
assert.equal(new Set(seatPos).size, 6, "6 人桌观战座位互不重叠");

// 8) 开牌慢动作悬念：抓包事件触发 vignette + 按钮锁定
app.handleRoom({ ...gameView, ph: "PLAYER_TURN", cs: 0, lp: { s: 3, c: 2 } });
app.director.clear("smoke");
app.handleEvent({ k: "chal", s: 0, n: "我", ps: 3, ok: 1, cards: [1, 2] });
app.draw();
assert.ok(app.fx.vignette > 0.5, "开牌悬念压暗");
assert.equal(app.ui.buttons.some((b) => b.label === "拍桌抓包！"), false, "悬念期间锁定按钮");
// 9) 点引线引信燃烧 + 爆炸闪白
app.fx.reveal = null;
app.fx.setVignette(0);
app.fx.vignette = 0;
app.director.clear("smoke");
app.handleRoom({ ...gameView, ph: "PUNISH_FIRECRACKER", cs: -1, ps: 0, rv: null, reactDelay: -1 });
app.draw();
const fuses2 = app.ui.buttons.filter((b) => b.label.startsWith("第"));
sent.length = 0;
tap(fuses2[0].rect.x + 10, fuses2[0].rect.y + 10);
assert.ok(sent.some((m) => m.t === "pop"));
assert.ok(app.fuseState && app.fuseState.active, "引信燃烧状态");
// 服务端权威 ignite 事件：所有人同屏进入引线悬念
app.director.clear("smoke");
app.handleEvent({ k: "ignite", s: 0, n: "我", i: 0 });
assert.ok(app.fx.ignite, "服务端 ignite 驱动引线悬念");
assert.equal(app.fx.ignite.index, 0, "悬念锁定被点的引线");
app.handleEvent({ k: "pop", s: 0, n: "我", i: 0, boom: 1, left: 5 });
assert.ok(app.fx.explodeFx, "pop 揭晓爆炸");
assert.equal(app.fx.ignite, null, "揭晓后清空引线悬念");
assert.ok(app.fx.flashAlpha() >= 0, "闪白已触发");
assert.ok(app.fx.debris && app.fx.particles.length > 0, "爆炸迸出碎片粒子");

// 受罚开场 1.2 秒三选一：旧 smoke 保留兼容路径，真事件顺序另由专属回归覆盖
app.fx.reveal = null;
app.fx.setVignette(0);
app.fx.vignette = 0;
app.director.clear("smoke");
app.handleRoom({ ...gameView, rn: 99, ph: "PUNISH_FIRECRACKER", cs: -1, ps: 0, rv: null, ig: null });
app.fx.ignite = null;
app.director.clear("smoke");
// 无开牌动画/锁时（旧版或测试场景）应立即开窗；有开牌锁时必须等锁结束。
assert.ok(app.social.canReact(Date.now()), "同步旧窗口时受罚窗口开启");
app.director.reset();
app.handleRoom({ ...gameView, rn: 100, ph: "PUNISH_FIRECRACKER", cs: -1, ps: 0, rv: null, ig: null });
app.fx.ignite = null;
app.social.endRound();
app.reactRoundKey = "";
app.director.clear("smoke");
app.handleRoom({
  ...gameView, rn: 101, ph: "PUNISH_FIRECRACKER", cs: -1, ps: 0, rv: null, ig: null,
  reactDelay: 0, reactRemaining: 1200, reactDur: 1200,
});
app.fx.ignite = null;
app.social.endRound();
app.reactRoundKey = "";
app.director.clear("smoke");
// 兼容断言：旧版绝对 reactAt 不应再跨设备生效（这里故意给 1970 的旧值）。
app.handleRoom({
  ...gameView, rn: 1015, ph: "PUNISH_FIRECRACKER", cs: -1, ps: 0, rv: null, ig: null,
  reactDelay: 600000, reactRemaining: 601200, reactDur: 1200,
});
assert.equal(app.social.canReact(Date.now()), false, "相对窗口未到时不提前出现三选一");
assert.ok(app.pendingReactPlan.openAt >= Date.now() + 599000, "手机本地锚定服务端相对延迟");
app.director.reset();
app.handleEvent({ k: "chal", eid: 1, s: 0, n: "我", ps: 0, ok: 1, cards: [1, 2] });
app.handleRoom({
  ...gameView, rn: 102, ph: "PUNISH_FIRECRACKER", cs: -1, ps: 0, rv: null, ig: null,
  reactDelay: 200, reactRemaining: 1400, reactDur: 1200,
});
assert.equal(app.social.canReact(Date.now()), false, "开牌节拍锁期间不提前开三选一");
assert.ok(app.director.inputLocked(Date.now()), "chal 节拍仍锁输入");
// 在 chal 节拍内点反应/关键动作均无效
app.actReact("blame");
assert.equal(app.social.canReact(Date.now()), false);
const { CHAL_TOTAL_MS } = await import("../js/fx.js");
const later = Date.now() + CHAL_TOTAL_MS + 10;
const realNow = Date.now;
app.director.tick(later);
app.social.now = () => later;
assert.equal(app.pendingReactPlan && app.pendingReactPlan.openAt > Date.now() + 1200, true, "相对窗口锚定在本地开牌节拍之后");
app.openReactWindow(later);
assert.ok(app.social.canReact(later), "开牌节拍结束后三选一窗口开启");
app.tick();
app.social.now = realNow;
// 上面的 chal 事件启动了 1.62s 开牌动画；本测试直接拨快了导演/社交时钟，
// 这里同步清掉旧动画，模拟开牌演出已自然结束，避免 draw 仍把三选一判为“演出中”。
app.fx.reveal = null;
app.fx.setVignette(0);
app.fx.vignette = 0;
app.director.clear("smoke");
app.handleRoom({ ...gameView, rn: 103, ph: "PUNISH_FIRECRACKER", cs: -1, ps: 0, rv: null, ig: null });
app.fx.ignite = null;
app.director.clear("smoke");
app.pendingReactPlan = { roundKey: "smoke-key", openAt: Date.now() - 1, dur: 1200, started: false };
app.reactRoundKey = "";
app.social.endRound();
app.openReactWindow(Date.now());
texts.length = 0;
app.draw();
assert.ok(app.social.canReact(Date.now()), "受罚窗口已开启");
for (const label of ["认栽", "甩锅", "装傻"]) {
  assert.ok(app.ui.buttons.some((b) => b.label === label), `受罚按钮 ${label}`);
}
assert.equal(app.ui.buttons.filter((b) => ["拍桌", "摊手", "抱拳", "瞪眼", "瓜子", "举杯", "咳嗽"].includes(b.label)).length, 0, "三选一期间动作栏退出，避免遮挡与命中重叠");
assert.ok(app.ui.buttons.filter((b) => /^第 \d+ 根$/.test(b.label)).every((b) => b.enabled === false), "三选一期间引线按钮锁住，避免跳过收尾表态");
sent.length = 0;
const blameBtn = app.ui.buttons.find((b) => b.label === "甩锅");
tap(blameBtn.rect.x + 10, blameBtn.rect.y + 10);
assert.ok(sent.some((m) => m.t === "react" && m.d.r === "blame"), "受罚按钮发送 react/blame");
assert.equal(app.social.canReact(Date.now()), false, "提交后窗口关闭");
app.draw();
assert.ok(app.ui.buttons.filter((b) => /^第 \d+ 根$/.test(b.label)).every((b) => b.enabled === true), "提交表态后引线按钮恢复可点");

// 人物台词气泡：AI 生肖出牌/被炸时按人物档案说话（真人座位不冒 AI 台词）
app.handleRoom({ ...gameView, ph: "PLAYER_TURN", cs: 2, lp: null });
app.director.clear("smoke");
app.handleEvent({ k: "play", s: 2, n: "虎妞", c: 1, left: 4 });
assert.ok(app.fx.bubbleText(2), "虎妞出牌触发人物台词");
const { personaLine, persona } = await import("../js/net/protocol.js");
const huniuLines = personaLine("huniu", "play", true);
const huniuPlayAll = persona("huniu").lines.play;
assert.ok(huniuPlayAll.includes(huniuLines), "首位台词可用于专属语音对齐");
assert.ok(huniuPlayAll.includes(app.fx.bubbleText(2)), "气泡文案来自虎妞的人物台词");
app.draw();
assert.ok(texts.some((t) => t.includes(app.fx.bubbleText(2))), "气泡文案已绘制到画布");
app.director.clear("smoke");
app.handleEvent({ k: "dead", s: 1, n: "老墩" });
assert.ok(app.fx.bubbleText(1), "老墩被炸出局发表人物感慨");
assert.equal(app.fx.bubbleText(0), "", "真人座位不冒 AI 台词");
// 3 套生肖头像：不同人物 look 不同，且跨座位不串脸
const { avatarLook, PERSONAS } = await import("../js/net/protocol.js");
assert.equal(PERSONAS.length, 3, "3 位生肖人物");
assert.equal(new Set(PERSONAS.map((x) => x.look)).size, 3, "3 套独立造型不重复");
for (const id of ["laodun", "huniu", "houqi"]) {
  const keys = ["turn", "play", "chalOk", "chalFail", "caught", "fuse", "safe", "boom", "win"];
  assert.ok(PERSONAS.find((p) => p.id === id).lines[keys[keys.length - 1]].length > 0);
  for (const k of keys) assert.ok(personaLine(id, k, true), `${id}.${k} 台词存在且首选句可用于语音`);
}
assert.notEqual(
  avatarLook({ b: 1, pid: "laodun", s: 0 }),
  avatarLook({ b: 1, pid: "huniu", s: 0 }),
  "同一座位号下不同人物造型不同",
);
assert.equal(
  avatarLook({ b: 1, pid: "laodun", s: 0 }),
  avatarLook({ b: 1, pid: "laodun", s: 3 }),
  "同一个人物换座位造型不变",
);

// 9b) 导演闸门可靠性：补齐缺口仍执行 act 副作用；换房/新实例重置 eid 水位
app.handleRoom({ ...gameView, ph: "PLAYER_TURN", cs: 2, lp: null });
app.director.clear("smoke");
app.director.reset();
app.director.ingestEvent({ k: "play", eid: 1, s: 2, n: "虎妞", c: 1, left: 4 });
app.director.ingestEvent({ k: "act", eid: 3, s: 1, a: "toast" });
assert.equal(app.director.hold.size, 1, "eid=3 先进入缓冲");
app.director.ingestEvent({ k: "turn", eid: 2, s: 2 });
assert.equal(app.director.lastEid, 3, "补包后连续放行到 3");
assert.ok(app.fx.bubbleText(1), "缓冲补包放行后 act 气泡副作用未丢失");
assert.equal(app.director.ingestEvent({ k: "act", eid: 3, s: 1, a: "toast" }), "duplicate");

app.director.reset();
app.handleRoom({ ...gameView, id: "r1", rn: 200, ph: "PLAYER_TURN", cs: 2, lp: null });
app.handleEvent({ k: "play", eid: 1, s: 2, n: "虎妞", c: 1, left: 4 });
assert.equal(app.director.lastEid, 1, "新房间/已重置的 eid=1 不会被旧水位吞掉");
app.handleRoom({ ...gameView, id: "r2", cd: "CD34", rn: 1, ph: "PLAYER_TURN", cs: 3, lp: null });
assert.equal(app.director.lastEid, 0, "已有连接换房清空旧房间 eid 水位");
app.handleEvent({ k: "play", eid: 1, s: 3, n: "猴七", c: 1, left: 4 });
assert.equal(app.director.lastEid, 1, "新房间从 eid=1 正常接收");
app.handleEvent({ k: "play", eid: 2, s: 3, n: "猴七", c: 1, left: 3 });
assert.equal(app.director.lastEid, 2, "新房间事件正常继续");
app.net.emit("hello", { tk: "tk2", u: "u-new-instance", n: "我" });
app.handleRoom({ ...gameView, id: "r1", cd: "AB12", rn: 1, ph: "PLAYER_TURN", cs: 2, lp: null });
app.handleEvent({ k: "play", eid: 1, s: 2, n: "虎妞", c: 1, left: 4 });
assert.equal(app.director.lastEid, 1, "服务端新实例/新 uid 后 eid=1 正常接受");

// 10) 海报生成
await app.actPoster();

// 11) 最后一盏灯：服务端 1800ms 时长必须完整走完，不被客户端 1050ms 硬编码抢断
{
  const { IGNITE_MS, LAST_IGNITE_MS, EXPLODE_MS, PUFF_MS } = await import("../js/fx.js");
  assert.equal(IGNITE_MS, 1050);
  assert.equal(LAST_IGNITE_MS, 1800);
  app.handleRoom({ ...gameView, rn: 300, ph: "PUNISH_FIRECRACKER", cs: -1, ps: 0, rv: null, ig: null });
  app.director.clear("smoke");
  app.fx.endIgnite();
  app.fuseState = null;
  app.pendingPop = 0;
  app.igniteUntil = 0;
  const startAt = Date.now();
  // 普通 1050ms：已过 1050ms 时引线应已烧完，随后 pop 后可清理
  app.handleEvent({ k: "ignite", s: 2, n: "虎妞", i: 1, at: startAt, dur: IGNITE_MS });
  assert.equal(app.fx.ignite.dur, IGNITE_MS);
  assert.ok(app.igniteUntil >= startAt + IGNITE_MS - 30, "普通级 ignite 使用 1050ms");
  assert.ok(app.fx.igniteProgress(startAt + IGNITE_MS - 1) > 0.99, "普通级进度按 1050ms 计算");

  // 最后一盏灯 1800ms：在 t+1050 时仍必须燃烧，进度约 0.58，不能提前结束
  app.fx.endIgnite();
  app.igniteUntil = 0;
  const lastAt = Date.now();
  app.handleEvent({ k: "ignite", s: 2, n: "虎妞", i: 2, at: lastAt, dur: LAST_IGNITE_MS });
  assert.equal(app.fx.ignite.dur, LAST_IGNITE_MS, "最后一灯使用服务端 1800ms 时长");
  assert.ok(app.igniteUntil >= lastAt + LAST_IGNITE_MS - 30, "igniteUntil 按 1800ms 设置");
  assert.ok(app.fx.igniteProgress(lastAt + IGNITE_MS) > 0.5 && app.fx.igniteProgress(lastAt + IGNITE_MS) < 0.65, "t+1050 进度约 58.3%");
  assert.ok(app.fx.igniteProgress(lastAt + IGNITE_MS) < 1, "t+1050 仍在燃烧，不提前结束");
  assert.ok(app.fx.igniteProgress(lastAt + LAST_IGNITE_MS + 1) >= 1, "t+1800 才烧完");

  // pop 的视觉时长也按服务端 dur（这里传 1800 代表扩展演出），缺省按 boom/puff 常量
  app.handleEvent({ k: "pop", s: 2, n: "虎妞", i: 2, boom: 0, left: 0, at: lastAt + LAST_IGNITE_MS, dur: 1800 });
  assert.equal(app.fx.puffFx.dur, 1800, "pop 视觉时长采用服务端 dur");
  assert.equal(app.fx.ignite, null, "pop 后清空 ignite");
  assert.equal(app.igniteUntil, 0, "pop 后清空 igniteUntil");
  assert.equal(app.fuseState, null, "pop 后清空 fuseState");

  // 缺省时长回退：无 dur 时 boom=真 1400、假 900
  app.handleEvent({ k: "pop", s: 2, n: "虎妞", i: 2, boom: 1, left: 0 });
  assert.equal(app.fx.explodeFx.dur, EXPLODE_MS, "缺省 boom 使用 EXPLODE_MS");
  app.handleEvent({ k: "pop", s: 2, n: "虎妞", i: 2, boom: 0, left: 0 });
  assert.equal(app.fx.puffFx.dur, PUFF_MS, "缺省 puff 使用 PUFF_MS");

  // 暂停/延迟到达：at 已过 600ms 的 1800ms ignite 只恢复剩余 1200ms
  app.fx.endIgnite();
  app.igniteUntil = 0;
  const delayedAt = Date.now() - 600;
  app.handleEvent({ k: "ignite", s: 2, n: "虎妞", i: 3, at: delayedAt, dur: LAST_IGNITE_MS });
  assert.equal(app.fx.ignite.dur, LAST_IGNITE_MS, "延迟事件仍保留完整 dur");
  assert.ok(app.igniteUntil <= Date.now() + LAST_IGNITE_MS - 500, "延迟到达按已过时间缩短剩余 igniteUntil");
  assert.ok(app.fx.igniteProgress(Date.now()) > 0.25 && app.fx.igniteProgress(Date.now()) < 0.45, "延迟到达按已过时间恢复进度");
  app.fx.endIgnite();
  app.igniteUntil = 0;

  // 真实 tick 清理边界：最后一灯在 t+1050 仍燃烧，t+1800 才由兜底清理
  const realDateNow = Date.now;
  let fakeNow = realDateNow();
  Date.now = () => fakeNow;
  try {
    app.handleRoom({ ...gameView, rn: 301, ph: "PUNISH_FIRECRACKER", cs: -1, ps: 0, rv: null, ig: null });
    app.director.clear("smoke");
    app.fx.endIgnite();
    app.fuseState = null;
    app.pendingPop = 0;
    app.igniteUntil = 0;
    app.handleEvent({ k: "ignite", s: 2, n: "虎妞", i: 4, at: fakeNow, dur: LAST_IGNITE_MS });
    fakeNow += IGNITE_MS;
    app.tick();
    assert.ok(app.fx.ignite && app.fx.ignite.index === 4, "t+1050 时最后一灯仍在燃烧");
    assert.ok(app.igniteUntil > fakeNow, "t+1050 时兜底清理尚未触发");
    fakeNow += LAST_IGNITE_MS - IGNITE_MS;
    app.tick();
    assert.equal(app.fx.ignite, null, "t+1800 时兜底清理结束悬念");
    assert.equal(app.igniteUntil, 0, "清理后重置 igniteUntil");
  } finally {
    Date.now = realDateNow;
  }
}

console.log("SMOKE OK");

function storyLineHas(story, id, key, value) {
  return (story.getStoryCharacter(id)?.lines?.[key] || []).includes(value);
}

// 12) 年关守夜剧情层：三人档案、人物卡入口、开局 3 秒卷轴与对局关系钩子
{
  const story = await import("../js/story.js");
  const cards3 = story.storyCards();
  assert.equal(cards3.length, 3, "今夜人物有三张卡");
  assert.deepEqual(cards3.map((c) => c.name), ["老墩", "虎妞", "猴七"]);
  for (const c of cards3) {
    assert.ok(c.oneLine && c.secret && c.fear && c.relation, `${c.name} 档案字段完整`);
    assert.ok(c.oneLine.length <= 24 && c.relation.length <= 34, `${c.name} 文案短句可读`);
    assert.ok(c.bond && c.gesture, `${c.name} 关系与动作特征完整`);
  }
  for (const id of ["laodun", "huniu", "houqi"]) {
    for (const k of ["caught", "admit", "blame", "fool", "win", "close_admit", "close_blame", "close_fool"]) {
      const ln = story.storyLine(id, k);
      assert.ok(typeof ln === "string" && ln.length > 0 && ln.length <= 26, `${id}.${k} 剧情口吻存在且短`);
    }
  }
  const intro = story.storyIntro();
  assert.equal(intro.durationMs, 3000);
  assert.equal(intro.title, "年兽守夜");
  assert.match(intro.subtitle, /年兽/, "卷轴说清年兽为什么会来");
  assert.match(intro.prose + intro.rule, /灯.*年兽|年兽.*灯/, "卷轴把守岁灯和年兽的因果连起来");
  assert.ok(intro.finale, "卷轴有收束句");
  assert.equal(intro.beats.length, 3);
  assert.equal(story.storyBeatLabel(2), "第三更 · 点灯");
  assert.ok(story.storyReactionClose("laodun", "blame").includes("虎妞"), "甩锅余韵接上人物关系");
  assert.ok(story.storyOpeningHook(gameView).includes("虎妞"));
  assert.ok(story.storyMoment(gameView).includes("虎妞"));

  // 大厅：点击「今夜人物」打开剧情卡，独占按钮，关闭后回大厅
  app.screen = "lobby";
  app.view = null;
  app.storyOpen = false;
  app.rulesOpen = false;
  app.size = 4;
  texts.length = 0;
  app.draw();
  assert.ok(texts.includes("今夜人物"), "大厅出现今夜人物入口");
  const storyEntry = app.ui.buttons.find((b) => b.label === "今夜人物");
  assert.ok(storyEntry, "大厅人物卡命中区存在");
  tap(storyEntry.rect.x + 10, storyEntry.rect.y + 10);
  assert.equal(app.storyOpen, true, "点击入口打开剧情卡");
  texts.length = 0;
  app.draw();
  for (const token of ["今夜人物", "老墩", "虎妞", "猴七", "底色", "笑点", "关系", "灯下", "记住这三盏灯"]) {
    assert.ok(texts.some((t) => t.includes(token)), `剧情卡显示 ${token}`);
  }
  assert.deepEqual(app.ui.buttons.map((b) => b.label), ["记住这三盏灯"], "剧情卡独占输入，仅保留关闭按钮");
  assert.equal(app.ui.buttons[0].kind, "pill");
  const closeStory = app.ui.buttons[0];
  tap(closeStory.rect.x + 20, closeStory.rect.y + 20);
  assert.equal(app.storyOpen, false, "关闭剧情卡");

  // 房间：直接点入口也能打开；不额外占用列表行
  app.handleRoom({ ...gameView, ph: "LOBBY", rn: 0, tc: 0, cs: -1, ys: 0 });
  texts.length = 0;
  app.draw();
  assert.ok(texts.includes("今夜人物"), "房间也有今夜人物入口");
  assert.equal(app.ui.buttons.filter((b) => b.label === "今夜人物").length, 1, "房间人物入口只有一个命中区");
  const roomStoryEntry = app.ui.buttons.find((b) => b.label === "今夜人物");
  tap(roomStoryEntry.rect.x + 8, roomStoryEntry.rect.y + 8);
  assert.equal(app.storyOpen, true, "房间点击入口打开剧情卡");
  app.closeStory();

  // 开局：直接 start 事件启动 3 秒卷轴；卷轴可见时仍保留对局按钮
  app.director.reset();
  app.handleRoom({ ...gameView, id: "r1", rn: 900, ph: "PLAYER_TURN", cs: 0, lp: null });
  app.director.clear("smoke-story");
  app.fx.reveal = null;
  app.notice = null;
  app.handleEvent({ k: "start" });
  assert.ok(app.storyIntroUntil > Date.now() + 2500, "start 启动至少约 3 秒剧情卷轴");
  texts.length = 0;
  app.draw();
  assert.ok(texts.some((t) => t.includes("年兽守夜")), "开局卷轴展示年兽来历");
  for (const ln of intro.beats) assert.ok(texts.some((t) => t.includes(ln.line)), `开局卷轴展示 ${ln.who} 的心事`);
  assert.ok(texts.some((t) => t.includes(intro.finale)), "开局卷轴展示第三更的赌注");
  assert.ok(app.ui.buttons.some((b) => b.label === "出牌" || b.label === "拍桌抓包！" || b.label.startsWith("出牌")), "卷轴不挡核心操作按钮");

  // 局内关系钩子 + 剧情气泡：受罚认栽/甩锅/装傻与抓包被拆穿走剧情口吻
  app.storyIntroUntil = 0;
  texts.length = 0;
  app.draw();
  assert.ok(texts.some((t) => t.includes("虎妞") && (t.includes("热汤") || t.includes("老墩"))), "对局顶部显示一行人物关系钩子");
  app.fx.bubbles.length = 0;
  app.handleEvent({ k: "react", s: 1, r: "blame" });
  assert.ok(app.fx.bubbleText(1), "受罚表态产生气泡");
  const storyBlame = app.fx.bubbleText(1);
  assert.ok(storyLineHas(story, "laodun", "blame", storyBlame), `老墩甩锅用剧情口吻：${storyBlame}`);
  // 收尾余韵：甩锅后隔一拍补一句“甩锅后的后果”，让三选一不是点完无痕。
  // 这里用独立假时钟接管 setTimeout，只验证客户端该定时器回调，不依赖真实等待。
  // 余韵只在受罚者是 AI 时补（回调按 view.ps 校验），所以先切到 1 号位受罚。
  app.handleRoom({ ...gameView, rn: 901, ph: "PUNISH_FIRECRACKER", cs: -1, ps: 1, rv: null, reactDelay: -1 });
  app.storyIntroUntil = 0;
  app.director.clear("smoke-close");
  app.fx.bubbles.length = 0;
  const realSetTimeout = globalThis.setTimeout;
  const realClearTimeout = globalThis.clearTimeout;
  let closeTimer = null;
  globalThis.setTimeout = (fn, ms) => {
    closeTimer = { fn, ms };
    return 99;
  };
  globalThis.clearTimeout = (handle) => {
    if (handle === 99) closeTimer = null;
  };
  try {
    app.reactionCloseTimer = 0;
    app.handleEvent({ k: "react", s: 1, r: "blame" });
    assert.ok(closeTimer && closeTimer.ms === 1050, "AI 收尾后安排一拍余韵");
    app.fx.bubbles.length = 0;
    closeTimer.fn();
    const closeBubble = app.fx.bubbleText(1);
    assert.ok(storyLineHas(story, "laodun", "close_blame", closeBubble), `甩锅后补关系余韵：${closeBubble}`);
  } finally {
    globalThis.setTimeout = realSetTimeout;
    globalThis.clearTimeout = realClearTimeout;
    app.reactionCloseTimer = 0;
    // 恢复原受罚局面：后面的“被拆穿”用例依赖 view.ps 仍为 -1。
    app.handleRoom({ ...gameView, rn: 900, ph: "PLAYER_TURN", cs: 0, lp: null });
    app.storyIntroUntil = 0;
    app.director.clear("smoke-close");
    app.fx.bubbles.length = 0;
  }
  app.handleEvent({ k: "chal", s: 2, ps: 1, ok: 1, cards: [1] });
  assert.ok(storyLineHas(story, "laodun", "caught", app.fx.bubbleText(1)), "老墩被拆穿用剧情口吻");

  // 演出调度：抓包破功不能被动作栏抢拍；认栽/受罚排队等强拍收住，且带座位信息。
  const { sprite3d } = await import("../js/sprite3d.js");
  sprite3d.clearAll();
  app.fx.reveal = null;
  app.handleEvent({ k: "chal", s: 2, ps: 1, ok: 1, cards: [1] });
  assert.equal(sprite3d.performances.get("laodun").state, "breakdown", "抓包立即排定破功");
  assert.equal(sprite3d.performances.get("laodun").seat, 1);
  app.handleEvent({ k: "act", s: 1, a: "slap" });
  assert.equal(sprite3d.performances.get("laodun").state, "breakdown", "动作栏不覆盖破功");
  app.handleEvent({ k: "react", s: 1, r: "blame" });
  assert.equal(sprite3d.performances.get("laodun").state, "breakdown", "认栽等破功演完再接棒");
  assert.equal(sprite3d.performanceQueues.get("laodun").some((p) => p.state === "nervous"), true, "甩锅已进入下一拍队列");
  app.handleEvent({ k: "pop", s: 1, i: 0, boom: 1, dur: 1400 });
  assert.equal(sprite3d.currentPerformance("laodun").state, "breakdown", "爆炸反应立即接棒");
  assert.equal(sprite3d.currentPerformance("laodun").seat, 1, "爆炸表演保留受罚座位");
  sprite3d.clearAll();
}
