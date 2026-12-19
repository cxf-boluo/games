// 生成无版权风险的程序化音效为 wav（输出 sfx_*.wav），再由 ffmpeg 转 mp3 到 audio/voice/sfx_*.mp3。
// 分层设计：氛围底噪 / 拟物交互 / 导火索与心跳 / 爆炸与白烟。
import { writeFileSync } from "node:fs";

const RATE = 22050;

function wav(samples: Float32Array): Buffer {
  const buf = Buffer.alloc(44 + samples.length * 2);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + samples.length * 2, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(RATE, 24);
  buf.writeUInt32LE(RATE * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) {
    const v = Math.max(-1, Math.min(1, samples[i]!));
    buf.writeInt16LE(Math.round(v * 32767), 44 + i * 2);
  }
  return buf;
}

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function noise(len: number, seed: number): Float32Array {
  const r = rng(seed);
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) out[i] = r() * 2 - 1;
  return out;
}

function expEnv(len: number, decay: number): Float32Array {
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) out[i] = Math.exp(-decay * (i / len));
  return out;
}

function addNoise(out: Float32Array, start: number, len: number, gain: number, decay: number, seed: number): void {
  const n = noise(len, seed);
  const e = expEnv(len, decay);
  for (let i = 0; i < len && start + i < out.length; i++) {
    if (start + i >= 0) out[start + i] = (out[start + i] ?? 0) + (n[i] ?? 0) * (e[i] ?? 0) * gain;
  }
}

function addTone(out: Float32Array, start: number, ms: number, freq: number, gain: number, decay: number, sweep = 0): void {
  const len = Math.floor((ms / 1000) * RATE);
  for (let i = 0; i < len && start + i < out.length; i++) {
    const t = i / RATE;
    const f = freq + sweep * (i / len);
    const env = Math.exp(-decay * (i / len)) * Math.min(1, i / 120);
    const idx = start + i;
    if (idx >= 0) out[idx] = (out[idx] ?? 0) + Math.sin(2 * Math.PI * f * t) * env * gain;
  }
}

const ms = (n: number) => Math.floor((n / 1000) * RATE);

// 1) 爆炸：低频轰鸣 + 宽噪声 + 尾部噼啪
{
  const out = new Float32Array(ms(750));
  addNoise(out, 0, out.length, 0.95, 3.6, 101);
  addTone(out, 0, 700, 52, 0.85, 5.5, -25);
  addNoise(out, ms(220), ms(120), 0.35, 5, 202);
  writeFileSync(process.argv[2] + "/sfx_boom.wav", wav(out));
}

// 2) 哑炮白烟「噗嗤」：柔和带通噪声
{
  const out = new Float32Array(ms(520));
  const n = noise(out.length, 303);
  for (let i = 0; i < out.length; i++) {
    const t = i / out.length;
    const env = Math.pow(1 - t, 1.4) * Math.min(1, i / 400);
    // 用相邻平均近似低通 → 白烟声
    const lp = i > 1 ? ((n[i] ?? 0) + (n[i - 1] ?? 0) + (n[i - 2] ?? 0)) / 3 : 0;
    out[i] = lp * env * 0.7;
  }
  addTone(out, 0, 180, 180, 0.15, 6, -60);
  writeFileSync(process.argv[2] + "/sfx_puff.wav", wav(out));
}

// 3) 导火索滋滋：高频噪声 + 随机噼啪，1.5s
{
  const out = new Float32Array(ms(1600));
  const n = noise(out.length, 404);
  for (let i = 0; i < out.length; i++) {
    const t = i / out.length;
    const env = Math.min(1, i / 600) * (0.6 + 0.4 * Math.sin(t * 40));
    const hp = (n[i] ?? 0) - (i > 1 ? (n[i - 2] ?? 0) : 0);
    out[i] = hp * env * 0.32;
  }
  const r = rng(505);
  for (let k = 0; k < 26; k++) {
    const at = Math.floor(r() * out.length);
    addNoise(out, at, ms(18), 0.5, 4, 600 + k);
  }
  writeFileSync(process.argv[2] + "/sfx_fizz.wav", wav(out));
}

// 4) 心跳单次（咚-咚）
{
  const out = new Float32Array(ms(320));
  addTone(out, 0, 110, 58, 0.9, 6, -18);
  addTone(out, ms(150), 120, 50, 0.7, 6, -14);
  writeFileSync(process.argv[2] + "/sfx_heart.wav", wav(out));
}

// 5) 点牌：硬纸板摩擦/清脆哒
{
  const out = new Float32Array(ms(110));
  addNoise(out, 0, ms(45), 0.55, 7, 707);
  addTone(out, ms(8), 60, 920, 0.25, 9, -200);
  writeFileSync(process.argv[2] + "/sfx_paper.wav", wav(out));
}

// 6) 拍桌：厚重木桌拍击
{
  const out = new Float32Array(ms(260));
  addTone(out, 0, 200, 105, 0.7, 7, -55);
  addNoise(out, 0, ms(70), 0.6, 6, 808);
  addNoise(out, ms(30), ms(120), 0.25, 8, 809);
  writeFileSync(process.argv[2] + "/sfx_thump.wav", wav(out));
}

// 7) 盖印章：闷响
{
  const out = new Float32Array(ms(220));
  addTone(out, 0, 160, 140, 0.5, 7, -70);
  addNoise(out, 0, ms(50), 0.35, 8, 909);
  writeFileSync(process.argv[2] + "/sfx_stamp.wav", wav(out));
}

// 8) 甩牌：短促呼啸
{
  const out = new Float32Array(ms(180));
  addNoise(out, 0, out.length, 0.3, 2.2, 1010);
  writeFileSync(process.argv[2] + "/sfx_sweep.wav", wav(out));
}

// 9) 除夕氛围底噪（8 秒可循环）：远处零星鞭炮 + 屋内低暖嗡声
{
  const len = ms(8000);
  const out = new Float32Array(len);
  // 低暖底：两个失谐低频
  for (let i = 0; i < len; i++) {
    const t = i / RATE;
    const fade = Math.min(1, i / ms(500), (len - i) / ms(500));
    out[i] = (Math.sin(2 * Math.PI * 73 * t) * 0.025 + Math.sin(2 * Math.PI * 110 * t) * 0.012) * fade;
  }
  // 远处零星鞭炮（随机位置，低音量）
  const r = rng(1111);
  for (let k = 0; k < 10; k++) {
    const at = ms(400) + Math.floor(r() * (len - ms(1600)));
    addNoise(out, at, ms(320), 0.06 + r() * 0.05, 5, 1200 + k);
    addTone(out, at, 260, 60 + r() * 20, 0.04, 7, -20);
  }
  // 极轻的屋内茶沸声
  const n = noise(len, 1300);
  for (let i = 0; i < len; i++) {
    const fade = Math.min(1, i / ms(600), (len - i) / ms(600));
    out[i] = (out[i] ?? 0) + (n[i] ?? 0) * 0.012 * (0.5 + 0.5 * Math.sin((i / RATE) * 3.1)) * fade;
  }
  writeFileSync(process.argv[2] + "/sfx_ambience.wav", wav(out));
}

// 10) 保留：按钮/发牌/弹响
{
  const click = new Float32Array(ms(80));
  addTone(click, 0, 80, 660, 0.5, 5, 60);
  writeFileSync(process.argv[2] + "/sfx_click.wav", wav(click));

  const deal = new Float32Array(ms(150));
  addNoise(deal, 0, ms(70), 0.4, 6, 1400);
  writeFileSync(process.argv[2] + "/sfx_deal.wav", wav(deal));

  const pop = new Float32Array(ms(70));
  addTone(pop, 0, 60, 880, 0.4, 8, -120);
  writeFileSync(process.argv[2] + "/sfx_pop.wav", wav(pop));

  const win = new Float32Array(ms(700));
  addTone(win, 0, 150, 523, 0.35, 3, 0);
  addTone(win, ms(130), 150, 659, 0.35, 3, 0);
  addTone(win, ms(260), 300, 784, 0.4, 2.5, 0);
  writeFileSync(process.argv[2] + "/sfx_winchime.wav", wav(win));
}
