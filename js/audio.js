// 音频管理：语音播报 + 分层音效 + 氛围底噪，全部本地资源（预生成 mp3）。
const VOICE_FILES = {
  welcome: "audio/voice/welcome.mp3",
  quick: "audio/voice/quick.mp3",
  your_turn: "audio/voice/your_turn.mp3",
  chal_ok: "audio/voice/chal_ok.mp3",
  chal_fail: "audio/voice/chal_fail.mp3",
  punish: "audio/voice/punish.mp3",
  safe: "audio/voice/safe.mp3",
  boom: "audio/voice/boom.mp3",
  win: "audio/voice/win.mp3",
  lose: "audio/voice/lose.mp3",
  target_1: "audio/voice/target_1.mp3",
  target_2: "audio/voice/target_2.mp3",
  target_3: "audio/voice/target_3.mp3",
  new_round: "audio/voice/new_round.mp3",
  force: "audio/voice/force.mp3",
  start: "audio/voice/start.mp3",
  // 当前三角色（laodun/huniu/houqi）暂无预录专属语音，缺键时回退到文字气泡。
};

const SFX_FILES = {
  boom: "audio/voice/sfx_boom.mp3",
  puff: "audio/voice/sfx_puff.mp3",
  fizz: "audio/voice/sfx_fizz.mp3",
  heart: "audio/voice/sfx_heart.mp3",
  paper: "audio/voice/sfx_paper.mp3",
  thump: "audio/voice/sfx_thump.mp3",
  stamp: "audio/voice/sfx_stamp.mp3",
  sweep: "audio/voice/sfx_sweep.mp3",
  deal: "audio/voice/sfx_deal.mp3",
  pop: "audio/voice/sfx_pop.mp3",
  click: "audio/voice/sfx_click.mp3",
  winchime: "audio/voice/sfx_winchime.mp3",
};

const AMBIENCE_FILE = "audio/voice/sfx_ambience.mp3";

export class AudioManager {
  constructor() {
    this.voiceCtx = null;
    this.voiceItem = null;
    this.voiceCleanup = null;
    this.voiceQueue = [];
    this.sfx = {};
    this.ambience = null;
    this.voiceEnabled = true;
    this.lastVoiceKey = "";
    this.lastVoiceAt = 0;
    this.unlocked = false;
    this.heartTimer = 0;
    this.fizzTimer = 0;
  }

  _make(file, loop = false, onError = null) {
    const ctx = wx.createInnerAudioContext({ useWebAudioImplement: false });
    ctx.src = file;
    ctx.loop = loop;
    ctx.onError((e) => {
      console.warn("[audio] error", file, e && e.errMsg);
      if (onError) onError(e);
    });
    return ctx;
  }

  unlock() {
    if (this.unlocked) return;
    this.unlocked = true;
    // 首次手势后才真正播氛围音，避免被系统静默拦截
    this.startAmbience();
  }

  _ensureSfx(key) {
    if (this.sfx[key]) return;
    const file = SFX_FILES[key];
    if (!file) return;
    this.sfx[key] = this._make(file);
  }

  /** 除夕夜氛围底噪：低声循环，音量压在 15%。 */
  startAmbience() {
    if (this.ambience) return;
    try {
      this.ambience = this._make(AMBIENCE_FILE, true);
      this.ambience.volume = 0.15;
      this.ambience.play();
    } catch {
      this.ambience = null;
    }
  }

  /** 播报语音：默认按队列顺序播放；interrupt=true 时立刻打断当前句并清空排队。
   *  同一句 1.2s 内不重复；单条最长按 9s 兜底放行，避免 onEnded 丢失卡死队列。 */
  say(key, opts = {}) {
    if (!this.voiceEnabled) return;
    const file = VOICE_FILES[key];
    if (!file) return;
    this.unlock();
    const now = Date.now();
    if (this.lastVoiceKey === key && now - this.lastVoiceAt < 1200) return;
    if (this.voiceItem && this.voiceItem.key === key) return;
    if (this.voiceQueue.some((q) => q.key === key)) return;
    this.lastVoiceKey = key;
    this.lastVoiceAt = now;
    if (opts.interrupt) {
      this.voiceQueue.length = 0;
      this._stopVoiceNow();
      this._playItem({ key, file });
      return;
    }
    const push = () => {
      if (!this.voiceEnabled) return;
      this.voiceQueue.push({ key, file });
      this._drainVoice();
    };
    if (opts.delay) setTimeout(push, opts.delay);
    else push();
  }

  _drainVoice() {
    if (this.voiceItem) return;
    const next = this.voiceQueue.shift();
    if (!next) return;
    this._playItem(next);
  }

  _playItem(item) {
    this._stopVoiceNow();
    try {
      let ended = false;
      const finish = () => {
        if (ended) return;
        ended = true;
        this._finishVoice(item);
      };
      const timer = setTimeout(finish, 9000);
      if (timer.unref) timer.unref();
      let ctx = null;
      const cleanup = () => {
        ended = true;
        clearTimeout(timer);
        if (ctx) {
          try {
            ctx.stop();
          } catch {
            /* ignore */
          }
          try {
            ctx.destroy && ctx.destroy();
          } catch {
            /* ignore */
          }
        }
      };
      ctx = this._make(item.file, false, finish);
      if (ctx.onEnded) ctx.onEnded(finish);
      this.voiceCtx = ctx;
      this.voiceCleanup = cleanup;
      this.voiceItem = item;
      ctx.play();
      // 无 onEnded 的环境（如冒烟测试 mock）直接完成，避免队列卡住
      if (!ctx.onEnded) finish();
    } catch {
      this._stopVoiceNow();
      this._drainVoice();
    }
  }

  _finishVoice(item) {
    if (this.voiceItem !== item) return;
    this._stopVoiceNow();
    this._drainVoice();
  }

  _stopVoiceNow() {
    const cleanup = this.voiceCleanup;
    this.voiceCleanup = null;
    this.voiceItem = null;
    this.voiceCtx = null;
    if (cleanup) cleanup();
  }

  voiceExists(key) {
    return !!VOICE_FILES[key];
  }

  play(key) {
    if (!SFX_FILES[key]) return;
    this._ensureSfx(key);
    const ctx = this.sfx[key];
    if (!ctx) return;
    try {
      ctx.stop();
      ctx.currentTime = 0;
      ctx.play();
    } catch {
      /* ignore */
    }
  }

  /** 守岁灯倒计时：灯芯燃响 + 越来越快的心跳低音鼓。 */
  startFuse(ms) {
    this.stopFuse();
    this.play("fizz");
    // 900ms 内保持导火索声，之后归零
    this.fizzTimer = setTimeout(() => {
      this.fizzTimer = 0;
    }, ms);
    const beat = (at) => {
      this.heartTimer = setTimeout(() => {
        this.heartTimer = 0;
        if (Date.now() > this._fuseEnd) return;
        this.play("heart");
        beat(this._fuseEnd - Date.now() < 1000 ? 320 : 460);
      }, at);
    };
    const now = Date.now();
    this._fuseEnd = now + ms;
    beat(120);
  }

  stopFuse() {
    if (this.heartTimer) {
      clearTimeout(this.heartTimer);
      this.heartTimer = 0;
    }
    if (this.fizzTimer) {
      clearTimeout(this.fizzTimer);
      this.fizzTimer = 0;
    }
    this._fuseEnd = 0;
  }

  stopVoice() {
    this.voiceQueue.length = 0;
    this._stopVoiceNow();
  }

  toggleVoice() {
    this.voiceEnabled = !this.voiceEnabled;
    if (!this.voiceEnabled) this.stopVoice();
    return this.voiceEnabled;
  }

  dispose() {
    this.stopVoice();
    this.stopFuse();
    if (this.ambience) {
      try {
        this.ambience.stop();
        this.ambience.destroy && this.ambience.destroy();
      } catch {
        /* ignore */
      }
    }
  }
}

/** 震动编排：轻/重短震 + 长震，真机上生效，模拟器/不支持时静默。 */
export const Haptic = {
  light() {
    try {
      wx.vibrateShort({ type: "light" });
    } catch {
      /* ignore */
    }
  },
  heavy() {
    try {
      wx.vibrateShort({ type: "heavy" });
    } catch {
      /* ignore */
    }
  },
  long() {
    try {
      wx.vibrateLong();
    } catch {
      /* ignore */
    }
  },
};

export { VOICE_FILES, SFX_FILES, AMBIENCE_FILE };
