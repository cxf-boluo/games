#!/usr/bin/env python3
"""用 Edge 神经语音生成《年关酒馆·十二生肖局》的播报语音。

- 每条台词整句合成，用标点（——、！、？、，）让神经语音自然产生停顿和语调，
  不再切碎成多段拼接，避免生硬、机械；
- 语速控制在 -8%~-4%、音高只做 +0~+10Hz 微调，接近正常说话速度；
- 后期只做轻量的 EQ、柔和压缩，再用 ebur128 实测综合响度后增益并限幅统一到
  -15 LUFS，不做变调、激励、回声、群呼叠层，避免怪声和重复；
- 所有临时文件都在 Python 临时目录，产物只写 audio/voice/。

依赖：pip3 install edge-tts；需要联网生成一次。

用法：
    python3 scripts/gen-voice.py              # 重新生成全部语音
    python3 scripts/gen-voice.py boom chal_ok # 只生成指定 key
"""
import asyncio
import os
import re
import subprocess
import sys
import tempfile

import edge_tts

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "audio", "voice")
RATE = 24000

# 角色声线
HOST = "zh-CN-YunjianNeural"              # 激情男声：经典斗地主式喊话
AUNTIE = "zh-CN-XiaoxiaoNeural"           # 温暖自然女声：发牌/匹配
XIAOBEI = "zh-CN-liaoning-XiaobeiNeural"  # 东北幽默女声：吐槽/吃瓜

# 去首尾静音 + 首尾淡入淡出，避免拼接/开头结尾爆音
TRIM_AF = ",".join([
    "silenceremove=start_periods=1:start_duration=0.02:start_threshold=-45dB",
    "areverse",
    "silenceremove=start_periods=1:start_duration=0.02:start_threshold=-45dB",
    "areverse",
    "afade=t=in:st=0:d=0.01",
    "areverse",
    "afade=t=in:st=0:d=0.02",
    "areverse",
])

# 轻量的母带处理：切超低频、微提存在感、柔和压缩、限幅；响度统一交给两遍 loudnorm
PRE_AF = ",".join([
    TRIM_AF,
    "highpass=f=80",
    "equalizer=f=300:t=q:w=0.8:g=-1",
    "equalizer=f=3000:t=q:w=1.2:g=1.8",
    "compand=attacks=0.01:decays=0.15:points=-70/-70|-30/-14|-12/-4|0/0",
    "alimiter=limit=0.85:level=false:attack=5:release=60",
])
TARGET_I = -15.0       # 目标综合响度（LUFS）
LIMIT = 0.85           # 峰值限幅（约 -1.4 dBFS）

# 新品牌播报台词：只保留与当前《年关酒馆·十二生肖局》一致的短句与音效。
# key → (整句台词, 声线, rate, pitch, volume)
LINES = [
    ("welcome", ("嘿——！来啦来啦！年关酒馆，十二生肖局，上桌守岁啦！", HOST, "-6%", "+6Hz", "+0%")),
    ("quick", ("匹配成功！生肖守夜人全员到位，开桌上灯啦！", AUNTIE, "-10%", "+4Hz", "+0%")),
    ("start", ("开桌啦！福禄寿喜，第一局——走起！", HOST, "-6%", "+8Hz", "+0%")),
    ("new_round", ("新的一局开始，发牌啦！", AUNTIE, "-18%", "+6Hz", "+0%")),
    ("target_1", ("本局牌令——福！", HOST, "-6%", "+4Hz", "+0%")),
    ("target_2", ("本局牌令——禄！", HOST, "-6%", "+4Hz", "+0%")),
    ("target_3", ("本局牌令——寿！", HOST, "-10%", "+4Hz", "+0%")),
    ("your_turn", ("轮到你啦——！快吹，别怂！", HOST, "-6%", "+8Hz", "+0%")),
    ("force", ("只剩你还有牌——！必须开牌！", HOST, "-6%", "+8Hz", "+0%")),
    ("chal_ok", ("哈哈哈——！抓个正着，你个吹牛大王！", HOST, "-6%", "+8Hz", "+0%")),
    ("chal_fail", ("哎呀妈呀——！全是真的，抓错人啦！", XIAOBEI, "-6%", "+4Hz", "+0%")),
    ("punish", ("点一盏守岁灯——！看天意啦！", HOST, "-6%", "+6Hz", "+0%")),
    ("safe", ("噗——！灯灭人安，逃过一劫！", XIAOBEI, "-6%", "+6Hz", "+0%")),
    ("boom", ("砰——！！守岁灯响啦！快认栽！", HOST, "-6%", "+10Hz", "+0%")),
    ("win", ("赢啦——！今年守岁王，就是你！", HOST, "-6%", "+10Hz", "+0%")),
    ("lose", ("吃瓜去吧——！明年再战！", XIAOBEI, "-18%", "+4Hz", "+0%")),
]

async def tts(text, voice, rate, pitch, volume, raw_path, pre_wav, sem):
    """整句合成并做轻量预处理，输出 24k 单声道 wav。"""
    async with sem:
        last_err = None
        for attempt in range(3):
            try:
                comm = edge_tts.Communicate(
                    text, voice, rate=rate, pitch=pitch, volume=volume
                )
                await comm.save(raw_path)
                if os.path.getsize(raw_path) < 500:
                    raise RuntimeError("empty audio")
                break
            except Exception as e:  # noqa: BLE001 - 网络/服务偶发失败重试
                last_err = e
                await asyncio.sleep(0.6 * (attempt + 1))
        else:
            raise RuntimeError(f"synth failed for {text!r}: {last_err}")

    subprocess.run(
        [
            "ffmpeg", "-loglevel", "error", "-y", "-i", raw_path,
            "-af", PRE_AF, "-ar", str(RATE), "-ac", "1", pre_wav,
        ],
        check=True,
    )


def measure_integrated(wav_path):
    """用 ebur128 测量综合响度（LUFS）；短视频上比 loudnorm 的线性模式更可靠。"""
    cmd = [
        "ffmpeg", "-hide_banner", "-nostats", "-i", wav_path,
        "-af", "ebur128=peak=true", "-f", "null", "-",
    ]
    res = subprocess.run(cmd, capture_output=True, text=True, check=True)
    matches = re.findall(r"I:\s+(-?[\d.]+)\s+LUFS", res.stderr)
    if not matches:
        raise RuntimeError(f"ebur128 measure failed for {wav_path}")
    return float(matches[-1])


async def synth_line(line, sem, out_dir):
    key, (text, voice, rate, pitch, volume) = line
    dst = os.path.join(OUT, f"{key}.mp3")
    raw = os.path.join(out_dir, f"{key}.mp3")
    pre_wav = os.path.join(out_dir, f"{key}.wav")
    await tts(text, voice, rate, pitch, volume, raw, pre_wav, sem)

    measured = measure_integrated(pre_wav)
    gain_db = TARGET_I - measured
    norm_filter = (
        f"volume={gain_db:.2f}dB,"
        f"alimiter=limit={LIMIT}:level=false:attack=5:release=60"
    )
    subprocess.run(
        [
            "ffmpeg", "-loglevel", "error", "-y", "-i", pre_wav,
            "-af", norm_filter, "-ar", str(RATE), "-ac", "1",
            "-codec:a", "libmp3lame", "-b:a", "96k", dst,
        ],
        check=True,
    )
    print("ok", key, round(os.path.getsize(dst) / 1024, 1), "KB", flush=True)


async def main():
    os.makedirs(OUT, exist_ok=True)
    wanted = set(sys.argv[1:])
    lines = [l for l in LINES if not wanted or l[0] in wanted]
    missing = wanted - {l[0] for l in LINES}
    if missing:
        raise SystemExit(f"unknown voice keys: {', '.join(sorted(missing))}")
    sem = asyncio.Semaphore(6)
    with tempfile.TemporaryDirectory(prefix="bieniu-voice-") as workdir:
        await asyncio.gather(*(synth_line(l, sem, workdir) for l in lines))


if __name__ == "__main__":
    asyncio.run(main())