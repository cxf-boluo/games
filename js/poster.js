// 《年度鉴定书》分享海报：离屏 Canvas 绘制奖状版式，导出图片并保存到相册。
// 含：榜单名次、毒舌金句；只有传入真实 info.qrImage 时才绘制可识别小程序码，避免假码误导。
// 版式与屏幕 UI 共用 js/art.js 的国潮美术资源（漆底、纸纹、奖牌、印章、云纹）。
import { avatarLook } from "./net/protocol.js";
import {
  COLORS,
  FONT,
  NUM_FONT,
  roundRect,
  fillRound,
  strokeRound,
  text,
  measure,
  fitText,
  wrapLines,
  drawBackdrop,
  drawPaperTexture,
  drawCornerOrnament,
  drawCloudMotif,
  drawSeal,
  drawCoin,
  drawCrown,
  drawMedal,
  drawAvatar,
  drawFirecrackerIcon,
} from "./art.js";

export function buildPoster(view, info) {
  const W = 640;
  const H = 980;
  const canvas = wx.createCanvas();
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");

  // 朱砂漆底 + 中心暖光 + 云纹
  drawBackdrop(ctx, W, H, 0);
  // 顶部小灯笼
  drawPosterLantern(ctx, 30, 34, 16, -0.06);
  drawPosterLantern(ctx, W - 30, 34, 16, 0.06);

  // 宣纸证书
  const px = 34;
  const py = 58;
  const pw = W - px * 2;
  const ph = H - py - 64;
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 10;
  fillRound(ctx, px, py, pw, ph, 20, "#f7ead2");
  ctx.restore();
  const pg = ctx.createLinearGradient(0, py, 0, py + ph);
  pg.addColorStop(0, "#fffaea");
  pg.addColorStop(0.55, "#fbf0d9");
  pg.addColorStop(1, "#efdcb6");
  fillRound(ctx, px, py, pw, ph, 20, pg);
  drawPaperTexture(ctx, px, py, pw, ph, 41);
  // 鎏金外框 + 朱砂内线 + 四角云头
  strokeRound(ctx, px + 5, py + 5, pw - 10, ph - 10, 16, "#d8ac4e", 3.5);
  strokeRound(ctx, px + 13, py + 13, pw - 26, ph - 26, 11, "rgba(168,31,26,0.45)", 1.6);
  drawCornerOrnament(ctx, px + 20, py + 20, 22, "rgba(190,140,50,0.85)", "tl");
  drawCornerOrnament(ctx, px + pw - 20, py + 20, 22, "rgba(190,140,50,0.85)", "tr");
  drawCornerOrnament(ctx, px + 20, py + ph - 20, 22, "rgba(190,140,50,0.85)", "bl");
  drawCornerOrnament(ctx, px + pw - 20, py + ph - 20, 22, "rgba(190,140,50,0.85)", "br");

  // 标题行：皇冠按标题实测宽度贴左
  const titleY = py + 66;
  const titleText = "酒馆年度鉴定书";
  const titleW = measure(ctx, titleText, 46, "900");
  drawCrown(ctx, W / 2 - titleW / 2 - 26, titleY - 1, 17);
  text(ctx, titleText, W / 2 + 10, titleY, 46, "#9d1c16", "center", "900");
  drawSeal(ctx, px + pw - 58, py + 58, 24, "岁", "#c9302a", 0.12, 0.9);
  // 年份副标
  const subY = py + 108;
  drawCloudMotif(ctx, px + 86, subY - 13, 42, 22, "rgba(190,140,50,0.6)", true);
  drawCloudMotif(ctx, px + pw - 48, subY - 13, 42, 22, "rgba(190,140,50,0.6)", false);
  text(ctx, `年关酒馆·十二生肖局 · 共 ${view.rn} 小局 · ${view.rk ? view.rk.length : 0} 人上榜`, W / 2, subY, 19, "#7a5a44", "center", "500");
  // 分隔线 + 铜钱
  ctx.save();
  ctx.strokeStyle = "rgba(168,31,26,0.3)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(px + 56, py + 134);
  ctx.lineTo(W / 2 - 18, py + 134);
  ctx.moveTo(W / 2 + 18, py + 134);
  ctx.lineTo(px + pw - 56, py + 134);
  ctx.stroke();
  ctx.restore();
  drawCoin(ctx, W / 2, py + 134, 6, "rgba(190,140,50,0.75)");

  // 底部固定区：真实小程序码可选；没有真码时改纯落款，绝不画假码。
  const hasQr = !!(info.qrImage && typeof info.qrImage === "object");
  const qs = hasQr ? 104 : 0;
  const qx = W / 2 - qs / 2;
  const qy = py + ph - 124;
  const signY = hasQr ? qy - 30 : py + ph - 72;
  const quipH = 104;

  // 榜单 + 金句盒：在页眉与落款之间整体垂直居中，行距按剩余高度自适应
  const rk = (view.rk || []).slice(0, 6);
  const listTop = py + 156;
  const listBottom = signY - 34;
  const rowsAvail = listBottom - listTop - quipH - 18;
  const rowStep = Math.min(86, Math.floor(rowsAvail / Math.max(1, rk.length)));
  const rowH = Math.min(68, rowStep - 8);
  const blockH = rk.length * rowStep + 18 + quipH;
  const y0 = listTop + Math.max(0, Math.floor((listBottom - listTop - blockH) / 2));
  const rowX = px + 34;
  const rowW = pw - 68;
  rk.forEach((r, i) => {
    const y = y0 + i * rowStep;
    const mine = r.u === view.me;
    fillRound(ctx, rowX, y, rowW, rowH, 11, mine ? "rgba(232,194,90,0.42)" : "rgba(43,20,20,0.055)");
    if (mine) strokeRound(ctx, rowX + 0.75, y + 0.75, rowW - 1.5, rowH - 1.5, 11, "rgba(201,160,72,0.85)", 1.5);
    // 名次奖牌
    drawMedal(ctx, rowX + 30, y + rowH / 2, Math.min(17, rowH * 0.36), r.pl);
    // 头像
    const ar = Math.min(18, rowH * 0.38);
    const ax = rowX + 68;
    const ay = y + rowH / 2;
    ctx.save();
    ctx.beginPath();
    ctx.arc(ax, ay, ar + 2, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(201,160,72,0.9)";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ax, ay, ar, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = "#f6d3b3";
    ctx.fillRect(ax - ar, ay - ar, ar * 2, ar * 2);
    const pp = (view.pl || []).find((p) => p.u === r.u);
    drawAvatar(ctx, ax, ay + ar * 0.1, ar, { idx: pp ? avatarLook(pp) : (i + 1) % 4, ai: !!(pp && pp.b), characterId: pp && pp.b ? pp.pid : undefined, seat: pp ? pp.s : -1, t: 0, mood: "celebrate" });
    ctx.restore();
    // 名字
    const nameX = ax + ar + 14;
    text(ctx, r.n, nameX, ay + 1, 24, COLORS.ink, "left", "700");
    // 右侧身份标签
    let tag = "";
    let tagColor = "#7a5a44";
    if (r.pl === 1) {
      tag = "年度牌王";
      tagColor = "#9d1c16";
    } else if (r.pl === rk.length && rk.length > 1) {
      tag = "守岁灯手快";
    } else {
      tag = `第 ${r.pl} 名`;
    }
    text(ctx, tag, rowX + rowW - 18, ay + 1, 18, tagColor, "right", "600");
    if (mine) drawSeal(ctx, rowX + rowW - 18 - posterTextW(ctx, tag, 18, "600") - 20, ay, 13, "我", "#c9302a", 0.08, 0.95);
  });

  // 毒舌金句盒
  const quipTop = y0 + rk.length * rowStep + 10;
  fillRound(ctx, rowX, quipTop, rowW, quipH, 13, "rgba(43,20,20,0.06)");
  strokeRound(ctx, rowX + 1, quipTop + 1, rowW - 2, quipH - 2, 12, "rgba(190,140,50,0.45)", 1);
  // 引号装饰：中文右引号字形放大做角标
  text(ctx, "“", rowX + 26, quipTop + 26, 48, "rgba(201,48,42,0.5)", "left", "900");
  const quip = info.quip || "牌桌见人品，守岁灯见真心。";
  const qLines = wrapText(ctx, quip, rowW - 70, 22, "600");
  const qStart = quipTop + quipH / 2 - ((qLines.length - 1) * 30) / 2;
  qLines.forEach((ln, i) => text(ctx, ln, W / 2, qStart + i * 30, 22, "#3a1a10", "center", "600"));

  // 落款行 + 守岁灯（紧贴二维码上方）
  drawFirecrackerIcon(ctx, px + 54, signY, 14, false, 0);
  text(ctx, `鉴定人：${info.name || "玩家"} · ${info.date || ""}`, W / 2 + 12, signY, 19, "#7a5a44", "center", "500");

  if (hasQr) {
    // 小程序码区域：仅当调用方提供真实 code 图时绘制。
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.2)";
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 4;
    fillRound(ctx, qx - 10, qy - 10, qs + 20, qs + 20, 12, "#fffdf6");
    ctx.restore();
    strokeRound(ctx, qx - 10, qy - 10, qs + 20, qs + 20, 12, "rgba(201,160,72,0.85)", 2);
    drawCornerOrnament(ctx, qx - 4, qy - 4, 12, "rgba(168,31,26,0.55)", "tl");
    drawCornerOrnament(ctx, qx + qs + 4, qy + qs + 4, 12, "rgba(168,31,26,0.55)", "br");
    try {
      ctx.drawImage(info.qrImage, qx, qy, qs, qs);
    } catch {
      /* 真实码解码失败则不展示假码；落款仍是完整海报。 */
    }
    text(ctx, "长按识别小程序码 · 一起开桌", W / 2, H - 30, 18, "rgba(255,240,220,0.88)", "center", "500");
  } else {
    text(ctx, "今晚，这一桌守岁灯亮到最后", W / 2, H - 30, 18, "rgba(255,240,220,0.88)", "center", "500");
  }

  return new Promise((resolve, reject) => {
    wx.canvasToTempFilePath({
      canvas,
      x: 0,
      y: 0,
      width: W,
      height: H,
      destWidth: W,
      destHeight: H,
      fileType: "png",
      success: (res) => resolve(res.tempFilePath),
      fail: (e) => reject(e),
    });
  });
}

/** 海报用的小灯笼（无动态，简洁版） */
function drawPosterLantern(ctx, x, y, r, rot) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.strokeStyle = "#d8b25a";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, -r * 2);
  ctx.lineTo(0, -r);
  ctx.stroke();
  const g = ctx.createLinearGradient(-r, 0, r, 0);
  g.addColorStop(0, "#8e1713");
  g.addColorStop(0.4, "#f05544");
  g.addColorStop(0.65, "#e03a30");
  g.addColorStop(1, "#7c120f");
  fillRound(ctx, -r, -r * 0.88, r * 2, r * 1.76, r, g);
  ctx.strokeStyle = "rgba(80,8,6,0.4)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 0.5, r * 0.88, 0, 0, Math.PI * 2);
  ctx.stroke();
  fillRound(ctx, -r * 0.4, -r * 1.06, r * 0.8, r * 0.2, r * 0.08, "#e2b64f");
  fillRound(ctx, -r * 0.4, r * 0.86, r * 0.8, r * 0.2, r * 0.08, "#e2b64f");
  ctx.strokeStyle = "#e8c25a";
  ctx.lineWidth = 1.4;
  for (let k = -1; k <= 1; k++) {
    ctx.beginPath();
    ctx.moveTo(k * r * 0.16, r * 1.06);
    ctx.lineTo(k * r * 0.22, r * 1.5);
    ctx.stroke();
  }
  ctx.restore();
}

/** 小程序码占位：21 格标准样式（三个定位角 + 校正块 + 中心清空） */
function drawQrPlaceholder(ctx, x, y, size) {
  ctx.save();
  ctx.fillStyle = "rgba(43,20,20,0.74)";
  const n = 21;
  const cell = size / n;
  const finderZones = [
    [0, 0],
    [0, n - 7],
    [n - 7, 0],
  ];
  const inFinder = (r, c) => finderZones.some(([zr, zc]) => r >= zr && r < zr + 7 && c >= zc && c < zc + 7);
  const inCenter = (r, c) => r >= 8 && r <= 12 && c >= 8 && c <= 12;
  // 数据点（稳定伪随机）
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (inFinder(r, c) || inCenter(r, c)) continue;
      if ((r * 5 + c * 11 + (r * c) % 7) % 4 < 2) ctx.fillRect(x + c * cell, y + r * cell, cell, cell);
    }
  }
  // 三个定位角：7×7 实心 → 5×5 填白 → 3×3 实心（不依赖 strokeRect / clearRect，避免透出底色）
  const paperBg = "#fffdf6";
  for (const [zr, zc] of finderZones) {
    const fx = x + zc * cell;
    const fy = y + zr * cell;
    ctx.fillStyle = "rgba(43,20,20,0.82)";
    ctx.fillRect(fx, fy, cell * 7, cell * 7);
    ctx.fillStyle = paperBg;
    ctx.fillRect(fx + cell, fy + cell, cell * 5, cell * 5);
    ctx.fillStyle = "rgba(43,20,20,0.82)";
    ctx.fillRect(fx + cell * 2, fy + cell * 2, cell * 3, cell * 3);
  }
  // 校正块
  const cx = x + (n - 9) * cell;
  const cy = y + (n - 9) * cell;
  ctx.fillStyle = "rgba(43,20,20,0.76)";
  ctx.fillRect(cx, cy, cell * 5, cell * 5);
  ctx.fillStyle = paperBg;
  ctx.fillRect(cx + cell, cy + cell, cell * 3, cell * 3);
  ctx.fillStyle = "rgba(43,20,20,0.76)";
  ctx.fillRect(cx + cell * 2, cy + cell * 2, cell, cell);
  // 中心填白，留给「扫码」徽章
  ctx.fillStyle = paperBg;
  ctx.fillRect(x + cell * 7.6, y + cell * 7.6, cell * 5.8, cell * 5.8);
  ctx.restore();
}

/** 海报内文字换行（中文禁则）：直接复用 art.js 的行排版 */
function wrapText(ctx, str, maxW, size, weight) {
  return wrapLines(ctx, str, maxW, size, weight);
}

function posterTextW(ctx, str, size, weight) {
  return measure(ctx, str, size, weight);
}

/** 毒舌金句按名次生成（离线、无 LLM 依赖）。 */
export function quipFor(view) {
  const me = view.rk?.find((r) => r.u === view.me);
  const place = me ? me.pl : 9;
  if (place === 1) return "嘴上有谱，手里有数，今年这桌你说了算！";
  if (place === 2) return "就差一盏灯，明年记得先拍桌！";
  if (place === 3) return "守岁灯有点歪，但气势已经到位。";
  return "牌没打好不要紧，守岁灯替你记住了这一年。";
}

/** 保存海报到相册（带权限处理）。 */
export function savePoster(paperPath) {
  return new Promise((resolve, reject) => {
    wx.saveImageToPhotosAlbum({
      filePath: paperPath,
      success: () => resolve(true),
      fail: (err) => reject(err),
    });
  });
}
