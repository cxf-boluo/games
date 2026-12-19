// 国潮美术资源：统一色彩、纸纹/底纹、吉祥纹样、按钮、牌面/牌背、生肖头像、奖牌。
// 角色头像优先使用 Blender 预渲染透明序列帧；缺图/Node 环境自动回退矢量绘制。
import { sprite3d, stateForMood } from "./sprite3d.js";

export const COLORS = {
  lacquer: "#4a1010",
  lacquerMid: "#741b18",
  lacquerHi: "#93261f",
  lacquerDeep: "#2b0808",
  paper: "#fbf0d9",
  paperHi: "#fffaec",
  paperMid: "#f1dfba",
  paperLow: "#e2c896",
  card: "#fbf0d9",
  cardBack: "#9a1f1f",
  cardBackDark: "#5c1212",
  gold: "#e8c25a",
  goldHi: "#fff0b8",
  goldDark: "#a97f24",
  goldDeep: "#6f4c10",
  jade: "#2f9e6b",
  jadeHi: "#8ce99a",
  jadeDark: "#1e6f4c",
  red: "#cf332c",
  redDeep: "#8f1b16",
  ink: "#2b1414",
  inkSoft: "#6b4636",
  inkFaint: "#9a7a66",
  muted: "#c9a9a0",
  white: "#ffffff",
  overlay: "rgba(14,5,5,0.62)",
};

export const FONT = '"PingFang SC", "Hiragino Sans GB", "Helvetica Neue", sans-serif';
export const NUM_FONT = '"Avenir Next Condensed", "DIN Alternate", "PingFang SC", sans-serif';

// ---------------- 基础几何 ----------------

export function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

export function fillRound(ctx, x, y, w, h, r, color) {
  roundRect(ctx, x, y, w, h, r);
  ctx.fillStyle = color;
  ctx.fill();
}

export function strokeRound(ctx, x, y, w, h, r, color, lw = 1.5) {
  roundRect(ctx, x, y, w, h, r);
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.stroke();
}

export function text(ctx, str, x, y, size, color, align = "center", weight = "bold", font = FONT) {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillText(str, x, y);
}

/** 量宽：带缓存字体设置，measureText 缺失时退化为估算 */
export function measure(ctx, str, size, weight = "500", font = FONT) {
  ctx.save();
  ctx.font = `${weight} ${size}px ${font}`;
  let w;
  try {
    w = ctx.measureText ? ctx.measureText(String(str)).width : String(str).length * size * 0.9;
  } catch {
    w = String(str).length * size * 0.9;
  }
  ctx.restore();
  return typeof w === "number" ? w : String(str).length * size * 0.9;
}

// 行首禁则 / 行尾禁则
const NO_LINE_START = new Set("、，。；：！？）」』】〉》”’…%,.!?:;)]}");
const NO_LINE_END = new Set("（「『【〈《“‘([{");

/**
 * 中文按宽度折行：数字/英文串保持整体，标点遵守行首/行尾禁则。
 * 返回行数组；不做绘制，由调用方决定排版。
 */
export function wrapLines(ctx, str, maxW, size, weight = "500", font = FONT) {
  const s = String(str);
  const tokens = [];
  let buf = "";
  for (const ch of s) {
    const isAlnum = /[0-9A-Za-z]/.test(ch);
    const isJoiner = /[+\-–—./%]/.test(ch);
    if (isAlnum || (buf && isJoiner)) {
      buf += ch;
    } else {
      if (buf) {
        tokens.push(buf);
        buf = "";
      }
      tokens.push(ch);
    }
  }
  if (buf) tokens.push(buf);

  const width = (t) => measure(ctx, t, size, weight, font);
  const lines = [];
  let line = "";
  for (const tok of tokens) {
    if (!line) {
      line = tok;
      continue;
    }
    if (width(line + tok) <= maxW) {
      line += tok;
      continue;
    }
    // 行首禁则：标点不放行首，挂在上一行（允许轻微超出）
    if (NO_LINE_START.has(tok)) {
      line += tok;
      continue;
    }
    // 行尾禁则：开引号/括号不留在行尾，随下一行一起走
    const last = line[line.length - 1];
    if (NO_LINE_END.has(last)) {
      lines.push(line.slice(0, -1));
      line = last + tok;
      continue;
    }
    lines.push(line);
    line = tok;
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}

/** 单行截断：超出宽度时以省略号结尾 */
export function fitText(ctx, str, maxW, size, weight = "500", font = FONT) {
  const s = String(str);
  if (measure(ctx, s, size, weight, font) <= maxW) return s;
  let out = s;
  while (out.length > 1 && measure(ctx, out + "…", size, weight, font) > maxW) {
    out = out.slice(0, -1);
  }
  return out + "…";
}

export function shade(hex, amt) {
  try {
    const c = hex.replace("#", "");
    const n = parseInt(c.length === 3 ? c.replace(/(.)/g, "$1$1") : c, 16);
    const r = Math.max(0, Math.min(255, ((n >> 16) & 255) + amt));
    const g = Math.max(0, Math.min(255, ((n >> 8) & 255) + amt));
    const b = Math.max(0, Math.min(255, (n & 255) + amt));
    return `rgb(${r},${g},${b})`;
  } catch {
    return hex;
  }
}

/** 固定种子伪随机，让纹理每帧一致且不抖动 */
export function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// ---------------- 底纹与氛围 ----------------

/** 朱砂漆面背景：径向暖光 + 灯笼光晕 + 金屑雪 + 纸纹 */
export function drawBackdrop(ctx, W, H, t) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, "#3a0b0b");
  g.addColorStop(0.45, COLORS.lacquerMid);
  g.addColorStop(1, COLORS.lacquerHi);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // 中心舞台光
  const cg = ctx.createRadialGradient(W / 2, H * 0.34, 0, W / 2, H * 0.34, Math.max(W, H) * 0.72);
  cg.addColorStop(0, "rgba(255,196,120,0.16)");
  cg.addColorStop(0.5, "rgba(220,110,60,0.06)");
  cg.addColorStop(1, "rgba(0,0,0,0.28)");
  ctx.fillStyle = cg;
  ctx.fillRect(0, 0, W, H);

  // 暗角
  const vg = ctx.createRadialGradient(W / 2, H * 0.45, Math.min(W, H) * 0.35, W / 2, H * 0.45, Math.max(W, H) * 0.78);
  vg.addColorStop(0, "rgba(0,0,0,0)");
  vg.addColorStop(1, "rgba(12,2,2,0.5)");
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);

  // 云纹暗纹
  drawCloudLattice(ctx, W, H, "rgba(255,225,170,0.045)");

  // 顶部灯笼暖光
  for (const [x, ph] of [
    [W * 0.08, 0],
    [W * 0.92, 1.7],
  ]) {
    const a = 0.2 + 0.06 * Math.sin(t / 1500 + ph);
    const rg = ctx.createRadialGradient(x, 18, 0, x, 18, 210);
    rg.addColorStop(0, `rgba(255,200,110,${a})`);
    rg.addColorStop(0.45, `rgba(255,150,70,${a * 0.4})`);
    rg.addColorStop(1, "rgba(255,120,40,0)");
    ctx.fillStyle = rg;
    ctx.fillRect(x - 210, -192, 420, 420);
  }

  // 金色碎屑 / 雪
  for (let i = 0; i < 22; i++) {
    const sp = 0.012 + (i % 5) * 0.006;
    const x = (((i * 131.7) % W) + Math.sin(t / (900 + i * 60) + i) * 12 + W) % W;
    const fy = (t * sp + i * 173) % (H + 40);
    const y = i % 2 === 0 ? fy * 0.3 : H - fy * 0.3;
    const gold = i % 3 !== 0;
    ctx.save();
    ctx.globalAlpha = 0.12 + 0.09 * Math.sin(t / 700 + i);
    if (gold) {
      ctx.translate(x, y);
      ctx.rotate(t / 1700 + i);
      ctx.fillStyle = "#ffd98a";
      ctx.fillRect(-3, -2, 6, 4);
    } else {
      ctx.fillStyle = "rgba(255,248,232,0.9)";
      ctx.beginPath();
      ctx.arc(x, y, 1.4 + (i % 2) * 0.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

/** 祥云回纹暗格：极低对比，给漆面一点文化肌理 */
function drawCloudLattice(ctx, W, H, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  const step = 54;
  for (let y = 0; y < H + step; y += step) {
    for (let x = -step / 2; x < W + step; x += step) {
      const ox = x + ((Math.floor(y / step) % 2) * step) / 2;
      ctx.beginPath();
      ctx.arc(ox, y, 11, Math.PI, Math.PI * 1.9);
      ctx.arc(ox + 16, y, 11, Math.PI * 0.1, Math.PI);
      ctx.stroke();
    }
  }
  ctx.restore();
}

// ---------------- 除夕厅堂场景（大厅 / 房间 / 对局背景） ----------------

/** 酒坛道具：红布封口 + 金绳 + 福字斗方 */
function drawWineJar(ctx, cx, baseY, s) {
  const w = s * 0.78;
  const h = s;
  ctx.save();
  // 投影
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.beginPath();
  ctx.ellipse(cx, baseY + 1, w * 0.62, s * 0.07, 0, 0, Math.PI * 2);
  ctx.fill();
  // 坛身
  const g = ctx.createLinearGradient(cx - w * 0.5, 0, cx + w * 0.5, 0);
  g.addColorStop(0, "#1f0c09");
  g.addColorStop(0.3, "#532217");
  g.addColorStop(0.58, "#74351f");
  g.addColorStop(0.82, "#3f180f");
  g.addColorStop(1, "#1c0907");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.3, baseY - h * 0.82);
  ctx.bezierCurveTo(cx - w * 0.58, baseY - h * 0.52, cx - w * 0.52, baseY - h * 0.12, cx - w * 0.34, baseY);
  ctx.quadraticCurveTo(cx, baseY + h * 0.06, cx + w * 0.34, baseY);
  ctx.bezierCurveTo(cx + w * 0.52, baseY - h * 0.12, cx + w * 0.58, baseY - h * 0.52, cx + w * 0.3, baseY - h * 0.82);
  ctx.closePath();
  ctx.fill();
  // 高光
  ctx.strokeStyle = "rgba(255,205,150,0.16)";
  ctx.lineWidth = Math.max(1.4, s * 0.03);
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.28, baseY - h * 0.66);
  ctx.quadraticCurveTo(cx - w * 0.4, baseY - h * 0.36, cx - w * 0.26, baseY - h * 0.12);
  ctx.stroke();
  // 坛口
  fillRound(ctx, cx - w * 0.3, baseY - h * 0.88, w * 0.6, h * 0.1, h * 0.05, "#2c120c");
  // 红布盖
  ctx.fillStyle = "#c22a22";
  ctx.beginPath();
  ctx.ellipse(cx, baseY - h * 0.88, w * 0.36, h * 0.11, 0, Math.PI, Math.PI * 2);
  ctx.quadraticCurveTo(cx + w * 0.38, baseY - h * 0.78, cx + w * 0.28, baseY - h * 0.74);
  ctx.lineTo(cx + w * 0.18, baseY - h * 0.8);
  ctx.lineTo(cx + w * 0.06, baseY - h * 0.73);
  ctx.lineTo(cx - w * 0.06, baseY - h * 0.8);
  ctx.lineTo(cx - w * 0.18, baseY - h * 0.73);
  ctx.lineTo(cx - w * 0.28, baseY - h * 0.8);
  ctx.quadraticCurveTo(cx - w * 0.38, baseY - h * 0.78, cx - w * 0.36, baseY - h * 0.88);
  ctx.closePath();
  ctx.fill();
  // 金绳
  ctx.strokeStyle = "#e8c25a";
  ctx.lineWidth = Math.max(1.2, s * 0.028);
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.34, baseY - h * 0.8);
  ctx.quadraticCurveTo(cx, baseY - h * 0.74, cx + w * 0.34, baseY - h * 0.8);
  ctx.stroke();
  // 福字斗方
  const d = w * 0.34;
  ctx.save();
  ctx.translate(cx, baseY - h * 0.46);
  ctx.rotate(Math.PI / 4);
  fillRound(ctx, -d / 2, -d / 2, d, d, d * 0.12, "#cf332c");
  strokeRound(ctx, -d / 2 + 1, -d / 2 + 1, d - 2, d - 2, d * 0.1, "rgba(255,220,140,0.7)", 1);
  ctx.restore();
  text(ctx, "福", cx, baseY - h * 0.45, Math.floor(d * 1.02), "#ffe9a8", "center", "900");
  ctx.restore();
}

/** 年桔盆栽：陶盆 + 墨绿枝叶 + 金桔 + 挂小利是 */
function drawKumquatPot(ctx, cx, baseY, s) {
  ctx.save();
  // 投影
  ctx.fillStyle = "rgba(0,0,0,0.32)";
  ctx.beginPath();
  ctx.ellipse(cx, baseY + 1, s * 0.28, s * 0.055, 0, 0, Math.PI * 2);
  ctx.fill();
  // 陶盆
  const potW = s * 0.44;
  const potH = s * 0.26;
  const pg = ctx.createLinearGradient(cx - potW / 2, 0, cx + potW / 2, 0);
  pg.addColorStop(0, "#2a1009");
  pg.addColorStop(0.45, "#6a2e19");
  pg.addColorStop(0.75, "#7d3a20");
  pg.addColorStop(1, "#260d08");
  ctx.fillStyle = pg;
  ctx.beginPath();
  ctx.moveTo(cx - potW * 0.52, baseY - potH);
  ctx.lineTo(cx + potW * 0.52, baseY - potH);
  ctx.lineTo(cx + potW * 0.36, baseY);
  ctx.quadraticCurveTo(cx, baseY + potH * 0.1, cx - potW * 0.36, baseY);
  ctx.closePath();
  ctx.fill();
  // 盆沿
  fillRound(ctx, cx - potW * 0.56, baseY - potH - s * 0.035, potW * 1.12, s * 0.07, s * 0.025, "#4b1d10");
  fillRound(ctx, cx - potW * 0.56, baseY - potH - s * 0.035, potW * 1.12, s * 0.022, s * 0.011, "rgba(255,196,130,0.22)");
  // 枝干
  ctx.strokeStyle = "#2a140c";
  ctx.lineWidth = Math.max(1.4, s * 0.03);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(cx, baseY - potH);
  ctx.quadraticCurveTo(cx - s * 0.05, baseY - s * 0.52, cx - s * 0.02, baseY - s * 0.78);
  ctx.moveTo(cx - s * 0.02, baseY - s * 0.52);
  ctx.quadraticCurveTo(cx + s * 0.16, baseY - s * 0.6, cx + s * 0.24, baseY - s * 0.74);
  ctx.moveTo(cx - s * 0.03, baseY - s * 0.6);
  ctx.quadraticCurveTo(cx - s * 0.18, baseY - s * 0.68, cx - s * 0.26, baseY - s * 0.8);
  ctx.stroke();
  // 叶团
  const leaves = [
    [-0.14, 0.84, 0.16],
    [0.12, 0.86, 0.17],
    [-0.24, 0.72, 0.13],
    [0.22, 0.72, 0.13],
    [0.0, 0.96, 0.15],
    [-0.08, 0.68, 0.12],
    [0.1, 0.64, 0.12],
  ];
  for (const [dx, fy, rr] of leaves) {
    const lx = cx + dx * s;
    const ly = baseY - fy * s;
    const lg = ctx.createLinearGradient(lx - rr * s, ly - rr * s, lx + rr * s, ly + rr * s);
    lg.addColorStop(0, "#356b3b");
    lg.addColorStop(0.6, "#1f4b2a");
    lg.addColorStop(1, "#12301a");
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.ellipse(lx, ly, rr * s * 1.35, rr * s * 0.82, dx * 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(180,230,150,0.14)";
    ctx.beginPath();
    ctx.ellipse(lx - rr * s * 0.2, ly - rr * s * 0.24, rr * s * 0.5, rr * s * 0.24, -0.4, 0, Math.PI * 2);
    ctx.fill();
  }
  // 金桔
  const rnd = seeded(77);
  for (let i = 0; i < 13; i++) {
    const fx = (rnd() - 0.5) * 0.64;
    const fy = 0.56 + rnd() * 0.42;
    const r = Math.max(2, s * 0.045 * (0.8 + rnd() * 0.4));
    const ox = cx + fx * s;
    const oy = baseY - fy * s;
    const fg = ctx.createRadialGradient(ox - r * 0.35, oy - r * 0.35, r * 0.1, ox, oy, r);
    fg.addColorStop(0, "#ffd166");
    fg.addColorStop(0.6, "#f59c26");
    fg.addColorStop(1, "#c46a10");
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.arc(ox, oy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // 小利是挂饰
  for (const [fx, fy, rot] of [
    [-0.26, 0.6, -0.15],
    [0.24, 0.64, 0.14],
  ]) {
    ctx.save();
    ctx.translate(cx + fx * s, baseY - fy * s);
    ctx.rotate(rot);
    fillRound(ctx, -s * 0.055, 0, s * 0.11, s * 0.16, s * 0.02, "#cf332c");
    strokeRound(ctx, -s * 0.055 + 0.5, 0.5, s * 0.11 - 1, s * 0.16 - 1, s * 0.02, "rgba(255,220,130,0.7)", 1);
    ctx.fillStyle = "#ffe08a";
    ctx.beginPath();
    ctx.arc(0, s * 0.07, s * 0.022, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

/** 月洞花窗：木框 + 棂格 + 夜色庭院与远焰 */
function drawMoonWindow(ctx, cx, cy, r, t = 0, alpha = 1) {
  ctx.save();
  ctx.globalAlpha *= alpha;
  // 光晕
  const halo = ctx.createRadialGradient(cx, cy, r * 0.82, cx, cy, r * 1.5);
  halo.addColorStop(0, "rgba(255,180,100,0.16)");
  halo.addColorStop(0.6, "rgba(230,120,60,0.07)");
  halo.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 1.5, 0, Math.PI * 2);
  ctx.fill();
  // 外框
  ctx.fillStyle = "#4a2312";
  ctx.beginPath();
  ctx.arc(cx, cy, r + 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(232,194,90,0.6)";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(cx, cy, r + 1.5, 0, Math.PI * 2);
  ctx.stroke();
  // 窗内夜景
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r - 2, 0, Math.PI * 2);
  ctx.clip();
  const night = ctx.createLinearGradient(cx, cy - r, cx, cy + r);
  night.addColorStop(0, "#071426");
  night.addColorStop(0.52, "#122c44");
  night.addColorStop(1, "#2c3a45");
  ctx.fillStyle = night;
  ctx.fillRect(cx - r - 2, cy - r - 2, r * 2 + 4, r * 2 + 4);
  // 月亮
  const mx = cx + r * 0.34;
  const my = cy - r * 0.38;
  const mg = ctx.createRadialGradient(mx, my, 1, mx, my, r * 0.44);
  mg.addColorStop(0, "rgba(255,244,210,0.95)");
  mg.addColorStop(0.34, "rgba(255,228,170,0.55)");
  mg.addColorStop(1, "rgba(255,210,140,0)");
  ctx.fillStyle = mg;
  ctx.beginPath();
  ctx.arc(mx, my, r * 0.44, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#fff4d8";
  ctx.beginPath();
  ctx.arc(mx, my, r * 0.16, 0, Math.PI * 2);
  ctx.fill();
  // 星点
  const rnd = seeded(19);
  ctx.fillStyle = "rgba(255,240,210,0.75)";
  for (let i = 0; i < 16; i++) {
    const ang = rnd() * Math.PI * 2;
    const rad = rnd() * r * 0.9;
    const sx = cx + Math.cos(ang) * rad;
    const sy = cy + Math.sin(ang) * rad * 0.8;
    const tw = 0.5 + 0.5 * Math.sin(t / 700 + i * 1.7);
    ctx.globalAlpha = alpha * (0.25 + tw * 0.5);
    ctx.beginPath();
    ctx.arc(sx, sy, 0.9 + (i % 2) * 0.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = alpha;
  // 远方烟花
  for (const [fx, fy, ph, col] of [
    [-0.42, -0.34, 0.4, "255,214,120"],
    [0.1, -0.56, 1.7, "255,130,100"],
    [-0.2, -0.12, 2.6, "255,196,96"],
  ]) {
    const bx = cx + fx * r;
    const by = cy + fy * r;
    const fl = 0.6 + 0.4 * Math.sin(t / 420 + ph);
    ctx.strokeStyle = `rgba(${col},${0.34 * fl})`;
    ctx.lineWidth = 1;
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + ph;
      ctx.beginPath();
      ctx.moveTo(bx + Math.cos(a) * 2, by + Math.sin(a) * 2);
      ctx.lineTo(bx + Math.cos(a) * (5 + fl * 3), by + Math.sin(a) * (5 + fl * 3));
      ctx.stroke();
    }
  }
  // 屋檐剪影
  ctx.fillStyle = "#0b1722";
  ctx.beginPath();
  ctx.moveTo(cx - r, cy + r * 0.6);
  ctx.lineTo(cx - r * 0.6, cy + r * 0.46);
  ctx.quadraticCurveTo(cx - r * 0.3, cy + r * 0.5, cx, cy + r * 0.4);
  ctx.quadraticCurveTo(cx + r * 0.34, cy + r * 0.52, cx + r * 0.62, cy + r * 0.46);
  ctx.lineTo(cx + r, cy + r * 0.62);
  ctx.lineTo(cx + r, cy + r);
  ctx.lineTo(cx - r, cy + r);
  ctx.closePath();
  ctx.fill();
  // 窗棂：环形 + 放射
  ctx.strokeStyle = "rgba(40,18,10,0.92)";
  ctx.lineWidth = Math.max(2, r * 0.032);
  for (const k of [0.36, 0.72]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r * k, 0, Math.PI * 2);
    ctx.stroke();
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * 0.36, cy + Math.sin(a) * r * 0.36);
    ctx.lineTo(cx + Math.cos(a) * r * 0.98, cy + Math.sin(a) * r * 0.98);
    ctx.stroke();
  }
  // 内圈暖光
  const innerGlow = ctx.createRadialGradient(cx, cy + r * 0.2, r * 0.2, cx, cy + r * 0.2, r);
  innerGlow.addColorStop(0, "rgba(255,180,110,0.14)");
  innerGlow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = innerGlow;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  ctx.restore();
  // 边框高光
  ctx.strokeStyle = "rgba(255,210,140,0.28)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, r + 4, Math.PI * 1.08, Math.PI * 1.62);
  ctx.stroke();
  ctx.restore();
}

/** 大厅/房间背景：除夕宴席厅堂全景（木梁、帷幔、月洞窗、酒坛、年桔、光锥） */
export function drawHallScene(ctx, W, H, t = 0) {
  // 墙面底色
  const wall = ctx.createLinearGradient(0, 0, 0, H);
  wall.addColorStop(0, "#140706");
  wall.addColorStop(0.3, "#32100c");
  wall.addColorStop(0.64, "#401711");
  wall.addColorStop(1, "#140504");
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, W, H);
  // 竖向木板缝
  ctx.save();
  ctx.strokeStyle = "rgba(10,3,2,0.45)";
  ctx.lineWidth = 2;
  for (let i = 1; i < 7; i++) {
    const x = (W * i) / 7;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H * 0.74);
    ctx.stroke();
  }
  ctx.strokeStyle = "rgba(255,190,130,0.045)";
  ctx.lineWidth = 1;
  for (let i = 1; i < 7; i++) {
    const x = (W * i) / 7 + 2.5;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H * 0.74);
    ctx.stroke();
  }
  // 墙面壁灯暖光（左右各一）
  for (const sx of [0.1, 0.9]) {
    const lx = W * sx;
    const ly = H * 0.22;
    const lg = ctx.createRadialGradient(lx, ly, 2, lx, ly, W * 0.32);
    lg.addColorStop(0, "rgba(255,188,104,0.16)");
    lg.addColorStop(1, "rgba(255,120,50,0)");
    ctx.fillStyle = lg;
    ctx.fillRect(lx - W * 0.32, ly - W * 0.32, W * 0.64, W * 0.64);
  }
  ctx.restore();

  // 月洞窗：放在大厅视觉中心（会被前方手牌/吉祥物部分遮挡作舞台背景）
  const winCy = H * 0.455;
  const winR = Math.min(W * 0.355, H * 0.155);
  drawMoonWindow(ctx, W / 2, winCy, winR, t, 1);

  // 左右立柱
  for (const side of [-1, 1]) {
    const px = side < 0 ? 0 : W - 18;
    const pg = ctx.createLinearGradient(px, 0, px + 18, 0);
    if (side < 0) {
      pg.addColorStop(0, "#190907");
      pg.addColorStop(0.5, "#3e1a12");
      pg.addColorStop(1, "#1b0806");
    } else {
      pg.addColorStop(0, "#1b0806");
      pg.addColorStop(0.5, "#3e1a12");
      pg.addColorStop(1, "#190907");
    }
    ctx.fillStyle = pg;
    ctx.fillRect(px, 0, 18, H * 0.66);
    ctx.strokeStyle = "rgba(232,194,90,0.16)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(side < 0 ? 17 : W - 17, 0);
    ctx.lineTo(side < 0 ? 17 : W - 17, H * 0.66);
    ctx.stroke();
  }

  // 地板（透视木地板 + 暖光池）
  const floorY = H * 0.585;
  const fg = ctx.createLinearGradient(0, floorY, 0, H);
  fg.addColorStop(0, "#2c100b");
  fg.addColorStop(0.5, "#36140e");
  fg.addColorStop(1, "#180605");
  ctx.fillStyle = fg;
  ctx.fillRect(0, floorY, W, H - floorY);
  ctx.save();
  ctx.strokeStyle = "rgba(255,180,110,0.06)";
  ctx.lineWidth = 1;
  for (let i = 0; i < 7; i++) {
    const bx = (W * i) / 6;
    const tx = W / 2 + (bx - W / 2) * 0.4;
    ctx.beginPath();
    ctx.moveTo(tx, floorY);
    ctx.lineTo(bx, H);
    ctx.stroke();
  }
  const pool = ctx.createRadialGradient(W / 2, H * 0.74, 10, W / 2, H * 0.74, W * 0.62);
  pool.addColorStop(0, "rgba(255,190,110,0.13)");
  pool.addColorStop(0.6, "rgba(240,130,60,0.05)");
  pool.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = pool;
  ctx.fillRect(0, floorY, W, H - floorY);
  // 墙脚踢线
  ctx.fillStyle = "#1d0907";
  ctx.fillRect(0, floorY - 5, W, 8);
  ctx.fillStyle = "rgba(232,194,90,0.24)";
  ctx.fillRect(0, floorY - 6, W, 1.5);
  ctx.restore();

  // 天花木梁 + 红帷幔
  ctx.save();
  ctx.fillStyle = "#1a0907";
  ctx.fillRect(0, 0, W, 22);
  ctx.fillStyle = "#2d120d";
  ctx.fillRect(0, 14, W, 10);
  ctx.fillStyle = "rgba(255,190,130,0.10)";
  ctx.fillRect(0, 14, W, 2);
  // 帷幔垂带
  const valH = Math.min(64, H * 0.075);
  const vg = ctx.createLinearGradient(0, 20, 0, 20 + valH);
  vg.addColorStop(0, "#8f1b16");
  vg.addColorStop(0.55, "#681410");
  vg.addColorStop(1, "#480d0b");
  ctx.fillStyle = vg;
  ctx.beginPath();
  ctx.moveTo(0, 20);
  ctx.lineTo(W, 20);
  ctx.lineTo(W, 20 + valH * 0.55);
  for (let i = 5; i >= 0; i--) {
    const x1 = (W * (i + 1)) / 6;
    const x0 = (W * i) / 6;
    ctx.quadraticCurveTo((x0 + x1) / 2, 20 + valH * 1.05, x0, 20 + valH * 0.55);
  }
  ctx.closePath();
  ctx.fill();
  // 帷幔金边
  ctx.strokeStyle = "rgba(232,194,90,0.45)";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, 20 + valH * 0.55);
  for (let i = 0; i < 6; i++) {
    const x0 = (W * i) / 6;
    const x1 = (W * (i + 1)) / 6;
    ctx.quadraticCurveTo((x0 + x1) / 2, 20 + valH * 1.05, x1, 20 + valH * 0.55);
  }
  ctx.stroke();
  ctx.restore();

  // 顶部中心暖光锥
  ctx.save();
  const cone = ctx.createLinearGradient(0, 16, 0, H * 0.66);
  cone.addColorStop(0, "rgba(255,196,120,0.16)");
  cone.addColorStop(0.5, "rgba(255,160,90,0.06)");
  cone.addColorStop(1, "rgba(255,140,70,0)");
  ctx.fillStyle = cone;
  ctx.beginPath();
  ctx.moveTo(W / 2 - W * 0.06, 14);
  ctx.lineTo(W / 2 + W * 0.06, 14);
  ctx.lineTo(W * 0.86, H * 0.64);
  ctx.lineTo(W * 0.14, H * 0.64);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // 左侧酒坛 / 右侧年桔（压在厅堂舞台两角）
  const propBase = H * 0.545;
  drawWineJar(ctx, Math.max(30, W * 0.082), propBase, H * 0.098);
  drawKumquatPot(ctx, W - Math.max(30, W * 0.082), propBase, H * 0.102);

  // 光柱里的浮尘
  ctx.save();
  for (let i = 0; i < 20; i++) {
    const x = W * (0.2 + ((i * 0.37) % 0.6)) + Math.sin(t / (900 + i * 40) + i) * 8;
    const fy = (t * (0.008 + (i % 4) * 0.004) + i * 97) % (H * 0.56);
    const y = 40 + fy;
    const tw = 0.5 + 0.5 * Math.sin(t / 600 + i * 2.1);
    ctx.globalAlpha = 0.08 + tw * 0.18;
    ctx.fillStyle = i % 3 === 0 ? "#ffe9b8" : "#ffc98a";
    ctx.beginPath();
    ctx.arc(x, y, 1 + (i % 3) * 0.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // 四周暗角
  const vg2 = ctx.createRadialGradient(W / 2, H * 0.45, Math.min(W, H) * 0.36, W / 2, H * 0.45, Math.max(W, H) * 0.78);
  vg2.addColorStop(0, "rgba(0,0,0,0)");
  vg2.addColorStop(1, "rgba(8,2,2,0.52)");
  ctx.fillStyle = vg2;
  ctx.fillRect(0, 0, W, H);
}

/** 对局背景：更暗的厅堂 + 桌心聚光 + 月洞窗 + 木梁，让座位与牌桌成为焦点 */
export function drawGameScene(ctx, W, H, t = 0) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, "#170706");
  g.addColorStop(0.34, "#35100d");
  g.addColorStop(0.68, "#451511");
  g.addColorStop(1, "#160505");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // 墙面暗格木纹
  ctx.save();
  ctx.strokeStyle = "rgba(10,3,2,0.4)";
  ctx.lineWidth = 2;
  for (let i = 1; i < 6; i++) {
    const x = (W * i) / 6;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H * 0.7);
    ctx.stroke();
  }
  ctx.restore();
  // 月洞窗移到桌后，压暗作为景深
  drawMoonWindow(ctx, W / 2, H * 0.41, Math.min(W * 0.42, H * 0.2), t, 0.62);
  // 顶部木梁
  ctx.fillStyle = "#150706";
  ctx.fillRect(0, 0, W, 16);
  ctx.fillStyle = "#2a100c";
  ctx.fillRect(0, 10, W, 10);
  ctx.fillStyle = "rgba(255,190,130,0.08)";
  ctx.fillRect(0, 10, W, 2);
  // 立柱
  for (const side of [-1, 1]) {
    const px = side < 0 ? 0 : W - 14;
    ctx.fillStyle = side < 0 ? "#1c0907" : "#190806";
    ctx.fillRect(px, 0, 14, H);
    ctx.fillStyle = "rgba(255,190,130,0.06)";
    ctx.fillRect(side < 0 ? 13 : W - 15, 0, 1.5, H);
  }
  // 地板 + 桌心暖光
  const floorY = H * 0.6;
  const fg = ctx.createLinearGradient(0, floorY, 0, H);
  fg.addColorStop(0, "#2a0e09");
  fg.addColorStop(1, "#120404");
  ctx.fillStyle = fg;
  ctx.fillRect(0, floorY, W, H - floorY);
  const pool = ctx.createRadialGradient(W / 2, H * 0.55, 20, W / 2, H * 0.55, W * 0.72);
  pool.addColorStop(0, "rgba(255,190,110,0.15)");
  pool.addColorStop(0.55, "rgba(240,120,60,0.05)");
  pool.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = pool;
  ctx.fillRect(0, 0, W, H);
  // 顶部光锥
  const cone = ctx.createLinearGradient(0, 12, 0, H * 0.62);
  cone.addColorStop(0, "rgba(255,196,120,0.14)");
  cone.addColorStop(1, "rgba(255,140,70,0)");
  ctx.fillStyle = cone;
  ctx.beginPath();
  ctx.moveTo(W / 2 - W * 0.07, 12);
  ctx.lineTo(W / 2 + W * 0.07, 12);
  ctx.lineTo(W * 0.82, H * 0.6);
  ctx.lineTo(W * 0.18, H * 0.6);
  ctx.closePath();
  ctx.fill();
  // 浮尘
  ctx.save();
  for (let i = 0; i < 14; i++) {
    const x = W * (0.24 + ((i * 0.33) % 0.52)) + Math.sin(t / (1000 + i * 50) + i) * 6;
    const fy = (t * (0.006 + (i % 3) * 0.004) + i * 83) % (H * 0.52);
    ctx.globalAlpha = 0.06 + 0.12 * (0.5 + 0.5 * Math.sin(t / 650 + i * 1.9));
    ctx.fillStyle = i % 3 === 0 ? "#ffe9b8" : "#ffc98a";
    ctx.beginPath();
    ctx.arc(x, 30 + fy, 1 + (i % 2) * 0.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  // 暗角
  const vg = ctx.createRadialGradient(W / 2, H * 0.45, Math.min(W, H) * 0.34, W / 2, H * 0.45, Math.max(W, H) * 0.8);
  vg.addColorStop(0, "rgba(0,0,0,0)");
  vg.addColorStop(1, "rgba(8,2,2,0.58)");
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);
}

/** 虎头帽福娃吉祥物：大厅主视觉角色，手举守岁灯笼、怀抱福牌 */
export function drawMascot(ctx, cx, cy, height, t = 0) {
  const u = height / 120;
  const bob = Math.sin(t / 720) * 1.5;
  ctx.save();
  ctx.translate(cx, cy + bob);
  ctx.scale(u, u);
  // 地面投影
  const sg = ctx.createRadialGradient(0, 60, 2, 0, 60, 36);
  sg.addColorStop(0, "rgba(0,0,0,0.4)");
  sg.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = sg;
  ctx.beginPath();
  ctx.ellipse(0, 60, 34, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  // 小短腿 + 红布鞋
  for (const sx of [-11, 11]) {
    fillRound(ctx, sx - 6.5, 43, 13, 12, 4, "#241414");
    fillRound(ctx, sx - 8, 51, 16, 8, 4, "#b9271f");
    fillRound(ctx, sx - 8, 56, 16, 2.6, 1.3, "#e8c25a");
  }
  // 红唐装身体
  const jg = ctx.createLinearGradient(0, 4, 0, 52);
  jg.addColorStop(0, "#e04a36");
  jg.addColorStop(0.55, "#c9312a");
  jg.addColorStop(1, "#8f1b16");
  ctx.beginPath();
  ctx.moveTo(-20, 6);
  ctx.quadraticCurveTo(-31, 12, -29, 34);
  ctx.quadraticCurveTo(-28, 46, -22, 48);
  ctx.lineTo(22, 48);
  ctx.quadraticCurveTo(28, 46, 29, 34);
  ctx.quadraticCurveTo(31, 12, 20, 6);
  ctx.closePath();
  ctx.fillStyle = jg;
  ctx.fill();
  ctx.strokeStyle = "rgba(255,200,120,0.35)";
  ctx.lineWidth = 1.2;
  ctx.stroke();
  // 衣襟金边 + 盘扣
  ctx.strokeStyle = "#f0cf7a";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 8);
  ctx.quadraticCurveTo(5, 26, 0, 46);
  ctx.stroke();
  ctx.fillStyle = "#ffe08a";
  for (const by of [16, 28, 40]) {
    ctx.beginPath();
    ctx.arc(0.5, by, 2.1, 0, Math.PI * 2);
    ctx.fill();
  }
  // 下摆金边
  ctx.strokeStyle = "rgba(232,194,90,0.85)";
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-22, 45);
  ctx.quadraticCurveTo(0, 49, 22, 45);
  ctx.stroke();
  // 左臂 + 福牌
  ctx.save();
  ctx.translate(-25, 14);
  ctx.rotate(0.42);
  fillRound(ctx, -7, -1, 14, 22, 6, "#cf332c");
  fillRound(ctx, -8, 19, 16, 8, 4, "#f6d3b3");
  ctx.restore();
  ctx.save();
  ctx.translate(-24, 34);
  ctx.rotate(-0.18);
  fillRound(ctx, -11, -15, 22, 30, 3, "#cf332c");
  strokeRound(ctx, -10, -14, 20, 28, 3, "rgba(255,220,130,0.8)", 1.4);
  ctx.strokeStyle = "#ffe08a";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-11, -6);
  ctx.quadraticCurveTo(0, -1, 11, -6);
  ctx.stroke();
  text(ctx, "福", 0, 4, 13, "#ffe08a", "center", "900");
  ctx.restore();
  // 右臂高举守岁灯
  ctx.save();
  ctx.translate(22, 16);
  ctx.rotate(-0.55);
  fillRound(ctx, -7, -4, 14, 22, 6, "#cf332c");
  fillRound(ctx, -8, 15, 16, 8, 4, "#f6d3b3");
  ctx.restore();
  // 守岁灯：朱红灯笼 + 金穗 + 摇曳烛火
  ctx.save();
  ctx.translate(40, -7);
  ctx.rotate(0.16);
  const lg2 = ctx.createLinearGradient(-8, 0, 8, 0);
  lg2.addColorStop(0, "#d7362d");
  lg2.addColorStop(0.5, "#f25742");
  lg2.addColorStop(1, "#a51d18");
  // 灯穗
  ctx.strokeStyle = "#f0cf7a";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(0, 9);
  ctx.lineTo(-3, 16);
  ctx.moveTo(0, 9);
  ctx.lineTo(0, 17);
  ctx.moveTo(0, 9);
  ctx.lineTo(4, 16);
  ctx.stroke();
  // 灯笼主体
  ctx.beginPath();
  ctx.ellipse(0, -1, 8.5, 11, 0, 0, Math.PI * 2);
  ctx.fillStyle = lg2;
  ctx.fill();
  ctx.strokeStyle = "rgba(240,207,122,0.9)";
  ctx.lineWidth = 1.1;
  for (const ox of [-4, 0, 4]) {
    ctx.beginPath();
    ctx.ellipse(ox, -1, 3.4, 10.4, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  // 上下金口
  fillRound(ctx, -5, -13, 10, 3.2, 1.4, "#f0cf7a");
  fillRound(ctx, -4, 10, 8, 3, 1.3, "#f0cf7a");
  // 灯芯烛火
  const pulse = 0.75 + 0.25 * Math.sin(t / 90);
  ctx.fillStyle = `rgba(255,206,90,${0.5 * pulse})`;
  ctx.beginPath();
  ctx.arc(0, -15 + pulse, 4.4 * pulse, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#ffe27a";
  ctx.beginPath();
  ctx.moveTo(0, -21);
  ctx.quadraticCurveTo(3, -15, 0, -12);
  ctx.quadraticCurveTo(-3, -15, 0, -21);
  ctx.fill();
  ctx.restore();
  // 头（大圆脸）
  const faceG = ctx.createRadialGradient(-7, -28, 3, 0, -20, 30);
  faceG.addColorStop(0, "#ffe6c8");
  faceG.addColorStop(0.7, "#f9d3ae");
  faceG.addColorStop(1, "#e9b78d");
  ctx.fillStyle = faceG;
  ctx.beginPath();
  ctx.arc(0, -20, 27, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(120,70,40,0.28)";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(0, -20, 26.2, 0, Math.PI * 2);
  ctx.stroke();
  // 耳朵
  for (const sx of [-1, 1]) {
    ctx.fillStyle = "#f6cda6";
    ctx.beginPath();
    ctx.arc(sx * 26, -20, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(220,120,90,0.35)";
    ctx.beginPath();
    ctx.arc(sx * 26.5, -20, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }
  // 腮红
  ctx.fillStyle = "rgba(232,96,74,0.34)";
  ctx.beginPath();
  ctx.arc(-17, -12, 6, 0, Math.PI * 2);
  ctx.arc(17, -12, 6, 0, Math.PI * 2);
  ctx.fill();
  // 眼睛：白底 + 大瞳 + 高光
  for (const sx of [-1, 1]) {
    ctx.fillStyle = "#fffdf8";
    ctx.beginPath();
    ctx.ellipse(sx * 10.5, -20, 5.4, 6.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#3a1c10";
    ctx.beginPath();
    ctx.ellipse(sx * 10.5, -19.4, 3.8, 4.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(sx * 10.5 - 1.6, -21.6, 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.6)";
    ctx.beginPath();
    ctx.arc(sx * 10.5 + 1.6, -17.4, 0.8, 0, Math.PI * 2);
    ctx.fill();
  }
  // 眉毛
  ctx.strokeStyle = "#5a2a18";
  ctx.lineWidth = 2;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-15, -30.5);
  ctx.quadraticCurveTo(-10.5, -33, -6.5, -31);
  ctx.moveTo(15, -30.5);
  ctx.quadraticCurveTo(10.5, -33, 6.5, -31);
  ctx.stroke();
  // 鼻子
  ctx.strokeStyle = "rgba(170,96,62,0.65)";
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.arc(0, -13.5, 2.2, 0.2, Math.PI - 0.2);
  ctx.stroke();
  // 张嘴笑
  ctx.fillStyle = "#8f2a22";
  ctx.beginPath();
  ctx.ellipse(0, -7, 7.6, 5.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#f08a78";
  ctx.beginPath();
  ctx.ellipse(0, -5.2, 4.8, 2.8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.ellipse(0, -10.4, 5, 1.6, 0, 0, Math.PI * 2);
  ctx.fill();
  // 虎头帽
  const hatG = ctx.createLinearGradient(0, -56, 0, -22);
  hatG.addColorStop(0, "#f8bd3e");
  hatG.addColorStop(0.6, "#eda026");
  hatG.addColorStop(1, "#c47616");
  ctx.fillStyle = hatG;
  ctx.beginPath();
  ctx.moveTo(-27, -24);
  ctx.quadraticCurveTo(-31, -42, -14, -52);
  ctx.quadraticCurveTo(0, -58, 14, -52);
  ctx.quadraticCurveTo(31, -42, 27, -24);
  ctx.closePath();
  ctx.fill();
  // 虎耳
  for (const sx of [-1, 1]) {
    ctx.fillStyle = "#e59a22";
    ctx.beginPath();
    ctx.arc(sx * 21, -49, 8.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fff3dc";
    ctx.beginPath();
    ctx.arc(sx * 21, -49, 4.6, 0, Math.PI * 2);
    ctx.fill();
  }
  // 虎纹
  ctx.strokeStyle = "#6b3410";
  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  for (const sx of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(sx * 12, -50);
    ctx.lineTo(sx * 21, -44);
    ctx.moveTo(sx * 10, -43);
    ctx.lineTo(sx * 24, -36);
    ctx.moveTo(sx * 13, -35);
    ctx.lineTo(sx * 25, -29);
    ctx.stroke();
  }
  // 白绒帽檐
  for (let i = -3; i <= 3; i++) {
    const bx = i * 8;
    const by = -25 + Math.abs(i) * 1.1;
    ctx.fillStyle = "#fff7ea";
    ctx.beginPath();
    ctx.arc(bx, by, 5.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(190,150,110,0.28)";
    ctx.beginPath();
    ctx.arc(bx + 1.4, by + 1.6, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fff7ea";
    ctx.beginPath();
    ctx.arc(bx - 0.6, by - 0.8, 4.4, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const sx of [-1, 1]) {
    for (const dx of [1.2, 2.6]) {
      ctx.fillStyle = "#3a2014";
      ctx.beginPath();
      ctx.arc(sx * dx * 9, -26.4 + dx * 0.8, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // 虎王字样 + 金铃
  text(ctx, "王", 0, -38, 15, "#8f1b12", "center", "900");
  ctx.fillStyle = "#f6d06a";
  ctx.beginPath();
  ctx.arc(0, -28.5, 4.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#8a5a1a";
  ctx.beginPath();
  ctx.arc(0, -28.5, 1.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** 宣纸纹理：细密纤维 + 淡墨斑，用在牌面、证书、海报上 */
export function drawPaperTexture(ctx, x, y, w, h, seed = 7) {
  const rnd = seeded(seed);
  ctx.save();
  roundRect(ctx, x, y, w, h, 2);
  ctx.clip();
  ctx.globalAlpha = 0.5;
  ctx.strokeStyle = "rgba(170,130,76,0.16)";
  ctx.lineWidth = 1;
  const n = Math.max(5, Math.floor((w * h) / 3200));
  for (let i = 0; i < n; i++) {
    let px = x + rnd() * w;
    let py = y + rnd() * h;
    const len = 8 + rnd() * 26;
    const ang = rnd() * Math.PI;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.quadraticCurveTo(px + Math.cos(ang) * len * 0.5 + rnd() * 4, py + Math.sin(ang) * len * 0.5 - rnd() * 4, px + Math.cos(ang) * len, py + Math.sin(ang) * len);
    ctx.stroke();
  }
  ctx.globalAlpha = 0.4;
  ctx.fillStyle = "rgba(200,160,100,0.12)";
  for (let i = 0; i < Math.max(2, Math.floor(w / 46)); i++) {
    ctx.beginPath();
    ctx.ellipse(x + rnd() * w, y + rnd() * h, 6 + rnd() * 14, 3 + rnd() * 7, rnd() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** 金色细碎装饰点（四角鎏金） */
export function drawCornerOrnament(ctx, x, y, size, color, corner = "tl") {
  ctx.save();
  ctx.translate(x, y);
  if (corner === "tr") ctx.scale(-1, 1);
  if (corner === "bl") ctx.scale(1, -1);
  if (corner === "br") ctx.scale(-1, -1);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, size);
  ctx.lineTo(0, size * 0.42);
  ctx.quadraticCurveTo(0, 0, size * 0.42, 0);
  ctx.lineTo(size, 0);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(size * 0.12, size * 0.12, 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(size * 0.72, size * 0.12, 1.3, 0, Math.PI * 2);
  ctx.arc(size * 0.12, size * 0.72, 1.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** 祥云纹样（横向一组，用于牌匾/标题两侧） */
export function drawCloudMotif(ctx, x, y, w, h, color, flip = false) {
  ctx.save();
  ctx.translate(x, y);
  if (flip) ctx.scale(-1, 1);
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.2, h * 0.12);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(0, h * 0.7);
  ctx.bezierCurveTo(w * 0.25, h * 0.7, w * 0.2, h * 0.1, w * 0.42, h * 0.32);
  ctx.bezierCurveTo(w * 0.5, h * 0.05, w * 0.8, h * 0.1, w * 0.72, h * 0.45);
  ctx.bezierCurveTo(w * 0.95, h * 0.3, w, h * 0.75, w * 0.78, h * 0.86);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(w * 0.3, h * 0.78, h * 0.16, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

// ---------------- 灯笼 / 印章 / 铜钱 ----------------

export function drawLantern(ctx, x, y, r, t, phase = 0) {
  const sway = Math.sin(t / 1700 + phase) * 0.06;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(sway);
  // 挂绳与流苏
  ctx.strokeStyle = "#d8b25a";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, -r * 2.4);
  ctx.lineTo(0, -r * 1.05);
  ctx.stroke();
  // 光晕
  const glow = ctx.createRadialGradient(0, 0, r * 0.2, 0, 0, r * 2.1);
  glow.addColorStop(0, "rgba(255,170,90,0.3)");
  glow.addColorStop(1, "rgba(255,120,40,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(-r * 2.1, -r * 2.1, r * 4.2, r * 4.2);
  // 灯身
  const g = ctx.createLinearGradient(-r, 0, r, 0);
  g.addColorStop(0, "#8e1713");
  g.addColorStop(0.38, "#f05544");
  g.addColorStop(0.62, "#e03a30");
  g.addColorStop(1, "#7c120f");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(0, 0, r, r * 0.86, 0, 0, Math.PI * 2);
  ctx.fill();
  // 灯骨
  ctx.strokeStyle = "rgba(80,8,6,0.4)";
  ctx.lineWidth = 1;
  for (const k of [0.34, 0.66]) {
    ctx.beginPath();
    ctx.ellipse(0, 0, r * k, r * 0.86, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(-r * 0.9, 0);
  ctx.lineTo(r * 0.9, 0);
  ctx.stroke();
  // 金帽
  const capG = ctx.createLinearGradient(0, -r, 0, -r * 0.7);
  capG.addColorStop(0, "#ffe9a8");
  capG.addColorStop(1, "#b98d2c");
  ctx.fillStyle = capG;
  fillRound(ctx, -r * 0.4, -r * 1.08, r * 0.8, r * 0.22, r * 0.08, capG);
  fillRound(ctx, -r * 0.4, r * 0.86, r * 0.8, r * 0.2, r * 0.08, capG);
  // 流苏
  ctx.strokeStyle = "#e8c25a";
  ctx.lineWidth = 1.5;
  for (let k = -1; k <= 1; k++) {
    ctx.beginPath();
    ctx.moveTo(k * r * 0.16, r * 1.06);
    ctx.lineTo(k * r * 0.24 + Math.sin(t / 600 + phase) * 1.4, r * 1.62);
    ctx.stroke();
  }
  ctx.restore();
}

/** 圆形印章：朱文/白文皆可，用于抓包/全真/落款 */
export function drawSeal(ctx, x, y, r, label, color = "#c9302a", rot = -0.14, alpha = 1, solid = false) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.globalAlpha *= alpha;
  if (solid) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,240,200,0.85)";
    ctx.lineWidth = Math.max(1.5, r * 0.06);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.84, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(2.5, r * 0.1);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = Math.max(1, r * 0.035);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.8, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = solid ? "#fff5dc" : color;
  ctx.font = `900 ${Math.floor(r * 0.72)}px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, 0, r * 0.04);
  ctx.restore();
}

export function drawCoin(ctx, x, y, r, color = "#e8c25a") {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.5, r * 0.16);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = color;
  fillRound(ctx, -r * 0.26, -r * 0.26, r * 0.52, r * 0.52, r * 0.06, color);
  ctx.restore();
}

// ---------------- 按钮 ----------------

/**
 * 国潮主按钮：底部厚漆层 + 渐变漆面 + 高光漆线 + 鎏金细边。
 * kind: "jade" | "red" | "gold" | "dark" | "brown"
 */
const BTN_PALETTES = {
  jade: { hi: "#4cc98a", mid: "#2f9e6b", lo: "#1d6b48", edge: "#7fe0a8", text: "#ffffff" },
  red: { hi: "#ef5145", mid: "#cf332c", lo: "#8f1b16", edge: "#ffb09c", text: "#ffffff" },
  gold: { hi: "#f7df90", mid: "#e0b03f", lo: "#a97f24", edge: "#fff3c2", text: "#40230a" },
  dark: { hi: "#6c3a34", mid: "#4a2420", lo: "#26100e", edge: "#c69a54", text: "#ffe9c0" },
  brown: { hi: "#8a5129", mid: "#683a1e", lo: "#3b1e10", edge: "#e8c25a", text: "#fff0c2" },
};

export function drawButton(ctx, x, y, w, h, label, opts = {}) {
  const pal = BTN_PALETTES[opts.color] || BTN_PALETTES.red;
  const pressed = !!opts.pressed;
  const press = pressed ? 3 : 0;
  const breathing = opts.breathe ? 1 + 0.008 * Math.sin(opts.t / 500) : 1;
  const bw = w * breathing;
  const bh = h * breathing;
  const bx = x + (w - bw) / 2;
  const by = y + press + (h - bh) / 2;
  const r = Math.min(22, bh * 0.32);

  // 底部厚边 + 落影
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.42)";
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 8;
  fillRound(ctx, bx, y + 7, bw, bh, r, "rgba(0,0,0,0.35)");
  ctx.restore();
  fillRound(ctx, bx, by + 4, bw, bh, r, shade(pal.lo, -18));

  // 漆面
  const g = ctx.createLinearGradient(0, by, 0, by + bh);
  g.addColorStop(0, pal.hi);
  g.addColorStop(0.46, pal.mid);
  g.addColorStop(1, pal.lo);
  fillRound(ctx, bx, by, bw, bh, r, g);

  // 顶部高光带
  ctx.save();
  roundRect(ctx, bx, by, bw, bh, r);
  ctx.clip();
  const hg = ctx.createLinearGradient(0, by, 0, by + bh * 0.5);
  hg.addColorStop(0, "rgba(255,255,255,0.34)");
  hg.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = hg;
  ctx.fillRect(bx, by, bw, bh * 0.5);
  // 斜向漆光
  ctx.globalAlpha = 0.1;
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.moveTo(bx + bw * 0.1, by);
  ctx.lineTo(bx + bw * 0.24, by);
  ctx.lineTo(bx + bw * 0.12, by + bh);
  ctx.lineTo(bx - bw * 0.02, by + bh);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // 鎏金边与内细线
  strokeRound(ctx, bx + 2, by + 2, bw - 4, bh - 4, r - 2, pal.edge, 1.6);
  strokeRound(ctx, bx + 5.5, by + 5.5, bw - 11, bh - 11, r - 5, "rgba(0,0,0,0.16)", 1);

  // 禁用态压灰（画在文字之前，保持文字可读）
  const disabled = opts.enabled === false;
  if (disabled) {
    fillRound(ctx, bx, by, bw, bh, r, "rgba(20,8,8,0.5)");
    strokeRound(ctx, bx + 2, by + 2, bw - 4, bh - 4, r - 2, "rgba(232,194,90,0.3)", 1.4);
  }

  // 文字
  const cx = bx + bw / 2;
  const textColor = disabled ? "rgba(255,255,255,0.72)" : pal.text;
  const subColor = disabled
    ? "rgba(255,245,225,0.62)"
    : pal.text === "#40230a"
      ? "rgba(64,35,10,0.82)"
      : "rgba(255,250,235,0.9)";
  // 字号同时受高度与宽度约束：窄按钮（如「加入」）不顶出边框
  const maxByH = Math.floor(bh * (opts.sub ? 0.36 : 0.44));
  const maxByW = Math.floor((bw - 20) / Math.max(1, String(label).length));
  const labelSize = Math.min(52, Math.max(12, Math.min(maxByH, maxByW)));
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.35)";
  ctx.shadowBlur = 5;
  ctx.shadowOffsetY = 2;
  if (opts.sub) {
    const subSize = Math.max(10, Math.floor(labelSize * 0.4));
    text(ctx, fitText(ctx, label, bw - 16, labelSize, "900"), cx, by + bh * 0.37, labelSize, textColor, "center", "900");
    ctx.shadowColor = "transparent";
    text(ctx, fitText(ctx, opts.sub, bw - 16, subSize, "500"), cx, by + bh * 0.74, subSize, subColor, "center", "500");
  } else {
    text(ctx, fitText(ctx, label, bw - 16, labelSize, "900"), cx, by + bh / 2 + 1, labelSize, textColor, "center", "900");
  }
  ctx.restore();
}

// ---------------- 牌面与牌背 ----------------

/** 牌背：漆红底 + 鎏金回纹框 + 中心铜钱 + 暗纹 */
export function drawCardBack(ctx, x, y, w, h, opts = {}) {
  const r = Math.min(12, w * 0.18);
  const g = ctx.createLinearGradient(x, y, x + w * 0.3, y + h);
  g.addColorStop(0, "#a82626");
  g.addColorStop(0.55, COLORS.cardBack);
  g.addColorStop(1, "#5f1111");
  fillRound(ctx, x, y, w, h, r, g);
  ctx.save();
  roundRect(ctx, x, y, w, h, r);
  ctx.clip();
  // 斜向暗纹
  ctx.globalAlpha = 0.1;
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = Math.max(1, w * 0.04);
  for (let i = -h; i < w; i += Math.max(7, w * 0.24)) {
    ctx.beginPath();
    ctx.moveTo(x + i, y + h);
    ctx.lineTo(x + i + h, y);
    ctx.stroke();
  }
  ctx.restore();
  const inset = Math.max(3, w * 0.075);
  strokeRound(ctx, x + inset, y + inset, w - inset * 2, h - inset * 2, Math.max(2, r - inset * 0.6), "rgba(240,207,122,0.9)", Math.max(1.2, w * 0.022));
  if (opts.ornament !== false && w >= 16) {
    const cx = x + w / 2;
    const cy = y + h / 2;
    const rr = Math.min(w, h) * 0.2;
    // 四角小点
    ctx.fillStyle = "rgba(240,207,122,0.65)";
    for (const [dx, dy] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ]) {
      ctx.beginPath();
      ctx.arc(cx + dx * w * 0.26, cy + dy * h * 0.28, Math.max(1, w * 0.022), 0, Math.PI * 2);
      ctx.fill();
    }
    drawCoin(ctx, cx, cy, rr, "rgba(240,207,122,0.82)");
  }
}

/** 牌面：宣纸 + 纸纹 + 鎏金双线框 + 顶部小字 + 中心插画 + 名称 */
export function drawCardFace(ctx, x, y, w, h, card, cardNames, opts = {}) {
  const rr = Math.min(13, w * 0.2);
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.28)";
  ctx.shadowBlur = w * 0.14;
  ctx.shadowOffsetY = w * 0.07;
  fillRound(ctx, x, y, w, h, rr, "#e9d3a8");
  ctx.restore();

  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, COLORS.paperHi);
  g.addColorStop(0.55, COLORS.paper);
  g.addColorStop(1, COLORS.paperMid);
  fillRound(ctx, x, y, w, h, rr, g);
  drawPaperTexture(ctx, x, y, w, h, card * 31 + 11);

  // 鎏金外框 + 朱砂内线
  strokeRound(ctx, x + 1, y + 1, w - 2, h - 2, rr - 1, "rgba(206,162,66,0.95)", Math.max(1.4, w * 0.026));
  strokeRound(ctx, x + 4, y + 4, w - 8, h - 8, Math.max(3, rr - 3), "rgba(180,44,34,0.22)", 1);

  // 左上/右下小角标
  const cornerSize = Math.max(9, Math.floor(w * 0.15));
  ctx.save();
  ctx.translate(x + w - 7, y + h - 7);
  ctx.rotate(Math.PI);
  text(ctx, String(card), 0, -cornerSize * 0.5, cornerSize, "rgba(120,74,42,0.55)", "center", "700", NUM_FONT);
  ctx.restore();

  // 中心插画区
  const cx = x + w / 2;
  const cy = y + h * 0.36;
  const artR = w * 0.3;
  const ag = ctx.createRadialGradient(cx, cy, artR * 0.2, cx, cy, artR * 1.5);
  ag.addColorStop(0, "rgba(232,194,90,0.2)");
  ag.addColorStop(1, "rgba(232,194,90,0)");
  ctx.fillStyle = ag;
  ctx.fillRect(cx - artR * 1.6, cy - artR * 1.6, artR * 3.2, artR * 3.2);
  ctx.strokeStyle = "rgba(176,135,44,0.35)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, artR * 1.08, 0, Math.PI * 2);
  ctx.stroke();
  drawCardArt(ctx, card, cx, cy, artR);

  // 名称
  const nameSize = Math.max(11, Math.floor(w * 0.225));
  const nameY = y + h * 0.76;
  if (card === 4) {
    const pillW = w * 0.8;
    const pillH = nameSize * 1.45;
    const pillY = y + h * 0.64;
    fillRound(ctx, cx - pillW / 2, pillY - pillH / 2, pillW, pillH, pillH / 2, "#c9302a");
    strokeRound(ctx, cx - pillW / 2, pillY - pillH / 2, pillW, pillH, pillH / 2, "rgba(255,220,140,0.85)", 1);
    text(ctx, cardNames[card] || "", cx, pillY + 0.5, nameSize * 0.82, COLORS.goldHi, "center", "800");
    // 「万能」放到底部独立小标签，与主标签拉开间距并留出内框
    const tagY = y + h * 0.87;
    const tagH = Math.max(11, nameSize * 0.72);
    fillRound(ctx, cx - w * 0.19, tagY - tagH / 2, w * 0.38, tagH, tagH / 2, "rgba(168,31,26,0.12)");
    text(ctx, "万能", cx, tagY + 0.5, Math.max(8, Math.floor(nameSize * 0.56)), "#a81f1a", "center", "700");
  } else {
    text(ctx, cardNames[card] || "", cx, nameY, nameSize, COLORS.ink, "center", "800");
    // 名称下的小横线
    ctx.strokeStyle = "rgba(168,31,26,0.35)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - w * 0.2, nameY + nameSize * 0.72);
    ctx.lineTo(cx + w * 0.2, nameY + nameSize * 0.72);
    ctx.stroke();
  }
  void opts;
}

/** 4 种牌面插画：福 / 禄 / 寿 / 喜，国潮纹样、强辨识度 */
export function drawCardArt(ctx, card, cx, cy, r) {
  ctx.save();
  ctx.translate(cx, cy);
  const lw = Math.max(1.2, r * 0.085);
  if (card === 1) {
    // 福：朱红菱形福斗方 + 金边 + 小祥云
    ctx.save();
    ctx.rotate(-Math.PI / 4);
    ctx.shadowColor = "rgba(120,20,10,0.25)";
    ctx.shadowBlur = r * 0.18;
    ctx.shadowOffsetY = r * 0.06;
    const g = ctx.createLinearGradient(-r, -r, r, r);
    g.addColorStop(0, "#f05a43");
    g.addColorStop(0.55, "#d3342b");
    g.addColorStop(1, "#9c1b16");
    fillRound(ctx, -r * 0.72, -r * 0.72, r * 1.44, r * 1.44, r * 0.14, g);
    ctx.shadowColor = "transparent";
    strokeRound(ctx, -r * 0.72, -r * 0.72, r * 1.44, r * 1.44, r * 0.14, "rgba(255,224,140,0.92)", lw);
    strokeRound(ctx, -r * 0.58, -r * 0.58, r * 1.16, r * 1.16, r * 0.08, "rgba(255,224,140,0.45)", lw * 0.55);
    ctx.restore();
    text(ctx, "福", 0, r * 0.04, Math.floor(r * 0.92), "#ffe59a", "center", "900");
    // 四角金色小圆点
    ctx.fillStyle = "rgba(232,194,90,0.82)";
    for (const [dx, dy] of [[-0.78, -0.78], [0.78, -0.78], [-0.78, 0.78], [0.78, 0.78]]) {
      ctx.beginPath();
      ctx.arc(dx * r, dy * r, r * 0.055, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (card === 2) {
    // 禄：金元宝 + 铜钱 + 官帽意象
    ctx.save();
    ctx.fillStyle = "rgba(232,194,90,0.18)";
    ctx.beginPath();
    ctx.arc(0, r * 0.08, r * 1.02, 0, Math.PI * 2);
    ctx.fill();
    // 元宝底座
    const bowl = ctx.createLinearGradient(0, r * 0.1, 0, r * 0.96);
    bowl.addColorStop(0, "#ffeaa2");
    bowl.addColorStop(0.55, "#efc04a");
    bowl.addColorStop(1, "#b87c20");
    ctx.fillStyle = bowl;
    ctx.strokeStyle = "#8a5a16";
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(-r * 0.92, r * 0.06);
    ctx.quadraticCurveTo(-r * 0.78, r * 0.92, 0, r * 0.94);
    ctx.quadraticCurveTo(r * 0.78, r * 0.92, r * 0.92, r * 0.06);
    ctx.quadraticCurveTo(r * 0.5, r * 0.28, 0, r * 0.28);
    ctx.quadraticCurveTo(-r * 0.5, r * 0.28, -r * 0.92, r * 0.06);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // 中间金锭
    const top = ctx.createRadialGradient(-r * 0.2, -r * 0.2, r * 0.05, 0, -r * 0.06, r * 0.64);
    top.addColorStop(0, "#fff8c8");
    top.addColorStop(0.6, "#ffdc66");
    top.addColorStop(1, "#d49a2c");
    ctx.fillStyle = top;
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.06, r * 0.6, r * 0.44, 0, Math.PI, Math.PI * 2);
    ctx.quadraticCurveTo(0, r * 0.3, r * 0.6, -r * 0.06);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // 高光
    ctx.fillStyle = "rgba(255,255,255,0.76)";
    ctx.beginPath();
    ctx.ellipse(-r * 0.16, -r * 0.12, r * 0.2, r * 0.08, -0.35, 0, Math.PI * 2);
    ctx.fill();
    // 小铜钱
    ctx.fillStyle = "#f2c94c";
    ctx.beginPath();
    ctx.arc(-r * 0.72, -r * 0.66, r * 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fff2c2";
    ctx.fillRect(-r * 0.77, -r * 0.71, r * 0.1, r * 0.1);
    ctx.restore();
  } else if (card === 3) {
    // 寿：寿桃 + 青叶 + 金色寿纹
    ctx.save();
    // 桃叶
    for (const sx of [-1, 1]) {
      ctx.save();
      ctx.rotate(sx * 0.72);
      const leaf = ctx.createLinearGradient(0, 0, 0, -r * 0.82);
      leaf.addColorStop(0, "#3f7c48");
      leaf.addColorStop(1, "#7cb26b");
      ctx.fillStyle = leaf;
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.2);
      ctx.quadraticCurveTo(-r * 0.3, -r * 0.86, 0, -r * 0.98);
      ctx.quadraticCurveTo(r * 0.3, -r * 0.86, 0, -r * 0.2);
      ctx.fill();
      ctx.strokeStyle = "rgba(40,86,48,0.7)";
      ctx.lineWidth = lw * 0.65;
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.26);
      ctx.lineTo(0, -r * 0.88);
      ctx.stroke();
      ctx.restore();
    }
    // 桃身
    const peach = ctx.createRadialGradient(-r * 0.28, -r * 0.2, r * 0.08, 0, r * 0.08, r * 0.94);
    peach.addColorStop(0, "#fff1e4");
    peach.addColorStop(0.48, "#ffd2b4");
    peach.addColorStop(0.82, "#f5967e");
    peach.addColorStop(1, "#dd6558");
    ctx.fillStyle = peach;
    ctx.strokeStyle = "#b85548";
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.58);
    ctx.bezierCurveTo(-r * 0.38, -r * 0.98, -r * 1.02, -r * 0.46, -r * 0.94, r * 0.08);
    ctx.bezierCurveTo(-r * 0.86, r * 0.74, -r * 0.3, r * 0.94, 0, r * 0.92);
    ctx.bezierCurveTo(r * 0.3, r * 0.94, r * 0.86, r * 0.74, r * 0.94, r * 0.08);
    ctx.bezierCurveTo(r * 1.02, -r * 0.46, r * 0.38, -r * 0.98, 0, -r * 0.58);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // 桃尖与高光
    ctx.strokeStyle = "rgba(186,72,62,0.65)";
    ctx.lineWidth = lw * 0.7;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.5);
    ctx.quadraticCurveTo(r * 0.1, -r * 0.08, 0, r * 0.28);
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.6)";
    ctx.beginPath();
    ctx.ellipse(-r * 0.36, -r * 0.28, r * 0.2, r * 0.11, -0.5, 0, Math.PI * 2);
    ctx.fill();
    // 寿印
    ctx.fillStyle = "#b42a23";
    ctx.beginPath();
    ctx.arc(r * 0.26, r * 0.34, r * 0.2, 0, Math.PI * 2);
    ctx.fill();
    text(ctx, "寿", r * 0.26, r * 0.35, Math.floor(r * 0.29), "#ffe9a8", "center", "900");
    ctx.restore();
  } else if (card === 4) {
    // 喜：朱红双喜圆牌 + 金边 + 流苏（万能牌）
    ctx.save();
    // 流苏
    ctx.strokeStyle = "#f0cf7a";
    ctx.lineWidth = lw * 0.85;
    for (const dx of [-0.16, 0, 0.16]) {
      ctx.beginPath();
      ctx.moveTo(dx * r, r * 0.74);
      ctx.lineTo(dx * r * 1.2, r * 1.06);
      ctx.stroke();
    }
    const disc = ctx.createRadialGradient(-r * 0.28, -r * 0.34, r * 0.08, 0, 0, r * 1.02);
    disc.addColorStop(0, "#ff7a58");
    disc.addColorStop(0.55, "#d8322a");
    disc.addColorStop(1, "#981b16");
    ctx.fillStyle = disc;
    ctx.strokeStyle = "#f0cf7a";
    ctx.lineWidth = lw * 1.25;
    ctx.beginPath();
    ctx.arc(0, -r * 0.06, r * 0.86, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,232,160,0.55)";
    ctx.lineWidth = lw * 0.55;
    ctx.beginPath();
    ctx.arc(0, -r * 0.06, r * 0.7, 0, Math.PI * 2);
    ctx.stroke();
    text(ctx, "囍", 0, -r * 0.04, Math.floor(r * 0.92), "#ffe9a8", "center", "900");
    ctx.restore();
  }
  ctx.restore();
}

// ---------------- 头像 ----------------

const SKINS = ["#f6d3b3", "#f0c8a2", "#e8b98e", "#f8dcc2"];
const HAIRS = ["#24130f", "#1a1210", "#3a231a", "#141010"];

/**
 * 人物头像：真人=素面+特征发型；生肖守夜人=3D 预渲染肖像/矢量兜底，并带 4 种微表情。
 * opts: { ai, dead, mood, t, idx, size }
 */
export function drawAvatar(ctx, x, y, r, opts = {}) {
  if (opts.dead) {
    drawCharredAvatar(ctx, x, y, r, opts.t || 0);
    return;
  }
  // 原创生肖角色优先画 3D 预渲染序列帧；加载中或失败时无缝回退矢量头像。
  if (opts.ai && opts.characterId) {
    const perf = sprite3d.currentPerformance(opts.characterId);
    const state = perf ? perf.state : stateForMood(opts.mood || "idle");
    const elapsed = perf ? Date.now() - perf.startedAt : ((opts.t || 0) % 10000);
    const drew = sprite3d.draw(ctx, opts.characterId, state, x, y, r * 0.1, elapsed + 1, {
      seat: opts.seat,
      crop: "portrait",
      box: { w: r * 2.18, h: r * 2.18 },
    });
    if (drew) return;
  }
  if (opts.ai) {
    drawRelative(ctx, x, y, r, opts.mood || "smug", opts.t || 0, opts.idx || 0);
    return;
  }
  drawHuman(ctx, x, y, r, opts);
}

function faceBase(ctx, r, skin, hair, idx) {
  // 肩部衣领
  const cloth = ["#8f2320", "#2f9e6b", "#3d5a8a", "#7a4a2a"][idx % 4];
  ctx.fillStyle = cloth;
  ctx.beginPath();
  ctx.ellipse(0, r * 1.22, r * 1.05, r * 0.72, 0, Math.PI, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(255,240,200,0.65)";
  ctx.beginPath();
  ctx.moveTo(-r * 0.3, r * 0.82);
  ctx.lineTo(0, r * 1.18);
  ctx.lineTo(r * 0.3, r * 0.82);
  ctx.closePath();
  ctx.fill();
  // 脸
  const fg = ctx.createLinearGradient(0, -r, 0, r);
  fg.addColorStop(0, shade(skin, 10));
  fg.addColorStop(1, shade(skin, -14));
  ctx.fillStyle = fg;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(120,70,40,0.35)";
  ctx.lineWidth = Math.max(1, r * 0.06);
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.97, 0, Math.PI * 2);
  ctx.stroke();
  // 头发底
  ctx.fillStyle = hair;
  ctx.beginPath();
  ctx.arc(0, -r * 0.05, r * 1.02, Math.PI * 1.04, Math.PI * 1.96);
  ctx.quadraticCurveTo(r * 0.5, -r * 0.42, 0, -r * 0.5);
  ctx.quadraticCurveTo(-r * 0.5, -r * 0.42, -r * 0.98, -r * 0.1);
  ctx.closePath();
  ctx.fill();
  // 腮红
  ctx.fillStyle = "rgba(226,80,60,0.38)";
  ctx.beginPath();
  ctx.arc(-r * 0.55, r * 0.24, r * 0.19, 0, Math.PI * 2);
  ctx.arc(r * 0.55, r * 0.24, r * 0.19, 0, Math.PI * 2);
  ctx.fill();
}

function drawHuman(ctx, x, y, r, opts) {
  const idx = opts.idx || 0;
  ctx.save();
  ctx.translate(x, y);
  faceBase(ctx, r, SKINS[idx % SKINS.length], HAIRS[idx % HAIRS.length], idx);
  // 发髻
  ctx.fillStyle = HAIRS[idx % HAIRS.length];
  ctx.beginPath();
  ctx.arc(0, -r * 0.98, r * 0.32, 0, Math.PI * 2);
  ctx.fill();
  // 眼睛：笑眼
  ctx.strokeStyle = "#2a1a14";
  ctx.lineWidth = Math.max(1.4, r * 0.11);
  ctx.lineCap = "round";
  for (const sx of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(sx * r * 0.34, r * 0.0, r * 0.16, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();
  }
  // 笑嘴
  ctx.strokeStyle = "#7a3a2a";
  ctx.lineWidth = Math.max(1.4, r * 0.1);
  ctx.beginPath();
  ctx.arc(0, r * 0.26, r * 0.32, 0.15, Math.PI - 0.15);
  ctx.stroke();
  ctx.restore();
  void opts;
}

/** 生肖守夜人矢量兜底：不同 idx 有不同造型（帽子/眼镜/发髻/络腮胡），并表现 4 种情绪 */
function drawRelative(ctx, x, y, r, mood, t, idx) {
  ctx.save();
  ctx.translate(x, y);
  const skin = SKINS[(idx + 1) % SKINS.length];
  const hair = HAIRS[(idx + 2) % HAIRS.length];
  faceBase(ctx, r, skin, hair, idx);
  const eyeY = -r * 0.06;
  const ink = "#1e100c";
  ctx.lineCap = "round";

  // 发型/配饰（矢量兜底造型，3D 人物加载失败时兜底，换座不换脸）
  const style = ((idx % 8) + 8) % 8;
  if (style === 0) {
    // 黑框眼镜 + 头戴耳机（社畜返乡）
    ctx.fillStyle = "#1b1b1f";
    ctx.fillRect(-r * 0.66, eyeY - r * 0.24, r * 0.5, r * 0.08);
    ctx.fillRect(r * 0.16, eyeY - r * 0.24, r * 0.5, r * 0.08);
    ctx.strokeStyle = "#1b1b1f";
    ctx.lineWidth = Math.max(1.2, r * 0.08);
    for (const sx of [-1, 1]) {
      roundRect(ctx, sx * r * 0.34 - r * 0.24, eyeY - r * 0.22, r * 0.48, r * 0.4, r * 0.1);
      ctx.stroke();
    }
    ctx.strokeStyle = "#3b6fb5";
    ctx.lineWidth = Math.max(1.6, r * 0.1);
    ctx.beginPath();
    ctx.arc(0, -r * 0.02, r * 0.88, Math.PI * 1.08, Math.PI * 1.92);
    ctx.stroke();
    ctx.fillStyle = "#3b6fb5";
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(sx * r * 0.88, 0, r * 0.16, r * 0.24, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (style === 1) {
    // 圆眼镜
    ctx.strokeStyle = "#3a2014";
    ctx.lineWidth = Math.max(1.1, r * 0.075);
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(sx * r * 0.36, eyeY, r * 0.24, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(-r * 0.12, eyeY);
    ctx.lineTo(r * 0.12, eyeY);
    ctx.stroke();
  } else if (style === 2) {
    // 发髻 + 金钗（旧版兜底）
    ctx.fillStyle = hair;
    ctx.beginPath();
    ctx.arc(0, -r * 1.0, r * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#e8c25a";
    ctx.lineWidth = Math.max(1.4, r * 0.09);
    ctx.beginPath();
    ctx.moveTo(-r * 0.34, -r * 1.1);
    ctx.lineTo(r * 0.34, -r * 0.9);
    ctx.stroke();
  } else if (style === 3) {
    // 两撇小胡子
    ctx.strokeStyle = "#2a1810";
    ctx.lineWidth = Math.max(1.3, r * 0.09);
    ctx.beginPath();
    ctx.moveTo(0, r * 0.3);
    ctx.quadraticCurveTo(-r * 0.3, r * 0.24, -r * 0.42, r * 0.4);
    ctx.moveTo(0, r * 0.3);
    ctx.quadraticCurveTo(r * 0.3, r * 0.24, r * 0.42, r * 0.4);
    ctx.stroke();
  } else if (style === 4) {
    // 高马尾 + 耳坠
    ctx.fillStyle = hair;
    ctx.beginPath();
    ctx.ellipse(r * 0.72, -r * 0.28, r * 0.26, r * 0.52, 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#e8564a";
    ctx.lineWidth = Math.max(1.4, r * 0.09);
    ctx.beginPath();
    ctx.moveTo(r * 0.52, -r * 0.62);
    ctx.lineTo(r * 0.78, -r * 0.48);
    ctx.stroke();
    ctx.fillStyle = "#e8c25a";
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(sx * r * 0.78, r * 0.4, r * 0.1, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (style === 5) {
    // 反戴棒球帽
    ctx.fillStyle = "#2f6db3";
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.62, r * 0.78, r * 0.42, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#1e4a7d";
    ctx.beginPath();
    ctx.ellipse(r * 0.32, -r * 0.66, r * 0.42, r * 0.14, 0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f0cf7a";
    ctx.beginPath();
    ctx.arc(-r * 0.26, -r * 0.78, r * 0.1, 0, Math.PI * 2);
    ctx.fill();
  } else if (style === 6) {
    // 花头巾 + 老花镜
    ctx.fillStyle = "#b93737";
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.68, r * 0.82, r * 0.46, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f5d27a";
    for (let k = -2; k <= 2; k++) {
      ctx.beginPath();
      ctx.arc(k * r * 0.28, -r * 0.86, r * 0.07, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = "#7a4a1d";
    ctx.lineWidth = Math.max(1.1, r * 0.07);
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(sx * r * 0.34, eyeY + r * 0.06, r * 0.2, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(-r * 0.14, eyeY + r * 0.06);
    ctx.lineTo(r * 0.14, eyeY + r * 0.06);
    ctx.stroke();
  } else {
    // 瓜皮帽 + 白胡子
    ctx.fillStyle = "#b3261e";
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.62, r * 0.86, r * 0.5, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#f0cf7a";
    ctx.lineWidth = Math.max(1, r * 0.08);
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.6, r * 0.86, r * 0.16, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "#f0cf7a";
    ctx.beginPath();
    ctx.arc(0, -r * 1.08, r * 0.13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f3efe6";
    ctx.beginPath();
    ctx.ellipse(0, r * 0.62, r * 0.46, r * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // 表情
  if (mood === "shock") {
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.arc(-r * 0.36, eyeY, r * 0.22, 0, Math.PI * 2);
    ctx.arc(r * 0.36, eyeY, r * 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(-r * 0.36, eyeY - r * 0.03, r * 0.09, 0, Math.PI * 2);
    ctx.arc(r * 0.36, eyeY - r * 0.03, r * 0.09, 0, Math.PI * 2);
    ctx.fill();
    // 汗滴
    ctx.fillStyle = "rgba(120,190,240,0.9)";
    ctx.beginPath();
    ctx.ellipse(r * 0.86, -r * 0.5, r * 0.1, r * 0.18, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#3a1810";
    ctx.beginPath();
    ctx.ellipse(0, r * 0.42, r * 0.22, r * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (mood === "laugh") {
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(1.4, r * 0.12);
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(sx * r * 0.36, eyeY + r * 0.06, r * 0.22, Math.PI * 1.08, Math.PI * 1.92);
      ctx.stroke();
    }
    // 张嘴笑
    ctx.fillStyle = "#8f2a22";
    ctx.beginPath();
    ctx.arc(0, r * 0.3, r * 0.34, 0.1, Math.PI - 0.1);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.ellipse(0, r * 0.34, r * 0.2, r * 0.08, 0, 0, Math.PI);
    ctx.fill();
  } else if (mood === "disdain") {
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.ellipse(-r * 0.36, eyeY, r * 0.24, r * 0.16, 0, 0, Math.PI * 2);
    ctx.ellipse(r * 0.36, eyeY, r * 0.24, r * 0.16, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.arc(-r * 0.38, eyeY - r * 0.1, r * 0.12, 0, Math.PI * 2);
    ctx.arc(r * 0.38, eyeY - r * 0.1, r * 0.12, 0, Math.PI * 2);
    ctx.fill();
    // 半眯眼皮
    ctx.fillStyle = skin;
    ctx.fillRect(-r * 0.64, eyeY - r * 0.28, r * 0.56, r * 0.17);
    ctx.fillRect(r * 0.08, eyeY - r * 0.28, r * 0.56, r * 0.17);
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(1.2, r * 0.09);
    ctx.beginPath();
    ctx.moveTo(-r * 0.3, r * 0.4);
    ctx.quadraticCurveTo(0, r * 0.26, r * 0.3, r * 0.44);
    ctx.stroke();
  } else {
    // smug：眯眼笑
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(1.4, r * 0.12);
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(sx * r * 0.5, eyeY + r * 0.04);
      ctx.quadraticCurveTo(sx * r * 0.36, eyeY - r * 0.16, sx * r * 0.2, eyeY + r * 0.02);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(0, r * 0.24, r * 0.32, 0.18, Math.PI - 0.18);
    ctx.stroke();
  }
  // 呼吸微动
  if (Math.sin(t / 420) > 0.7) {
    ctx.fillStyle = "rgba(255,255,255,0.18)";
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.02, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}


/**
 * 真玩家“自己在演”的大号主演。只用原创 Canvas 人物（不新增包体资源，也不冒充生肖）：
 * shock=被拆穿时强撑裂开；blame=嘴硬甩锅；fool=装傻眨眼；ignite=盯着引线冒汗；
 * boom=爆炸头定格；safe=哑炮后松一口气。和 AI 生肖舞台共享尺寸配方。
 */
export function drawPlayerActor(ctx, x, y, width, height, state = "shock", t = 0, opts = {}) {
  const w = Math.max(52, Number(width) || 150);
  const h = Math.max(68, Number(height) || 190);
  const mood = ["shock", "blame", "fool", "ignite", "boom", "safe"].includes(state) ? state : "shock";
  const idx = opts.idx || 0;
  const ink = "#23130e";
  const skin = SKINS[idx % SKINS.length];
  const hair = HAIRS[idx % HAIRS.length];
  const cloth = ["#8f2320", "#2f9e6b", "#3d5a8a", "#7a4a2a"][idx % 4];
  const pulse = 0.5 + 0.5 * Math.sin(t / 95);
  const shake = mood === "shock" || mood === "ignite" ? Math.sin(t / 26) * 1.25 : 0;
  ctx.save();
  ctx.translate(x + shake * (w / 150), y);
  ctx.scale(w / 150, h / 190);

  // 地面光影：把真人主演稳稳放在戏台上，不再是悬浮头像。
  const ground = ctx.createRadialGradient(0, 74, 4, 0, 74, 62);
  ground.addColorStop(0, "rgba(0,0,0,0.46)");
  ground.addColorStop(0.65, "rgba(0,0,0,0.2)");
  ground.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = ground;
  ctx.beginPath();
  ctx.ellipse(0, 76, 58, 13, 0, 0, Math.PI * 2);
  ctx.fill();

  // 双腿与布鞋：表情之外，身体也有“站不稳 / 撑住 / 瘫掉”的反差。
  const sway = mood === "shock" ? Math.sin(t / 54) * 3 : mood === "ignite" ? Math.sin(t / 88) * 1.5 : 0;
  for (const sx of [-1, 1]) {
    ctx.save();
    ctx.translate(sx * 16 + sway * sx, 0);
    ctx.rotate(mood === "boom" ? sx * 0.22 : mood === "shock" ? sx * -0.08 : sx * 0.03);
    fillRound(ctx, -11, 33, 22, 33, 8, "#2a1712");
    fillRound(ctx, -13, 61, 26, 13, 6, "#ad271f");
    fillRound(ctx, -12, 68, 24, 5, 2.5, "#e8c25a");
    ctx.restore();
  }

  // 唐装身体：红金色块让玩家一眼知道这是“我”，和三个生肖角色区分开。
  const bodyY = mood === "safe" ? 4 : 0;
  ctx.save();
  ctx.translate(0, bodyY);
  if (mood === "shock" || mood === "boom") ctx.rotate(Math.sin(t / 82) * 0.025);
  const jg = ctx.createLinearGradient(0, -18, 0, 58);
  jg.addColorStop(0, "#d94335");
  jg.addColorStop(0.55, "#b42620");
  jg.addColorStop(1, "#761713");
  ctx.fillStyle = jg;
  ctx.beginPath();
  ctx.moveTo(-32, -13);
  ctx.quadraticCurveTo(-49, -2, -46, 29);
  ctx.quadraticCurveTo(-45, 47, -34, 51);
  ctx.lineTo(34, 51);
  ctx.quadraticCurveTo(45, 47, 46, 29);
  ctx.quadraticCurveTo(49, -2, 32, -13);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(255,214,128,0.58)";
  ctx.lineWidth = 2;
  ctx.stroke();
  // 盘扣
  ctx.strokeStyle = "#f0cf7a";
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(0, -10);
  ctx.quadraticCurveTo(7, 18, 0, 49);
  ctx.stroke();
  for (const by of [7, 24, 40]) {
    ctx.fillStyle = "#ffe08a";
    ctx.beginPath();
    ctx.arc(0, by, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }
  // 手臂：甩锅时指向别人；装傻时挠头；点灯时捂耳；爆炸时飞起。
  const arm = (sx) => {
    ctx.save();
    if (mood === "blame" && sx === 1) ctx.translate(36, 5), ctx.rotate(-1.25 + Math.sin(t / 120) * 0.12);
    else if (mood === "fool" && sx === -1) ctx.translate(-34, -5), ctx.rotate(1.0 + Math.sin(t / 180) * 0.2);
    else if (mood === "ignite") ctx.translate(sx * 32, 2), ctx.rotate(sx * 1.32 - Math.sin(t / 70) * 0.08);
    else if (mood === "boom") ctx.translate(sx * 36, 0), ctx.rotate(sx * (1.9 + pulse * 0.25));
    else if (mood === "safe") ctx.translate(sx * 34, 8), ctx.rotate(sx * 1.08);
    else ctx.translate(sx * 35, 5), ctx.rotate(sx * (0.42 + (mood === "shock" ? Math.sin(t / 58) * 0.14 : 0)));
    fillRound(ctx, -8, -2, 16, 38, 8, "#c63129");
    fillRound(ctx, -8, 31, 16, 12, 6, "#f4c49e");
    ctx.restore();
  };
  arm(-1);
  arm(1);
  ctx.restore();

  // 脖子与头
  const headY = mood === "safe" ? -35 : mood === "boom" ? -39 : -37;
  ctx.save();
  ctx.translate(0, headY);
  ctx.rotate(mood === "fool" ? 0.045 : mood === "blame" ? -0.04 : mood === "safe" ? -0.035 : Math.sin(t / 110) * 0.018);
  // 头
  const fg = ctx.createLinearGradient(0, -34, 0, 35);
  fg.addColorStop(0, shade(skin, 12));
  fg.addColorStop(1, shade(skin, -18));
  ctx.fillStyle = fg;
  ctx.beginPath();
  ctx.arc(0, 0, 35, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(120,70,40,0.36)";
  ctx.lineWidth = 1.8;
  ctx.stroke();
  // 头发
  ctx.fillStyle = hair;
  ctx.beginPath();
  ctx.arc(0, -2, 36, Math.PI * 1.04, Math.PI * 1.96);
  ctx.quadraticCurveTo(19, -17, 0, -19);
  ctx.quadraticCurveTo(-19, -17, -34, -4);
  ctx.closePath();
  ctx.fill();
  // 发髻
  ctx.beginPath();
  ctx.arc(0, -36, 11, 0, Math.PI * 2);
  ctx.fill();
  // 春节小发饰
  fillRound(ctx, -10, -40, 20, 6, 3, "#e8c25a");
  // 眉毛/眼/嘴
  ctx.strokeStyle = ink;
  ctx.lineCap = "round";
  if (mood === "boom") {
    // 爆炸头 + 白眼 + O 嘴：玩家被炸了，和自己座位卡死相呼应。
    ctx.fillStyle = "#171111";
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 34, -5 + Math.sin(a) * 34, 15, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(-12, -2, 7, 0, Math.PI * 2);
    ctx.arc(12, -2, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.arc(-11, -1, 3, 0, Math.PI * 2);
    ctx.arc(12, -1, 3, 0, Math.PI * 2);
    ctx.arc(0, 17, 8, 0, Math.PI * 2);
    ctx.fill();
  } else if (mood === "ignite") {
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(-19, -11); ctx.lineTo(-7, -14); ctx.moveTo(19, -11); ctx.lineTo(7, -14); ctx.stroke();
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(-12, -1, 7, 0, Math.PI * 2); ctx.arc(12, -1, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.arc(-12 + Math.sin(t / 80) * 1.5, -1, 3, 0, Math.PI * 2); ctx.arc(12 + Math.sin(t / 80) * 1.5, -1, 3, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0, 18, 9, 7, 0, 0, Math.PI * 2); ctx.fill();
  } else if (mood === "safe") {
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(-12, -2, 7, Math.PI * 1.08, Math.PI * 1.92); ctx.arc(12, -2, 7, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 14, 9, 0.1, Math.PI - 0.1); ctx.stroke();
  } else if (mood === "fool") {
    ctx.fillStyle = ink;
    ctx.beginPath(); ctx.arc(-12, -2, 6, 0, Math.PI * 2); ctx.arc(12, -2, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.beginPath(); ctx.arc(-10, -4, 2.5, 0, Math.PI * 2); ctx.arc(14, -4, 2.5, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 12, 11, 0.15 + Math.sin(t / 160) * 0.08, Math.PI - 0.15); ctx.stroke();
  } else if (mood === "blame") {
    ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.moveTo(-20, -11); ctx.lineTo(-6, -7); ctx.moveTo(20, -11); ctx.lineTo(6, -7); ctx.stroke();
    ctx.fillStyle = "#fff";
    ctx.beginPath(); ctx.arc(-12, -1, 6.5, 0, Math.PI * 2); ctx.arc(12, -1, 6.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = ink;
    ctx.beginPath(); ctx.arc(-12, -1, 3, 0, Math.PI * 2); ctx.arc(12, -1, 3, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(0, 17, 11, 7, 0, 0, Math.PI * 2); ctx.stroke();
  } else {
    // shock：僵住 → 裂开，眼睛瞪大，嘴角抽动，冷汗。
    ctx.lineWidth = 3.6;
    ctx.beginPath(); ctx.moveTo(-20, -14); ctx.lineTo(-7, -9); ctx.moveTo(20, -14); ctx.lineTo(7, -9); ctx.stroke();
    ctx.fillStyle = "#fff";
    ctx.beginPath(); ctx.arc(-12, -1, 8, 0, Math.PI * 2); ctx.arc(12, -1, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = ink;
    ctx.beginPath(); ctx.arc(-12, -1, 2.8, 0, Math.PI * 2); ctx.arc(12, -1, 2.8, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-12, 18); ctx.quadraticCurveTo(0, 22 + Math.sin(t / 50) * 3, 12, 18); ctx.stroke();
    for (let i = 0; i < 3; i++) {
      const fall = ((t / 260 + i * 0.33) % 1);
      ctx.fillStyle = `rgba(126,201,246,${0.9 * (1 - fall * 0.35)})`;
      ctx.beginPath(); ctx.ellipse(27 + i * 6, -18 + fall * 25, 3.3, 5.6, 0.35, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();

  // 道具/漫画符号：不用额外图片，保证在 375×667 也一眼看懂表演。
  if (mood === "ignite") {
    ctx.strokeStyle = "#ffe27a"; ctx.lineWidth = 3.5; ctx.lineCap = "round";
    for (const sx of [-1, 1]) {
      const px = sx * 40 + Math.sin(t / 80) * 3, py = 31;
      ctx.beginPath(); ctx.moveTo(px, py - 10); ctx.lineTo(px, py - 23); ctx.stroke();
    }
  } else if (mood === "fool") {
    ctx.fillStyle = "#fff2a8";
    for (let i = 0; i < 2; i++) {
      const a = t / 140 + i * Math.PI;
      text(ctx, "？", 42 + Math.cos(a) * 8, 15 + i * 14, 24, "#ffe27a", "center", "900");
    }
  } else if (mood === "blame") {
    ctx.fillStyle = "#ffd75e";
    ctx.beginPath();
    ctx.moveTo(57, 15); ctx.lineTo(82, 22); ctx.lineTo(63, 34); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "rgba(255,220,110,0.7)"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(30, 25); ctx.lineTo(54, 21); ctx.stroke();
  } else if (mood === "shock") {
    // 头顶炸开的“！！”，强化被拆穿的瞬间打击。
    const pop = 0.75 + 0.25 * pulse;
    ctx.save(); ctx.translate(0, -72); ctx.scale(pop, pop);
    text(ctx, "！", -11, 0, 34, "#ffe27a", "center", "900");
    text(ctx, "！", 11, -4, 34, "#ff765d", "center", "900");
    ctx.restore();
  } else if (mood === "safe") {
    ctx.strokeStyle = "rgba(190,246,220,0.86)"; ctx.lineWidth = 3.5; ctx.lineCap = "round";
    ctx.beginPath(); ctx.arc(54, 2, 12, -0.6, 0.6); ctx.stroke();
    ctx.beginPath(); ctx.arc(65, 2, 12, -0.6, 0.6); ctx.stroke();
  }
  ctx.restore();
}

export function drawCharredAvatar(ctx, x, y, r, t) {
  ctx.save();
  ctx.translate(x, y);
  // 爆炸头乱发
  ctx.fillStyle = "#171111";
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + Math.sin(t / 900 + i) * 0.04;
    const rad = r * (1.28 + 0.14 * Math.sin(i * 2.1));
    ctx.beginPath();
    ctx.arc(Math.cos(a) * rad, -r * 0.12 + Math.sin(a) * rad, r * 0.42, 0, Math.PI * 2);
    ctx.fill();
  }
  // 黑脸
  ctx.fillStyle = "#2a1d1a";
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#4b3530";
  ctx.lineWidth = Math.max(1, r * 0.07);
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.92, 0, Math.PI * 2);
  ctx.stroke();
  // 白眼 + O 嘴
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.arc(-r * 0.34, -r * 0.12, r * 0.2, 0, Math.PI * 2);
  ctx.arc(r * 0.34, -r * 0.12, r * 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#120c0c";
  ctx.beginPath();
  ctx.arc(-r * 0.32, -r * 0.12, r * 0.09, 0, Math.PI * 2);
  ctx.arc(r * 0.36, -r * 0.12, r * 0.09, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, r * 0.42, r * 0.24, 0, Math.PI * 2);
  ctx.fill();
  // 冒烟
  for (let i = 0; i < 3; i++) {
    const rise = ((t / 30 + i * 8) % 16) / 16;
    ctx.fillStyle = `rgba(210,204,196,${0.45 * (1 - rise)})`;
    ctx.beginPath();
    ctx.arc(r * (0.3 + i * 0.15), -r * (1.25 + rise * 0.9), r * (0.2 - rise * 0.08), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// ---------------- 奖牌 / 图标 ----------------

export function drawMedal(ctx, x, y, r, place) {
  const pal =
    place === 1
      ? ["#fff2b0", "#e8c25a", "#a97f24"]
      : place === 2
        ? ["#f4f4f6", "#c9ccd3", "#8a8f99"]
        : place === 3
          ? ["#f7c59a", "#cf8a52", "#8a5028"]
          : null;
  ctx.save();
  ctx.translate(x, y);
  if (!pal) {
    // 第 4 名起：素色圆章，与前 3 名保持同一视觉体系
    fillRound(ctx, -r, -r, r * 2, r * 2, r * 0.5, "rgba(232,194,90,0.15)");
    ctx.strokeStyle = "rgba(190,140,50,0.55)";
    ctx.lineWidth = Math.max(1, r * 0.14);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.86, 0, Math.PI * 2);
    ctx.stroke();
    text(ctx, String(place), 0, 1, r * 1.25, "#7a5a44", "center", "800", NUM_FONT);
    ctx.restore();
    return;
  }
  // 绶带
  ctx.fillStyle = place === 1 ? "#c9302a" : place === 2 ? "#3d5a8a" : "#2f9e6b";
  ctx.beginPath();
  ctx.moveTo(-r * 0.42, -r * 1.25);
  ctx.lineTo(r * 0.42, -r * 1.25);
  ctx.lineTo(r * 0.16, -r * 0.6);
  ctx.lineTo(-r * 0.16, -r * 0.6);
  ctx.closePath();
  ctx.fill();
  // 圆牌
  const g = ctx.createLinearGradient(-r, -r, r, r);
  g.addColorStop(0, pal[0]);
  g.addColorStop(0.5, pal[1]);
  g.addColorStop(1, pal[2]);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = pal[2];
  ctx.lineWidth = Math.max(1, r * 0.12);
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.8, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = "rgba(43,20,20,0.85)";
  ctx.font = `800 ${Math.floor(r * 1.1)}px ${NUM_FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(place), 0, r * 0.06);
  ctx.restore();
}

export function drawCrown(ctx, x, y, r) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = "#e8c25a";
  ctx.beginPath();
  ctx.moveTo(-r, r * 0.6);
  ctx.lineTo(-r * 1.15, -r * 0.4);
  ctx.lineTo(-r * 0.4, r * 0.05);
  ctx.lineTo(0, -r * 0.7);
  ctx.lineTo(r * 0.4, r * 0.05);
  ctx.lineTo(r * 1.15, -r * 0.4);
  ctx.lineTo(r, r * 0.6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#fff0b8";
  for (const [px, py] of [
    [-r * 1.15, -r * 0.4],
    [0, -r * 0.7],
    [r * 1.15, -r * 0.4],
  ]) {
    ctx.beginPath();
    ctx.arc(px, py, r * 0.16, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** 引线木牌头的小烟花图标 */
export function drawFirecrackerIcon(ctx, x, y, s, lit = false, t = 0) {
  ctx.save();
  ctx.translate(x, y);
  // 木牌
  ctx.fillStyle = "#3a1c11";
  fillRound(ctx, -s, -s * 0.5, s * 2, s, s * 0.35, "#3a1c11");
  // 红色炮身
  const g = ctx.createLinearGradient(-s * 0.5, 0, s * 0.5, 0);
  g.addColorStop(0, "#e2453a");
  g.addColorStop(1, "#9c1c18");
  fillRound(ctx, -s * 0.55, -s * 0.26, s * 1.1, s * 0.52, s * 0.2, g);
  // 金箍
  ctx.fillStyle = "#e8c25a";
  ctx.fillRect(-s * 0.42, -s * 0.26, s * 0.12, s * 0.52);
  ctx.fillRect(s * 0.3, -s * 0.26, s * 0.12, s * 0.52);
  // 引线
  ctx.strokeStyle = "#c29a48";
  ctx.lineWidth = Math.max(1.4, s * 0.14);
  ctx.beginPath();
  ctx.moveTo(s * 0.55, 0);
  ctx.quadraticCurveTo(s * 1.0, -s * 0.3, s * 1.15, s * 0.1);
  ctx.stroke();
  if (lit) {
    const pulse = 0.7 + 0.3 * Math.sin(t / 55);
    ctx.fillStyle = `rgba(255,200,80,${0.35 * pulse})`;
    ctx.beginPath();
    ctx.arc(s * 1.15, s * 0.1, s * 0.55 * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffe27a";
    ctx.beginPath();
    ctx.arc(s * 1.15, s * 0.1, s * 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(s * 1.15, s * 0.1, s * 0.1, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** 3D 漆木圆桌：厚桌沿 + 木纹 + 鎏金嵌线 + 中心雕花铜钱 */
export function drawTableCloth(ctx, cx, cy, rx, ry, t = 0) {
  ctx.save();
  // 地面落影
  const sh = ctx.createRadialGradient(cx, cy + 16, rx * 0.3, cx, cy + 16, rx * 1.22);
  sh.addColorStop(0, "rgba(0,0,0,0.5)");
  sh.addColorStop(0.7, "rgba(0,0,0,0.28)");
  sh.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = sh;
  ctx.beginPath();
  ctx.ellipse(cx, cy + 15, rx * 1.2, ry * 1.16, 0, 0, Math.PI * 2);
  ctx.fill();
  // 桌沿厚度（向下偏移的暗面）
  const baseG = ctx.createLinearGradient(0, cy + 2, 0, cy + 20);
  baseG.addColorStop(0, "#4a110e");
  baseG.addColorStop(1, "#1e0605");
  ctx.fillStyle = baseG;
  ctx.beginPath();
  ctx.ellipse(cx, cy + 11, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  // 桌沿中段侧壁
  ctx.fillStyle = "#360c0a";
  ctx.beginPath();
  ctx.ellipse(cx, cy + 9, rx * 0.995, ry * 0.995, 0, 0, Math.PI * 2);
  ctx.fill();
  // 桌面
  const g = ctx.createRadialGradient(cx - rx * 0.18, cy - ry * 0.42, rx * 0.08, cx, cy, rx * 1.12);
  g.addColorStop(0, "#c05a3a");
  g.addColorStop(0.34, "#9a3a27");
  g.addColorStop(0.72, "#742018");
  g.addColorStop(1, "#48100e");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  // 桌面纹理（裁切在椭圆内）
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx * 0.985, ry * 0.985, 0, 0, Math.PI * 2);
  ctx.clip();
  const rnd = seeded(31);
  ctx.lineWidth = 1;
  for (let i = 0; i < 22; i++) {
    const rr = rx * (0.1 + rnd() * 0.88);
    const a0 = rnd() * Math.PI * 2;
    const a1 = a0 + 0.35 + rnd() * 1.1;
    ctx.strokeStyle = `rgba(${rnd() < 0.5 ? "40,12,8" : "255,190,130"},${0.04 + rnd() * 0.07})`;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rr, rr * (ry / rx) * 0.97, 0, a0, a1);
    ctx.stroke();
  }
  // 顶部暖灯反光
  const spec = ctx.createRadialGradient(cx - rx * 0.2, cy - ry * 0.4, 2, cx - rx * 0.2, cy - ry * 0.4, rx * 0.7);
  spec.addColorStop(0, "rgba(255,224,170,0.24)");
  spec.addColorStop(1, "rgba(255,200,120,0)");
  ctx.fillStyle = spec;
  ctx.fillRect(cx - rx, cy - ry, rx * 2, ry * 2);
  ctx.restore();
  // 双层鎏金嵌线
  ctx.strokeStyle = "rgba(240,204,116,0.72)";
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx * 0.94, ry * 0.94, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = "rgba(240,204,116,0.32)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx * 0.86, ry * 0.86, 0, 0, Math.PI * 2);
  ctx.stroke();
  // 沿口高光弧
  ctx.strokeStyle = "rgba(255,228,180,0.35)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx * 0.975, ry * 0.975, 0, Math.PI * 1.05, Math.PI * 1.55);
  ctx.stroke();
  // 中心雕花铜钱
  const cr = Math.min(rx, ry) * 0.2;
  ctx.save();
  ctx.globalAlpha = 0.22;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + t / 9000;
    ctx.strokeStyle = "#ffe0a0";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(cx + Math.cos(a) * cr * 0.85, cy + Math.sin(a) * cr * 0.5, cr * 0.3, cr * 0.16, a, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
  drawCoin(ctx, cx, cy, cr, "rgba(240,204,116,0.24)");
  // 左右云纹暗饰
  for (const dx of [-1, 1]) {
    ctx.save();
    ctx.translate(cx + dx * rx * 0.66, cy - ry * 0.22);
    ctx.scale(dx, 1);
    ctx.globalAlpha = 0.14;
    drawCloudMotif(ctx, -21, -10, 42, 20, "#ffe0a0", false);
    ctx.restore();
  }
  ctx.restore();
}

/** 小标签底：准备状态等 chip */
export function drawChip(ctx, x, y, w, h, color, label, textColor) {
  fillRound(ctx, x, y, w, h, h / 2, color);
  strokeRound(ctx, x + 0.75, y + 0.75, w - 1.5, h - 1.5, h / 2, "rgba(255,240,190,0.5)", 1);
  text(ctx, label, x + w / 2, y + h / 2 + 0.5, Math.floor(h * 0.56), textColor || "#fff", "center", "600");
}

/** 部分标题：小云纹 + 文字 + 两侧细线 */
export function drawSectionTitle(ctx, W, y, label, size = 17, color = "rgba(255,235,200,0.85)") {
  text(ctx, label, W / 2, y, size, color, "center", "600");
  ctx.save();
  ctx.strokeStyle = color;
  ctx.globalAlpha *= 0.4;
  ctx.lineWidth = 1;
  const half = 46;
  ctx.beginPath();
  ctx.moveTo(W / 2 - half - size * 1.6, y);
  ctx.lineTo(W / 2 - half, y);
  ctx.moveTo(W / 2 + half, y);
  ctx.lineTo(W / 2 + half + size * 1.6, y);
  ctx.stroke();
  ctx.restore();
}
