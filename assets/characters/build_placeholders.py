#!/usr/bin/env python3
"""Generate v1 character manifest and pure-SVG placeholder cards.

No external art is used. Replace the *.webp frame patterns with Blender-rendered
sequence frames later; the SVG placeholders remain useful as storyboards and
fallback cards.
"""
from __future__ import annotations

import json
from html import escape
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2] / "assets" / "characters"
GENERATED_AT = "2026-12-19"

STATES = {
    "idle": {
        "label": "日常",
        "frames": 4,
        "fps": 8,
        "durationMs": 500,
        "loop": True,
        "pose": "重心轻微摇摆，呼吸和眨眼，听别人说话时慢半拍点头",
        "expression": "放松、带点走神",
    },
    "smug": {
        "label": "得意",
        "frames": 4,
        "fps": 8,
        "durationMs": 500,
        "loop": True,
        "pose": "挺胸、抬下巴、抖肩；每个角色用标志性小动作强化得意",
        "expression": "挑眉、半眯眼、压不住的笑",
    },
    "nervous": {
        "label": "紧张",
        "frames": 4,
        "fps": 8,
        "durationMs": 500,
        "loop": True,
        "pose": "呼吸变浅、肩膀收紧、手指敲桌或抖腿，末帧锁成僵硬静止",
        "expression": "睁大眼、冷汗、嘴角发紧",
    },
    "breakdown": {
        "label": "破功",
        "frames": 10,
        "fps": 12,
        "durationMs": 833,
        "loop": False,
        "pose": "从强撑到崩塌的单次序列：僵住→表情裂开→手忙脚乱→认栽姿态；必须一眼看出反差",
        "expression": "前一帧装镇定，3 帧内崩成夸张的慌、笑或恼羞",
    },
    "punished": {
        "label": "受罚",
        "introFrames": 4,
        "frames": 4,
        "fps": 8,
        "durationMs": 1000,
        "loop": True,
        "pose": "4 帧入戏过渡后进入 4 帧循环：端碗/点灯/缩脖子，做喜剧化的受罚姿态",
        "expression": "闭眼、龇牙、强装镇定或一脸不信",
    },
    "celebrate": {
        "label": "庆祝",
        "frames": 4,
        "fps": 8,
        "durationMs": 500,
        "loop": True,
        "pose": "拍手、举杯或仰头笑，幅度夸张但首尾无缝循环",
        "expression": "眼睛弯成月牙、张口大笑",
    },
}

CHARACTERS = [
    {
        "id": "laodun",
        "slug": "chou_niu_laodun",
        "zodiac": "丑牛",
        "name": "老墩",
        "role": "守夜更夫",
        "tagline": "耳背、慢半拍，却总装懂了",
        "shape": "bull",
        "palette": ["#173C3A", "#B8742A", "#7B1E1A", "#F1D7A4"],
        "paletteNames": ["墨青", "旧铜", "暗红", "暖纸"],
        "props": ["铜锣", "更槌", "旧羊皮坎肩"],
        "signature": {
            "id": "gong_strike",
            "label": "敲锣自吓",
            "frames": 12,
            "fps": 12,
            "durationMs": 1000,
            "loop": False,
            "pose": "举起更槌猛敲铜锣，被自己的锣声吓得一哆嗦，随后假装什么都没发生",
        },
        "breakdownCue": "僵住三秒，猛地清嗓子：“我、我这是引蛇出洞。”",
        "lines": {
            "turn": ["更夫敲更，天干物燥——几更来着？", "都别急，老墩先来。"],
            "play": ["我这牌，比铜锣还响！", "老墩活四十年，还能骗你不成？"],
            "caught": ["我、我这是引蛇出洞！", "耳朵背，眼神可没背！"],
        },
    },
    {
        "id": "huniu",
        "slug": "yin_hu_huniu",
        "zodiac": "寅虎",
        "name": "虎妞",
        "role": "酒馆老板娘",
        "tagline": "嗓门最大，其实最护短",
        "shape": "tiger",
        "palette": ["#8C1D1A", "#161412", "#D88A2B", "#F2B23E"],
        "paletteNames": ["朱红", "墨黑", "虎纹橙", "鎏金"],
        "props": ["虎纹围裙", "金耳环", "算盘/酒壶"],
        "signature": {
            "id": "hip_table_slam",
            "label": "叉腰拍桌",
            "frames": 12,
            "fps": 12,
            "durationMs": 1000,
            "loop": False,
            "pose": "一手叉腰、一手拍桌大笑，桌面碗筷跳起，随后突然收声瞪人",
        },
        "breakdownCue": "先叉腰瞪眼，发现瞒不住，立刻假装忙着擦杯子。",
        "lines": {
            "turn": ["老娘这桌，规矩最大！", "到我了，都给我看好了。"],
            "play": ["老娘出的牌，还能有假？", "这灯可亮着呢，别乱说话！"],
            "caught": ["行行行，老娘认栽！", "看什么看？都给我把碗端好！"],
        },
    },
    {
        "id": "houqi",
        "slug": "shen_hou_houqi",
        "zodiac": "申猴",
        "name": "猴七",
        "role": "跑堂杂耍",
        "tagline": "最爱上蹿下跳，一慌就钻桌底",
        "shape": "monkey",
        "palette": ["#263D62", "#C52A25", "#F3E3C3", "#8A5A2B"],
        "paletteNames": ["靛蓝", "亮红", "米白", "木褐"],
        "props": ["托盘", "酒碗", "红腰带", "瓜皮帽"],
        "signature": {
            "id": "cartwheel_serve",
            "label": "翻跟头递酒",
            "frames": 12,
            "fps": 12,
            "durationMs": 1000,
            "loop": False,
            "pose": "原地翻半个跟头，把托盘稳稳递到桌边，得意地眨眼",
        },
        "breakdownCue": "惊叫一声蹦起来，落地后清清嗓子：“没怕，我在测试你们。”",
        "lines": {
            "turn": ["到猴七啦，接好咯！", "跑堂的，嘴可是最灵的。"],
            "play": ["这牌保真，假一赔十碗酒！", "你还别不信，我看见了！"],
            "caught": ["我、我在测试你们！", "哎呀，这牌怎么自己翻过来了？"],
        },
    },
]

CINEMATICS = [
    {
        "id": "table_slam",
        "label": "拍桌对峙",
        "durationMs": 2000,
        "fps": 24,
        "frames": 48,
        "segments": [
            {"name": "pre_swing", "frames": 12, "camera": "中近景，第一人称桌沿，手抬到画面下沿", "action": "手预挥，桌面轻震预热，环境音骤停"},
            {"name": "slam", "frames": 12, "camera": "镜头轻微下压并震动 1 帧", "action": "手掌落桌，碗筷和酒杯跳起，纸牌滑出半寸"},
            {"name": "freeze", "frames": 24, "camera": "切回对座中景，聚光扫过两名当事角色", "action": "全体静止 0.6 秒；AI 表情从得意切紧张，再给破功前兆"},
        ],
        "sound": ["环境骤停", "重鼓/木桌闷响", "碗筷清脆碰响", "短促心跳"],
        "videoPathPattern": "assets/characters/cinematics/table_slam/video/table_slam.{ext}",
        "placeholder": "assets/characters/cinematics/table_slam.svg",
    },
    {
        "id": "card_reveal",
        "label": "掀牌打脸",
        "durationMs": 2500,
        "fps": 24,
        "frames": 60,
        "segments": [
            {"name": "throw", "frames": 16, "camera": "第一人称俯拍桌面，牌从对面飞入", "action": "三张牌甩到桌面，旋转滑停"},
            {"name": "flip", "frames": 20, "camera": "镜头缓推至牌面特写，焦点锁定", "action": "逐张翻面，朱红/金色牌面受光，背后暗角加深"},
            {"name": "stamp", "frames": 24, "camera": "轻微仰拍至对手表情，聚光锁定", "action": "盖下“打脸/全真”印章，对手破功定格，观众起哄"},
        ],
        "sound": ["纸牌破风", "翻牌拍击", "印章落定", "对手破功音效", "围观起哄"],
        "videoPathPattern": "assets/characters/cinematics/card_reveal/video/card_reveal.{ext}",
        "placeholder": "assets/characters/cinematics/card_reveal.svg",
    },
    {
        "id": "lamp_punish",
        "label": "点灯罚特调",
        "durationMs": 3000,
        "fps": 24,
        "frames": 72,
        "segments": [
            {"name": "select", "frames": 20, "camera": "俯拍六盏守岁灯，暖光压暗", "action": "灯阵依次亮起，受罚者手悬在其中一盏上方"},
            {"name": "burn", "frames": 24, "camera": "特写灯芯，景深压浅", "action": "灯焰变绿并抖动，引线/灯芯燃烧，窗外兽影掠过"},
            {"name": "reveal", "frames": 28, "camera": "快速甩镜回桌面，烟幕中角色定格", "action": "灯笼爆开/铃响，烟幕涌出，角色端“特调辣饮”喷烟变爆炸头；其余人同步大笑或惊叫"},
        ],
        "sound": ["灯阵点亮", "灯芯噼啪", "低鼓心跳", "兽影呼啸", "烟幕爆响", "受罚者咳嗽/尖叫"],
        "videoPathPattern": "assets/characters/cinematics/lamp_punish/video/lamp_punish.{ext}",
        "placeholder": "assets/characters/cinematics/lamp_punish.svg",
    },
]

REMAINING_ZODIAC = ["子鼠", "卯兔", "辰龙", "巳蛇", "午马", "未羊", "酉鸡", "戌狗", "亥猪"]


def state_placeholder_svg(char: dict, state_id: str, state: dict) -> str:
    bg, primary, accent, light = char["palette"]
    shape = char["shape"]
    label = state["label"]
    frame_hint = (
        f"{state.get('introFrames', 0) + state['frames']} 帧 · 入戏 {state.get('introFrames', 0)} + 循环 {state['frames']}"
        if state.get("introFrames")
        else f"{state['frames']} 帧 · {'循环' if state['loop'] else '单次'}"
    )
    # stylized character torso and head, no external images
    head_extra = ""
    if shape == "bull":
        head_extra = f'''<path d="M126 138 C98 112 104 70 132 66 C122 92 132 112 150 122 Z" fill="{accent}" stroke="{light}" stroke-width="3"/>
<path d="M258 138 C286 112 280 70 252 66 C262 92 252 112 234 122 Z" fill="{accent}" stroke="{light}" stroke-width="3"/>
<circle cx="294" cy="300" r="30" fill="#B8742A" stroke="{light}" stroke-width="5"/><circle cx="294" cy="300" r="18" fill="#7B4A18"/>'''
    elif shape == "tiger":
        head_extra = f'''<path d="M118 132 L142 86 L162 126 Z" fill="{accent}" stroke="{light}" stroke-width="3"/>
<path d="M266 132 L242 86 L222 126 Z" fill="{accent}" stroke="{light}" stroke-width="3"/>
<path d="M116 250 Q70 330 118 390" fill="none" stroke="{accent}" stroke-width="14" stroke-linecap="round"/>
<path d="M150 148 L180 170 M254 148 L224 170" stroke="{bg}" stroke-width="8" stroke-linecap="round"/>'''
    else:
        head_extra = f'''<circle cx="104" cy="188" r="29" fill="{primary}" stroke="{light}" stroke-width="4"/>
<circle cx="280" cy="188" r="29" fill="{primary}" stroke="{light}" stroke-width="4"/>
<path d="M298 330 C350 300 350 396 302 388 C278 384 284 354 302 364" fill="none" stroke="{accent}" stroke-width="12" stroke-linecap="round"/>'''

    eye_y = 196
    if state_id in ("smug", "celebrate"):
        eyes = f'<path d="M158 {eye_y+6} Q172 {eye_y-8} 186 {eye_y+6}" fill="none" stroke="{light}" stroke-width="5" stroke-linecap="round"/><path d="M214 {eye_y+6} Q228 {eye_y-8} 242 {eye_y+6}" fill="none" stroke="{light}" stroke-width="5" stroke-linecap="round"/>'
    elif state_id == "nervous":
        eyes = f'<circle cx="172" cy="{eye_y}" r="11" fill="#fff"/><circle cx="228" cy="{eye_y}" r="11" fill="#fff"/><circle cx="174" cy="{eye_y+1}" r="4" fill="{primary}"/><circle cx="230" cy="{eye_y+1}" r="4" fill="{primary}"/><path d="M136 152 q8 18 0 30 M270 150 q-8 18 0 30" stroke="#69C7FF" stroke-width="5" fill="none" stroke-linecap="round"/>'
    elif state_id == "breakdown":
        eyes = f'<path d="M154 186 L188 210 M188 186 L154 210" stroke="{light}" stroke-width="5"/><path d="M212 186 L246 210 M246 186 L212 210" stroke="{light}" stroke-width="5"/><path d="M196 140 l-12 16 M204 136 l4 20 M214 144 l14 12" stroke="{accent}" stroke-width="4"/>'
    elif state_id == "punished":
        eyes = f'<path d="M156 196 Q172 208 188 196" fill="none" stroke="{light}" stroke-width="5"/><path d="M212 196 Q228 208 244 196" fill="none" stroke="{light}" stroke-width="5"/><path d="M236 210 C248 228 242 248 226 260 C250 250 262 230 252 212 Z" fill="#B9C3C7" stroke="#E8EEF0" stroke-width="2"/>'
    else:  # idle
        eyes = f'<circle cx="172" cy="{eye_y}" r="8" fill="{light}"/><circle cx="228" cy="{eye_y}" r="8" fill="{light}"/>'

    mouth_y = 236
    if state_id in ("smug", "celebrate"):
        mouth = f'<path d="M172 {mouth_y} Q200 {mouth_y+34} 228 {mouth_y}" fill="none" stroke="{light}" stroke-width="6" stroke-linecap="round"/>'
    elif state_id == "nervous":
        mouth = f'<path d="M180 {mouth_y+2} Q200 {mouth_y-6} 220 {mouth_y+2}" fill="none" stroke="{light}" stroke-width="5" stroke-linecap="round"/>'
    elif state_id == "breakdown":
        mouth = f'<ellipse cx="200" cy="{mouth_y+6}" rx="27" ry="18" fill="#240908" stroke="{light}" stroke-width="4"/>'
    elif state_id == "punished":
        mouth = f'<path d="M176 {mouth_y+8} L190 {mouth_y} L204 {mouth_y+10} L218 {mouth_y}" fill="none" stroke="{light}" stroke-width="5" stroke-linejoin="round"/>'
    else:
        mouth = f'<path d="M180 {mouth_y} Q200 {mouth_y+14} 220 {mouth_y}" fill="none" stroke="{light}" stroke-width="5" stroke-linecap="round"/>'

    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="384" height="480" viewBox="0 0 384 480" role="img" aria-label="{escape(char['name'])} {escape(label)} 占位图">
<defs>
  <radialGradient id="bg{state_id}" cx="50%" cy="38%" r="72%"><stop offset="0" stop-color="#41221C"/><stop offset="55%" stop-color="{bg}"/><stop offset="1" stop-color="#090605"/></radialGradient>
  <linearGradient id="torso{state_id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{primary}"/><stop offset="1" stop-color="#140C0A"/></linearGradient>
  <filter id="glow{state_id}"><feGaussianBlur stdDeviation="9"/></filter>
</defs>
<rect width="384" height="480" fill="#080505"/>
<rect x="10" y="10" width="364" height="460" rx="26" fill="url(#bg{state_id})" stroke="{accent}" stroke-width="2"/>
<ellipse cx="196" cy="430" rx="150" ry="28" fill="#000" opacity=".38"/>
<circle cx="198" cy="252" r="114" fill="{accent}" opacity=".18" filter="url(#glow{state_id})"/>
<path d="M74 444 Q92 318 200 302 Q308 318 326 444 Z" fill="url(#torso{state_id})" stroke="{light}" stroke-width="3" opacity=".96"/>
<path d="M138 304 L200 350 L262 304" fill="none" stroke="{accent}" stroke-width="7" stroke-linecap="round"/>
{head_extra}
<ellipse cx="200" cy="192" rx="62" ry="72" fill="{primary}" stroke="{light}" stroke-width="5"/>
<path d="M142 174 Q200 130 258 174" fill="none" stroke="{accent}" stroke-width="9" opacity=".8"/>
{eyes}
{mouth}
<rect x="22" y="24" width="128" height="38" rx="19" fill="#0B0706" opacity=".82"/>
<text x="86" y="50" text-anchor="middle" font-family="PingFang SC, Noto Sans CJK SC, sans-serif" font-weight="700" font-size="21" fill="{light}">{escape(label)}</text>
<text x="362" y="40" text-anchor="end" font-family="PingFang SC, Noto Sans CJK SC, sans-serif" font-size="13" fill="{accent}">{escape(char['name'])} · {escape(char['zodiac'])}</text>
<rect x="22" y="394" width="340" height="58" rx="14" fill="#0A0606" opacity=".78" stroke="{accent}" stroke-width="1.2"/>
<text x="36" y="418" font-family="PingFang SC, Noto Sans CJK SC, sans-serif" font-size="13" fill="{light}">{escape(frame_hint)}</text>
<text x="36" y="438" font-family="PingFang SC, Noto Sans CJK SC, sans-serif" font-size="12" fill="#D8C7AF">{escape(state['pose'][:26])}</text>
</svg>'''


def concept_card_svg(char: dict) -> str:
    bg, primary, accent, light = char["palette"]
    shape = char["shape"]
    extra = ""
    if shape == "bull":
        extra = f'<path d="M248 255 C204 214 203 142 254 131 C232 172 243 211 280 229 Z" fill="{accent}" stroke="{light}" stroke-width="4"/><path d="M404 255 C448 214 449 142 398 131 C420 172 409 211 372 229 Z" fill="{accent}" stroke="{light}" stroke-width="4"/><circle cx="476" cy="540" r="54" fill="#B8742A" stroke="{light}" stroke-width="8"/><circle cx="476" cy="540" r="32" fill="#7B4A18"/>'
    elif shape == "tiger":
        extra = f'<path d="M232 242 L272 166 L314 233 Z" fill="{accent}" stroke="{light}" stroke-width="5"/><path d="M420 242 L380 166 L338 233 Z" fill="{accent}" stroke="{light}" stroke-width="5"/><path d="M262 264 L316 304 M390 264 L336 304" stroke="{bg}" stroke-width="13" stroke-linecap="round"/>'
    else:
        extra = f'<circle cx="204" cy="348" r="56" fill="{primary}" stroke="{light}" stroke-width="7"/><circle cx="448" cy="348" r="56" fill="{primary}" stroke="{light}" stroke-width="7"/><path d="M464 620 C566 563 573 780 470 754 C420 742 431 682 472 704" fill="none" stroke="{accent}" stroke-width="22" stroke-linecap="round"/>'
    swatches = "".join(
        f'<g><rect x="{70+i*88}" y="902" width="64" height="46" rx="12" fill="{c}" stroke="#F2DFC0" stroke-width="1.3"/><text x="{102+i*88}" y="969" text-anchor="middle" font-family="PingFang SC, Noto Sans CJK SC, sans-serif" font-size="15" fill="#E7D5BA">{escape(n)}</text></g>'
        for i, (c, n) in enumerate(zip(char["palette"], char["paletteNames"]))
    )
    states = " ".join(STATES[s]["label"] for s in ("idle", "smug", "nervous", "breakdown", "punished", "celebrate"))
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1040" viewBox="0 0 800 1040" role="img" aria-label="{escape(char['name'])} 角色设定卡">
<defs>
 <radialGradient id="bg{char['id']}" cx="50%" cy="36%" r="75%"><stop offset="0" stop-color="#4A241A"/><stop offset="55%" stop-color="{bg}"/><stop offset="1" stop-color="#070504"/></radialGradient>
 <linearGradient id="body{char['id']}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{primary}"/><stop offset="1" stop-color="#120B09"/></linearGradient>
</defs>
<rect width="800" height="1040" fill="#070504"/>
<rect x="24" y="24" width="752" height="992" rx="36" fill="url(#bg{char['id']})" stroke="{accent}" stroke-width="3"/>
<circle cx="400" cy="490" r="258" fill="{accent}" opacity=".12"/>
<path d="M142 822 Q188 606 400 584 Q612 606 658 822 Z" fill="url(#body{char['id']})" stroke="{light}" stroke-width="5"/>
<path d="M276 592 L400 690 L524 592" fill="none" stroke="{accent}" stroke-width="15" stroke-linecap="round"/>
{extra}
<ellipse cx="400" cy="372" rx="134" ry="151" fill="{primary}" stroke="{light}" stroke-width="9"/>
<path d="M276 334 Q400 238 524 334" fill="none" stroke="{accent}" stroke-width="18" opacity=".82"/>
<circle cx="344" cy="372" r="17" fill="{light}"/><circle cx="456" cy="372" r="17" fill="{light}"/>
<path d="M346 450 Q400 492 454 450" fill="none" stroke="{light}" stroke-width="11" stroke-linecap="round"/>
<text x="70" y="108" font-family="PingFang SC, Noto Sans CJK SC, sans-serif" font-size="17" fill="{accent}" letter-spacing="4">年关酒馆 · 十二生肖局</text>
<text x="70" y="190" font-family="PingFang SC, Noto Sans CJK SC, sans-serif" font-weight="900" font-size="58" fill="{light}">{escape(char['name'])}</text>
<text x="268" y="184" font-family="PingFang SC, Noto Sans CJK SC, sans-serif" font-size="24" fill="{accent}">{escape(char['zodiac'])} · {escape(char['role'])}</text>
<text x="72" y="238" font-family="PingFang SC, Noto Sans CJK SC, sans-serif" font-size="24" fill="#E4CEAF">{escape(char['tagline'])}</text>
<text x="70" y="862" font-family="PingFang SC, Noto Sans CJK SC, sans-serif" font-size="17" fill="{accent}">六表演态</text>
<text x="196" y="862" font-family="PingFang SC, Noto Sans CJK SC, sans-serif" font-size="17" fill="{light}">{escape(states)}</text>
<text x="70" y="1020" font-family="PingFang SC, Noto Sans CJK SC, sans-serif" font-size="15" fill="#BFA88B">道具：{escape("、".join(char['props']))} ｜ 破功：{escape(char['breakdownCue'])}</text>
{swatches}
</svg>'''


def cinematic_storyboard_svg(cine: dict) -> str:
    palette = ["#16100E", "#2A1612", "#C8322B", "#E6B45A"]
    panels = []
    seg_w = 320
    for i, seg in enumerate(cine["segments"]):
        x = 24 + i * (seg_w + 16)
        panels.append(f'''<g>
  <rect x="{x}" y="150" width="{seg_w}" height="380" rx="18" fill="#140C0A" stroke="#8F4A2A" stroke-width="2"/>
  <rect x="{x+18}" y="170" width="{seg_w-36}" height="220" rx="12" fill="{palette[(i+1)%len(palette)]}"/>
  <circle cx="{x+seg_w//2}" cy="270" r="46" fill="#F1C982" opacity=".22"/>
  <path d="M{x+50} 390 Q{x+seg_w//2} 300 {x+seg_w-50} 390" fill="none" stroke="#F0C886" stroke-width="9" opacity=".6"/>
  <text x="{x+18}" y="424" font-family="PingFang SC, Noto Sans CJK SC, sans-serif" font-size="16" fill="#F2D8A8">{escape(seg['name'])} · {seg['frames']} 帧</text>
  <foreignObject x="{x+16}" y="434" width="{seg_w-32}" height="86"><div xmlns="http://www.w3.org/1999/xhtml" style="font:12px PingFang SC,Noto Sans CJK SC,sans-serif;color:#D5BFA3;line-height:1.45">{escape(seg['camera'])}</div></foreignObject>
</g>''')
    sound = " → ".join(cine["sound"])
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="620" viewBox="0 0 1024 620" role="img" aria-label="{escape(cine['label'])} 分镜">
<rect width="1024" height="620" fill="#080505"/>
<text x="32" y="58" font-family="PingFang SC, Noto Sans CJK SC, sans-serif" font-weight="900" font-size="36" fill="#F4D7A1">{escape(cine['label'])}</text>
<text x="992" y="58" text-anchor="end" font-family="PingFang SC, Noto Sans CJK SC, sans-serif" font-size="17" fill="#D2874A">{cine['durationMs']} ms · {cine['fps']} fps · {cine['frames']} 帧</text>
{"".join(panels)}
<rect x="24" y="552" width="976" height="44" rx="14" fill="#160D0A" stroke="#6C3A24" stroke-width="1.4"/>
<text x="42" y="580" font-family="PingFang SC, Noto Sans CJK SC, sans-serif" font-size="14" fill="#E4CFAF">声音：{escape(sound)}</text>
</svg>'''


def main() -> None:
    manifest = {
        "schemaVersion": "1.0.0",
        "project": "年关酒馆·十二生肖局",
        "package": "v1",
        "generatedAt": GENERATED_AT,
        "copyrightPolicy": {
            "source": "原创角色与设定；不搬用 ag/games 反编译包内的图片、音频、角色造型与文本",
            "method": "只借鉴 Liar's Deck 式报牌/抓包/开牌/受罚节奏与第一人称演出方法",
        },
        "render": {
            "engine": "Cocos Creator 3.8.4",
            "characterOutput": "Blender 预渲染透明序列帧 / 短片段，Cocos 叠加到实时 3D 牌桌",
            "frameSize": "384x480",
            "frameFormat": "webp (alpha) / png fallback",
            "frameFps": 8,
            "cinematicFormat": "720p mp4/webm + optional png sequence",
            "recommendedTexelDensity": "2K 主贴图 / 1K 中低配，Base/Normal/Roughness",
            "wechatBudget": {"mainPackage": "<= 4 MB", "totalPackage": "12-20 MB", "targetFps": 55},
        },
        "states": STATES,
        "characters": [],
        "cinematics": [],
        "remainingZodiac": REMAINING_ZODIAC,
        "acceptance": [
            "三角色 6 态完整、循环无跳帧、透明边缘无黑边",
            "关掉字幕只看动作可认出角色",
            "破功 1 秒内出现明显反差",
            "一局至少出现拍桌、掀牌、点灯 3 个大场面",
            "三人同屏光照/色温统一，不贴片",
            "中端机连续 0.5 小时无掉帧、无内存持续上涨",
        ],
    }

    for char in CHARACTERS:
        cdir = ROOT / char["id"]
        (cdir / "states").mkdir(parents=True, exist_ok=True)
        (cdir / "concept.svg").write_text(concept_card_svg(char), encoding="utf-8")
        cmanifest = {
            "id": char["id"],
            "slug": char["slug"],
            "zodiac": char["zodiac"],
            "name": char["name"],
            "role": char["role"],
            "tagline": char["tagline"],
            "palette": dict(zip(["surface", "primary", "accent", "light"], char["palette"])),
            "paletteNames": char["paletteNames"],
            "props": char["props"],
            "concept": f"assets/characters/{char['id']}/concept.svg",
            "lines": char["lines"],
            "breakdownCue": char["breakdownCue"],
            "signature": {
                **char["signature"],
                "pathPattern": f"assets/characters/{char['id']}/signature/{char['signature']['id']}/frame_{{index:02d}}.webp",
                "placeholder": f"assets/characters/{char['id']}/states/smug.svg",
            },
            "states": {},
        }
        for sid, state in STATES.items():
            svg_rel = f"assets/characters/{char['id']}/states/{sid}.svg"
            (ROOT / char["id"] / "states" / f"{sid}.svg").write_text(
                state_placeholder_svg(char, sid, state), encoding="utf-8"
            )
            entry = {
                **state,
                "pathPattern": f"assets/characters/{char['id']}/{sid}/frame_{{index:02d}}.webp",
                "placeholder": svg_rel,
            }
            if state.get("introFrames"):
                entry["introPathPattern"] = f"assets/characters/{char['id']}/{sid}/intro_{{index:02d}}.webp"
                entry["loopPathPattern"] = f"assets/characters/{char['id']}/{sid}/loop_{{index:02d}}.webp"
            cmanifest["states"][sid] = entry
        manifest["characters"].append(cmanifest)

    cin_root = ROOT / "cinematics"
    cin_root.mkdir(parents=True, exist_ok=True)
    for cine in CINEMATICS:
        (cin_root / f"{cine['id']}.svg").write_text(cinematic_storyboard_svg(cine), encoding="utf-8")
        manifest["cinematics"].append({**cine, "placeholder": f"assets/characters/cinematics/{cine['id']}.svg"})

    (ROOT / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(f"generated manifest + {len(CHARACTERS)} character concepts + {len(CHARACTERS)*len(STATES)} state cards + {len(CINEMATICS)} storyboards")


if __name__ == "__main__":
    main()
