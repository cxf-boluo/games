// 春节守夜剧情层：三角色原创人设、人物关系梗与对局气泡口吻。
// 纯数据 + 纯函数，无 wx / Canvas 依赖；UI 与事件层只读取这里的短文案。

export const STORY_BRAND = "年关酒馆·十二生肖局";
export const STORY_OPENING_MS = 3000;

/** 开局卷轴：三人各守一盏灯，也各有一句说不出口的话。 */
export const VIGIL_STORY = {
  id: "nianyeguan_vigil",
  kicker: "除夕 · 年关酒馆",
  title: "年兽守夜",
  subtitle: "五更一敲，年兽循灯而来",
  prose:
    "岁末五更，年兽循灯声而来。灯灭一盏，它便近门一步。三个不肯散场的人，把假话和心事一起藏进牌局。",
  rule: "谁被拆穿谁点守岁灯：灯哑，守住一更；灯炸，笑声带着人退场。活到最后，才算守到鸡鸣。",
  beats: [
    { who: "老墩", line: "最后一更，不能再漏。" },
    { who: "虎妞", line: "今晚谁也别饿着走。" },
    { who: "猴七", line: "等天亮，还有人问我一句。" },
  ],
  finale: "别让这一桌灯，死在年兽跺脚之前。",
  hook: "三人守三灯，谁先露馅谁点灯",
  outro: "先别把心事说破——先看谁在藏牌。",
};

/** 三位生肖“今夜人物”完整剧情档案（全部原创，短句可直接上屏）。 */
export const CHARACTER_STORIES = [
  {
    id: "laodun",
    name: "老墩",
    zodiac: "丑牛",
    role: "守夜更夫",
    look: 1,
    accent: "墨青",
    motto: "嘴上听懂了，心里还在慢半拍。",
    oneLine: "耳背的更夫，偏要装成最稳的守夜人。",
    outward: "憨厚、话少、总说“俺听着了”。",
    secret: "总怕漏掉最后一更，也怕天亮后没人再等他敲锣。",
    fear: "最怕听见别人道别，却听不清是谁先走的。",
    wish: "守完这一夜，还能有人回来喝口热汤。",
    relation: "虎妞总嫌他锣敲太早，却总悄悄给他留热汤。",
    bond: "被虎妞管着，被猴七惦记着花生。",
    gesture: "习惯先清嗓子、再敲锣，破功时僵半拍。",
    luckItem: "旧铜锣",
    lampName: "长更灯",
    lines: {
      caught: ["哎？我、我这是引蛇出洞！", "锣没响，你咋听见俺吹了？"],
      admit: ["行行行，老墩认栽，下一更再守回来。"],
      blame: ["都是虎妞，她让俺说响亮点儿的。"],
      fool: ["啊？牌桌刚才说啥，俺没听清。"],
      win: ["天干物燥，这一盏灯跟老墩守住了！"],
      turn: ["先别急，老墩听见了——这回真听见了。"],
      play: ["老墩出的牌，保真，比铜锣还响！"],
      chalOk: ["抓着了！耳朵背，眼神可没背。"],
      chalFail: ["啊？俺以为你喊开饭呢。"],
      fuse: ["老墩手稳，就是怕这灯响得比锣早。"],
      safe: ["呼——哑了，老墩再守下一盏。"],
      boom: ["俺这一世英名——怎么没听见响？"],
      close_admit: ["别催，俺把嘴认了，手还替你们护着灯。"],
      close_blame: ["虎妞别瞪眼，下回俺先听清再张嘴。"],
      close_fool: ["没听见没听见——俺只管敲锣，别把俺往灯边塞！"],
    },
  },
  {
    id: "huniu",
    name: "虎妞",
    zodiac: "寅虎",
    role: "酒馆老板娘",
    look: 2,
    accent: "朱红",
    motto: "嗓门最大，留灯最晚。",
    oneLine: "拍桌最响的老板娘，其实最怕散场。",
    outward: "泼辣、护短、句句都像在立规矩。",
    secret: "舍不得热热闹闹的年夜，偷偷给回不了家的人留一盏灯。",
    fear: "最怕客人散了、灯灭了，没人记得回来吃口饭。",
    wish: "每一桌赢家输家，都能带着热汤踏实回家。",
    relation: "骂老墩最凶，热汤留最多，还总抓猴七偷吃。",
    bond: "把老墩当自家人管，把猴七当自家孩子收拾。",
    gesture: "先叉腰拍桌，被拆穿就忙找杯子擦。",
    luckItem: "虎纹围裙",
    lampName: "团圆灯",
    lines: {
      caught: ["看什么看？老娘这是给你们上强度！", "行，胆儿肥了，敢掀老板娘的牌？"],
      admit: ["认就认，老娘输牌不输气派！"],
      blame: ["还不是猴七端茶时偷换的！"],
      fool: ["牌？我忙着擦杯子呢，谁看见了？"],
      win: ["今年这桌，还得老板娘守到最后！"],
      turn: ["都坐稳，轮到老板娘坐庄。"],
      play: ["老娘这牌响当当，谁敢不信？"],
      chalOk: ["抓着了！还敢在老板娘店里吹？"],
      chalFail: ["行，算你手气硬，老娘看走眼。"],
      fuse: ["六盏灯老娘都擦过，怕它不成？"],
      safe: ["哼，命硬灯也灭，再守下一盏。"],
      boom: ["这火怎么不按规矩来！"],
      close_admit: ["老娘认，认完还得给你们添热汤。"],
      close_blame: ["猴七别躲，下回端茶先问姐一声。"],
      close_fool: ["看什么看？抹布都比你们嘴诚实。"],
    },
  },
  {
    id: "houqi",
    name: "猴七",
    zodiac: "申猴",
    role: "跑堂杂耍",
    look: 3,
    accent: "靛蓝",
    motto: "嘴上闹最欢，灯下等散场。",
    oneLine: "鬼点子最多的跑堂，最怕没人回他嘴。",
    outward: "机灵、嘴快、爱起哄，一慌就想钻桌底。",
    secret: "怕热闹散了又剩自己，把想说“过年好”的小心意藏在杂耍里。",
    fear: "最怕自己抖了个包袱，整桌人安静得像散场。",
    wish: "有人笑、有人回嘴，天亮时还记得喊他一声。",
    relation: "偷老墩的花生，被虎妞追着擦桌，嘴上怕她遇事护她。",
    bond: "给老墩解闷，替虎妞看场，闹归闹却不真走。",
    gesture: "先眨眼摊手，一慌缩肩举托盘挡脸。",
    luckItem: "跑堂托盘",
    lampName: "开怀灯",
    lines: {
      caught: ["我、我在测试你们眼力呢！", "哎哟，这牌怎么自己翻过来啦？"],
      admit: ["行行行，猴七认栽，下一把逗回来！"],
      blame: ["都是虎妞姐定得太严，吓的！"],
      fool: ["啊？我正钻桌底帮你们找牌呢。"],
      win: ["瞧见没，跑堂的也能守出头彩！"],
      winShort: "这一桌笑声，归猴七啦！",
      turn: ["轮到猴七了，接稳——别把灯碰倒！"],
      play: ["这牌保真，假一赔十碗热汤！"],
      chalOk: ["翻！我就知道有猫腻！"],
      chalFail: ["哎呀，眼力看到桌底去了。"],
      fuse: ["就点一下，大概、也许，不响吧？"],
      safe: ["呼——哑灯，猴七的手稳着呢！"],
      boom: ["猴屁股着了——快帮我拍拍！"],
      close_admit: ["猴七认栽，下一把给您翻个跟头赔罪！"],
      close_blame: ["姐，你先别举抹布，我只是递了个点子！"],
      close_fool: ["我就说嘛，桌底下才没看见谁吹牌。"],
    },
  },
];

const STORY_MAP = Object.fromEntries(CHARACTER_STORIES.map((c) => [c.id, c]));

export function getStoryCharacter(id) {
  return id ? STORY_MAP[id] || null : null;
}

export function storyCards() {
  return CHARACTER_STORIES.map((c) => ({
    id: c.id,
    name: c.name,
    zodiac: c.zodiac,
    role: c.role,
    look: c.look,
    oneLine: c.oneLine,
    secret: c.secret,
    fear: c.fear,
    relation: c.relation,
    bond: c.bond,
    gesture: c.gesture,
    lampName: c.lampName,
    motto: c.motto,
  }));
}

/** 开局 3 秒卷轴内容；保持纯函数，UI 只消费返回值。 */
export function storyIntro() {
  return {
    ...VIGIL_STORY,
    durationMs: STORY_OPENING_MS,
    beats: VIGIL_STORY.beats.map((b) => ({ ...b })),
  };
}

/** 对局内一行剧情钩子：优先讲人物关系，不重复喊玩法规则。 */
export function storyOpeningHook(view) {
  const seated = new Set(
    (view && Array.isArray(view.pl) ? view.pl : [])
      .filter((p) => p && p.b && p.pid)
      .map((p) => p.pid),
  );
  if (seated.has("laodun") && seated.has("huniu")) return "虎妞嘴上嫌老墩慢，热汤早给他留好了";
  if (seated.has("huniu") && seated.has("houqi")) return "猴七又盯上灯边花生，虎妞还盯着他的牌";
  if (seated.has("laodun") && seated.has("houqi")) return "猴七爱逗耳背老墩，老墩却总给他留座";
  const first = CHARACTER_STORIES.find((c) => seated.has(c.id)) || CHARACTER_STORIES[0];
  return `${first.name}守的是${first.lampName}，等的是一句没说完的话`;
}

/** 读剧情档案里的角色口吻；没有剧情台词时回退到基础人物台词。 */
export function storyLine(personaId, key, fallback = null) {
  const c = getStoryCharacter(personaId);
  const arr = c && c.lines && c.lines[key];
  if (Array.isArray(arr) && arr.length > 0) return arr[Math.floor(Math.random() * arr.length)];
  return fallback;
}

/** 收尾余韵：让三选一不是点完就没，指定受罚者时把下一次笑点接出来。 */
export function storyReactionClose(personaId, reactionId) {
  const key = reactionId === "blame" ? "close_blame" : reactionId === "fool" ? "close_fool" : "close_admit";
  return storyLine(personaId, key, "");
}

/** 开局页与卷轴共用的一条节拍说明，避免剧情只负责抒情不负责讲清规则。 */
export function storyBeatLabel(index = 0) {
  return ["第一更 · 藏牌", "第二更 · 拆穿", "第三更 · 点灯"][Math.max(0, Math.min(2, index))];
}

const RELATION_MOMENTS = {
  laodun: {
    huniu: "虎妞嫌他慢，热汤却总给他留着。",
    houqi: "猴七来偷花生，老墩假装没看见。",
  },
  huniu: {
    laodun: "虎妞嫌老墩慢，却先替他夹菜。",
    houqi: "猴七喊声姐，虎妞抹布已举起。",
  },
  houqi: {
    laodun: "猴七逗老墩，顺手把灯芯拨亮。",
    huniu: "虎妞一瞪眼，猴七托盘倍儿正。",
  },
};

/** 取一桌人中此刻最该被“演出来”的关系梗；没有双人关系时回退通用钩子。 */
export function storyMoment(view, fallbackText = "") {
  const byPid = new Map(
    (view && Array.isArray(view.pl) ? view.pl : [])
      .filter((p) => p && p.b && p.pid)
      .map((p) => [p.pid, p.n || (getStoryCharacter(p.pid)?.name ?? "")]),
  );
  const order = ["laodun", "huniu", "houqi"];
  for (const a of order) {
    if (!byPid.has(a)) continue;
    for (const b of order) {
      if (a === b || !byPid.has(b)) continue;
      const line = RELATION_MOMENTS[a] && RELATION_MOMENTS[a][b];
      if (line) return line;
    }
  }
  return fallbackText || storyOpeningHook(view);
}

/** 人物卡短句：供 smoke 和 UI 共用，确保每条都可一眼读完。 */
export function storyCardSummary(card) {
  const c = card || {};
  return {
    line: `${c.zodiac || "生肖"}·${c.role || "守夜人"}｜${c.name || "？"}`,
    rows: [
      ["马甲", c.oneLine || ""],
      ["心事", c.secret || ""],
      ["最怕", c.fear || ""],
      ["关系", c.relation || ""],
    ],
  };
}
