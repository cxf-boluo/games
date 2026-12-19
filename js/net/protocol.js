// 通信协议与领域常量（与 server/src/protocol.ts 保持同步的客户端副本，纯 JS）。
export const CARD_DUMPLING = 1;
export const CARD_TANGYUAN = 2;
export const CARD_NIAN_GAO = 3;
export const CARD_HONGBAO = 4;

export const CARD_NAMES = {
  1: "福",
  2: "禄",
  3: "寿",
  4: "喜",
};

// 生肖人物档案：id 与服务端 PERSONAS 对齐；look 是 art.js 里的造型序号；
// lines 是该角色对不同事件的口头禅（客户端气泡用，服务端不需要）。
export const PERSONAS = [
  {
    id: "laodun",
    n: "老墩",
    tag: "守夜更夫·耳背慢半拍",
    look: 1,
    lines: {
      turn: ["先别急，老墩听见了——这回真听见了。"],
      play: ["老墩出的牌，保真，比铜锣还响！"],
      chalOk: ["抓着了！耳朵背，眼神可没背。"],
      chalFail: ["啊？俺以为你喊开饭呢。"],
      caught: ["哎？我、我这是引蛇出洞！"],
      fuse: ["老墩手稳，就是怕这灯响得比锣早。"],
      safe: ["呼——哑了，老墩再守下一盏。"],
      boom: ["俺这一世英名——怎么没听见响？"],
      win: ["天干物燥，这一盏灯跟老墩守住了！"],
    },
  },
  {
    id: "huniu",
    n: "虎妞",
    tag: "酒馆老板娘·拍桌护短",
    look: 2,
    lines: {
      turn: ["都坐稳，轮到老板娘坐庄。"],
      play: ["老娘这牌响当当，谁敢不信？"],
      chalOk: ["抓着了！还敢在老板娘店里吹？"],
      chalFail: ["行，算你手气硬，老娘看走眼。"],
      caught: ["看什么看？老娘这是给你们上强度！"],
      fuse: ["六盏灯老娘都擦过，怕它不成？"],
      safe: ["哼，命硬灯也灭，再守下一盏。"],
      boom: ["这火怎么不按规矩来！"],
      win: ["今年这桌，还得老板娘守到最后！"],
    },
  },
  {
    id: "houqi",
    n: "猴七",
    tag: "跑堂杂耍·爱起哄",
    look: 3,
    lines: {
      turn: ["到猴七啦，接稳别摔咯！"],
      play: ["这牌保真，假一赔十碗热汤！"],
      chalOk: ["翻！我就知道有猫腻！"],
      chalFail: ["哎呀，眼力看桌底去了。"],
      caught: ["我、我在测试你们眼力呢！"],
      fuse: ["就点一下，大概、也许，不响吧？"],
      safe: ["呼——哑灯，猴七的手稳着呢！"],
      boom: ["猴屁股着了——快帮我拍拍！"],
      win: ["瞧见没，跑堂的也能守出头彩！"],
    },
  },
];

const PERSONA_MAP = Object.fromEntries(PERSONAS.map((p) => [p.id, p]));

export function persona(id) {
  return id ? PERSONA_MAP[id] || null : null;
}

/** 头像造型序号：AI 生肖按人物固定（换座不换脸），真人与老逻辑兼容。 */
export function avatarLook(p) {
  if (p && p.b) {
    const ps = persona(p.pid);
    if (ps) return ps.look;
  }
  return p ? (p.s + 1) % 4 : 0;
}

/** 取人物某事件台词：preferFirst=true 时固定第一条（与已录制的专属语音对齐）。 */
export function personaLine(pid, key, preferFirst = false) {
  const ps = persona(pid);
  if (!ps) return null;
  const arr = ps.lines[key];
  if (!arr || arr.length === 0) return null;
  if (preferFirst) return arr[0];
  return arr[Math.floor(Math.random() * arr.length)];
}

export function clampSize(s) {
  return Math.min(4, Math.max(2, Math.floor(s)));
}
