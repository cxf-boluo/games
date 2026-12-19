// Canvas 2D 国潮适老化 UI：60 暗朱砂 / 30 宣纸米白 / 10 鎏金+翠玉。
// 造型、纹样与插画全部走 js/art.js 的代码绘制资源，不依赖 emoji 与外部图片。
import { CARD_NAMES, persona, avatarLook } from "./net/protocol.js";
import { storyIntro as getStoryIntro, storyCards } from "./story.js";
import sprite3d from "./sprite3d.js";
import {
  Ease,
  CHAL_SHAKE_MS,
  CHAL_FLIP_MS,
  CHAL_STAMP_MS,
  EXPLODE_MS,
  PUFF_MS,
} from "./fx.js";
import {
  COLORS,
  FONT,
  NUM_FONT,
  roundRect,
  fillRound,
  strokeRound,
  text,
  drawBackdrop,
  drawHallScene,
  drawGameScene,
  drawMascot,
  drawPaperTexture,
  drawCornerOrnament,
  drawCloudMotif,
  drawLantern,
  drawSeal,
  drawCoin,
  drawButton,
  drawCardBack,
  drawCardFace,
  drawCardArt,
  drawAvatar,
  drawPlayerActor,
  drawCharredAvatar,
  drawMedal,
  drawCrown,
  drawFirecrackerIcon,
  drawTableCloth,
  drawChip,
  drawSectionTitle,
  measure,
  wrapLines,
  fitText,
} from "./art.js";

export const COLOR = {
  bg: COLORS.lacquer,
  bgMid: COLORS.lacquerMid,
  bg2: COLORS.lacquerHi,
  paper: COLORS.paper,
  paper2: COLORS.paperMid,
  paper3: COLORS.paperLow,
  card: COLORS.card,
  cardBack: COLORS.cardBack,
  cardBackDark: COLORS.cardBackDark,
  gold: COLORS.gold,
  goldHi: COLORS.goldHi,
  goldDark: COLORS.goldDark,
  jade: COLORS.jade,
  jadeHi: COLORS.jadeHi,
  jadeDark: COLORS.jadeDark,
  red: COLORS.red,
  redDeep: COLORS.redDeep,
  ink: COLORS.ink,
  inkSoft: COLORS.inkSoft,
  muted: COLORS.muted,
  white: COLORS.white,
  overlay: COLORS.overlay,
};

export { roundRect, fillRound, text };

export class Button {
  constructor(label, sub, color, onTap, kind = "pill") {
    this.label = label;
    this.sub = sub || "";
    this.color = color;
    this.onTap = onTap;
    this.enabled = true;
    this.rect = { x: 0, y: 0, w: 0, h: 0 };
    this.pressed = false;
    this.kind = kind;
  }

  hit(x, y) {
    const r = this.rect;
    return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
  }

  draw(ctx, alpha = 1, t = 0, state = null) {
    if (this.color === null || this.color === "transparent") return;
    const r = this.rect;
    ctx.save();
    ctx.globalAlpha *= alpha;
    if (this.kind === "fuse") {
      if (!this.enabled) ctx.globalAlpha *= 0.55;
      this._drawFuse(ctx, r, t, state);
      ctx.restore();
      return;
    }
    if (this.kind === "chip") {
      const press = this.pressed ? 2 : 0;
      fillRound(ctx, r.x, r.y + press, r.w, r.h, r.h / 2, this.pressed ? "rgba(232,194,90,0.28)" : "rgba(0,0,0,0.34)");
      strokeRound(ctx, r.x + 0.75, r.y + 0.75 + press, r.w - 1.5, r.h - 1.5, r.h / 2, "rgba(232,194,90,0.65)", 1.3);
      text(ctx, this.label, r.x + r.w / 2, r.y + r.h / 2 + 0.5 + press, Math.floor(r.h * 0.5), COLORS.goldHi, "center", "600");
      ctx.restore();
      return;
    }
    if (this.kind === "size") {
      this._drawSize(ctx, r, t);
      ctx.restore();
      return;
    }
    const palette =
      this.color === COLOR.jade
        ? "jade"
        : this.color === COLOR.red
          ? "red"
          : this.color === COLOR.gold
            ? "gold"
            : "dark";
    const breathe = this.color === COLOR.jade || this.color === COLOR.red;
    drawButton(ctx, r.x, r.y, r.w, r.h, this.label, {
      sub: this.sub,
      color: palette,
      pressed: this.pressed,
      enabled: this.enabled,
      t,
      breathe,
    });
    ctx.restore();
  }

  _drawSize(ctx, r, t) {
    const active = this.active;
    const press = this.pressed ? 2 : 0;
    const y = r.y + press;
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.3)";
    ctx.shadowBlur = active ? 8 : 2;
    ctx.shadowOffsetY = 2;
    if (active) {
      const g = ctx.createLinearGradient(0, y, 0, y + r.h);
      g.addColorStop(0, "#ffe9a0");
      g.addColorStop(0.5, COLORS.gold);
      g.addColorStop(1, "#c28f2b");
      fillRound(ctx, r.x, y, r.w, r.h, 12, g);
      ctx.shadowColor = "transparent";
      strokeRound(ctx, r.x + 2, y + 2, r.w - 4, r.h - 4, 10, "rgba(255,250,220,0.9)", 1.5);
      text(ctx, this.label, r.x + r.w / 2, y + r.h / 2 + 1, Math.floor(r.h * 0.48), "#40230a", "center", "900", NUM_FONT);
    } else {
      fillRound(ctx, r.x, y, r.w, r.h, 12, "rgba(20,6,6,0.42)");
      ctx.shadowColor = "transparent";
      strokeRound(ctx, r.x + 0.75, y + 0.75, r.w - 1.5, r.h - 1.5, 12, "rgba(232,194,90,0.32)", 1.2);
      text(ctx, this.label, r.x + r.w / 2, y + r.h / 2 + 1, Math.floor(r.h * 0.44), "rgba(255,240,220,0.86)", "center", "600", NUM_FONT);
    }
    ctx.restore();
    void t;
  }

  _drawFuse(ctx, r, t, state) {
    const press = this.pressed ? 3 : 0;
    const x = r.x;
    const y = r.y + press;
    const w = r.w;
    const h = r.h;
    const rr = 12;
    // 木牌投影 + 厚边
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.4)";
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 5;
    fillRound(ctx, x, y, w, h, rr, "#2e150c");
    ctx.restore();
    // 木纹底
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, "#7d4a27");
    g.addColorStop(0.5, "#5c3219");
    g.addColorStop(1, "#3a1c10");
    fillRound(ctx, x, y, w, h, rr, g);
    ctx.save();
    roundRect(ctx, x, y, w, h, rr);
    ctx.clip();
    ctx.strokeStyle = "rgba(255,210,140,0.08)";
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      const ly = y + (h * i) / 4;
      ctx.beginPath();
      ctx.moveTo(x, ly);
      ctx.quadraticCurveTo(x + w * 0.5, ly + 2, x + w, ly - 1);
      ctx.stroke();
    }
    ctx.restore();
    // 鎏金细边
    strokeRound(ctx, x + 1.5, y + 1.5, w - 3, h - 3, rr - 1, "rgba(232,194,90,0.55)", 1.4);
    strokeRound(ctx, x + 4.5, y + 4.5, w - 9, h - 9, rr - 3, "rgba(0,0,0,0.25)", 1);

    // 左侧守岁灯图标
    const burning = state && state.fuse && state.fuse.active && state.fuse.index === this.idx;
    const iconS = Math.min(17, h * 0.28);
    drawFirecrackerIcon(ctx, x + 30, y + h * 0.42, iconS, burning, t);

    // 文案
    const tx = x + w / 2 + 16;
    text(ctx, this.label, tx, y + h * 0.36, Math.min(23, Math.floor(h * 0.34)), COLORS.goldHi, "center", "800");
    if (this.sub) text(ctx, this.sub, tx, y + h * 0.7, Math.min(13, Math.floor(h * 0.2)), "rgba(255,235,190,0.72)", "center", "500");
    // 燃烧火花
    if (burning) {
      const sx = x + 30 + iconS * 1.15;
      const sy = y + h * 0.42 + iconS * 0.1;
      for (let i = 0; i < 3; i++) {
        const a = t / 70 + i * 2.1;
        ctx.fillStyle = i === 0 ? "#fff3b0" : "#ff9c3a";
        ctx.beginPath();
        ctx.arc(sx + Math.cos(a) * 7, sy + Math.sin(a * 1.3) * 5 - 4, 2 + (i % 2), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = "rgba(255,214,90,0.75)";
      ctx.lineWidth = 2;
      strokeRound(ctx, x + 1.5, y + 1.5, w - 3, h - 3, rr - 1, "rgba(255,214,90,0.85)", 2);
    }
  }
}

export class UI {
  constructor() {
    this.W = 375;
    this.H = 667;
    this.safeTop = 24;
    this.buttons = [];
    this.pressed = null;
    this.fx = null;
    this.anchors = { seats: {}, table: null, hand: [], fuse: [], players: {}, stage: null };
  }

  resize(W, H, safeTop) {
    this.W = W;
    this.H = H;
    this.safeTop = safeTop || 24;
  }

  // 按下状态按 rect+label 持久化：draw() 每帧重建按钮对象，不能依赖对象引用。
  handleTouch(x, y, phase) {
    if (phase === "start") {
      this.pressed = null;
      for (let i = this.buttons.length - 1; i >= 0; i--) {
        const b = this.buttons[i];
        if (b && b.hit(x, y)) {
          this.pressed = { label: b.label, kind: b.kind, rect: { x: b.rect.x, y: b.rect.y, w: b.rect.w, h: b.rect.h } };
          b.pressed = true;
          return true;
        }
      }
      return true;
    }
    if (phase === "end") {
      const p = this.pressed;
      this.pressed = null;
      for (const b of this.buttons) b.pressed = false;
      if (!p) return true;
      const inRect = x >= p.rect.x && x <= p.rect.x + p.rect.w && y >= p.rect.y && y <= p.rect.y + p.rect.h;
      if (!inRect) return true;
      for (let i = this.buttons.length - 1; i >= 0; i--) {
        const b = this.buttons[i];
        if (b && b.hit(x, y)) {
          if (b.enabled && b.onTap) b.onTap();
          return true;
        }
      }
      return true;
    }
    if (phase === "cancel") {
      this.pressed = null;
      for (const b of this.buttons) b.pressed = false;
    }
    return true;
  }

  draw(ctx, state) {
    const { W, H } = this;
    const fx = state.fx || null;
    this.fx = fx;
    this.state = state;
    const t = state.t || 0;
    const shake = fx ? fx.shakeOffset() : { x: 0, y: 0 };

    const scr = state.screen;
    if ((scr === "game" || scr === "room") && !state.rulesOpen) {
      // 房间页信息密集：复用更暗的对局厅堂（无道具干扰），座位列表与邀请码牌匾更易读
      drawGameScene(ctx, W, H, t);
      if (scr === "room") {
        ctx.fillStyle = "rgba(10,3,3,0.18)";
        ctx.fillRect(0, 0, W, H);
      }
    } else if (scr === "lobby" && !state.rulesOpen) {
      drawHallScene(ctx, W, H, t);
    } else {
      drawBackdrop(ctx, W, H, t);
    }

    ctx.save();
    ctx.translate(shake.x, shake.y);
    this.buttons = [];
    this.anchors = { seats: {}, table: null, hand: [], fuse: [], players: {}, stage: null };
    this.heroBoxes = [];
    const screen = state.screen;
    ctx.save();
    if (state.rulesOpen) this._drawRules(ctx, state, t);
    else if (state.storyOpen) this._drawStory(ctx, state, t);
    else if (screen === "lobby") this._drawLobby(ctx, state, t);
    else if (screen === "room") this._drawRoom(ctx, state, t);
    else if (screen === "game") this._drawGame(ctx, state, t);
    else if (screen === "settle") this._drawSettle(ctx, state, t);
    ctx.restore();

    if (state.rulesOpen || state.storyOpen) {
      // 规则/人物卡弹窗独占输入：只把按下态映射到弹窗自身按钮
      if (this.pressed) {
        for (const b of this.buttons) {
          if (b.label === this.pressed.label && b.kind === this.pressed.kind && Math.abs(b.rect.x - this.pressed.rect.x) < 1 && Math.abs(b.rect.y - this.pressed.rect.y) < 1) b.pressed = true;
        }
      }
      return { buttons: this.buttons };
    }

    // 把持久化按压状态映射到本帧新建按钮上
    if (this.pressed) {
      for (const b of this.buttons) {
        if (
          b.label === this.pressed.label &&
          b.kind === this.pressed.kind &&
          Math.abs(b.rect.x - this.pressed.rect.x) < 1 &&
          Math.abs(b.rect.y - this.pressed.rect.y) < 1
        ) {
          b.pressed = true;
        }
      }
    }

    // 画面层级：3D 主演在牌桌/座位之后；台词气泡、开牌悬念叠在主演之上；
    // 可操作的动作栏与收尾三选一永远最后绘制，保证“人物在演，按钮在控”。
    if (screen === "game" && !state.rulesOpen && !state.storyOpen) this._drawPerformers(ctx, t);
    if (fx) this._fxLayer(ctx, t);
    if (fx) this._pqLayer(ctx, t, state);
    if (screen === "game" && !state.rulesOpen && !state.storyOpen) this._drawSocial(ctx, state, t, fx);
    ctx.restore();
    // 开局剧情卷轴完整独占 3 秒：按钮保留在画面中但由 App 统一置灰/拦下。
    if (screen === "game" && !state.rulesOpen && !state.storyOpen && state.storyIntro) {
      this._drawStoryIntro(ctx, state.storyIntro, t);
    }

    if (state.notice) {
      if (state.notice.expires > Date.now()) this._drawNotice(ctx, state.notice.text);
    }
    if (!state.online) {
      const message = state.connectionMessage || "重新连接中…";
      const boxW = Math.min(W - 24, 340);
      const long = message.length > 16;
      const hasRetry = !!state.onRetry && screen === "lobby";
      const boxH = long ? 62 + (hasRetry ? 34 : 0) : 42 + (hasRetry ? 34 : 0);
      const boxY = this.safeTop + 6;
      fillRound(ctx, W / 2 - boxW / 2, boxY, boxW, boxH, 14, "rgba(16,4,4,0.96)");
      strokeRound(ctx, W / 2 - boxW / 2, boxY, boxW, boxH, 14, "rgba(232,194,90,0.72)", 1.3);
      if (long) {
        // 两行主动断句，并严格按盒宽缩字，绝不把“未配置”提示画到屏幕外。
        const split = message.indexOf("：");
        const rawA = split > 0 ? message.slice(0, split + 1) : "牌桌服务连接失败";
        const rawB = split > 0 ? message.slice(split + 1) : message;
        const compactB = rawB.replace(/^请设置\s*/, "设置 ");
        const linesA = wrapLines(ctx, rawA, boxW - 24, 14, "700").slice(0, 1);
        const linesB = wrapLines(ctx, compactB, boxW - 24, 11, "500");
        const a = fitText(ctx, linesA[0] || rawA, boxW - 24, 14, "700");
        const b = fitText(ctx, linesB[0] || compactB, boxW - 24, 11, "500");
        // 错误条高度在布局前已经算出；这里只绘制两行原因与独立重试行。
        text(ctx, a, W / 2, boxY + 21, 14, COLOR.goldHi, "center", "700");
        text(ctx, b, W / 2, boxY + 42, 11, "#f7ead0", "center", "500");
      } else {
        text(ctx, fitText(ctx, message, boxW - 24, 15, "600"), W / 2, boxY + 26, 15, COLOR.goldHi, "center", "600");
      }
      if (state.onRetry && screen === "lobby") {
        // 错误条只在大厅显示；重连按钮独占错误条底部一行，不占用牌匾、
        // “快速开始”等任何原有可点区域。
        const retryX = W / 2 - 58;
        const retryY = boxY + boxH - 34;
        const retry = new Button("立即重连", "", COLOR.red, state.onRetry, "pill");
        retry.rect = { x: retryX, y: retryY, w: 116, h: 30 };
        fillRound(ctx, retryX, retryY, 116, 30, 15, "rgba(94,22,22,0.96)");
        strokeRound(ctx, retryX, retryY, 116, 30, 15, "rgba(232,194,90,0.82)", 1.5);
        text(ctx, "立即重连", W / 2, retryY + 16, 13, COLOR.goldHi, "center", "700");
        this.buttons.push(retry);
      }
    }
    return { buttons: this.buttons };
  }

  /** 今夜人物：三张原创生肖的剧情卡（纯 Canvas，一屏读完）。 */
  _drawStory(ctx, state, t) {
    const { W, H } = this;
    const top = this.safeTop;
    const compact = H < 760;
    ctx.save();
    ctx.fillStyle = "rgba(10,4,4,0.86)";
    ctx.fillRect(0, 0, W, H);
    ctx.restore();

    const x = Math.max(14, Math.min(24, (W - 336) / 2));
    const w = W - x * 2;
    const titleY = top + (compact ? 16 : 22);
    text(ctx, "年关守夜 · 今夜人物", W / 2, titleY, compact ? 11 : 12, "#e9c66b", "center", "700");
    text(ctx, "三个人，三盏灯，三句没说出口的话", W / 2, titleY + (compact ? 22 : 27), compact ? 17 : 20, "#fff3d2", "center", "900");

    const cards = storyCards();
    const cardTop = titleY + (compact ? 40 : 50);
    const footerH = compact ? 56 : 66;
    const cardBottom = H - 16 - footerH;
    const gap = compact ? 6 : 9;
    const cardH = Math.max(112, Math.floor((cardBottom - cardTop - gap * 2) / 3));
    const cx = x;

    cards.forEach((c, i) => {
      const y = cardTop + i * (cardH + gap);
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.42)";
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 4;
      fillRound(ctx, cx, y, w, cardH, 14, "#f6ead1");
      ctx.restore();
      const g = ctx.createLinearGradient(0, y, 0, y + cardH);
      g.addColorStop(0, i === 1 ? "#fff7e4" : "#f9efd9");
      g.addColorStop(1, i === 1 ? "#f1dfb8" : "#ead6ad");
      fillRound(ctx, cx + 1.2, y + 1.2, w - 2.4, cardH - 2.4, 13, g);
      drawPaperTexture(ctx, cx + 4, y + 4, w - 8, cardH - 8, 3);
      strokeRound(ctx, cx + 1, y + 1, w - 2, cardH - 2, 14, i === 1 ? "rgba(183,44,31,0.9)" : "rgba(184,137,54,0.9)", 1.7);
      fillRound(ctx, cx + 6, y + 8, 4, cardH - 16, 2, i === 0 ? "#416760" : i === 1 ? "#b42820" : "#3d5276");
      const sealR = compact ? 18 : 21;
      const sealX = cx + 13 + sealR;
      const sealY = y + (compact ? 31 : 36);
      drawSeal(ctx, sealX, sealY, sealR, c.zodiac.slice(-1), i === 0 ? "#3b625a" : i === 1 ? "#b42820" : "#3d5276", 0.04, 0.92, true);
      const tx = sealX + sealR + 10;
      const nameSize = compact ? 18 : 21;
      text(ctx, c.name, tx, y + (compact ? 24 : 27), nameSize, "#682119", "left", "900");
      const nameW = this._textW(ctx, c.name, nameSize, "900");
      text(ctx, `${c.zodiac} · ${c.role}`, tx + nameW + 8, y + (compact ? 25 : 29), compact ? 10 : 11, "rgba(105,77,49,0.82)", "left", "600");
      text(ctx, `守 ${c.lampName}`, cx + w - 14, y + (compact ? 25 : 29), compact ? 9 : 10, "#9a392c", "right", "700");

      const fs = compact ? 10.5 : 12;
      const lineH = compact ? 15 : 18;
      const textX = cx + 15;
      const textW = w - 27;
      const rows = [
        ["底色", c.oneLine],
        ["笑点", c.gesture],
        ["关系", c.bond],
        ["灯下", c.secret],
      ];
      // 先按卡片宽度折行，再按剩余高度截断；不靠估算字体宽度，避免溢出卡片。
      const prepared = rows.map(([label, val]) => {
        const lab = `${label}｜`;
        const lw = this._textW(ctx, lab, fs, "800");
        return { label, lab, lw, lines: wrapLines(ctx, String(val || ""), textW - lw, fs, "600") };
      });
      // 第一行要躲开左侧生肖印章的圆底，不能只让开姓名基线。
      let ry = y + (compact ? 62 : 70);
      const maxY = y + cardH - 8;
      for (const row of prepared) {
        if (ry > maxY - lineH * 0.6) break;
        const room = Math.max(1, Math.floor((maxY - ry) / lineH) + 1);
        const lines = row.lines.slice(0, room);
        if (lines.length === 0) continue;
        text(ctx, row.lab, textX, ry, fs, row.label === "灯下" ? "#a52c21" : "#77502e", "left", "800");
        lines.forEach((ln, k) => text(ctx, ln, textX + row.lw, ry + k * lineH, fs, "#443023", "left", "600"));
        // 同一行两侧对齐：首行标签+正文同基线，后续行缩进续写
        ry += lines.length * lineH;
      }
    });

    const btnH = compact ? 44 : 50;
    const btn = this._btn("记住这三盏灯", "开局后也能在大厅/房间点击查看", COLOR.jade, () => state.onCloseStory && state.onCloseStory());
    btn.rect = { x, y: H - 16 - btnH, w, h: btnH };
    btn.draw(ctx, 1, t);
  }

  /** 开局三秒卷轴：只做叙事演出，不抢输入、不挡关键操作。 */
  _drawStoryIntro(ctx, data, t) {
    const { W, H } = this;
    const intro = data && data.title ? data : getStoryIntro();
    const dur = intro.durationMs || 3000;
    const left = Math.max(0, Number(data && data.leftMs) || 0);
    const elapsed = Number.isFinite(data && data.elapsedMs) ? data.elapsedMs : dur - left;
    const progress = Math.max(0, Math.min(1, elapsed / dur));
    const alpha = progress < 0.10 ? Math.max(0.22, progress / 0.10) : progress > 0.82 ? Math.max(0, (1 - progress) / 0.18) : 1;
    if (alpha <= 0.01) return;
    const compact = H < 760;
    const w = Math.min(W - 32, 344);
    const x = (W - w) / 2;
    const y = H * (compact ? 0.17 : 0.20);
    const h = compact ? 304 : 342;
    ctx.save();
    ctx.globalAlpha *= alpha;
    const shade = ctx.createLinearGradient(0, 0, 0, H);
    shade.addColorStop(0, "rgba(6,2,2,0)");
    shade.addColorStop(0.28, "rgba(6,2,2,0.28)");
    shade.addColorStop(0.68, "rgba(6,2,2,0.28)");
    shade.addColorStop(1, "rgba(6,2,2,0)");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, W, H);
    ctx.shadowColor = "rgba(0,0,0,0.5)";
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 7;
    fillRound(ctx, x, y, w, h, 18, "#e7d1a4");
    ctx.shadowColor = "transparent";
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, "#fff5df");
    g.addColorStop(0.55, "#efd9ae");
    g.addColorStop(1, "#ddc18e");
    fillRound(ctx, x + 2, y + 2, w - 4, h - 4, 16, g);
    drawPaperTexture(ctx, x + 5, y + 5, w - 10, h - 10, 7);
    strokeRound(ctx, x + 2, y + 2, w - 4, h - 4, 16, "rgba(180,132,49,0.95)", 2);
    strokeRound(ctx, x + 7, y + 7, w - 14, h - 14, 12, "rgba(165,43,30,0.25)", 1);
    fillRound(ctx, x - 8, y + 14, 12, h - 28, 6, "#c08a2c");
    fillRound(ctx, x + w - 4, y + 14, 12, h - 28, 6, "#c08a2c");
    text(ctx, intro.kicker, W / 2, y + (compact ? 26 : 30), compact ? 10 : 11, "#9a392c", "center", "700");
    text(ctx, intro.title, W / 2, y + (compact ? 54 : 62), compact ? 27 : 32, "#7c1d15", "center", "900");
    text(ctx, intro.subtitle, W / 2, y + (compact ? 76 : 88), compact ? 11 : 12, "rgba(101,67,38,0.88)", "center", "600");
    wrapLines(ctx, intro.prose || "", w - 54, compact ? 10.5 : 12, "500").slice(0, 3).forEach((ln, k) => {
      text(ctx, ln, W / 2, y + (compact ? 96 : 108) + k * (compact ? 15 : 17), compact ? 10.5 : 12, "#4c3322", "center", "500");
    });
    const beats = Array.isArray(intro.beats) ? intro.beats : [];
    const beatFs = compact ? 10.5 : 12;
    const by0 = y + (compact ? 157 : 180);
    beats.slice(0, 3).forEach((b, i) => {
      const by = by0 + i * (compact ? 22 : 25);
      fillRound(ctx, x + 20, by - 10, w - 40, compact ? 21 : 23, 11, i === 1 ? "rgba(178,40,32,0.11)" : "rgba(129,89,35,0.09)");
      text(ctx, b.who, x + 32, by, beatFs, "#8f251c", "left", "800");
      text(ctx, `“${b.line}”`, x + 70, by, beatFs, "#4a3323", "left", "600");
    });
    // 只写心事不够，还要告诉玩家“年兽、灯、牌局”的因果；
    // 两行短句放在三句人物心声之后，收束成第三更的赌注。
    const ruleY = y + (compact ? 218 : 246);
    fillRound(ctx, x + 16, ruleY - 10, w - 32, compact ? 44 : 42, 9, "rgba(165,43,30,0.09)");
    const ruleText = intro.rule || intro.finale || "";
    const ruleLines = wrapLines(ctx, ruleText, w - 48, compact ? 9 : 10.5, "600").slice(0, 2);
    ruleLines.forEach((ln, k) => {
      text(ctx, ln, W / 2, ruleY + k * (compact ? 13 : 15), compact ? 9 : 10.5, "#6c2c20", "center", "700");
    });
    const finaleY = y + h - (compact ? 35 : 39);
    text(ctx, fitText(ctx, intro.finale || "", w - 48, compact ? 9 : 10.5, "800"), W / 2, finaleY, compact ? 9 : 10.5, "#8f251c", "center", "800");
    const barX = x + 26;
    const barY = y + h - 18;
    const barW = w - 52;
    fillRound(ctx, barX, barY, barW, 4, 2, "rgba(90,53,27,0.18)");
    fillRound(ctx, barX, barY, Math.max(4, barW * (1 - progress)), 4, 2, "#b83127");
    ctx.restore();
  }

  _drawRules(ctx, state, t) {
    const { W, H } = this;
    const top = this.safeTop;
    ctx.save();
    ctx.fillStyle = "rgba(10,4,4,0.78)";
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
    const compact = H < 720;
    const x = 16;
    const w = W - 32;
    const btnH = compact ? 58 : 66;
    const footer = compact ? 54 : 62;
    const y = top + (compact ? 8 : 18);
    const h = H - y - footer;
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.55)";
    ctx.shadowBlur = 20;
    ctx.shadowOffsetY = 8;
    fillRound(ctx, x, y, w, h, 18, "#f8ead0");
    ctx.restore();
    const bg = ctx.createLinearGradient(0, y, 0, y + h);
    bg.addColorStop(0, "#fff8e8");
    bg.addColorStop(1, "#eed9b2");
    fillRound(ctx, x + 2, y + 2, w - 4, h - 4, 16, bg);
    drawPaperTexture(ctx, x, y, w, h, 29);
    strokeRound(ctx, x + 1.5, y + 1.5, w - 3, h - 3, 17, "rgba(201,160,72,0.95)", 2);
    strokeRound(ctx, x + 6, y + 6, w - 12, h - 12, 13, "rgba(168,31,26,0.22)", 1);
    drawCornerOrnament(ctx, x + 13, y + 13, 13, "rgba(190,140,50,0.7)", "tl");
    drawCornerOrnament(ctx, x + w - 13, y + 13, 13, "rgba(190,140,50,0.7)", "tr");
    drawCornerOrnament(ctx, x + 13, y + h - 13, 13, "rgba(190,140,50,0.7)", "bl");
    drawCornerOrnament(ctx, x + w - 13, y + h - 13, 13, "rgba(190,140,50,0.7)", "br");

    text(ctx, "怎么玩？30 秒看懂", W / 2, y + (compact ? 30 : 36), compact ? 22 : 25, "#8f1b16", "center", "900");
    const rulesSub = fitText(ctx, "轮到你出牌或拍桌 · 手牌出光就过关 · 被抓点守岁灯", w - 36, compact ? 10 : 11, "500");
    text(ctx, rulesSub, W / 2, y + (compact ? 52 : 62), compact ? 10 : 11, "rgba(107,70,54,0.9)", "center", "500");

    const steps = [
      ["每小局翻 1 张「牌令」", "福/禄/寿之一。每人 5 张手牌，「喜」是万能牌。"],
      ["轮到你出牌", "选 1–3 张扣到桌上，喊「全是牌令」。可以真有，也可以吹牛！超时自动出 1 张。"],
      ["不信就拍桌抓包", "在你的回合，也可以直接抓包上一手：翻牌，有假牌→出牌的人受罚；全真→拍桌的人受罚。"],
      ["手牌出光", "出光的人本轮跳过；只剩最后 1 个还有牌的人，必须开牌验证上一手。"],
      ["受罚者点守岁灯", "每人 6 盏灯 1 盏爆。哑灯安全；炸了变爆炸头出局。活到最后赢！"],
    ];
    const bodyTop = y + (compact ? 68 : 84);
    const bodyBottom = y + h - btnH - (compact ? 22 : 28);
    const fsT = compact ? 13 : 15;
    const fsB = compact ? 11 : 12.5;
    const lineH = compact ? 15 : 17;
    const tx = x + 44;
    const tw = x + w - 18 - tx;
    const blocks = steps.map((st) => ({
      title: st[0],
      lines: wrapLines(ctx, st[1], tw, fsB, "500"),
    }));
    const contentH = blocks.reduce((a, bl) => a + (compact ? 18 : 21) + bl.lines.length * lineH, 0);
    const gap = Math.max(6, Math.min(44, (bodyBottom - bodyTop - contentH) / (blocks.length - 1)));
    const totalH = contentH + gap * (blocks.length - 1);
    // 内容在正文区内垂直居中，避免大屏时底部堆出大片空白
    let ry = bodyTop + Math.max(0, Math.floor((bodyBottom - bodyTop - totalH) / 2));
    blocks.forEach((bl, i) => {
      const numR = compact ? 9 : 11;
      const cx = x + 26;
      const cy = ry + (compact ? 10 : 11);
      fillRound(ctx, cx - numR, cy - numR, numR * 2, numR * 2, numR, "#b9271f");
      text(ctx, String(i + 1), cx, cy + 0.5, compact ? 11 : 13, "#fff3c2", "center", "800", NUM_FONT);
      text(ctx, bl.title, tx, ry + (compact ? 10 : 11), fsT, "#6b1a14", "left", "800");
      bl.lines.forEach((ln, k) => {
        const ly = ry + (compact ? 25 : 29) + k * lineH;
        text(ctx, ln, tx, ly, fsB, "rgba(92,56,40,0.95)", "left", "500");
      });
      ry += (compact ? 18 : 21) + bl.lines.length * lineH + gap;
    });

    // 主按钮：知道了
    const b = this._btn("知道了，开桌！", "以后可在大厅页脚点「怎么玩」再看", COLOR.jade, state.onCloseRules);
    b.rect = { x: 24, y: y + h - btnH - 14, w: W - 48, h: btnH };
    b.draw(ctx, 1, t);
  }

  _wrapText(ctx, str, x, y, maxW, size, color, lineH) {
    ctx.save();
    ctx.font = `500 ${size}px ${FONT}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = color;
    let line = "";
    let cy = y;
    for (const ch of String(str)) {
      const test = line + ch;
      const w = ctx.measureText ? ctx.measureText(test).width : test.length * size * 0.9;
      if (w > maxW && line) {
        ctx.fillText(line, x, cy);
        line = ch;
        cy += lineH;
      } else {
        line = test;
      }
    }
    if (line) ctx.fillText(line, x, cy);
    ctx.restore();
    return cy + lineH;
  }

  _drawNotice(ctx, msg) {
    const { W } = this;
    const y = this.H * 0.44;
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.5)";
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 6;
    fillRound(ctx, 28, y - 32, W - 56, 64, 18, "#2a0b0b");
    ctx.restore();
    strokeRound(ctx, 29, y - 31, W - 58, 62, 17, "rgba(232,194,90,0.7)", 1.5);
    text(ctx, msg, W / 2, y, 21, COLOR.goldHi, "center", "700");
  }

  _btn(label, sub, color, onTap, kind = "pill") {
    const b = new Button(label, sub, color, onTap, kind);
    this.buttons.push(b);
    return b;
  }

  _zone(rect, onTap, label = "") {
    const b = new Button(label, "", null, onTap);
    b.rect = rect;
    this.buttons.push(b);
    return b;
  }

  _btnMetrics(n) {
    const compact = this.H < 760;
    const h = n <= 2 ? (compact ? 76 : 100) : compact ? 62 : 78;
    const gap = compact ? 10 : 14;
    const bottom = this.H - 30;
    const total = n * h + Math.max(0, n - 1) * gap;
    return { h, gap, bottom, total, top: bottom - total };
  }

  _layoutBigButtons(ctx, specs, t, state = null) {
    const { W } = this;
    const n = specs.length;
    const { h, gap, top } = this._btnMetrics(n);
    let y = top;
    const w = W - 40;
    for (const s of specs) {
      const b = this._btn(s.label, s.sub, s.color, s.onTap);
      b.enabled = s.enabled !== false && !(state && state.interactionLocked);
      b.rect = { x: 20, y, w, h };
      b.draw(ctx, 1, t);
      y += h + gap;
    }
  }

  _layoutFuseGrid(ctx, specs, topY, areaH, t, state) {
    const gap = this.H < 700 ? 9 : 12;
    const colW = (this.W - 40 - gap) / 2;
    const rows = Math.max(1, Math.ceil(specs.length / 2));
    const rowH = Math.floor((areaH - (rows - 1) * gap) / rows);
    specs.forEach((s, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const x = 20 + col * (colW + gap);
      const y = topY + row * (rowH + gap);
      const b = this._btn(s.label, s.sub, s.color, s.onTap, "fuse");
      b.idx = s.idx !== undefined ? s.idx : i;
      this.anchors.fuse[b.idx] = { x: x + colW - 17, y: y + rowH / 2, w: colW, h: rowH };
      b.enabled = s.enabled !== false;
      b.rect = { x, y, w: colW, h: rowH };
      b.draw(ctx, 1, t, state);
    });
  }

  // ---------------- 社交演出：动作栏 + 受罚三选一 ----------------

  _drawSocial(ctx, state, t, fx) {
    const { W, H } = this;
    const v = state.view;
    if (!v || state.screen !== "game" || !v.tc) return;
    const locked = !!state.interactionLocked || !!state.directorLocked;
    const myP = v.ys >= 0 ? v.pl && v.pl[v.ys] : null;
    const canPerform = !!myP && myP.a === 1 && !(v.ph === "PUNISH_FIRECRACKER" && state.reactOpen);
    const hdrH = H < 700 ? 48 : 56;
    // 与 _drawGame 的卷轴横幅保持同一基线：横幅底边之后 6px 再开始动作条，
    // 避免 375×667 等短屏上动作条压住「本局牌令」横幅。
    const hdrY = this.safeTop + (H < 700 ? 16 : 20);
    const hdrTop = hdrY + 18;
    const railY = hdrTop + hdrH + 6;
    const railH = 26;
    const acts = state.actActions || [];
    const gap = 5;
    const side = 16;
    const bw = Math.min(58, (W - side * 2 - gap * (acts.length - 1)) / Math.max(1, acts.length));
    const railW = bw * acts.length + gap * (acts.length - 1);
    const startX = (W - railW) / 2;
    // 动作只能从「已解锁 + 在座存活」状态发起。关键动画期间置灰；
    // 命中仍保留在按钮上，是否放行由 App.actSocial 的导演锁统一裁决。
    // 三选一窗口打开时，由下方的收尾面板独占这条安全带：
    // 不再先画一排禁用动作栏或被其半透明底遮住，避免两层按钮同时出现在命中列表。
    const showActionRail = !(state.reactOpen && !locked);
    if (showActionRail) {
      ctx.save();
      ctx.globalAlpha *= locked ? 0.72 : 1;
      fillRound(ctx, startX - 5, railY - 1, railW + 10, railH + 2, (railH + 2) / 2, "rgba(18,6,5,0.46)");
      ctx.restore();
      const executable = canPerform && !locked;
      acts.forEach((a, i) => {
        const x = startX + i * (bw + gap);
        const b = new Button(a.short || a.label, "", COLOR.gold, () => state.onAct && state.onAct(a.id), "pill");
        b.enabled = executable;
        b.rect = { x, y: railY, w: bw, h: railH };
        this.buttons.push(b);
        b.draw(ctx, 1, t);
      });
    }
    void fx;

    // 受罚阶段开场 1.2 秒：认栽 / 甩锅 / 装傻。
    // 窄屏的座位环就在桌面中部，三选一放进横幅与环区之间的操作安全带，
    // 宁可紧凑也不能盖住任何一个对手的头像；底部按钮区继续保留独立命中。
    if (state.reactOpen && !locked) {
      const reacts = state.reactActions || [];
      if (reacts.length === 0) return;
      // 三选一面板出现时不再在它背后保留一排“禁用动作栏”：
      // 视觉上让它独占这条收尾安全带，避免短屏看起来像两层按钮打架。
      ctx.save();
      ctx.fillStyle = "rgba(18,6,5,0.82)";
      ctx.fillRect(0, railY - 2, W, railH + 4);
      ctx.restore();
      const compactReact = H < 760;
      const panelW = Math.min(W - (compactReact ? 28 : 32), 344);
      const panelH = compactReact ? 48 : 58;
      const x0 = (W - panelW) / 2;
      const y0 = hdrTop + hdrH + 4;
      ctx.save();
      ctx.globalAlpha *= 0.94;
      fillRound(ctx, x0, y0, panelW, panelH, 12, "rgba(32,8,7,0.95)");
      ctx.restore();
      strokeRound(ctx, x0 + 0.75, y0 + 0.75, panelW - 1.5, panelH - 1.5, 12, "rgba(232,194,90,0.72)", 1.4);
      if (!compactReact) text(ctx, "被拆穿啦！1.2 秒内选个收尾", W / 2, y0 + 15, 11, "#ffe9a8", "center", "700");
      const bs = 54;
      const bgap = compactReact ? 8 : 8;
      const total = reacts.length * bs + (reacts.length - 1) * bgap;
      const bx0 = (W - total) / 2;
      const by = y0 + (compactReact ? 6 : 22);
      reacts.forEach((r, i) => {
        const b = new Button(r.label, r.id === "admit" ? "默认" : "", COLOR.red, () => state.onReact && state.onReact(r.id), "pill");
        b.rect = { x: bx0 + i * (bs + bgap), y: by, w: bs, h: 36 };
        this.buttons.push(b);
        b.draw(ctx, 1, t);
      });
    }
  }

  // ---------------- 牌面 / 牌背 / 头像 ----------------

  _cardBackSmall(ctx, x, y, w, h) {
    drawCardBack(ctx, x, y, w, h);
  }

  _face(ctx, x, y, w, h, card) {
    drawCardFace(ctx, x, y, w, h, card, CARD_NAMES);
  }

  _avatar(ctx, x, y, r, opts) {
    drawAvatar(ctx, x, y, r, opts);
  }

  // ---------------- FX 层 ----------------

  _fxLayer(ctx, t) {
    const fx = this.fx;
    const { W } = this;
    for (const p of fx.particles) {
      const age = (t - p.born) / 1000;
      const lifeP = age / p.life;
      const alpha = Math.max(0, 1 - lifeP);
      ctx.save();
      ctx.globalAlpha = alpha;
      if (p.kind === "smoke") {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.6 + lifeP * 1.8), 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === "spark") {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1.2, p.size * 0.5);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03);
        ctx.stroke();
      } else if (p.kind === "confetti") {
        ctx.translate(p.x, p.y);
        ctx.rotate(age * 9 + p.size);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.66);
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    // 触摸涟漪
    const tp = fx.touchPulse;
    if (tp && t - tp.start < 420) {
      const p = (t - tp.start) / 420;
      ctx.save();
      ctx.globalAlpha = (1 - p) * 0.5;
      ctx.strokeStyle = "#ffe9a8";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(tp.x, tp.y, 8 + p * 34, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    for (const c of fx.fly) {
      const el = t - c.born;
      if (el < 0 || el > c.dur) continue;
      const p = Ease.outCubic(Math.min(1, el / c.dur));
      const x = c.from.x + (c.to.x - c.from.x) * p;
      const y = c.from.y + (c.to.y - c.from.y) * p - Math.sin(p * Math.PI) * 46;
      const rot = (c.startRot + (c.rot - c.startRot) * p) * (Math.PI / 180);
      const scale = 1 - 0.25 * p;
      ctx.save();
      ctx.translate(x + c.w / 2, y + c.h / 2);
      ctx.rotate(rot);
      ctx.scale(scale, scale);
      if (c.back) this._cardBackSmall(ctx, -c.w / 2, -c.h / 2, c.w, c.h);
      else this._face(ctx, -c.w / 2, -c.h / 2, c.w, c.h, c.card);
      ctx.restore();
    }
    // 人物台词气泡：挂在对应座位卡上方
    for (const b of fx.bubbles) {
      const el = t - b.born;
      if (el < 0 || el > b.dur) continue;
      const seat = this.anchors.seats[b.seat];
      if (!seat) continue;
      const p = el / b.dur;
      const alpha = p < 0.08 ? p / 0.08 : p > 0.8 ? Math.max(0, (1 - p) / 0.2) : 1;
      const lines = wrapLines(ctx, b.text, 150, 12, "700");
      const tw = Math.max(...lines.map((ln) => measure(ctx, ln, 12, "700")), 24);
      const bh = lines.length * 16 + 12;
      const stg = this.anchors.stage;
      const seatIsTopRow = !!stg && seat.y + seat.h / 2 <= stg.top + 6;
      const bx = seatIsTopRow
        ? (seat.x <= W / 2 ? 8 : W - tw - 24)
        : Math.min(Math.max(seat.x - tw / 2 - 8, 6), W - tw - 22);
      const by = seatIsTopRow
        ? Math.min(stg.bottom - bh - 4, stg.top + 10 + p * 2)
        : Math.max(this.safeTop + 6, seat.y - seat.h / 2 - bh - 12 - p * 6);
      ctx.save();
      ctx.globalAlpha *= alpha;
      ctx.shadowColor = "rgba(0,0,0,0.4)";
      ctx.shadowBlur = 6;
      ctx.shadowOffsetY = 3;
      fillRound(ctx, bx, by, tw + 16, bh, 10, "#fbf0d9");
      ctx.shadowColor = "transparent";
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
      strokeRound(ctx, bx + 0.5, by + 0.5, tw + 15, bh - 1, 10, "rgba(168,31,26,0.55)", 1.2);
      // 小尾巴指向说话人；卡顶排时气泡位于人物舞台内，尾巴朝下贴近主演。
      ctx.fillStyle = "#fbf0d9";
      ctx.beginPath();
      if (seatIsTopRow) {
        const tipX = Math.min(Math.max(seat.x, bx + 20), bx + tw - 4);
        ctx.moveTo(tipX - 5, by + bh - 1);
        ctx.lineTo(tipX + 5, by + bh - 1);
        ctx.lineTo(tipX, by + bh + 8);
      } else {
        ctx.moveTo(seat.x - 5, by + bh - 1);
        ctx.lineTo(seat.x + 5, by + bh - 1);
        ctx.lineTo(seat.x, by + bh + 8);
      }
      ctx.closePath();
      ctx.fill();
      lines.forEach((ln, k) => {
        text(ctx, ln, bx + 8 + tw / 2, by + 14 + k * 16, 12, "#4a1c14", "center", "700");
      });
      ctx.restore();
    }
    for (const f of fx.floaters) {
      const p = (t - f.born) / f.dur;
      const alpha = p < 0.15 ? p / 0.15 : Math.max(0, 1 - (p - 0.15) / 0.85);
      const y = f.y - Ease.outCubic(p) * 64;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `900 ${f.size}px ${FONT}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.strokeStyle = "rgba(0,0,0,0.55)";
      ctx.lineWidth = 5;
      ctx.strokeText(f.text, f.x, y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, y);
      ctx.restore();
    }
  }

  /** 把 3D 破功/拍桌/举杯从 20px 圆头像提升成真正的牌桌主角表演。 */
  _drawPerformers(ctx, t) {
    if (!this.anchors || !this.anchors.players || !this.anchors.stage) return;
    const fx = this.fx;
    const perfMap = sprite3d.performances;
    const chars = perfMap instanceof Map ? [...perfMap.keys()] : Object.keys(perfMap || {});
    const spNow = this.state && this.state.selfPerformance;
    const selfNow = spNow && spNow.startedAt <= t && spNow.until > t;
    if (chars.length === 0 && !selfNow) return;
    // 延迟入场（如翻牌后破功）若此刻还看不到，就别把满屏牌桌切成空舞台。
    // 只要有一个角色真正开演，牌桌才让位给主演；否则保留座位环和桌心说明。
    const anyNow = chars.some((id) => !!sprite3d.currentPerformance(id));
    if (!anyNow && !selfNow) return;
    const reveal = fx && fx.reveal;
    // 先让牌翻出来、印章落定，角色从“牌被翻开”之后才开始破功。
    if (reveal && t - reveal.start < CHAL_SHAKE_MS + CHAL_FLIP_MS) return;
    const stage = this.anchors.stage;
    const availH = Math.max(96, stage.bottom - stage.top);
    const availW = Math.max(96, stage.right - stage.left);
    const tight = !!stage.tight;
    // 同屏多角色时按座位分槽：中间座位占舞台中心，两侧座位向左右让开，
    // 避免两个 3D 生肖叠成一张脸。常规榜只有一个人触发，仍保持满幅冲击力。
    const visible = [];
    for (const id of chars) {
      const perf = sprite3d.currentPerformance(id);
      if (!perf) continue;
      const seatEntry = Object.entries(this.anchors.players).find(([, p]) => p && p.pid === id);
      if (!seatEntry && perf.seat < 0) continue;
      visible.push({ id, perf, seat: seatEntry ? Number(seatEntry[0]) : perf.seat });
    }
    // 真玩家自己的大号主演与三生肖共用舞台安全区，绝不冒充任何生肖。
    const sp = this.state && this.state.selfPerformance;
    if (sp && sp.startedAt <= t && sp.until > t) {
      visible.push({ id: "__self__", perf: { ...sp, startedAt: sp.startedAt, until: sp.until }, seat: sp.seat ?? 0, self: true });
    }
    if (visible.length === 0) return;
    const n = visible.length;
    const sidePad = tight ? 12 : 20;
    const slotW = Math.max(96, Math.min(availW / n, tight ? 150 : 208));
    visible.forEach(({ id, perf, seat, self }, idx) => {
      // 单人舞台在中轴；多角色从左到右分槽。小屏三选一舞台只留 84–104px 高，
      // 人物不能超过按钮安全区，否则“认栽/甩锅/装傻”看得见但点不到。
      const captionH = perf.label ? 24 : 4;
      const maxBodyH = Math.max(68, availH - captionH - 8);
      const capW = tight ? 176 : (perf.state === "breakdown" ? 208 : 172);
      const wantedW = Math.min(slotW * (n > 1 ? 0.9 : 1), maxBodyH * 0.8, capW);
      const stageW = Math.max(tight ? 52 : 112, wantedW);
      const stageH = stageW * 1.25;
      const slotCx = stage.left + sidePad + slotW * (idx + 0.5);
      const cx = n === 1 ? (stage.left + stage.right) / 2 : slotCx;
      const cy = stage.top + stageH / 2;
      const elapsed = t - perf.startedAt;
      // 台词徽章先画在人物下方，避免人物压住自己名字；再画整张透明 3D 帧。
      const capWBox = Math.max(78, Math.min(slotW * 0.94, 152));
      // 徽章贴在人物脚下区域，不额外占桌心说明的空间；小屏 clamp 到舞台底部。
      const capY = Math.min(stage.bottom - 22, cy + stageH * 0.36);
      let drawPerf;
      if (self) {
        const idxLook = (this.state && this.state.view && this.state.view.pl && this.state.view.pl[this.state.view.ys]) || {};
        const drawCy = cy - stageH * 0.03;
        drawPlayerActor(ctx, cx, drawCy, stageW, stageH, perf.state, elapsed, { idx: avatarLook(idxLook) });
        // 记录玩家主演真实屏幕框，供实拍自动检测“主演压按钮”。
        if (Array.isArray(this.heroBoxes)) {
          this.heroBoxes.push({ x: cx - stageW / 2, y: drawCy - stageH * 0.42, w: stageW, h: stageH, kind: "self", state: perf.state });
        }
        drawPerf = true;
      } else {
        drawPerf = sprite3d.draw(ctx, id, perf.state, cx, cy, stageW / 2, elapsed, {
          seat: -1,
          crop: "full",
          box: { w: stageW, h: stageH },
        });
      }
      if (!drawPerf) return;
      if (perf.label) {
        const a = Math.min(1, elapsed / 100, Math.max(0.2, (perf.until - t) / 180));
        ctx.save();
        ctx.globalAlpha = Math.max(0.55, a);
        fillRound(ctx, cx - capWBox / 2, capY, capWBox, 22, 11, "rgba(22,7,6,0.86)");
        strokeRound(ctx, cx - capWBox / 2 + 0.5, capY + 0.5, capWBox - 1, 21, 11, "rgba(232,194,90,0.5)", 1);
        const name = self ? "我" : id === "laodun" ? "老墩" : id === "huniu" ? "虎妞" : "猴七";
        const capText = fitText(ctx, `${name}${perf.label}`, capWBox - 10, 11, "800", FONT);
        text(ctx, capText, cx, capY + 11, 11, "#ffe9a8", "center", "800");
        ctx.restore();
      }
    });
  }

  // ---------------- 开牌悬念 / 爆炸 / 哑炮 / 暗角 / 闪白 ----------------

  _pqLayer(ctx, t, state) {
    const fx = this.fx;
    const { W, H } = this;
    if (fx.vignette > 0.01) {
      const rg = ctx.createRadialGradient(W / 2, H * 0.45, Math.min(W, H) * 0.25, W / 2, H * 0.45, Math.max(W, H) * 0.72);
      rg.addColorStop(0, "rgba(0,0,0,0)");
      rg.addColorStop(0.6, `rgba(0,0,0,${fx.vignette * 0.35})`);
      rg.addColorStop(1, `rgba(0,0,0,${fx.vignette * 0.85})`);
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, W, H);
    }

    // 开牌悬念
    const rv = fx.reveal;
    if (rv) {
      const el = t - rv.start;
      if (el >= 0 && el <= CHAL_SHAKE_MS + CHAL_FLIP_MS + 900) {
        const dim = Math.min(0.62, (el / 250) * 0.62);
        ctx.fillStyle = `rgba(8,3,3,${dim})`;
        ctx.fillRect(0, 0, W, H);
        // 聚光
        const spot = ctx.createRadialGradient(W / 2, H * 0.42, 8, W / 2, H * 0.42, 190);
        spot.addColorStop(0, "rgba(255,210,130,0.2)");
        spot.addColorStop(1, "rgba(255,180,90,0)");
        ctx.fillStyle = spot;
        ctx.fillRect(0, H * 0.42 - 200, W, 400);

        const cards = rv.cards.slice(0, 3);
        const cw = Math.min(84, Math.floor((W - 80 - (cards.length - 1) * 14) / Math.max(1, cards.length)));
        const ch = Math.floor(cw * 1.38);
        const total = cards.length * (cw + 14) - 14;
        const cx = W / 2;
        const cy = H * 0.36;
        cards.forEach((card, i) => {
          const x0 = cx - total / 2 + i * (cw + 14);
          const y0 = cy - ch / 2;
          let sx = 1;
          let shakeX = 0;
          let showFace = false;
          let rot = 0;
          if (el < CHAL_SHAKE_MS) {
            const q = el / CHAL_SHAKE_MS;
            shakeX = Math.sin(el * 0.09 + i) * (5 + 4 * Math.sin(q * Math.PI)) * (0.5 + 0.5 * q);
            rot = Math.sin(el * 0.07 + i * 2) * 0.05 * q;
          } else if (el < CHAL_SHAKE_MS + CHAL_FLIP_MS) {
            const p = (el - CHAL_SHAKE_MS) / CHAL_FLIP_MS;
            const eased = Ease.inOutQuad(p);
            sx = Math.abs(Math.cos(eased * Math.PI));
            showFace = p >= 0.5;
            if (sx < 0.04) sx = 0.04;
          } else {
            showFace = true;
            const p = Math.min(1, (el - CHAL_SHAKE_MS - CHAL_FLIP_MS) / 200);
            const bounce = Ease.backOut(p);
            sx = 1 + (bounce - 1) * 0.12;
          }
          ctx.save();
          ctx.translate(x0 + cw / 2 + shakeX, y0 + ch / 2);
          ctx.rotate(rot);
          ctx.scale(sx, 1);
          if (showFace) this._face(ctx, -cw / 2, -ch / 2, cw, ch, card);
          else this._cardBackSmall(ctx, -cw / 2, -ch / 2, cw, ch);
          ctx.restore();
        });
        if (rv.cards.length > 3) {
          text(ctx, `另 ${rv.cards.length - 3} 张同亮`, cx, cy + ch / 2 + 20, 13, "rgba(255,240,220,0.8)", "center", "500");
        }
        const stampAt = CHAL_SHAKE_MS + CHAL_FLIP_MS;
        if (el >= stampAt) {
          const p = Math.min(1, (el - stampAt) / CHAL_STAMP_MS);
          const sc = 2.1 - 1.1 * Ease.backOut(p);
          const label = rv.ok ? "抓个正着！" : "全是真的！";
          const color = rv.ok ? "#c9302a" : "#1f7d53";
          ctx.save();
          // 印章落在翻牌下方，不遮挡牌名
          ctx.translate(cx, cy + ch / 2 + 42);
          ctx.rotate(-0.13);
          ctx.scale(sc, sc);
          ctx.globalAlpha *= Math.min(1, 0.55 + p * 1.6);
          ctx.shadowColor = "rgba(0,0,0,0.55)";
          ctx.shadowBlur = 18;
          ctx.shadowOffsetY = 6;
          fillRound(ctx, -122, -34, 244, 68, 8, "#f7ead0");
          ctx.shadowColor = "transparent";
          ctx.shadowBlur = 0;
          ctx.shadowOffsetY = 0;
          drawPaperTexture(ctx, -122, -34, 244, 68, 3);
          strokeRound(ctx, -122, -34, 244, 68, 8, color, 5);
          strokeRound(ctx, -113, -25, 226, 50, 5, color, 1.5);
          text(ctx, label, 0, 2, 34, color, "center", "900");
          ctx.restore();
        }
      }
    }

    // 引线点燃悬念：聚光到被点的引线，火光越来越亮，等待结果揭晓
    const ig = fx.ignite;
    if (ig) {
      const p = fx.igniteProgress(t);
      const seat = this.anchors.seats[ig.seat];
      const cx = seat ? seat.x : W / 2;
      const cy = seat ? seat.y : H * 0.5;
      ctx.save();
      const flick = 0.75 + 0.25 * Math.sin(t / 35);
      const spot = ctx.createRadialGradient(cx, cy, 6, cx, cy, 120 + p * 70);
      spot.addColorStop(0, `rgba(255,190,90,${(0.28 + p * 0.4) * flick})`);
      spot.addColorStop(1, "rgba(255,120,40,0)");
      ctx.fillStyle = spot;
      ctx.fillRect(cx - 220, cy - 220, 440, 440);
      // 火光粒子随进度加快
      if (Math.random() < 0.35 + p * 0.5) {
        this.fx.sparks(cx + (Math.random() - 0.5) * 24, cy - 8, 2);
      }
      // 倒数压条：选中的引线逐渐烧到底
      const barW = Math.min(W - 80, 240);
      const bx = W / 2 - barW / 2;
      const by = this.H * 0.3;
      fillRound(ctx, bx, by, barW, 10, 5, "rgba(0,0,0,0.55)");
      const fg = ctx.createLinearGradient(bx, 0, bx + barW, 0);
      fg.addColorStop(0, "#ffe27a");
      fg.addColorStop(1, "#ff5a2c");
      fillRound(ctx, bx + 1, by + 1, Math.max(4, (barW - 2) * (1 - p)), 8, 4, fg);
      ctx.restore();
    }

    // 爆炸定格：冲击波 + 火光 + 震飞头像 + 大字「砰！！」
    const ex = fx.explodeFx;
    const exDur = ex && ex.dur ? ex.dur : EXPLODE_MS;
    if (ex && t - ex.start < exDur) {
      const el = t - ex.start;
      const seat = this.anchors.seats[ex.seat];
      if (seat) {
        // 0-280ms 冲击波扩散
        if (el < 380) {
          const q = el / 380;
          const rad = 24 + q * 130;
          ctx.save();
          ctx.globalAlpha = (1 - q) * 0.9;
          ctx.strokeStyle = "#ffe27a";
          ctx.lineWidth = 5 * (1 - q) + 1;
          ctx.beginPath();
          ctx.arc(seat.x, seat.y, rad, 0, Math.PI * 2);
          ctx.stroke();
          ctx.strokeStyle = "rgba(255,120,54,0.85)";
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(seat.x, seat.y, rad * 0.7, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
        // 中心闪光
        if (el < 300) {
          const q = 1 - el / 300;
          const glow = ctx.createRadialGradient(seat.x, seat.y, 2, seat.x, seat.y, 90);
          glow.addColorStop(0, `rgba(255,245,200,${q * 0.95})`);
          glow.addColorStop(0.45, `rgba(255,150,60,${q * 0.55})`);
          glow.addColorStop(1, "rgba(255,80,40,0)");
          ctx.fillStyle = glow;
          ctx.fillRect(seat.x - 100, seat.y - 100, 200, 200);
        }
        // 大头像震飞：更快更高，带旋转
        const p = Math.min(1, el / 680);
        const arc = Math.sin(p * Math.PI);
        const dir = seat.x < W / 2 ? -1 : 1;
        const dx = dir * arc * 52;
        const dy = -arc * 190 - p * 40;
        const rot = arc * 1.5 * dir + p * 0.6 * dir;
        ctx.save();
        ctx.translate(seat.x + dx, seat.y + dy);
        ctx.rotate(rot);
        // 拖尾黑烟
        ctx.globalAlpha = Math.max(0, 1 - p * 0.6);
        this._avatar(ctx, 0, 0, 40, { dead: true, t });
        ctx.restore();
        // 大字「砰！！」在爆炸中心弹出
        if (el < 760) {
          const q = el / 760;
          const scale = q < 0.18 ? 0.4 + (q / 0.18) * 0.9 : 1.3 - q * 0.3;
          ctx.save();
          ctx.translate(seat.x, seat.y - 26 - q * 18);
          ctx.scale(scale, scale);
          ctx.globalAlpha = Math.max(0, 1 - Math.max(0, q - 0.55) / 0.45);
          ctx.font = `900 46px ${FONT}`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.lineWidth = 8;
          ctx.strokeStyle = "#5a130c";
          ctx.strokeText("砰！！", 0, 0);
          ctx.fillStyle = "#ffe27a";
          ctx.fillText("砰！！", 0, 0);
          ctx.restore();
        }
      }
    }
    // 哑炮白烟
    const pf = fx.puffFx;
    const pfDur = pf && pf.dur ? pf.dur : PUFF_MS;
    if (pf && t - pf.start < pfDur) {
      const seat = this.anchors.seats[pf.seat];
      if (seat) {
        const p = (t - pf.start) / pfDur;
        ctx.save();
        ctx.globalAlpha = Math.sin(p * Math.PI) * 0.95;
        ctx.font = `900 28px ${FONT}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.strokeStyle = "rgba(20,10,10,0.5)";
        ctx.lineWidth = 4;
        ctx.strokeText("噗——", seat.x, seat.y - 34 - p * 30);
        ctx.fillStyle = "rgba(248,242,232,0.96)";
        ctx.fillText("噗——", seat.x, seat.y - 34 - p * 30);
        ctx.restore();
      }
    }
    // 闪白（爆炸为暖白，其余为纯白）
    const fa = fx.flashAlpha();
    if (fa > 0.01) {
      ctx.fillStyle = `rgba(${fx.flashColor?.() || "255,255,255"},${fa})`;
      ctx.fillRect(0, 0, W, H);
    }
    void state;
  }

  // ---------------- 大厅 ----------------

  _drawLobby(ctx, state, t) {
    const { W, H } = this;
    const top = this.safeTop;
    const compact = H < 760;
    // 灯笼装饰
    drawLantern(ctx, 32, top + 26, compact ? 15 : 18, t, 0);
    drawLantern(ctx, W - 32, top + 26, compact ? 15 : 18, t, 1.4);

    // 标题牌匾
    const plaqueW = Math.min(W - 84, 300);
    const plaqueH = compact ? 62 : 74;
    const plaqueX = (W - plaqueW) / 2;
    const plaqueY = top + (compact ? 10 : 16);
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.5)";
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 8;
    fillRound(ctx, plaqueX, plaqueY, plaqueW, plaqueH, 14, "#360b0b");
    ctx.restore();
    const pg = ctx.createLinearGradient(0, plaqueY, 0, plaqueY + plaqueH);
    pg.addColorStop(0, "#7e1c18");
    pg.addColorStop(0.5, "#5a1210");
    pg.addColorStop(1, "#3c0b0a");
    fillRound(ctx, plaqueX + 3, plaqueY + 3, plaqueW - 6, plaqueH - 6, 12, pg);
    strokeRound(ctx, plaqueX + 4, plaqueY + 4, plaqueW - 8, plaqueH - 8, 12, "rgba(232,194,90,0.85)", 2);
    strokeRound(ctx, plaqueX + 9, plaqueY + 9, plaqueW - 18, plaqueH - 18, 8, "rgba(232,194,90,0.35)", 1);
    drawCornerOrnament(ctx, plaqueX + 12, plaqueY + 12, 12, "rgba(240,207,122,0.8)", "tl");
    drawCornerOrnament(ctx, plaqueX + plaqueW - 12, plaqueY + 12, 12, "rgba(240,207,122,0.8)", "tr");
    drawCornerOrnament(ctx, plaqueX + 12, plaqueY + plaqueH - 12, 12, "rgba(240,207,122,0.8)", "bl");
    drawCornerOrnament(ctx, plaqueX + plaqueW - 12, plaqueY + plaqueH - 12, 12, "rgba(240,207,122,0.8)", "br");
    // 匾额右侧小朱印（缩一号并留出字距）
    drawSeal(ctx, plaqueX + plaqueW - 26, plaqueY + plaqueH / 2, compact ? 10 : 12, "福", "#e8c25a", 0.05, 0.9, true);
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.45)";
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 3;
    const titleSize = compact ? 32 : 37;
    const tg = ctx.createLinearGradient(0, plaqueY + 8, 0, plaqueY + plaqueH - 8);
    tg.addColorStop(0, "#fff2c0");
    tg.addColorStop(0.55, "#e8c25a");
    tg.addColorStop(1, "#c38f2c");
    // 主匾「年关酒馆」+ 小横批「十二生肖局」
    text(ctx, "年关酒馆", W / 2 - 10, plaqueY + plaqueH / 2 + (compact ? -3 : -4), compact ? 25 : 28, tg, "center", "900");
    text(ctx, "十二生肖局", W / 2 - 10, plaqueY + plaqueH / 2 + (compact ? 17 : 20), compact ? 10 : 12, "#ffe9a8", "center", "700");
    ctx.restore();

    // 副标题
    const subY = plaqueY + plaqueH + (compact ? 18 : 22);
    drawCloudMotif(ctx, 54, subY - 9, 28, 17, "rgba(232,194,90,0.5)", true);
    drawCloudMotif(ctx, W - 54, subY - 9, 28, 17, "rgba(232,194,90,0.5)", false);
    text(ctx, "十二生肖局 · 福禄寿喜 · 拍桌抓包 · 守岁灯", W / 2, subY, compact ? 13 : 15, "rgba(255,240,220,0.86)", "center", "500");

    // 下方固定区（邀请码 + 页脚）从底部起算
    const footerH = compact ? 40 : 54;
    const footerY = H - 12 - footerH;
    const inviteH = compact ? 66 : 78;
    const inviteY = footerY - 10 - inviteH;
    const btnGap = compact ? 10 : 14;

    // 昵称行
    const rowH = compact ? 46 : 54;
    const ny = subY + (compact ? 16 : 24);
    panelDark(ctx, 24, ny, W - 48, rowH, 14);
    text(ctx, "昵称", 44, ny + rowH / 2, compact ? 15 : 17, "rgba(255,235,200,0.72)", "left", "500");
    this._zone({ x: 24, y: ny, w: W - 48, h: rowH }, state.onEditName);
    // 名牌
    const name = state.name || "玩家";
    const namePillW = Math.min(180, W - 190);
    const namePillX = W - 66;
    fillRound(ctx, namePillX - namePillW, ny + rowH * 0.16, namePillW, rowH * 0.68, rowH * 0.34, "rgba(0,0,0,0.28)");
    text(ctx, name, namePillX - namePillW / 2, ny + rowH / 2, compact ? 18 : 20, COLOR.white, "center", "600");
    drawCoin(ctx, W - 40, ny + rowH / 2, 8, "rgba(232,194,90,0.75)");

    // 人数选择：加一条漆木底板，让选项与背景月洞窗分层、不打架
    const sy = ny + rowH + (compact ? 8 : 12);
    const sizeH = compact ? 36 : 40;
    panelDark(ctx, 24, sy - 6, W - 48, sizeH + 12, 14);
    text(ctx, "人数", 40, sy + sizeH / 2, compact ? 15 : 17, "rgba(255,235,200,0.72)", "left", "500");
    // 首发人物池固定为丑牛/寅虎/申猴三位：只开放 2–4 人桌，
    // 不生成无头像、无台词的「老墩2 / 虎妞2」替身，也不把六人桌硬塞进三位主角。
    const sizes = [2, 3, 4];
    const gapSz = 6;
    const bw = Math.min(46, Math.floor((W - 100 - sizes.length * gapSz) / sizes.length));
    const startX = W - 24 - sizes.length * bw - (sizes.length - 1) * gapSz;
    sizes.forEach((n, i) => {
      const x = startX + i * (bw + gapSz);
      const b = this._btn(String(n), "", COLOR.gold, () => state.onSize && state.onSize(n), "size");
      b.rect = { x, y: sy, w: bw, h: sizeH };
      b.active = state.size === n;
      b.draw(ctx, 1, t);
    });

    // 按钮区（从邀请码上方往下排）
    const btnBottom = inviteY - btnGap;
    const avail = btnBottom - (sy + sizeH + (compact ? 12 : 18));
    const quickH = compact ? Math.max(64, Math.min(76, Math.floor(avail * 0.54))) : Math.max(84, Math.min(100, Math.floor(avail * 0.54)));
    const createH = compact ? Math.max(54, Math.min(64, Math.floor(avail - quickH - btnGap))) : Math.max(70, Math.min(84, Math.floor(avail - quickH - btnGap)));
    const bx = 20;
    const bw2 = W - 40;
    const btnsTotal = quickH + btnGap + createH;
    let y = Math.max(sy + sizeH + (compact ? 12 : 18), btnBottom - btnsTotal);

    // 中间留白放虎头帽福娃主视觉：福娃举守岁灯，身后两张暗牌，喜牌立在前侧
    const fanTop = sy + sizeH + (compact ? 8 : 16);
    const fanAvail = y - fanTop - 12;
    if (fanAvail >= 64) {
      this._drawLobbyHero(ctx, W / 2, fanTop + fanAvail * 0.5 - 2, fanAvail, t);
    }

    const bQuick = this._btn("快速开始", "1 秒匹配一桌生肖", COLOR.jade, state.onQuick);
    bQuick.rect = { x: bx, y, w: bw2, h: quickH };
    bQuick.draw(ctx, 1, t);
    y += quickH + btnGap;

    const bCreate = this._btn(`开桌 ${state.size} 人`, "邀请朋友同桌守岁", COLOR.red, state.onCreate);
    bCreate.rect = { x: bx, y, w: bw2, h: createH };
    bCreate.draw(ctx, 1, t);

    // 邀请码面板
    panelDark(ctx, 24, inviteY, W - 48, inviteH, 14);
    drawCornerOrnament(ctx, W - 34, inviteY + inviteH - 10, 10, "rgba(240,207,122,0.5)", "br");
    const code = state.codeInput || "";
    const inputH = inviteH - 36;
    const inputY = inviteY + 26;
    text(ctx, "有邀请码？", 44, inviteY + 16, compact ? 13 : 15, "rgba(255,235,200,0.8)", "left", "500");
    const inputW = W - 48 - 108;
    fillRound(ctx, 36, inputY, inputW, inputH, 10, "rgba(0,0,0,0.32)");
    strokeRound(ctx, 36, inputY, inputW, inputH, 10, "rgba(232,194,90,0.28)", 1);
    this._zone({ x: 36, y: inputY, w: inputW, h: inputH }, state.onEditCode);
    text(ctx, code || "输入 4 位邀请码", 36 + inputW / 2, inputY + inputH / 2 + 1, compact ? 16 : 18, code ? COLOR.goldHi : "rgba(255,235,200,0.45)", "center", code ? "800" : "500", code ? NUM_FONT : FONT);
    const bJoin = this._btn("加入", "", COLOR.gold, state.onJoin);
    bJoin.enabled = code.length === 4;
    bJoin.rect = { x: W - 24 - 88, y: inputY, w: 84, h: inputH };
    bJoin.draw(ctx, 1, t);

    // 页脚：守岁灯 + 祝语 + 小印章；“怎么玩？”做成可点胶囊
    ctx.save();
    const fy = footerY + footerH / 2;
    drawFirecrackerIcon(ctx, 40, fy, 13, false, t);
    const helpW = compact ? 68 : 78;
    const helpH = compact ? 24 : 27;
    const helpX = 60;
    fillRound(ctx, helpX, fy - helpH / 2, helpW, helpH, helpH / 2, "rgba(0,0,0,0.32)");
    strokeRound(ctx, helpX + 0.75, fy - helpH / 2 + 0.75, helpW - 1.5, helpH - 1.5, helpH / 2, "rgba(232,194,90,0.6)", 1.1);
    text(ctx, "怎么玩？", helpX + helpW / 2, fy + 0.5, compact ? 11 : 12, COLORS.goldHi, "center", "600");
    if (state.onRules) this._zone({ x: helpX, y: fy - helpH / 2, w: helpW, h: helpH }, state.onRules);
    text(ctx, "守岁灯一亮 · 好运到", W / 2 + 16, fy, compact ? 10 : 12, "rgba(255,235,200,0.70)", "center", "500");
    const storyW = compact ? 70 : 80;
    const storyH = compact ? 24 : 27;
    const storyX = W - 58 - storyW;
    fillRound(ctx, storyX, fy - storyH / 2, storyW, storyH, storyH / 2, "rgba(78,24,20,0.52)");
    strokeRound(ctx, storyX + 0.75, fy - storyH / 2 + 0.75, storyW - 1.5, storyH - 1.5, storyH / 2, "rgba(232,194,90,0.7)", 1.1);
    text(ctx, "今夜人物", storyX + storyW / 2, fy + 0.5, compact ? 10 : 11, "#ffe6a0", "center", "700");
    if (state.onStory) this._zone({ x: storyX, y: fy - storyH / 2, w: storyW, h: storyH }, state.onStory, "今夜人物");
    drawSeal(ctx, W - 34, fy, compact ? 12 : 14, "岁", "#e8c25a", 0.08, 0.8);
    ctx.restore();
  }

  /** 大厅中央主视觉：虎头帽福娃 + 两侧暗牌 + 前侧喜牌（万能牌） */
  _drawLobbyHero(ctx, cx, cy, avail, t) {
    // 按可用高度收一档，保证旋转喜牌底边不压到下方主按钮
    const mh = Math.max(84, Math.min(136, avail * 0.84));
    const cw = Math.max(34, Math.min(54, mh * 0.4));
    const ch = cw * 1.38;
    // 舞台暖光
    const gg = ctx.createRadialGradient(cx, cy + mh * 0.18, 4, cx, cy + mh * 0.18, mh * 1.1);
    gg.addColorStop(0, "rgba(255,200,110,0.26)");
    gg.addColorStop(0.55, "rgba(255,170,80,0.08)");
    gg.addColorStop(1, "rgba(255,200,110,0)");
    ctx.fillStyle = gg;
    ctx.fillRect(cx - mh * 1.2, cy - mh * 1.2, mh * 2.4, mh * 2.4);
    // 两侧暗牌（扇开托底）
    for (const [side, rot] of [
      [-1, -0.42],
      [1, 0.42],
    ]) {
      const bob = Math.sin(t / 900 + (side > 0 ? 0.6 : 0)) * 1.4;
      ctx.save();
      ctx.translate(cx + side * mh * 0.34, cy + mh * 0.22 + bob);
      ctx.rotate(rot);
      drawCardBack(ctx, -cw / 2, -ch / 2, cw, ch);
      ctx.restore();
    }
    // 福娃主体
    drawMascot(ctx, cx, cy - mh * 0.06, mh, t);
    // 前侧喜牌（右下角，呼应万能牌）
    const faceBob = Math.sin(t / 800 + 0.8) * 1.6;
    ctx.save();
    ctx.translate(cx + mh * 0.36, cy + mh * 0.26 + faceBob);
    ctx.rotate(0.16);
    drawCardFace(ctx, -cw * 0.45, -ch * 0.45, cw * 0.9, ch * 0.9, 4, CARD_NAMES);
    ctx.restore();
  }

  // ---------------- 房间大厅 ----------------

  _drawRoom(ctx, state, t) {
    const { W, H } = this;
    const view = state.view;
    const top = this.safeTop;
    const compact = H < 760;
    const cap = view.cap || view.sz;

    // 顶部邀请码牌匾（标签与牌匾留出阴影间距）
    const plaqueW = Math.min(W - 96, 240);
    const plaqueH = compact ? 58 : 66;
    const plaqueX = (W - plaqueW) / 2;
    const plaqueY = top + (compact ? 18 : 24);
    drawSectionTitle(ctx, W, plaqueY - (compact ? 12 : 14), "房间 · 邀请码", compact ? 13 : 14, "rgba(255,235,200,0.82)");
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.42)";
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 5;
    fillRound(ctx, plaqueX, plaqueY, plaqueW, plaqueH, 12, "#360b0b");
    ctx.restore();
    const pg = ctx.createLinearGradient(0, plaqueY, 0, plaqueY + plaqueH);
    pg.addColorStop(0, "#7e1c18");
    pg.addColorStop(1, "#3c0b0a");
    fillRound(ctx, plaqueX + 3, plaqueY + 3, plaqueW - 6, plaqueH - 6, 10, pg);
    strokeRound(ctx, plaqueX + 4, plaqueY + 4, plaqueW - 8, plaqueH - 8, 10, "rgba(232,194,90,0.85)", 1.8);
    drawCornerOrnament(ctx, plaqueX + 12, plaqueY + 11, 10, "rgba(240,207,122,0.7)", "tl");
    drawCornerOrnament(ctx, plaqueX + plaqueW - 12, plaqueY + plaqueH - 11, 10, "rgba(240,207,122,0.7)", "br");
    text(ctx, view.cd, W / 2, plaqueY + plaqueH / 2 + 2, compact ? 32 : 36, COLOR.gold, "center", "900", NUM_FONT);

    // 人数提示
    const infoY = plaqueY + plaqueH + (compact ? 16 : 20);
    text(ctx, `桌位 ${view.pl.length}/${cap} · 1 人即可开桌`, W / 2, infoY, compact ? 12 : 13, "rgba(255,235,200,0.75)", "center", "500");
    const rStoryW = compact ? 66 : 74;
    const rStoryH = compact ? 22 : 24;
    const rStoryX = W - 18 - rStoryW;
    const rStoryY = infoY - rStoryH / 2 + 1;
    fillRound(ctx, rStoryX, rStoryY, rStoryW, rStoryH, rStoryH / 2, "rgba(72,20,17,0.68)");
    strokeRound(ctx, rStoryX + 0.75, rStoryY + 0.75, rStoryW - 1.5, rStoryH - 1.5, rStoryH / 2, "rgba(232,194,90,0.64)", 1.1);
    text(ctx, "今夜人物", rStoryX + rStoryW / 2, rStoryY + rStoryH / 2 + 0.5, compact ? 9 : 10, "#ffe6a0", "center", "700");
    if (state.onStory) this._zone({ x: rStoryX, y: rStoryY, w: rStoryW, h: rStoryH }, state.onStory, "今夜人物");
    ctx.save();
    ctx.strokeStyle = "rgba(232,194,90,0.35)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(W / 2 - 90, infoY + 11);
    ctx.lineTo(W / 2 + 90, infoY + 11);
    ctx.stroke();
    ctx.restore();

    // 底部按钮
    const specs = [];
    const isHost = view.me === view.ht;
    const me = view.pl.find((p) => p.u === view.me);
    // 房主开桌门槛：其余真人全部准备（AI 与房主默认就绪）——与服务端 canStart 保持一致
    const othersReady = view.pl.every((p) => p.b === 1 || p.u === view.ht || p.r === 1);
    const humanCount = view.pl.filter((p) => p.b !== 1).length;
    const needMoreReady = isHost && !othersReady;
    const hostSub =
      view.pl.length < 2
        ? "单人也行 · 生肖自动补位"
        : needMoreReady
          ? `还有 ${view.pl.filter((p) => p.b !== 1 && p.u !== view.ht && p.r !== 1).length} 位真人没准备`
          : view.pl.length < cap
            ? `${humanCount} 位真人已就绪 · 空位生肖补位`
            : humanCount < 2
              ? "生肖已就位 · 可直接开局"
              : `${humanCount} 位真人已就绪`;
    specs.push({
      label: isHost ? "开始游戏" : me && me.r ? "取消准备" : "准备",
      sub: isHost ? hostSub : "准备好了就点我",
      color: isHost ? COLOR.jade : COLOR.gold,
      onTap: isHost ? state.onStart : state.onReady,
      enabled: isHost ? !needMoreReady : true,
    });
    specs.push({ label: "邀请好友", sub: "群分享或复制邀请码", color: COLOR.red, onTap: state.onShare });
    specs.push({ label: "离开房间", color: "#4d2b2b", onTap: state.onLeave });
    const met = this._btnMetrics(specs.length);

    // 玩家列表
    const listY = infoY + 22;
    const listBottom = met.top - 10;
    const sp = view.sp || [];
    const listAvail = listBottom - listY - (sp.length ? 18 : 0);
    if (cap <= 4) {
      const rowGap = compact ? 7 : 9;
      const rowH = Math.max(38, Math.min(compact ? 58 : 74, Math.floor(listAvail / cap) - rowGap));
      for (let i = 0; i < cap; i++) {
        this._seatRow(ctx, view, i, 20, listY + i * (rowH + rowGap), W - 40, rowH, rowH < 50);
      }
      if (sp.length > 0) {
        text(ctx, `吃瓜席（${sp.length}）：` + sp.map((s) => s.n).join("、"), W / 2, listY + cap * (rowH + rowGap) + 4, 12, "rgba(255,240,220,0.65)", "center", "500");
      }
    } else {
      const colGap = 8;
      const colW = (W - 40 - colGap) / 2;
      const rows = Math.ceil(cap / 2);
      const rowGap = 8;
      const rowH = Math.max(42, Math.min(compact ? 58 : 68, Math.floor((listAvail - (rows - 1) * rowGap) / rows)));
      for (let i = 0; i < cap; i++) {
        const col = i % 2;
        const row = Math.floor(i / 2);
        const lastOdd = i === cap - 1 && cap % 2 === 1;
        const x = 20 + col * (colW + colGap);
        const w = lastOdd ? W - 40 : colW;
        this._seatRow(ctx, view, i, x, listY + row * (rowH + rowGap), w, rowH, true);
      }
      if (sp.length > 0) {
        text(ctx, `吃瓜席（${sp.length}）：` + sp.map((s) => s.n).join("、"), W / 2, listY + rows * (rowH + rowGap) + 2, 12, "rgba(255,240,220,0.65)", "center", "500");
      }
    }

    let y = met.top;
    for (const spc of specs) {
      const b = this._btn(spc.label, spc.sub, spc.color, spc.onTap);
      b.enabled = spc.enabled !== false;
      b.rect = { x: 20, y, w: W - 40, h: met.h };
      b.draw(ctx, 1, t);
      y += met.h + met.gap;
    }
  }

  _seatRow(ctx, view, i, x, y, w, h, compact) {
    const p = view.pl[i];
    const r = Math.min(16, h * 0.34);
    if (!p) {
      // 空位：虚线框 + 铜钱
      ctx.save();
      ctx.setLineDash([6, 5]);
      strokeRound(ctx, x + 0.5, y + 0.5, w - 1, h - 1, 13, "rgba(232,194,90,0.26)", 1.3);
      ctx.restore();
      fillRound(ctx, x + 1, y + 1, w - 2, h - 2, 13, "rgba(10,4,4,0.58)");
      drawCoin(ctx, x + 28, y + h / 2, Math.min(10, r * 0.7), "rgba(232,194,90,0.3)");
      text(ctx, `空位 ${i + 1}${compact ? "" : " · 开局生肖补位"}`, x + 50, y + h / 2, compact ? 12 : 15, "rgba(255,235,200,0.42)", "left", "500");
      return;
    }
    const mine = p.u === view.me;
    fillRound(ctx, x, y, w, h, 13, mine ? "rgba(74,26,18,0.9)" : "rgba(22,9,8,0.84)");
    strokeRound(ctx, x + 0.75, y + 0.75, w - 1.5, h - 1.5, 13, mine ? "rgba(232,194,90,0.65)" : "rgba(232,194,90,0.28)", 1.2);
    // 头像框：鎏金双环 + 深色底托，让头像像肖像徽章
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.35)";
    ctx.shadowBlur = 5;
    ctx.shadowOffsetY = 2;
    ctx.beginPath();
    ctx.arc(x + 26, y + h / 2, r + 4.5, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(18,7,6,0.9)";
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.beginPath();
    ctx.arc(x + 26, y + h / 2, r + 1.5, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(240,204,116,0.85)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x + 26, y + h / 2, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = "#f6d3b3";
    ctx.fillRect(x + 26 - r, y + h / 2 - r, r * 2, r * 2);
    this._avatar(ctx, x + 26, y + h / 2 + r * 0.06, r, { ai: p.b === 1, dead: false, mood: "smug", t: 0, idx: avatarLook(p), characterId: p.pid, seat: p.s });
    ctx.restore();
    const nameX = x + 26 + r + 9;
    // 房主皇冠
    let nx = nameX;
    if (p.u === view.ht) {
      drawCrown(ctx, nx + 7, y + h / 2 - (compact ? 0.5 : 1), 8);
      nx += 24;
    }
    text(ctx, p.n, nx, y + h / 2, compact ? 14 : 17, COLOR.white, "left", "700");
    if (p.u === view.ht && !compact) {
      text(ctx, "房主", nx + 8 + this._textW(ctx, p.n, 17, "700") + 6, y + h / 2 + 1, 11, COLOR.gold, "left", "500");
    }
    // 右侧状态
    const chipW = Math.min(76, Math.max(48, w * 0.34));
    const chipH = Math.min(24, h * 0.5);
    const cx = x + w - 12 - chipW;
    const cy = y + h / 2 - chipH / 2;
    if (p.b) {
      // 人物标签替代「AI·老实」：牌桌上先看到的是生肖的绰号，不是机器人标记。
      const ps = persona(p.pid);
      const chipLabel = ps ? ps.tag : "生肖";
      const chipW2 = Math.min(chipW + 24, 104);
      const cx2 = x + w - 12 - chipW2;
      fillRound(ctx, cx2, cy, chipW2, chipH, chipH / 2, "rgba(232,194,90,0.2)");
      strokeRound(ctx, cx2 + 0.5, cy + 0.5, chipW2 - 1, chipH - 1, chipH / 2, "rgba(232,194,90,0.6)", 1);
      text(ctx, fitText(ctx, chipLabel, chipW2 - 12, compact ? 9 : 10, "600"), cx2 + chipW2 / 2, y + h / 2 + 0.5, compact ? 9 : 10, COLOR.goldHi, "center", "600");
    } else if (p.u === view.me) {
      if (p.r || p.u === view.ht) {
        fillRound(ctx, cx, cy, chipW, chipH, chipH / 2, "rgba(47,158,107,0.35)");
        strokeRound(ctx, cx + 0.5, cy + 0.5, chipW - 1, chipH - 1, chipH / 2, "rgba(140,233,154,0.7)", 1);
        text(ctx, p.u === view.ht ? "已就绪" : "已准备", cx + chipW / 2, y + h / 2 + 0.5, compact ? 11 : 12, COLOR.jadeHi, "center", "600");
      } else {
        fillRound(ctx, cx, cy, chipW, chipH, chipH / 2, "rgba(0,0,0,0.3)");
        text(ctx, "未准备", cx + chipW / 2, y + h / 2 + 0.5, compact ? 11 : 12, "rgba(255,235,200,0.62)", "center", "500");
      }
    } else if (p.r || p.u === view.ht) {
      fillRound(ctx, cx, cy, chipW, chipH, chipH / 2, "rgba(47,158,107,0.35)");
      strokeRound(ctx, cx + 0.5, cy + 0.5, chipW - 1, chipH - 1, chipH / 2, "rgba(140,233,154,0.7)", 1);
      text(ctx, p.u === view.ht ? "已就绪" : "已准备", cx + chipW / 2, y + h / 2 + 0.5, compact ? 11 : 12, COLOR.jadeHi, "center", "600");
    } else {
      text(ctx, "等待中", x + w - 14, y + h / 2 + 0.5, compact ? 11 : 12, "rgba(255,235,200,0.58)", "right", "500");
    }
  }

  _textW(ctx, str, size, weight = "700") {
    ctx.save();
    ctx.font = `${weight} ${size}px ${FONT}`;
    const w = ctx.measureText(str).width;
    ctx.restore();
    return w;
  }

  _poolInfo(view, mySeat) {
    if (!view || !view.tc) return null;
    const tc = view.tc;
    const aliveN = Math.max(2, (view.pl || []).filter((p) => p.a === 1).length);
    let total = 9;
    if (aliveN <= 4) total = 6;
    else if (aliveN === 5) total = tc === 3 ? 7 : 8;
    const mine = mySeat >= 0 ? view.pl[mySeat] : null;
    const hand = mine && mine.a === 1 && Array.isArray(view.hand) ? view.hand : [];
    const own = hand.filter((c) => c === tc || c === 4).length;
    return { total, own, seated: !!mine && mine.a === 1 };
  }

  // ---------------- 对局 ----------------

  _drawGame(ctx, state, t) {
    const { W, H } = this;
    const view = state.view;
    const fx = this.fx;
    const top = this.safeTop;
    const mySeat = view.ys;
    const compact = H < 740;
    const short = H < 700;
    // 任何生肖正在主演时，牌桌进入“戏台构型”：对手卡收成一排让出舞台，
    // 桌心牌匾暂停（印章/上一手说明让位），主演不再挡住任何座位与可读文字。
    const selfPerf = state.selfPerformance && state.selfPerformance.startedAt <= t && state.selfPerformance.until > t
      ? state.selfPerformance
      : null;
    const perfActive = !!selfPerf || ["laodun", "huniu", "houqi"].some((id) => !!sprite3d.currentPerformance(id));

    // 顶部状态行
    const hdrY = top + (short ? 16 : 20);
    // 小局序号章
    fillRound(ctx, 18, hdrY - 12, 78, 24, 12, "rgba(0,0,0,0.32)");
    strokeRound(ctx, 18.5, hdrY - 11.5, 77, 23, 12, "rgba(232,194,90,0.4)", 1);
    text(ctx, `第 ${view.rn} 小局`, 57, hdrY + 0.5, short ? 12 : 13, COLOR.goldHi, "center", "700");
    const abortRect = { x: 102, y: hdrY - 13, w: 48, h: 26 };
    if (state.onAbort) {
      const chip = this._btn("结束", "", COLOR.gold, state.onAbort, "chip");
      chip.rect = { ...abortRect };
      chip.enabled = !state.interactionLocked;
      chip.draw(ctx, 1, t);
    }
    const myP = mySeat >= 0 ? view.pl[mySeat] : null;
    const dead = !!myP && myP.a === 0;
    const statusText = myP && !dead ? `我 · 牌 ${myP.c} · 引线 ${myP.f}` : "";
    const statusFs = short ? 12 : 13;
    const statusW = statusText ? measure(ctx, statusText, statusFs, "500", FONT) : 0;
    if (statusText) {
      text(ctx, statusText, W - 18, hdrY, statusFs, "rgba(255,240,220,0.78)", "right", "500");
    }
    // 剧情钩子：先算两侧真实宽度，再扣掉气泡左右 8px padding，绝不压结束/状态字。
    if (state.storyHook) {
      const hookFs = short ? 8.5 : 9.5;
      const reserveLeft = state.onAbort ? abortRect.x + abortRect.w + 12 : 96;
      const reserveRight = statusText ? statusW + 28 : 20;
      const hookMax = Math.max(60, W - reserveLeft - reserveRight - 16);
      const hookText = fitText(ctx, state.storyHook, hookMax, hookFs, "600", FONT);
      const boxLeft = reserveLeft + 6;
      const boxRight = W - reserveRight - 2;
      const hookCX = (boxLeft + boxRight) / 2;
      const hw = Math.min(hookMax + 16, measure(ctx, hookText, hookFs, "600", FONT) + 16);
      fillRound(ctx, hookCX - hw / 2, hdrY - 11, hw, 22, 11, "rgba(24,8,7,0.44)");
      strokeRound(ctx, hookCX - hw / 2 + 0.75, hdrY - 10.25, hw - 1.5, 20.5, 10, "rgba(232,194,90,0.42)", 1);
      text(ctx, hookText, hookCX, hdrY + 0.5, hookFs, "rgba(255,235,190,0.88)", "center", "600", FONT);
    }
    // 吃瓜席
    const sp = view.sp || [];
    if (sp.length > 0) {
      const names = sp.map((s) => s.n).join("、");
      const est = (str, fs) => {
        let w = 0;
        for (const ch of str) w += /[\u4e00-\u9fa5]/.test(ch) ? fs : fs * 0.58;
        return w;
      };
      const fs = short ? 11 : 12;
      const left = state.onAbort ? 156 : 100;
      const right = W - 18 - est("我 · 牌 5 · 引线 6", fs) - 24;
      const maxW = right - left;
      if (maxW >= 60) {
        let label = `吃瓜：${names}`;
        if (est(label, fs) > maxW) {
          let cut = "";
          for (const ch of names) {
            if (est(`吃瓜：${cut}${ch}…`, fs) > maxW) break;
            cut += ch;
          }
          label = `吃瓜：${cut}…`;
        }
        text(ctx, label, (left + right) / 2, hdrY, fs, "rgba(255,235,200,0.65)", "center", "500");
      }
    }

    // 牌令横幅：宣纸卷条
    const hdrH = short ? 48 : 56;
    const hdrTop = hdrY + 18;
    const hdrX = 20;
    const hdrW = W - 40;
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.35)";
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 5;
    fillRound(ctx, hdrX, hdrTop, hdrW, hdrH, 14, "#ecd8ae");
    ctx.restore();
    const hg = ctx.createLinearGradient(0, hdrTop, 0, hdrTop + hdrH);
    hg.addColorStop(0, "#fff8e6");
    hg.addColorStop(1, "#eed9b0");
    fillRound(ctx, hdrX, hdrTop, hdrW, hdrH, 14, hg);
    drawPaperTexture(ctx, hdrX, hdrTop, hdrW, hdrH, 17);
    strokeRound(ctx, hdrX + 1.5, hdrTop + 1.5, hdrW - 3, hdrH - 3, 12, "rgba(201,160,72,0.95)", 2);
    strokeRound(ctx, hdrX + 5, hdrTop + 5, hdrW - 10, hdrH - 10, 9, "rgba(168,31,26,0.25)", 1);
    // 左右卷轴金头
    fillRound(ctx, hdrX - 3, hdrTop + 6, 8, hdrH - 12, 4, "#c9962a");
    fillRound(ctx, hdrX + hdrW - 5, hdrTop + 6, 8, hdrH - 12, 4, "#c9962a");
    const tcName = view.tc ? CARD_NAMES[view.tc] : "";
    if (view.tc) {
      const ir = Math.min(15, hdrH * 0.32);
      const icx = hdrX + 26;
      const icy = hdrTop + hdrH / 2;
      fillRound(ctx, icx - ir, icy - ir, ir * 2, ir * 2, ir, "rgba(232,194,90,0.22)");
      strokeRound(ctx, icx - ir, icy - ir, ir * 2, ir * 2, ir, "#c9962a", 1.5);
      drawCardArt(ctx, view.tc, icx, icy, ir * 0.72);
    }
    const pool = this._poolInfo(view, mySeat);
    const hdrMid = hdrTop + hdrH / 2;
    text(ctx, `本局牌令：${tcName}`, W / 2 - 14, hdrMid + (pool ? (short ? -4 : -6) : 1), short ? 18 : 21, "#8f1b16", "center", "800");
    if (pool) {
      const poolText = pool.seated ? `牌令共 ${pool.total} 张 · 你手里 ${pool.own} 张` : `牌令共 ${pool.total} 张`;
      text(ctx, poolText, W / 2 - 14, hdrMid + (short ? 12 : 14), short ? 9 : 10, "rgba(122,90,60,0.88)", "center", "500");
    }
    const remain = state.remainMs != null ? Math.max(0, Math.ceil(state.remainMs / 1000)) : 0;
    if (remain > 0) {
      const urgent = remain <= 3;
      const pulse = urgent ? 1 + 0.09 * Math.sin(t / 90) : 1;
      ctx.save();
      ctx.translate(W - 52, hdrTop + hdrH / 2);
      ctx.scale(pulse, pulse);
      ctx.fillStyle = urgent ? "#c9302a" : "#3c0b0a";
      ctx.beginPath();
      ctx.arc(0, 0, 17, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = urgent ? "#ffe9a0" : "rgba(232,194,90,0.75)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 15, 0, Math.PI * 2);
      ctx.stroke();
      text(ctx, String(remain), 0, 1, short ? 17 : 19, urgent ? "#fff3c2" : COLOR.goldHi, "center", "900", NUM_FONT);
      ctx.restore();
    }

    // 底部按钮区高度
    const btnSpecs = state.actions || [];
    const myBtnMetrics = this._btnMetrics(btnSpecs.length);
    const myPunish = view.ph === "PUNISH_FIRECRACKER" && view.ps === mySeat;
    const btnTop = myBtnMetrics.top;

    // 手牌尺寸
    const cw = Math.min(66, Math.floor((W - 36 - 8 * 4) / 5));
    const ch = Math.floor(cw * 1.38);
    const fuseRowH = compact ? 54 : 62;
    const fuseGap = compact ? 9 : 11;
    // 用真实引线数（而非按钮数）算行数，开牌悬念隐藏按钮期间网格不跳动
    const fuseCount = myPunish ? Math.max(1, btnSpecs.length || view.pl[mySeat]?.f || 0) : 0;
    const fuseRows = fuseCount > 0 ? Math.ceil(fuseCount / 2) : 0;
    const fuseH = fuseRows > 0 ? fuseRowH * fuseRows + fuseGap * (fuseRows - 1) : 0;
    const fuseTop = H - 26 - fuseH;
    // 观战/出局且无操作按钮时没有手牌：牌桌下移居中，座位环不至于被拉散，底部保留观战说明
    const noHandLayout = (mySeat < 0 || dead) && btnSpecs.length === 0 && !myPunish;
    const handY = myPunish ? fuseTop - 46 : noHandLayout ? Math.round(H * 0.7) : btnTop - Math.ceil(ch * 1.12) - 8;
    if (mySeat >= 0) {
      this.anchors.seats[mySeat] = myPunish
        ? { x: W / 2, y: fuseTop + fuseH / 2, w: cw, h: ch }
        : { x: W / 2, y: handY + ch / 2, w: cw, h: ch };
    }

    // 提示行 → 桌面区 → 座位环
    const hintSize = short ? 15 : 17;
    const selLift = 16;
    // 提示语基线：按「选中后牌顶 + 字号半高 + 留白」反推，保证不压牌
    const selectedTop = handY - selLift - Math.ceil(ch * 0.04);
    const hintY = myPunish ? fuseTop - 22 : selectedTop - 10 - Math.ceil(hintSize * 0.5);
    const hasRv = !!view.rv && (view.ph === "PUNISH_FIRECRACKER" || view.ph === "RESOLVE");
    const tableH = hasRv ? (short ? 54 : 62) : short ? 46 : myPunish ? 56 : 54;
    // 受罚阶段底部是 6 根引线网格 + 提示条，桌面要整体上移避开提示条
    const tableBottom = myPunish ? fuseTop - 54 - (short ? 14 : 22) : hintY - (short ? 20 : 26);
    const tableTop = tableBottom - tableH;
    // 三选一窗口期间，在横幅下方预留一条独立安全带，并把对手环整体往下压；
    // 不能让应付 1.2 秒的收尾面板盖住头像，否则玩家找不到谁被拆穿。
    const reactReserve = state.reactOpen ? (short ? 54 : 66) : 0;
    const ringTop = hdrTop + hdrH + (short ? 8 : 12) + reactReserve;
    // 3D 主演舞台与可点击控件的真实矩形对齐：先让出卷轴、动作栏和收尾三选一，
    // 再让出引线网格或大按钮。不能只按横幅算 top，否则 375×667 会压住 8 个命中区。
    const railH = 26;
    // 主演舞台必须避开三件事：顶部动作条/收尾面板、座位卡、底部按钮。
    // 常规屏空间足够，主演占桌面中心；375×667 的三选一窗口空间很窄，
    // 舞台改落到“桌前井位”，不再把 3D 人物硬塞进三张座位卡中间。
    const reactTight = state.reactOpen && short;
    const safeStageBottom = myPunish ? fuseTop - 14 : btnTop - 8;
    if (reactTight) {
      // 短屏三选一：对手卡排成顶部一行，主演从卡下沿开始站到桌沿；
      // 这样人物不被座位卡挡脸，也不会向下压住 6 根守岁灯按钮。
      const deskTop = ringTop + (short ? 62 : 68) + 22;
      const deskBottom = Math.min(safeStageBottom, tableBottom + 52);
      this.anchors.stage = {
        top: deskTop,
        bottom: Math.max(deskTop + 80, deskBottom),
        left: 16,
        right: W - 16,
        tight: true,
      };
    } else if (perfActive) {
      // 3 位对手全部并入顶部排卡，主演从座位卡下沿长出：
      // 390 屏 68px 卡高 + 26px 留空；375 屏动作条更紧，额外让 10px。
      const rowShift = short && !state.reactOpen ? 10 : 0;
      const stageTop = ringTop + rowShift + (short ? 62 : 68) + (short ? 30 : 26);
      this.anchors.stage = {
        top: stageTop,
        bottom: Math.max(stageTop + 70, safeStageBottom),
        left: 16,
        right: W - 16,
        tight: false,
      };
    } else {
      const stageTop = state.reactOpen ? ringTop + (short ? 26 : 20) : ringTop + railH + 10;
      this.anchors.stage = {
        top: stageTop,
        bottom: Math.max(stageTop + 70, safeStageBottom),
        left: 16,
        right: W - 16,
        tight: false,
      };
    }

    // 椭圆牌桌（桌心）
    const tableCx = W / 2;
    const tableCy = tableTop + tableH / 2;
    const tableRx = Math.min(W * 0.34, 132);
    const tableRy = tableH / 2 + 8;
    this.anchors.table = { x: tableCx, y: tableCy, w: W - 48, h: tableH };
    if (view.ph !== "PUNISH_FIRECRACKER" || myPunish || true) {
      // 桌面始终摆在桌心，惩罚阶段内容由下方横幅说明
      drawTableCloth(ctx, tableCx, tableCy, tableRx, tableRy, t);
    }

    // 座位环：仅对手
    this.anchors.players = {};
    for (const p of view.pl || []) if (p && p.pid) this.anchors.players[p.s] = p;
    const others = view.pl.filter((p) => p.s !== mySeat);
    others.sort((a, b) => {
      const da = (a.s - mySeat + view.sz) % view.sz;
      const db = (b.s - mySeat + view.sz) % view.sz;
      return da - db;
    });
    // 归一化坐标：x ∈ [-1,1] 横向，y ∈ [-1,1] 映射到环形区域的上下边界（-1 顶排 / +1 底排）
    const spotsByN = {
      1: [[0, -0.35]],
      2: [[-1, 0.25], [1, 0.25]],
      3: [[-1, 0.55], [1, 0.55], [0, -0.85]],
      4: [[-1, -0.8], [1, -0.8], [-0.62, 0.75], [0.62, 0.75]],
      5: [[-1, -0.85], [0, -0.9], [1, -0.85], [-0.58, 0.8], [0.58, 0.8]],
      // 吃瓜席视角 6 人桌：两行 3+3，避免第 6 个座位重叠丢失
      6: [[-1, -0.92], [0, -0.95], [1, -0.92], [-0.95, 0.85], [0, 0.9], [0.95, 0.85]],
    };
    // 375×667 的三选一窗口：3 个对手并排放在顶部一行，把环形桌面下沿真正让给主演。
    // 只影响演出帧构图，不改座位卡、按钮命中或服务端座位号。
    // 舞台构型下 2–4 人桌统一把对手排成顶部一行，主演从卡下沿站起；
    // 不能只修 4 人桌，否则 2/3 人局的座位卡仍在桌子中段，会与主演叠加。
    const stageSpotsByN = {
      1: [[0, -0.92]],
      2: [[-0.68, -0.92], [0.68, -0.92]],
      3: [[-1, -0.92], [0, -0.92], [1, -0.92]],
    };
    const spots = (perfActive || reactTight) && stageSpotsByN[others.length]
      ? stageSpotsByN[others.length]
      : spotsByN[others.length] || spotsByN[5];
    const actingSeat =
      view.ph === "PLAYER_TURN" || view.ph === "FORCE_CHALLENGE"
        ? view.cs
        : view.ph === "PUNISH_FIRECRACKER"
          ? view.ps
          : -1;
    // 5 个对手要排两行；环形区偏矮时按可用高度等比缩座位卡，避免上下行重叠
    const twoRows = others.length >= 4;
    const baseSeatW = short ? 88 : 94;
    const baseSeatH = short ? 62 : 68;
    const ringAvail = Math.max(0, tableTop - ringTop - 14);
    let seatH = baseSeatH;
    if (twoRows) seatH = Math.min(baseSeatH, Math.max(42, Math.floor((ringAvail - 6) / 2)));
    let seatW = Math.min(baseSeatW, Math.round(seatH * 1.38));
    const small = seatH < 56;
    const rx = W / 2 - seatW / 2 - 6;
    const visualRingTop = ringTop + (perfActive && short && !state.reactOpen ? 10 : 0);
    const seatMinY = visualRingTop + seatH / 2 + 8;
    const seatMaxY = tableTop - seatH / 2 - 2;
    const seatSpan = Math.max(0, seatMaxY - seatMinY);
    others.forEach((p, i) => {
      const sp2 = spots[i] || [0, 0];
      const x = W / 2 + sp2[0] * rx;
      const y = seatMinY + ((sp2[1] + 1) / 2) * seatSpan;
      const isDead = p.a === 0;
      const acting = actingSeat === p.s;
      const mood = fx ? fx.getMood(p.s) : "smug";
      const breathe = acting ? 1 + 0.035 * Math.sin(t / 170) : 1;
      if (p.s >= 0) this.anchors.seats[p.s] = { x, y, w: seatW, h: seatH };
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(breathe, breathe);
      const seatR = 14;
      // 座位卡底
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.35)";
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 4;
      fillRound(ctx, -seatW / 2, -seatH / 2, seatW, seatH, seatR, isDead ? "#241010" : "#3a0d0c");
      ctx.restore();
      const sg = ctx.createLinearGradient(0, -seatH / 2, 0, seatH / 2);
      sg.addColorStop(0, isDead ? "#341a18" : "rgba(138,40,32,0.92)");
      sg.addColorStop(1, isDead ? "#1e0d0c" : "rgba(70,16,14,0.94)");
      fillRound(ctx, -seatW / 2, -seatH / 2, seatW, seatH, seatR, sg);
      ctx.save();
      roundRect(ctx, -seatW / 2, -seatH / 2, seatW, seatH, seatR);
      ctx.clip();
      ctx.globalAlpha = 0.08;
      ctx.strokeStyle = "#ffe0a0";
      ctx.lineWidth = 1;
      for (let k = -seatH; k < seatW; k += 14) {
        ctx.beginPath();
        ctx.moveTo(-seatW / 2 + k, seatH / 2);
        ctx.lineTo(-seatW / 2 + k + seatH, -seatH / 2);
        ctx.stroke();
      }
      ctx.restore();
      // 边框
      strokeRound(ctx, -seatW / 2 + 1, -seatH / 2 + 1, seatW - 2, seatH - 2, seatR - 1, acting ? COLOR.gold : "rgba(232,194,90,0.28)", acting ? 3 : 1.2);
      if (acting) {
        ctx.save();
        ctx.shadowColor = "rgba(255,210,90,0.7)";
        ctx.shadowBlur = 12;
        strokeRound(ctx, -seatW / 2 + 1, -seatH / 2 + 1, seatW - 2, seatH - 2, seatR - 1, COLOR.gold, 2.4);
        ctx.restore();
        // 金色指示箭头
        const tipY = -seatH / 2 - 9 + Math.sin(t / 160) * 3;
        ctx.fillStyle = COLOR.gold;
        ctx.beginPath();
        ctx.moveTo(0, tipY + 8);
        ctx.lineTo(-7, tipY - 3);
        ctx.lineTo(7, tipY - 3);
        ctx.closePath();
        ctx.fill();
      }
      // 牌桌人物徽章：生肖不是小圆点。常规机给到 20px 半径，短屏 17px；
      // 仍画在座位卡安全几何内，只把人物占比提到与牌桌角色相称。
      const faceY = -seatH * (small ? 0.16 : 0.2);
      // 兼容旧快照的人多压缩桌会落到 small；该布局保持旧尺寸，绝不把名字挤进肖像。
      const faceR = small ? 10 : short ? 17 : 20;
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.4)";
      ctx.shadowBlur = 6;
      ctx.shadowOffsetY = 2;
      ctx.fillStyle = isDead ? "rgba(60,44,40,0.92)" : "rgba(24,9,8,0.92)";
      ctx.beginPath();
      ctx.arc(0, faceY, faceR + 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = isDead ? "rgba(140,110,100,0.7)" : "rgba(240,204,116,0.9)";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, faceY, faceR + 1.4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, faceY, faceR, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = isDead ? "#241818" : "#f6d3b3";
      ctx.fillRect(-faceR, faceY - faceR, faceR * 2, faceR * 2);
      this._avatar(ctx, 0, faceY + faceR * 0.06, faceR, { ai: p.b === 1, dead: isDead, mood, t, idx: avatarLook(p), characterId: p.pid, seat: p.s });
      ctx.restore();
      text(ctx, p.n, 0, seatH * (small ? 0.22 : 0.17), small ? 11 : short ? 12 : 13, isDead ? "rgba(255,235,200,0.5)" : COLOR.white, "center", "700");
      text(ctx, isDead ? "已出局" : `牌 ${p.c} · 引线 ${p.f}`, 0, seatH * (small ? 0.39 : 0.36), small ? 9 : short ? 10 : 11, isDead ? "rgba(255,235,200,0.42)" : COLOR.gold, "center", "500");
      if (!p.o && !isDead) {
        fillRound(ctx, -22, -seatH / 2 - 9, 44, 18, 9, "rgba(0,0,0,0.8)");
        text(ctx, "离线", 0, -seatH / 2, 10, "rgba(255,235,200,0.9)", "center", "500");
      }
      ctx.restore();
    });

    // 桌面中央信息
    const lp = view.lp;
    const revealActive = fx && fx.revealActive ? fx.revealActive() : false;
    const showRv = view.rv && (view.ph === "PUNISH_FIRECRACKER" || view.ph === "RESOLVE") && !revealActive;
    const midY = tableCy;
    // 主演在场时桌心只保留桌面纹理：小印章、上一手说明会从人物腿间穿出，抢戏且难读。
    if (perfActive) {
      // 空间让给 3D 主角，台词条与人物动作承担信息。
    } else if (showRv) {
      const ok = view.rv.ok;
      const big = short ? 19 : 22;
      const label = ok ? "抓个正着！" : "全是真的！";
      ctx.save();
      ctx.translate(W / 2, tableCy - (short ? 8 : 9));
      ctx.rotate(-0.06);
      fillRound(ctx, -108, -big / 2 - 5, 216, big + 10, 7, "#f7ead0");
      strokeRound(ctx, -108, -big / 2 - 5, 216, big + 10, 7, ok ? "#b9271f" : "#1e6f4c", 2.6);
      text(ctx, label, 0, 1, big, ok ? "#b9271f" : "#1e6f4c", "center", "900");
      ctx.restore();
      const cards = view.rv.cards.slice(0, 3);
      text(ctx, `翻开：${cards.map((c) => CARD_NAMES[c]).join("、")}`, W / 2, tableCy + (short ? 20 : 24), short ? 11 : 12, "rgba(255,235,200,0.92)", "center", "500");
    } else if (lp) {
      const who = view.pl[lp.s]?.n || "";
      const claim = view.tc ? CARD_NAMES[view.tc] || "" : "";
      const log =
        state.playLog && state.playLog.length > 0
          ? state.playLog
          : view.lp
            ? [{ s: view.lp.s, c: view.lp.c }]
            : [];
      const hasLog = log.length > 1;
      if (hasLog) {
        text(ctx, `${who} 出牌 ×${lp.c}`, W / 2, tableCy - 13, short ? 14 : 15, "#fff3d4", "center", "700");
        text(ctx, claim ? `声称全是「${claim}」` : "……", W / 2, tableCy + 1, short ? 10 : 11, "rgba(255,228,180,0.85)", "center", "500");
        const recent = log.slice(-5).map((x) => `${(view.pl[x.s]?.n || "?").slice(0, 4)}×${x.c}`).join(" · ");
        text(ctx, `出牌：${recent}`, W / 2, tableCy + 16, short ? 9 : 10, "rgba(255,235,200,0.68)", "center", "500");
      } else {
        text(ctx, `${who} 出牌 ×${lp.c}`, W / 2, tableCy - 8, short ? 15 : 17, "#fff3d4", "center", "700");
        text(ctx, claim ? `声称全是「${claim}」` : "……", W / 2, tableCy + 13, short ? 11 : 12, "rgba(255,228,180,0.85)", "center", "500");
      }
    } else if (view.ph === "PLAYER_TURN" && view.cs === mySeat) {
      text(ctx, "轮到你出牌", W / 2, tableCy - 6, short ? 17 : 19, "#ffe9a8", "center", "800");
      text(ctx, "选牌扣到桌面", W / 2, tableCy + 16, short ? 11 : 12, "rgba(255,228,180,0.8)", "center", "500");
    } else if (view.ph === "PLAYER_TURN") {
      text(ctx, `等 ${view.pl[view.cs]?.n || ""} 出牌或抓包…`, W / 2, tableCy, short ? 15 : 17, "rgba(255,235,200,0.82)", "center", "600");
    } else if (view.ph === "FORCE_CHALLENGE") {
      if (view.cs === mySeat) {
        text(ctx, "只剩你还有牌", W / 2, tableCy - 4, short ? 16 : 18, "#ffe9a8", "center", "800");
        text(ctx, "必须开牌验证上一手", W / 2, tableCy + 16, short ? 11 : 12, "rgba(255,228,180,0.8)", "center", "500");
      } else {
        text(ctx, `等 ${view.pl[view.cs]?.n || ""} 开牌验证…`, W / 2, tableCy, short ? 15 : 17, "rgba(255,235,200,0.82)", "center", "600");
      }
    } else if (view.ph === "PUNISH_FIRECRACKER") {
      text(ctx, view.ps === mySeat ? "点一盏守岁灯！" : `等 ${view.pl[view.ps]?.n || ""} 点守岁灯…`, W / 2, tableCy, short ? 15 : 17, view.ps === mySeat ? "#ffe9a8" : "rgba(255,235,200,0.82)", "center", view.ps === mySeat ? "800" : "600");
    } else if (view.ph === "RESOLVE") {
      text(ctx, view.rv ? (view.rv.ok ? "抓包成功，准备点守岁灯…" : "全是真的，拍桌的人受罚…") : "……", W / 2, tableCy, short ? 13 : 14, "rgba(255,235,200,0.8)", "center", "600");
    } else {
      text(ctx, "……", W / 2, tableCy, short ? 16 : 18, "rgba(255,235,200,0.7)", "center", "500");
    }

    // 我的区域
    if (myPunish) {
      const busy = fx && fx.revealActive();
      // 引线说明条
      const hintH = 34;
      const hy = fuseTop - 54;
      fillRound(ctx, 20, hy, W - 40, hintH, 17, "rgba(0,0,0,0.34)");
      strokeRound(ctx, 20.5, hy + 0.5, W - 41, hintH - 1, 17, "rgba(232,194,90,0.45)", 1.2);
      text(ctx, busy ? "先看开牌结果…" : "点一盏守岁灯！", W / 2, hy + hintH / 2 + 1, short ? 15 : 17, "#ffe9a8", "center", "800");
      this._layoutFuseGrid(ctx, btnSpecs, fuseTop, fuseH, t, state);
      return;
    }
    if (mySeat < 0) {
      text(ctx, "你在吃瓜席，看他们表演", W / 2, handY + ch / 2, 17, COLOR.gold, "center", "700");
    } else if (dead) {
      text(ctx, "你已出局，旁边吃瓜吧", W / 2, handY + ch / 2, 17, "rgba(255,235,200,0.82)", "center", "600");
    } else {
      const n = view.hand.length;
      const gap = n > 1 ? Math.min(8, Math.floor((W - 30 - n * cw) / (n - 1))) : 0;
      const total = n * cw + Math.max(0, n - 1) * gap;
      const startX = W / 2 - total / 2;
      const selected = state.selected || [];
      const selectable = view.ph === "PLAYER_TURN" && view.cs === mySeat && !state.interactionLocked;
      // 手牌背后的桌面弧线光
      if (selectable) {
        const sg = ctx.createRadialGradient(W / 2, handY + ch, 10, W / 2, handY + ch, total * 0.65);
        sg.addColorStop(0, "rgba(255,200,90,0.14)");
        sg.addColorStop(1, "rgba(255,200,90,0)");
        ctx.fillStyle = sg;
        ctx.fillRect(W / 2 - total, handY - 20, total * 2, ch + 40);
      }
      view.hand.forEach((c, i) => {
        const x = startX + i * (cw + gap);
        const sel = selected.includes(i);
        const lift = sel ? -16 : 0;
        const y = handY + lift;
        const kick = fx && selectable ? fx.cardScale(i) : 1;
        if (sel) this.anchors.hand[i] = { x, y, w: cw, h: ch };
        ctx.save();
        if (sel) {
          ctx.shadowColor = "rgba(255,210,90,0.7)";
          ctx.shadowBlur = 18;
          ctx.shadowOffsetY = 6;
        }
        ctx.translate(x + cw / 2, y + ch / 2);
        ctx.scale(kick * (sel ? 1.08 : 1), kick * (sel ? 1.08 : 1));
        this._face(ctx, -cw / 2, -ch / 2, cw, ch, c);
        ctx.restore();
        if (sel) {
          strokeRound(ctx, x - 3, y - 3, cw + 6, ch + 6, 16, COLOR.gold, 3.2);
        }
        if (selectable) {
          const b = this._btn("", "", "transparent", state.onToggleCard ? () => state.onToggleCard(i) : null);
          // 命中区从「选中抬升后的牌顶」起算，不侵入上方提示语
          b.rect = { x: x - 2, y: handY - selLift - 4, w: cw + 4, h: ch + selLift + 10 };
        }
      });
      // 短屏等待对手时底部没有操作按钮，提示行会被挤到 3D 主演脚边，
      // 与人物、姓名徽章叠成三层字。此时画面已经由人物表演和徽章说明状态，
      // 去掉重复的“等待××点引线/出牌”提示，保留真正轮到玩家时的操作指引。
      const duplicateWaitHint = short && perfActive && btnSpecs.length === 0;
      if (!duplicateWaitHint) {
        const hint = fitText(ctx, this._gameHint(view, mySeat, selected.length), W - 24, hintSize, "700");
        text(ctx, hint, W / 2, hintY, hintSize, "#ffe9a8", "center", "700");
      }
    }

    this._layoutBigButtons(ctx, btnSpecs, t, state);
  }

  _gameHint(view, mySeat, selectedLen = 0) {
    const claim = view.tc ? CARD_NAMES[view.tc] || "" : "";
    if (view.ph === "PLAYER_TURN") {
      if (view.cs === mySeat) {
        const canChal = !!view.lp && view.lp.s !== mySeat;
        if (selectedLen > 0) {
          return canChal
            ? `已选 ${selectedLen} 张，点「出牌」接着吹，或拍桌抓包`
            : `已选 ${selectedLen} 张，点「出牌」，喊「全是${claim}」`;
        }
        return canChal ? "选 1–3 张牌接着吹，或拍桌抓包！" : `点手牌选 1–3 张，喊「全是${claim}」`;
      }
      return `等待 ${view.pl[view.cs]?.n || ""} 出牌或抓包…`;
    }
    if (view.ph === "FORCE_CHALLENGE") {
      if (view.cs === mySeat) return "只剩你还有牌！必须开牌验证上一手";
      return `等待 ${view.pl[view.cs]?.n || ""} 开牌验证…`;
    }
    if (view.ph === "PUNISH_FIRECRACKER") {
      if (view.ps === mySeat) return "点一盏守岁灯，看是哑灯还是爆燃！";
      return `等待 ${view.pl[view.ps]?.n || ""} 点引线…`;
    }
    if (view.ph === "RESOLVE") {
      if (view.rv) return view.rv.ok ? "抓包成功，受罚者准备点守岁灯…" : "全是真的，拍桌的人受罚…";
      return "点引结果揭晓中…";
    }
    return "";
  }

  // ---------------- 结算 ----------------

  _drawSettle(ctx, state, t) {
    const { W, H } = this;
    const view = state.view;
    const top = this.safeTop;
    const won = view.wn === view.me;
    const specs = state.actions || [];
    const compact = H < 760;
    const { h, gap, top: btnTop } = this._btnMetrics(specs.length);
    const cardX = 20;
    const cardY = top + (compact ? 14 : 28);
    const cardW = W - 40;
    const rk = view.rk || [];
    const maxCardH = btnTop - 12 - cardY;
    const headerH = compact ? 78 : 100;
    const footerReserve = compact ? 40 : 46;
    const rowStep = Math.max(34, Math.min(compact ? 46 : 56, Math.floor((maxCardH - headerH - footerReserve) / Math.max(1, rk.length))));
    const rowH = Math.max(28, rowStep - 8);
    const cardH = Math.min(Math.max(180, headerH + rk.length * rowStep + footerReserve + 8), maxCardH);

    // 证书落影
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.45)";
    ctx.shadowBlur = 20;
    ctx.shadowOffsetY = 10;
    fillRound(ctx, cardX, cardY, cardW, cardH, 18, "#f7ead2");
    ctx.restore();
    const g = ctx.createLinearGradient(0, cardY, 0, cardY + cardH);
    g.addColorStop(0, "#fffaea");
    g.addColorStop(0.6, "#fbf0d9");
    g.addColorStop(1, "#f0dfbb");
    fillRound(ctx, cardX, cardY, cardW, cardH, 18, g);
    drawPaperTexture(ctx, cardX, cardY, cardW, cardH, 23);
    // 金边 + 红细线
    strokeRound(ctx, cardX + 4, cardY + 4, cardW - 8, cardH - 8, 15, "#d8ac4e", 3);
    strokeRound(ctx, cardX + 10, cardY + 10, cardW - 20, cardH - 20, 11, "rgba(168,31,26,0.45)", 1.4);
    drawCornerOrnament(ctx, cardX + 16, cardY + 16, 16, "rgba(190,140,50,0.85)", "tl");
    drawCornerOrnament(ctx, cardX + cardW - 16, cardY + 16, 16, "rgba(190,140,50,0.85)", "tr");
    // 底部两角留给落款与印章，避免角花与文字/印章重叠

    // 标题（皇冠按标题实测宽度贴左，避免固定偏移错位）
    const title = won ? "酒馆年度赢家" : "守岁灯差点就灭";
    const titleY = cardY + (compact ? 32 : 44);
    const titleSize = compact ? 23 : 26;
    const titleW = measure(ctx, title, titleSize, "900");
    if (won) drawCrown(ctx, W / 2 - titleW / 2 - (compact ? 17 : 20), titleY - 1, compact ? 11 : 13);
    text(ctx, title, W / 2 + (won ? compact ? 7 : 9 : 0), titleY, titleSize, won ? "#9d1c16" : "#2b1414", "center", "900");
    // 副标
    const subY = cardY + (compact ? 58 : 72);
    text(ctx, `共 ${view.rn} 小局 · ${rk.length} 人上榜`, W / 2, subY, 12, "#7a5a44", "center", "500");
    // 副标两侧细线（按文字宽度留空）
    {
      const tw = this._textW(ctx, `共 ${view.rn} 小局 · ${rk.length} 人上榜`, 12, "500");
      const gapHalf = Math.max(0, tw / 2 + 10);
      const lineL = cardX + 30;
      const lineR = cardX + cardW - 30;
      ctx.save();
      ctx.strokeStyle = "rgba(168,31,26,0.28)";
      ctx.lineWidth = 1;
      if (W / 2 - gapHalf - lineL > 10) {
        ctx.beginPath();
        ctx.moveTo(lineL, subY);
        ctx.lineTo(W / 2 - gapHalf, subY);
        ctx.moveTo(W / 2 + gapHalf, subY);
        ctx.lineTo(lineR, subY);
        ctx.stroke();
      }
      ctx.restore();
    }

    const y0 = cardY + headerH;
    const nameSize = compact ? 16 : 19;
    rk.forEach((r, i) => {
      const y = y0 + i * rowStep;
      if (y + rowH > cardY + cardH - 12) return;
      const mine = r.u === view.me;
      const rowX = cardX + 20;
      const rowW = cardW - 40;
      fillRound(ctx, rowX, y, rowW, rowH, 10, mine ? "rgba(232,194,90,0.42)" : "rgba(43,20,20,0.055)");
      if (mine) strokeRound(ctx, rowX + 0.5, y + 0.5, rowW - 1, rowH - 1, 10, "rgba(201,160,72,0.85)", 1.5);
      // 名次奖牌
      drawMedal(ctx, rowX + 24, y + rowH / 2, Math.min(14, rowH * 0.34), r.pl);
      // 头像（与对局同一套造型）
      const sr = Math.min(13, rowH * 0.32);
      const sax = rowX + 48;
      const say = y + rowH / 2;
      ctx.save();
      ctx.beginPath();
      ctx.arc(sax, say, sr + 1.5, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(201,160,72,0.75)";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(sax, say, sr, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = "#f6d3b3";
      ctx.fillRect(sax - sr, say - sr, sr * 2, sr * 2);
      const pi = view.pl ? view.pl.findIndex((p) => p.u === r.u) : -1;
      const pp = pi >= 0 ? view.pl[pi] : null;
      drawAvatar(ctx, sax, say + sr * 0.1, sr, { idx: pp ? avatarLook(pp) : (i + 1) % 4, ai: !!(pp && pp.b === 1), t: t, mood: "celebrate", characterId: pp && pp.b ? pp.pid : undefined, seat: pp ? pp.s : -1 });
      ctx.restore();
      // 名字
      const nameX = sax + sr + 12;
      text(ctx, r.n, nameX, y + rowH / 2 + 1, nameSize, COLOR.ink, "left", "700");
      // 右侧身份标签
      let tag = "";
      let tagColor = "#7a5a44";
      if (r.pl === 1) {
        tag = "年关牌王";
        tagColor = "#9d1c16";
      } else if (r.pl === rk.length && rk.length > 1) {
        tag = "守岁灯手快";
        tagColor = "#7a5a44";
      } else {
        tag = `第 ${r.pl} 名`;
        tagColor = "#9a7a62";
      }
      if (tag) {
        text(ctx, tag, rowX + rowW - 14, y + rowH / 2 + 1, compact ? 11 : 12, tagColor, "right", "600");
      }
      if (mine) {
        // 小朱印
        if (tag) {
          drawSeal(ctx, rowX + rowW - 14 - this._textW(ctx, tag, compact ? 11 : 12, "600") - 16, y + rowH / 2, 10, "我", "#c9302a", 0.08, 0.95);
        } else {
          drawSeal(ctx, rowX + rowW - 24, y + rowH / 2, 11, "我", "#c9302a", 0.08, 0.95);
        }
      }
    });

    // 证书底部落款印章（在榜单下方的固定留白区内）
    const footY = cardY + cardH - (compact ? 20 : 24);
    drawSeal(ctx, cardX + cardW - 36, footY, compact ? 14 : 16, won ? "赢" : "终", won ? "#c9302a" : "#8a5a3a", -0.12, 0.85, won);
    text(ctx, `年关酒馆 · 第 ${view.rn} 届生肖鉴定`, cardX + 32, footY + 1, compact ? 10 : 11, "rgba(122,90,68,0.8)", "left", "500");

    let y = btnTop;
    for (const spc of specs) {
      const b = this._btn(spc.label, spc.sub, spc.color, spc.onTap);
      b.enabled = spc.enabled !== false;
      b.rect = { x: 20, y, w: W - 40, h };
      b.draw(ctx, 1, t);
      y += h + gap;
    }
  }
}

/** 大厅/房间通用暗色面板：漆底 + 金细边 + 内阴影 */
function panelDark(ctx, x, y, w, h, r) {
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.3)";
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 4;
  fillRound(ctx, x, y, w, h, r, "rgba(28,7,7,0.55)");
  ctx.restore();
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, "rgba(90,24,20,0.55)");
  g.addColorStop(1, "rgba(30,8,8,0.6)");
  fillRound(ctx, x, y, w, h, r, g);
  strokeRound(ctx, x + 0.75, y + 0.75, w - 1.5, h - 1.5, r, "rgba(232,194,90,0.34)", 1.3);
}
