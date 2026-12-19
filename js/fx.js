// 动效与粒子引擎：缓动、屏幕震动、闪白、粒子爆发、飞牌、开牌悬念、爆炸定格、AI 微表情。
export const Ease = {
  linear: (t) => t,
  outQuad: (t) => 1 - (1 - t) * (1 - t),
  outCubic: (t) => 1 - Math.pow(1 - t, 3),
  inOutQuad: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  backOut: (t) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
};

const now = () => Date.now();
const rand = (a, b) => a + Math.random() * (b - a);

export const CHAL_SHAKE_MS = 420;
export const CHAL_FLIP_MS = 420;
export const CHAL_STAMP_MS = 260;
export const CHAL_HOLD_MS = 520;
export const CHAL_TOTAL_MS = CHAL_SHAKE_MS + CHAL_FLIP_MS + CHAL_STAMP_MS + CHAL_HOLD_MS;

export const IGNITE_MS = 1050;
export const LAST_IGNITE_MS = 1800;
export const EXPLODE_MS = 1400;
export const PUFF_MS = 900;

export class FX {
  constructor() {
    this.tweens = new Map();
    this.shakes = [];
    this.flash = null;
    this.particles = [];
    this.floaters = [];
    this.fly = [];
    this.reveal = null;
    this.ignite = null;
    this.explodeFx = null;
    this.puffFx = null;
    this.bubbles = [];
    this.vignette = 0;
    this.vignetteTarget = 0;
    this.aiMoods = new Map(); // seat -> { mood, until }
    this.kicks = new Map(); // card index -> { start }
    this.lastUpdate = now();
    this.touchPulse = { x: 0, y: 0, start: 0 };
  }

  // ---------- 缓动数值 ----------

  tween(key, from, to, dur, ease = Ease.outCubic) {
    this.tweens.set(key, { from, to, dur, ease, start: now() });
  }

  val(key, fallback = 0) {
    const t = this.tweens.get(key);
    if (!t) return fallback;
    const p = Math.min(1, (now() - t.start) / Math.max(1, t.dur));
    return t.from + (t.to - t.from) * t.ease(p);
  }

  /** 关键帧进度 0..1 */
  progress(key) {
    const t = this.tweens.get(key);
    if (!t) return 1;
    return Math.min(1, Math.max(0, (now() - t.start) / Math.max(1, t.dur)));
  }

  animElapsed(key) {
    const t = this.tweens.get(key);
    if (!t) return Infinity;
    return now() - t.start;
  }

  del(key) {
    this.tweens.delete(key);
  }

  // ---------- 屏幕反馈 ----------

  shake(amp, dur) {
    this.shakes.push({ start: now(), dur, amp });
  }

  shakeOffset() {
    const t = now();
    let x = 0;
    let y = 0;
    // 丢弃过期震动，避免数组无限增长
    if (this.shakes.length > 0) this.shakes = this.shakes.filter((s) => t - s.start <= s.dur);
    for (const s of this.shakes) {
      const p = (t - s.start) / s.dur;
      if (p < 0 || p > 1) continue;
      const decay = Math.pow(1 - p, 1.8);
      const f = 34 + 22 * p;
      x += Math.sin(t * 0.09 + p * 18) * s.amp * decay * (0.6 + 0.4 * Math.sin(t * 0.21));
      y += Math.cos(t * 0.11 + p * 13) * s.amp * decay * (0.6 + 0.4 * Math.cos(t * 0.17));
      void f;
    }
    return { x, y };
  }

  flashScreen(dur = 150, color = "255,255,255") {
    this.flash = { start: now(), dur, color };
  }

  flashAlpha() {
    const f = this.flash;
    if (!f) return 0;
    const p = (now() - f.start) / f.dur;
    if (p >= 1) return 0;
    return 0.92 * (1 - Ease.outQuad(Math.max(0, p)));
  }

  flashColor() {
    return this.flash ? this.flash.color || "255,255,255" : "255,255,255";
  }

  setVignette(level) {
    this.vignetteTarget = level;
    // 变暗立即生效；恢复时由 prune() 平滑淡出
    if (level > this.vignette) this.vignette = level;
  }

  // ---------- 粒子 ----------

  emit(x, y, count, spec) {
    const t = now();
    for (let i = 0; i < count; i++) {
      const angle = spec.angle ? spec.angle + rand(-spec.spread, spec.spread) : rand(0, Math.PI * 2);
      const speed = rand(spec.speed[0], spec.speed[1]);
      this.particles.push({
        x: x + rand(-(spec.jitter || 0), spec.jitter || 0),
        y: y + rand(-(spec.jitter || 0), spec.jitter || 0),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        g: spec.gravity || 0,
        drag: spec.drag || 0.98,
        size: rand(spec.size[0], spec.size[1]),
        color: Array.isArray(spec.color) ? spec.color[Math.floor(Math.random() * spec.color.length)] : spec.color,
        life: rand(spec.life[0], spec.life[1]),
        born: t,
        glow: !!spec.glow,
        kind: spec.kind || "dot",
      });
    }
  }

  sparks(x, y, count = 8) {
    this.emit(x, y, count, {
      speed: [80, 290],
      spread: 0.9,
      angle: -Math.PI / 2,
      gravity: 520,
      size: [1.5, 4],
      color: ["#ffe27a", "#ffb347", "#fff2b0", "#ff7a3c"],
      life: [0.25, 0.6],
      glow: true,
      kind: "spark",
    });
  }

  smoke(x, y, count = 14) {
    this.emit(x, y, count, {
      speed: [25, 95],
      angle: -Math.PI / 2,
      spread: 0.7,
      gravity: -60,
      drag: 0.94,
      jitter: 10,
      size: [10, 26],
      color: ["rgba(240,236,228,0.75)", "rgba(210,204,196,0.65)", "rgba(255,244,220,0.55)"],
      life: [0.6, 1.2],
      kind: "smoke",
    });
  }

  goldBurst(x, y, count = 26) {
    this.emit(x, y, count, {
      speed: [90, 380],
      gravity: 640,
      size: [3, 7],
      color: ["#ffd34d", "#ffe78a", "#c9962a", "#ffb347"],
      life: [0.7, 1.4],
      kind: "confetti",
    });
  }

  floatText(x, y, str, color = "#ffd34d", size = 26) {
    this.floaters.push({ x, y, text: String(str), color, size, born: now(), dur: 1100 });
  }

  /** 人物台词气泡：同一座位新句替换旧句，避免叠成一堆。 */
  bubble(seat, text, dur = 1800) {
    if (!text) return;
    this.bubbles = this.bubbles.filter((b) => b.seat !== seat);
    this.bubbles.push({ seat, text: String(text), born: now(), dur });
    if (this.bubbles.length > 6) this.bubbles.splice(0, this.bubbles.length - 6);
  }

  bubbleText(seat) {
    const b = this.bubbles.find((x) => x.seat === seat);
    return b ? b.text : "";
  }

  /** 清理过期粒子/浮字，并推进暗角淡出 */
  prune(t) {
    if (this.vignetteTarget < this.vignette) {
      this.vignette = Math.max(this.vignetteTarget, this.vignette - 0.045);
    } else if (this.vignetteTarget > this.vignette) {
      this.vignette = Math.min(this.vignetteTarget, this.vignette + 0.12);
    }
    if (this.particles.length > 0) {
      this.particles = this.particles.filter((p) => {
        const age = (t - p.born) / 1000;
        if (age >= p.life) return false;
        p.x += p.vx * 0.016;
        p.y += p.vy * 0.016;
        p.vy += p.g * 0.016;
        p.vx *= p.drag;
        p.vy *= p.drag;
        return true;
      });
    }
    if (this.floaters.length > 0) {
      this.floaters = this.floaters.filter((f) => t - f.born < f.dur);
    }
    if (this.fly.length > 0) {
      this.fly = this.fly.filter((c) => t - c.born < c.dur + 60);
    }
    if (this.bubbles.length > 0) {
      this.bubbles = this.bubbles.filter((b) => t - b.born < b.dur);
    }
  }

  // ---------- 飞牌 ----------

  /** cards: CardId[] 或为 null 表示背面；from: {x,y,w,h}；to: {x,y} 目标中心 */
  flyCards(cards, from, to, opts = {}) {
    const t = now();
    const n = cards.length;
    for (let i = 0; i < n; i++) {
      this.fly.push({
        card: cards[i],
        back: !!opts.back,
        from: { x: from.x + i * (from.w * 0.35), y: from.y },
        to: { x: to.x + (i - (n - 1) / 2) * 34, y: to.y },
        w: from.w,
        h: from.h,
        rot: rand(-12, 12),
        startRot: rand(-4, 4),
        born: t + i * 45,
        dur: 360,
      });
    }
  }

  // ---------- 开牌悬念 ----------

  startReveal(cards, ok, onStamp = null) {
    this.reveal = { cards: cards.slice(0, 3), ok: !!ok, start: now(), onStamp, stampFired: false };
    this.setVignette(0.82);
    this.shake(6, CHAL_SHAKE_MS);
  }

  /** 在 tick 中调用：到达盖印章时刻后返回 true 一次，用于触发盖章音效/震动。 */
  consumeStamp() {
    const r = this.reveal;
    if (!r || r.stampFired) return false;
    if (now() - r.start >= CHAL_SHAKE_MS + CHAL_FLIP_MS) {
      r.stampFired = true;
      if (r.onStamp) r.onStamp(r.ok);
      return true;
    }
    return false;
  }

  revealActive(nowMs = now()) {
    if (!this.reveal) return false;
    if (nowMs - this.reveal.start >= CHAL_TOTAL_MS) {
      this.reveal = null;
      this.setVignette(0);
      return false;
    }
    return true;
  }

  // ---------- 爆炸 / 哑炮 ----------

  /** 点燃引线悬念：选中的引线燃烧一小段，期间客户端暂存服务端结果。 */
  startIgnite(seat, index, dur = IGNITE_MS, elapsed = 0) {
    const safeDur = Number.isFinite(dur) && dur > 0 ? dur : IGNITE_MS;
    const safeElapsed = Number.isFinite(elapsed) ? Math.max(0, Math.min(safeDur, elapsed)) : 0;
    this.ignite = { seat, index, start: now() - safeElapsed, dur: safeDur };
    this.setVignette(0.5);
    this.shake(3, 160);
  }

  endIgnite() {
    this.ignite = null;
    this.setVignette(0);
  }

  igniteProgress(t = now()) {
    const ig = this.ignite;
    if (!ig) return 0;
    return Math.max(0, Math.min(1, (t - ig.start) / ig.dur));
  }

  explosion(seat, anchor = null, dur = EXPLODE_MS) {
    const safeDur = Number.isFinite(dur) && dur > 0 ? dur : EXPLODE_MS;
    this.explodeFx = { seat, anchor, start: now(), dur: safeDur };
    // 暖白闪屏 + 重震 + 震飞；火花/碎纸由调用方随后补粒子
    this.flashScreen(180, "255,242,196");
    this.shake(24, 760);
    this.setVignette(0.95);
  }

  debris(x, y, count = 26) {
    this.emit(x, y, count, {
      speed: [140, 540],
      angle: -Math.PI / 2,
      spread: 1.15,
      gravity: 760,
      drag: 0.965,
      jitter: 6,
      size: [2.5, 6.5],
      color: ["#ff7a3c", "#ffd34d", "#c9302a", "#fff2b0"],
      life: [0.5, 1.15],
      kind: "confetti",
    });
  }

  puff(seat, anchor = null, dur = PUFF_MS) {
    const safeDur = Number.isFinite(dur) && dur > 0 ? dur : PUFF_MS;
    this.puffFx = { seat, anchor, start: now(), dur: safeDur };
    this.shake(4, 260);
  }

  // ---------- AI 微表情 ----------

  mood(seat, mood, ms = 2600) {
    this.aiMoods.set(seat, { mood, until: now() + ms });
  }

  getMood(seat, fallback = "smug") {
    const m = this.aiMoods.get(seat);
    if (!m || m.until < now()) return fallback;
    return m.mood;
  }

  kickCard(i) {
    this.kicks.set(i, { start: now() });
  }

  cardScale(i) {
    const k = this.kicks.get(i);
    if (!k) return 1;
    const p = Math.min(1, (now() - k.start) / 260);
    if (p >= 1) {
      this.kicks.delete(i);
      return 1;
    }
    return 0.92 + 0.18 * Ease.backOut(p);
  }
}
