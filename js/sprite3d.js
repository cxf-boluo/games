// 3D 生肖预渲染透明序列帧播放器（Canvas 2D / 微信小游戏零依赖）。
// 资产清单见 assets/characters/manifest.json；缺图、未加载或运行在 Node smoke 时安全回退到矢量头像。
// 设计目标：
//  - 只加载“当前可见角色”的当前状态 + 下一帧，避免首屏把所有帧塞进内存；
//  - 按 wx.createImage 异步解码，加载完成后立即替换；失败自动退回矢量；
//  - 支持六表演态、昭牌动作（signature）以及受罚 intro→loop，循环态无缝，破功为单次序列。

const ASSET_ROOT = "assets/characters";
const CHARACTER_IDS = ["laodun", "huniu", "houqi"];
const STATE_ORDER = ["idle", "smug", "nervous", "breakdown", "punished", "celebrate"];
// 透明帧画布 384×480。强表演帧（破功/招牌动作）会把手、道具、尾巴和汗花推到
// x=33..384、y=0..480 的真实边缘；舞台全身图必须保留整张源图，不能再缩进裁切，
// 否则情绪最强的几帧反而会切手/切脚。
// 圆头像取“上半身特写”裁切（归一化源坐标）：头与道具清晰，不把靴子缩成一点。
const PORTRAIT_CROP = { x: 0.18, y: 0.16, w: 0.64, h: 0.56 };
const FULL_CROP = { x: 0, y: 0, w: 1, h: 1 };

// 动画清单的轻量镜像（与 manifest.json 保持同步；缺失时仍可用默认值工作）。
export const SPRITE_STATES = {
  idle: { frames: 4, fps: 8, loop: true },
  smug: { frames: 4, fps: 8, loop: true },
  nervous: { frames: 4, fps: 8, loop: true },
  breakdown: { frames: 10, fps: 12, loop: false },
  punished: { frames: 4, fps: 8, loop: true, introFrames: 4 },
  celebrate: { frames: 4, fps: 8, loop: true },
};

// 三位角色的招牌动作不是同一个动作：老墩敲锣自吓、虎妞叉腰拍桌、猴七翻跟头递酒。
// 这里保留 manifest 的 12 帧 / 12fps 非循环规格，供舞台/动作栏按角色直接采样。
const SIGNATURE_SPECS = {
  laodun: { id: "gong_strike", label: "敲锣自吓", frames: 12, fps: 12, loop: false },
  huniu: { id: "hip_table_slam", label: "叉腰拍桌", frames: 12, fps: 12, loop: false },
  houqi: { id: "cartwheel_serve", label: "翻跟头递酒", frames: 12, fps: 12, loop: false },
};
SPRITE_STATES.signature = { frames: 12, fps: 12, loop: false };

// 同一角色的演出不能互相覆盖：被抓包的“破功”高于拍桌/举杯，动作栏不能从
// 强表演中间横插进来；而开牌后明确到来的认栽/甩锅/装傻属于下一拍，可强制接棒。
const PERFORMANCE_PRIORITY = {
  idle: 0,
  nervous: 2,
  smug: 2,
  celebrate: 2,
  signature: 3,
  punished: 4,
  breakdown: 5,
};

/** 旧版 fx mood/动作 id → 六表演态。 */
export function stateForMood(mood) {
  switch (String(mood || "")) {
    case "laugh":
    case "celebrate":
      return "celebrate";
    case "shock":
    case "breakdown":
      return "breakdown";
    case "nervous":
    case "cough":
      return "nervous";
    case "smug":
    case "eyeroll":
      return "smug";
    case "punished":
    case "punish":
      return "punished";
    case "idle":
      return "idle";
    default:
      // 未知情绪先回日常，避免误播破功/受罚这种强表演态。
      return "idle";
  }
}

export function isCharacterId(id) {
  return CHARACTER_IDS.includes(String(id || ""));
}

export function framePath(characterId, state, index) {
  if (!isCharacterId(characterId)) return "";
  const st = SPRITE_STATES[state] ? state : "idle";
  const safeIndex = Math.max(0, Math.floor(Number(index) || 0));
  if (st === "punished") {
    // 受罚态实际资产为 intro_00..03（入戏）+ loop_00..03（循环），与 manifest 一致。
    const intro = SPRITE_STATES.punished.introFrames || 0;
    return safeIndex < intro
      ? `${ASSET_ROOT}/${characterId}/punished/intro_${String(safeIndex).padStart(2, "0")}.webp`
      : `${ASSET_ROOT}/${characterId}/punished/loop_${String(safeIndex - intro).padStart(2, "0")}.webp`;
  }
  return `${ASSET_ROOT}/${characterId}/${st}/frame_${String(safeIndex).padStart(2, "0")}.webp`;
}

export function signaturePath(characterId, index) {
  if (!isCharacterId(characterId)) return "";
  const sig = SIGNATURE_SPECS[characterId] ? SIGNATURE_SPECS[characterId].id : "gong_strike";
  return `${ASSET_ROOT}/${characterId}/signature/${sig}/frame_${String(Math.max(0, Math.floor(Number(index) || 0))).padStart(2, "0")}.webp`;
}

export function signatureSpec(characterId) {
  return SIGNATURE_SPECS[characterId] || null;
}

export function frameCountAt(characterId, state, elapsedMs) {
  if (!isCharacterId(characterId)) return 0;
  if (state === "signature") {
    const sig = SIGNATURE_SPECS[characterId] || SIGNATURE_SPECS.laodun;
    const step = Math.floor(Math.max(0, elapsedMs || 0) / (1000 / sig.fps));
    return Math.min(sig.frames - 1, Math.max(0, step));
  }
  const spec = SPRITE_STATES[state] || SPRITE_STATES.idle;
  if (state === "punished") {
    // 4 帧入戏后进入 4 帧循环；总帧数与其它循环态一致为 4。
    const intro = Math.max(0, spec.introFrames || 0);
    return intro + spec.frames;
  }
  if (spec.loop) return spec.frames;
  const step = Math.floor(Math.max(0, elapsedMs || 0) / (1000 / spec.fps));
  return Math.min(spec.frames - 1, Math.max(0, step));
}

/**
 * Sprite3D：管理所有角色的帧缓存、异步加载与状态机采样。
 * 可在 Node（无 wx.createImage）中创建：activeImage() 返回 null，由调用方自动回退矢量。
 */
export class Sprite3D {
  constructor(opts = {}) {
    this.root = opts.root || "";
    this.now = opts.now || (() => Date.now());
    // 单个生肖六态共 34 帧；默认缓存 40 帧，避免连续表演切换时刚用过的帧
    // 被 LRU 挤出后又在短时间反复解码，造成表情跳回或只播终帧。
    this.maxCache = opts.maxCache || 40;
    this.loading = new Map(); // key -> true
    this.images = new Map(); // key -> Image
    this.failed = new Set();
    this.states = new Map(); // key -> { seat, characterId, state, startedAt, durationMs }
    this.performances = new Map(); // characterId -> { state, startedAt, until, durationMs, seat }
    this.performanceQueues = new Map(); // characterId -> 等待当前拍结束的下一拍（最多 2 条）
    this.lastDrawKey = new Map(); // seat -> { characterId, state, frameIndex }
    this.stats = { requested: 0, loaded: 0, failed: 0, drawn: 0, fallback: 0 };
  }

  /** 供 Node/非微信环境注入图片工厂；默认走 wx.createImage。 */
  _createImage() {
    if (this.imageFactory) return this.imageFactory();
    try {
      if (typeof wx !== "undefined" && typeof wx.createImage === "function") return wx.createImage();
    } catch {
      /* ignore */
    }
    return null;
  }

  _url(path) {
    return `${this.root}${path}`;
  }

  _cacheTrim() {
    // 简单 LRU：Map 插入序即使用序。正在加载的 key 不删。
    while (this.images.size > this.maxCache) {
      const first = this.images.keys().next().value;
      if (!first || this.loading.has(first)) break;
      const img = this.images.get(first);
      try {
        if (img && typeof img.destroy === "function") img.destroy();
      } catch {
        /* ignore */
      }
      this.images.delete(first);
    }
  }

  _ensureImage(path) {
    if (!path) return null;
    const url = this._url(path);
    if (this.images.has(url)) {
      // 刷新 LRU 顺序
      const cached = this.images.get(url);
      this.images.delete(url);
      this.images.set(url, cached);
      return cached;
    }
    if (this.failed.has(url) || this.loading.has(url)) return null;
    const img = this._createImage();
    if (!img) return null;
    this.loading.set(url, true);
    this.stats.requested++;
    let settled = false;
    const ok = () => {
      if (settled) return;
      settled = true;
      this.loading.delete(url);
      this.images.set(url, img);
      this.stats.loaded++;
      this._cacheTrim();
    };
    const fail = () => {
      if (settled) return;
      settled = true;
      this.loading.delete(url);
      this.failed.add(url);
      this.stats.failed++;
    };
    try {
      if (typeof img.onload !== "undefined") img.onload = ok;
      if (typeof img.onerror !== "undefined") img.onerror = fail;
      img.src = url;
      // 某些基础库会同步暴露已解码尺寸（少见），立即放入缓存。
      if (img.width > 0 && img.height > 0 && !this.loading.has(url)) ok();
    } catch {
      fail();
    }
    return null;
  }

  _imageFor(path) {
    if (!path) return null;
    const url = this._url(path);
    if (this.images.has(url)) return this.images.get(url);
    this._ensureImage(path);
    return null;
  }

  /**
   * 设置某座位的表演态；同状态不重置时间，状态变化时重置并预加载该态第 0/1 帧。
   * @param {number} seat
   * @param {string} characterId laodun|huniu|houqi
   * @param {string} state idle|smug|nervous|breakdown|punished|celebrate
   */
  setState(seat, characterId, state) {
    if (!isCharacterId(characterId)) return null;
    const st = SPRITE_STATES[state] ? state : "idle";
    const cur = this.states.get(seat);
    const now = this.now();
    if (cur && cur.characterId === characterId && cur.state === st) return cur;
    const durationMs = st === "punished"
      ? ((SPRITE_STATES.punished.introFrames + SPRITE_STATES.punished.frames) / SPRITE_STATES.punished.fps) * 1000
      : st === "breakdown"
        ? (SPRITE_STATES.breakdown.frames / SPRITE_STATES.breakdown.fps) * 1000
        : (SPRITE_STATES[st].frames / SPRITE_STATES[st].fps) * 1000;
    const next = { seat, characterId, state: st, startedAt: now, durationMs };
    this.states.set(seat, next);
    // 仅预加载当前帧与下一帧；其余按需。
    this.prewarm(characterId, st, 2);
    return next;
  }

  clearState(seat) {
    this.states.delete(seat);
    this.lastDrawKey.delete(seat);
  }

  /**
   * 给指定角色开一次性强表演态（例如被抓包后的破功、受罚端碗）。
   * 同一角色重复触发重新计时；到期后自动回 idle。
   */
  trigger(characterId, state, durationMs = 0, label = "", delayMs = 0, seat = -1) {
    if (!isCharacterId(characterId)) return null;
    const st = SPRITE_STATES[state] ? state : "idle";
    const spec = st === "signature" ? SIGNATURE_SPECS[characterId] || SIGNATURE_SPECS.laodun : SPRITE_STATES[st];
    const fallbackDur =
      st === "punished"
        ? ((spec.introFrames || 0) + spec.frames) / spec.fps * 1000
        : (spec.frames / spec.fps) * 1000;
    const dur = Number.isFinite(durationMs) && durationMs > 0 ? durationMs : fallbackDur;
    const now = this.now();
    const delay = Number.isFinite(delayMs) && delayMs > 0 ? delayMs : 0;
    const opts = arguments[6] && typeof arguments[6] === "object" ? arguments[6] : {};
    const priority = Number.isFinite(opts.priority) ? opts.priority : (PERFORMANCE_PRIORITY[st] ?? 2);
    const p = {
      state: st,
      label: String(label || ""),
      startedAt: now + delay,
      until: now + delay + dur,
      durationMs: dur,
      seat: Number.isInteger(seat) ? seat : -1,
      priority,
      queuedAt: 0,
      seq: (this._perfSeq = (this._perfSeq || 0) + 1),
    };
    this._advancePerformanceQueue(characterId, now);
    const current = this.performances.get(characterId);
    const force = !!opts.force;
    if (!current) {
      this.performances.set(characterId, p);
      this.prewarm(characterId, st, 2);
      return p;
    }
    // 明确 force（开牌/爆炸这类现场事件）可立即接棒；低优先级动作可替换
    // 正在演的普通拍（拍桌/举杯/得意）。破功与认栽必须完整演完，
    // 后来的认栽/受罚先排队，等前一个强拍收住再接上。
    const canReplace = force || (priority > current.priority && current.priority <= 3);
    if (canReplace) {
      this.performances.set(characterId, p);
      this.performanceQueues.delete(characterId);
      this.prewarm(characterId, st, 2);
      return p;
    }
    // 当前只是“排了延迟、还没开演”的桥接拍（例如默认认栽之前的受罚）：
    // 更高优先级的下一拍（认栽/甩锅/装傻）必须排在它前面，同时保留桥接拍。
    if (now < current.startedAt && priority > current.priority) {
      const queue = this.performanceQueues.get(characterId) || [];
      // 破功本身也是强拍：即使尚未到翻牌后的入场点，也不能被认栽提前盖掉。
      // 把新的强拍排到破功之后，而不是反过来。
      if (current.priority >= 4) {
        p.queuedAt = now;
        queue.push(p);
        this._sortPerformanceQueue(queue);
        while (queue.length > 2) queue.shift();
        this.performanceQueues.set(characterId, queue);
        this.prewarm(characterId, st, 2);
        return p;
      }
      this.performances.set(characterId, p);
      this.performanceQueues.set(characterId, queue);
      this._sortPerformanceQueue(queue);
      while (queue.length > 2) queue.shift();
      this.performanceQueues.set(characterId, queue);
      this.prewarm(characterId, st, 2);
      return p;
    }
    // 低优先级动作不覆盖强表演；若当前拍结束后仍不过期才轮播。
    // 延迟的下一拍（如认栽完再受罚）也走队列，等到当前拍结束再启动。
    p.queuedAt = now;
    const queue = this.performanceQueues.get(characterId) || [];
    queue.push(p);
    this._sortPerformanceQueue(queue);
    while (queue.length > 2) queue.shift();
    this.performanceQueues.set(characterId, queue);
    this.prewarm(characterId, st, 2);
    return p;
  }

  _sortPerformanceQueue(queue) {
    queue.sort((a, b) => (b.priority || 0) - (a.priority || 0) || (a.seq || 0) - (b.seq || 0));
  }

  _advancePerformanceQueue(characterId, now = this.now()) {
    let current = this.performances.get(characterId);
    if (current && now < current.until) return current;
    if (current) {
      // 当前拍自然结束：队列里的下一拍必须从“当前拍结束”接着演，
      // 不能因为系统卡顿到 now 已超过其原定终点，就把观众想看的下拍吞掉。
      if (current.until > now) return current;
      this.performances.delete(characterId);
    }
    const queue = this.performanceQueues.get(characterId);
    if (!queue || queue.length === 0) {
      this.performanceQueues.delete(characterId);
      return null;
    }
    let next = null;
    while (queue.length > 0) {
      const candidate = queue.shift();
      // 排队太久的普通动作已经失去现场性，宁可跳过也不在下一幕补演旧反应。
      if (!candidate) continue;
      // 强拍（认栽/受罚/爆炸）即使系统卡顿也保留；普通动作排队超过
      // 0.65 秒就视为过期，避免强表演结束后再补演脱离现场的拍桌/举杯。
      if ((candidate.priority || 0) < 4 && candidate.queuedAt && now - candidate.queuedAt > 650) continue;
      next = candidate;
      break;
    }
    if (queue.length === 0) this.performanceQueues.delete(characterId);
    if (!next) return null;
    // 从前一拍结束/当前时刻开始，保留原定延迟拍；动作类排队则立即开始。
    const startAt = Math.max(now, next.startedAt);
    next.startedAt = startAt;
    next.until = startAt + next.durationMs;
    next.queuedAt = 0;
    this.performances.set(characterId, next);
    this.prewarm(characterId, next.state, 2);
    return next;
  }

  currentPerformance(characterId, now = this.now()) {
    const p = this._advancePerformanceQueue(characterId, now);
    if (!p) return null;
    // 延迟入戏（如翻牌落定后再破功）在排期前不返回，避免提前采样到序列终帧。
    if (now < p.startedAt) return null;
    if (p.state === "signature") {
      const spec = SIGNATURE_SPECS[characterId] || SIGNATURE_SPECS.laodun;
      return { ...p, label: p.label || spec.label };
    }
    return p;
  }

  /** 清空所有角色正在演与排队中的表演（换房/结算/重开时调用，防止旧戏跨局）。 */
  clearAll() {
    this.performances.clear();
    this.performanceQueues.clear();
    this.lastDrawKey.clear();
  }

  /** 取某角色的招牌动作演出时长（毫秒）；未知角色返回 0。 */
  signatureDuration(characterId) {
    const spec = SIGNATURE_SPECS[characterId];
    return spec ? (spec.frames / spec.fps) * 1000 : 0;
  }

  /** 当前可用的招牌动作描述；供调用方选择动作时使用。 */
  signature(characterId) {
    return SIGNATURE_SPECS[characterId] ? { ...SIGNATURE_SPECS[characterId] } : null;
  }

  /** 显式预加载某状态的前 n 帧（用于当前活跃/即将出场角色）。 */
  prewarm(characterId, state, n = 2) {
    const st = SPRITE_STATES[state] ? state : "idle";
    const spec = st === "signature" ? SIGNATURE_SPECS[characterId] || SIGNATURE_SPECS.laodun : SPRITE_STATES[st];
    const total = st === "punished" ? (spec.introFrames || 0) + spec.frames : spec.frames;
    const count = Math.min(total, Math.max(0, n));
    for (let i = 0; i < count; i++) {
      this._ensureImage(st === "signature" ? signaturePath(characterId, i) : framePath(characterId, st, i));
    }
  }

  /**
   * 当前帧采样。
   * @returns {{ready:boolean, image:any, path:string, state:string, frame:number, progress:number}}
   */
  sample(characterId, state, elapsedMs = 0, seat = -1) {
    const st = SPRITE_STATES[state] ? state : "idle";
    const spec = st === "signature" ? SIGNATURE_SPECS[characterId] || SIGNATURE_SPECS.laodun : SPRITE_STATES[st];
    let frame = 0;
    if (st === "signature") {
      frame = Math.min(spec.frames - 1, Math.floor((Math.max(0, elapsedMs) / 1000) * spec.fps));
    } else if (st === "punished") {
      // 入戏 4 帧 → 循环 4 帧；随动作持续时间推进。
      const intro = Math.max(0, spec.introFrames || 0);
      const total = intro + spec.frames;
      const fps = spec.fps || 8;
      const raw = Math.floor((Math.max(0, elapsedMs) / 1000) * fps);
      frame = raw < intro ? raw : intro + ((raw - intro) % spec.frames);
      frame = Math.max(0, Math.min(total - 1, frame));
    } else if (spec.loop) {
      frame = Math.floor((Math.max(0, elapsedMs) / 1000) * spec.fps) % spec.frames;
    } else {
      frame = Math.min(spec.frames - 1, Math.floor((Math.max(0, elapsedMs) / 1000) * spec.fps));
    }
    const path = st === "signature" ? signaturePath(characterId, frame) : framePath(characterId, st, frame);
    const total = st === "punished" ? (spec.introFrames || 0) + spec.frames : spec.frames;
    const nextFrame =
      st === "punished"
        ? frame + 1 < total
          ? frame + 1
          : total - 1
        : spec.loop
          ? (frame + 1) % spec.frames
          : Math.min(spec.frames - 1, frame + 1);
    const nextPath = st === "signature" ? signaturePath(characterId, nextFrame) : framePath(characterId, st, nextFrame);
    const image = this._imageFor(path);
    // 下一帧在后台预热（不阻塞当帧）。
    this._ensureImage(nextPath);
    if (seat >= 0) this.lastDrawKey.set(seat, { characterId, state: st, frameIndex: frame });
    return {
      ready: !!image,
      image,
      path,
      state: st,
      frame,
      progress:
        st === "punished"
          ? Math.min(1, frame / Math.max(1, total - 1))
          : spec.loop
            ? frame / spec.frames
            : Math.min(1, frame / Math.max(1, spec.frames - 1)),
    };
  }

  /** 当前是否有可绘制图；Node/无 wx 环境直接返回 null（由 UI 自动回退矢量）。 */
  draw(ctx, characterId, state, x, y, r, elapsedMs = 0, opts = {}) {
    const s = this.sample(characterId, state, elapsedMs, opts.seat ?? -1);
    if (!s.ready || !s.image) {
      this.stats.fallback++;
      return null;
    }
    const box = opts.box || this.boxFor(r);
    const img = s.image;
    try {
      ctx.save();
      ctx.translate(x + (opts.offsetX || 0), y + (opts.offsetY || 0));
      const iw = img.width || 384;
      const ih = img.height || 480;
      if (opts.crop === "full") {
        // 全身版：保留整张透明帧，按盒内等比 contain；强表演帧允许贴到源图边缘。
        const c = FULL_CROP;
        const sx = c.x * iw;
        const sy = c.y * ih;
        const sw = c.w * iw;
        const sh = c.h * ih;
        const scale = Math.min(box.w / sw, box.h / sh);
        const dw = sw * scale;
        const dh = sh * scale;
        ctx.drawImage(img, sx, sy, sw, sh, -dw / 2, -dh / 2, dw, dh);
      } else if (opts.cover === "contain") {
        const scale = Math.min(box.w / iw, box.h / ih);
        const dw = iw * scale;
        const dh = ih * scale;
        ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
      } else if (opts.crop === "none") {
        ctx.drawImage(img, -box.w / 2, -box.h / 2, box.w, box.h);
      } else {
        // 默认头像特写：从源帧裁出头部+上半身，铺满调用方的头像框（圆形 clip 由 UI 负责）。
        const c =
          opts.crop && typeof opts.crop === "object" && opts.crop.w > 0 && opts.crop.h > 0
            ? opts.crop
            : PORTRAIT_CROP;
        const sx = c.x * iw;
        const sy = c.y * ih;
        const sw = c.w * iw;
        const sh = c.h * ih;
        const scale = Math.max(box.w / sw, box.h / sh);
        const dw = sw * scale;
        const dh = sh * scale;
        ctx.drawImage(img, sx, sy, sw, sh, -dw / 2, -dh / 2, dw, dh);
      }
      ctx.restore();
      this.stats.drawn++;
      return s;
    } catch {
      this.stats.fallback++;
      return null;
    }
  }

  /** 由圆形头像半径推导方形绘制盒；默认装下整张 4:5 透明帧。 */
  boxFor(r) {
    return { w: r * 2, h: r * 2 };
  }

  reset() {
    this.states.clear();
    this.clearAll();
    this.lastDrawKey.clear();
    this.failed.clear();
    this.loading.clear();
    for (const img of this.images.values()) {
      try {
        if (img && typeof img.destroy === "function") img.destroy();
      } catch {
        /* ignore */
      }
    }
    this.images.clear();
    this.stats = { requested: 0, loaded: 0, failed: 0, drawn: 0, fallback: 0 };
  }

  debugState() {
    return {
      states: [...this.states.values()],
      lastDraw: Object.fromEntries(this.lastDrawKey.entries()),
      stats: { ...this.stats },
      cached: this.images.size,
      loading: this.loading.size,
    };
  }
}

/** 默认单例：所有 UI 共用帧缓存，避免重复请求与重复解码。 */
export const sprite3d = new Sprite3D();

export default sprite3d;
