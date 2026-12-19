#!/usr/bin/env bash
# 用 macOS 系统中文语音合成预生成语音播报与音效，最终以 mp3 打入小游戏包。
set -euo pipefail
cd "$(dirname "$0")/.."
VOICE="Tingting"
OUT="audio/voice"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

line() { # file text
  say -v "$VOICE" "$2" -o "$tmp/$1.aiff"
  ffmpeg -loglevel error -y -i "$tmp/$1.aiff" -codec:a libmp3lame -q:a 5 -ar 24000 -ac 1 "$OUT/$1.mp3"
}

line welcome "欢迎来到年关酒馆，十二生肖局，上桌守岁啦"
line your_turn "轮到你出牌了，选好牌就吹牛"
line challenge_prompt "信他，还是拍桌抓包"
line chal_ok "抓包成功，吹牛的受罚"
line chal_fail "抓错了，质疑的受罚"
line punish "点一盏守岁灯吧"
line safe "哑炮，安全过关"
line boom "守岁灯响啦，出局"
line win "恭喜你，今年守岁王就是你"
line lose "很遗憾，出局啦，旁边吃瓜吧"
line target_1 "本局牌令，福"
line target_2 "本局牌令，禄"
line target_3 "本局牌令，寿"
line new_round "新的一局开始，发牌啦"
line waiting "等别人出牌，先观望一下"
line force "只剩你还有牌，必须开牌验证"
line ready "准备好了"
line start "开桌，福禄寿喜，第一局开始"

echo "voice files:"; ls "$OUT" | wc -l
