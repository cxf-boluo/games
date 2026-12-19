// 社交演出数据与命令（纯逻辑，无 wx/Canvas 依赖）。
// “玩家也在演”：动作/表情、快捷短语、被拆穿后的认栽/甩锅/装傻，全部只影响演出，不影响牌局结果。
//
// 与服务端约定的最小协议：
//   客户端 → 服务端： { t: "act",   d: { a: <actionId> } }    // 全桌广播，2s 冷却
//   客户端 → 服务端： { t: "react", d: { r: <reactionId> } }  // 仅受罚者，一次有效
//   服务端 → 客户端： { k: "act",   s: seat, a: actionId }
//                    { k: "react", s: seat, r: reactionId }
// 本模块只负责数据、冷却与命令构建；发送与广播接收由 app.js/网络层接入。

export const ACTION_COOLDOWN_MS = 2000;
export const REACT_TIMEOUT_MS = 1200;

/** 动作/表情盘——座位上方 0.8–1.2s 动作气泡，全桌可见。 */
export const ACTIONS = [
  {
    id: "slap",
    label: "拍桌",
    short: "拍桌",
    bubble: "啪！",
    bubbleBySeat: true,
    mood: "angry",
    dur: 900,
    anim: "slap",
  },
  {
    id: "shrug",
    label: "摊手",
    short: "摊手",
    bubble: "怪我咯？",
    mood: "smug",
    dur: 900,
    anim: "shrug",
  },
  {
    id: "fist",
    label: "抱拳",
    short: "抱拳",
    bubble: "承让承让",
    mood: "laugh",
    dur: 900,
    anim: "fist",
  },
  {
    id: "eyeroll",
    label: "翻白眼",
    // 动作条在 375×667 上单键仅约 45px，三字会被压成「翻…」；
    // 用同义的两字动作名保住动作栏的可读性与点击目标，不改服务端 act id。
    short: "瞪眼",
    bubble: "啧……",
    mood: "eyeroll",
    dur: 850,
    anim: "eyeroll",
  },
  {
    id: "seeds",
    label: "磕瓜子",
    short: "瓜子",
    bubble: "咔嚓咔嚓",
    mood: "smug",
    dur: 1000,
    anim: "seeds",
  },
  {
    id: "toast",
    label: "举杯",
    short: "举杯",
    bubble: "走一个！",
    mood: "laugh",
    dur: 950,
    anim: "toast",
  },
  {
    id: "cough",
    label: "假装咳嗽",
    short: "咳嗽",
    bubble: "咳、咳咳……",
    mood: "nervous",
    dur: 800,
    anim: "cough",
  },
];

export const ACTION_MAP = Object.fromEntries(ACTIONS.map((x) => [x.id, x]));

/** 快捷短语——离线随机短语，不发自由文本（审核风险低），只做气泡。 */
export const QUICK_PHRASES = [
  { id: "just_this", text: "就这？" },
  { id: "again", text: "再来！" },
  { id: "you_go", text: "你行你上" },
  { id: "reversed", text: "牌拿反了！" },
  { id: "trust_me", text: "信我，真是真的" },
  { id: "oh_man", text: "完了完了" },
];

export const PHRASE_MAP = Object.fromEntries(QUICK_PHRASES.map((x) => [x.id, x]));

/** 被拆穿后的三选一收尾（1.2s 不选默认认栽）。 */
export const REACTIONS = [
  {
    id: "admit",
    label: "认栽",
    short: "认栽",
    bubble: "行……是我吹的。",
    bubbleBy: { laodun: "行行行，我这是引蛇出洞。", huniu: "啧，老娘认。", houqi: "我、我试试你们眼力嘛。" },
    mood: "shock",
    anim: "admit",
    default: true,
  },
  {
    id: "blame",
    label: "甩锅",
    short: "甩锅",
    bubble: "是他教我的！",
    bubbleBy: { laodun: "都是虎妞，是她让俺这么说的！", huniu: "还不是猴七做的局！", houqi: "是虎妞姐逼我这么说的！" },
    mood: "nervous",
    anim: "blame",
  },
  {
    id: "fool",
    label: "装傻",
    short: "装傻",
    bubble: "啊？我出的是什么来着？",
    bubbleBy: { laodun: "啊？俺聋，没听清……", huniu: "啊？牌？我刚才在擦杯子。", houqi: "啊？不是我！我刚才钻桌子底下呢。" },
    mood: "smug",
    anim: "fool",
  },
];

export const REACTION_MAP = Object.fromEntries(REACTIONS.map((x) => [x.id, x]));
export const DEFAULT_REACTION = "admit";

/** 表情动作对“被嘲”的台词（AI 下一轮有概率回嘴时使用）。 */
export const CLAPBACKS = [
  "少来，你先把牌拿正了再说。",
  "笑什么笑，等会儿就揭你的。",
  "我可没招你，是手自己动的。",
  "嫌弃我？刚才是谁吃得最欢。",
  "别急，下一盏灯就是你的。",
];

export function actionById(id) {
  return ACTION_MAP[id] || null;
}

export function reactionById(id) {
  return REACTION_MAP[id] || REACTION_MAP[DEFAULT_REACTION];
}

export function phraseById(id) {
  return PHRASE_MAP[id] || null;
}

/** 取某事件的动作气泡：优先按座位/人物覆盖，兼容 ai 自定义台词。 */
export function actBubble(actionId, customBubble) {
  if (typeof customBubble === "string" && customBubble.trim()) return customBubble;
  const a = actionById(actionId);
  return a ? a.bubble : "";
}

/** 取某事件的收尾气泡：受罚者为人时用通用句；为生肖人物时按人物覆盖。 */
export function reactBubble(reactionId, personaId) {
  const r = reactionById(reactionId);
  if (!r) return "";
  return (personaId && r.bubbleBy && r.bubbleBy[personaId]) || r.bubble;
}

/**
 * Social：本地冷却与命令构建。
 * 只保存“本客户端发起的动作/收尾状态”，不放全局规则。
 */
export class Social {
  constructor(opts = {}) {
    this.now = opts.now || (() => Date.now());
    this.cooldownMs = opts.cooldownMs ?? ACTION_COOLDOWN_MS;
    this.reactTimeoutMs = opts.reactTimeoutMs ?? REACT_TIMEOUT_MS;
    this.lastActAt = -Infinity;
    this.reactedRoundKey = ""; // 本小局/本惩罚阶段是否已提交过收尾
    this.pendingReactUntil = 0;
    this.lastLocalAct = null;
  }

  /** 动作冷却是否允许。返回 { ok, remainingMs }。 */
  canAct(now = this.now()) {
    const left = this.cooldownMs - (now - this.lastActAt);
    if (left > 0) return { ok: false, remainingMs: left };
    return { ok: true, remainingMs: 0 };
  }

  /**
   * 尝试发起动作；冷却中返回 { ok:false, remainingMs }。
   * 成功返回 { ok:true, msg:{t:"act",d:{a}}, action } 并开始冷却。
   */
  tryAct(actionId, now = this.now()) {
    const action = actionById(actionId);
    if (!action) return { ok: false, remainingMs: 0, reason: "unknown" };
    const chk = this.canAct(now);
    if (!chk.ok) return { ok: false, remainingMs: chk.remainingMs, reason: "cooldown" };
    this.lastActAt = now;
    this.lastLocalAct = { id: action.id, at: now };
    return { ok: true, remainingMs: 0, action, msg: { t: "act", d: { a: action.id } } };
  }

  /** 冷却期间临时想改冷却（测试或重连恢复用）。 */
  resetCooldown() {
    this.lastActAt = -Infinity;
  }

  /** 进入新的惩罚/小局：重置“已认栽”状态并开启收尾窗口。 */
  beginReactWindow(roundKey = "", now = this.now(), durationMs = this.reactTimeoutMs) {
    this.reactedRoundKey = "";
    const dur = Number.isFinite(durationMs) && durationMs > 0 ? durationMs : this.reactTimeoutMs;
    this.pendingReactUntil = now + dur;
    this._roundKey = roundKey;
  }

  /** 当前窗口是否还允许提交收尾。 */
  canReact(now = this.now()) {
    if (this.reactedRoundKey) return false;
    if (!this.pendingReactUntil) return false;
    return now < this.pendingReactUntil;
  }

  /** 超时未选：返回默认“认栽”命令（仅一次）。 */
  expireReact(now = this.now()) {
    if (this.reactedRoundKey) return null;
    if (!this.pendingReactUntil || now < this.pendingReactUntil) return null;
    return this._commitReact(DEFAULT_REACTION, now);
  }

  /**
   * 提交收尾三选一。未开窗（不在惩罚阶段/已提交/超时）返回 { ok:false, reason }。
   */
  tryReact(reactionId, now = this.now()) {
    const r = reactionById(reactionId);
    if (!r) return { ok: false, reason: "unknown" };
    if (this.reactedRoundKey) return { ok: false, reason: "already" };
    if (!this.pendingReactUntil || now >= this.pendingReactUntil) {
      return { ok: false, reason: "expired" };
    }
    return this._commitReact(r.id, now);
  }

  _commitReact(reactionId, now) {
    const r = reactionById(reactionId);
    const key = this._roundKey || "round";
    this.reactedRoundKey = key;
    this.pendingReactUntil = 0;
    return { ok: true, reaction: r, msg: { t: "react", d: { r: r.id } } };
  }

  /** 关掉窗口（换局/离开房间/重连）。 */
  endRound() {
    this.pendingReactUntil = 0;
    this.reactedRoundKey = "";
    this._roundKey = "";
  }

  /** 收到服务端广播的 act/react，提供统一的本地演出描述。 */
  describeEvent(ev) {
    if (!ev || typeof ev !== "object") return null;
    if (ev.k === "act") {
      const a = actionById(ev.a);
      if (!a) return null;
      return { kind: "act", seat: ev.s, action: a, bubble: a.bubble, dur: a.dur, mood: a.mood };
    }
    if (ev.k === "react") {
      const r = reactionById(ev.r);
      if (!r) return null;
      return { kind: "react", seat: ev.s, reaction: r, bubble: reactBubble(r.id, ev.pid), dur: 1200, mood: r.mood, personaId: ev.pid };
    }
    return null;
  }
}

export default Social;
