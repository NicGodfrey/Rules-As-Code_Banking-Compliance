/* Eldoria 99 · 九十九境 —— engine/audio.js (Agent 6)
 * WebAudio 程序化音效与音乐，无任何音频文件。
 * 加载时只挂 G.audio；AudioContext 延迟到首次 unlock()（用户输入后）才创建，
 * 此前所有 sfx/music 调用均为安全 no-op。静音状态持久化 localStorage 'eldoria99_mute'。 */
(function () {
  'use strict';

  var MASTER_VOL = 0.5;              // 主链音量上限（克制，防爆音）
  var SFX_VOL = 0.8;                 // 音效总线
  var MUSIC_VOL = 0.5;               // 音乐总线
  var LEAD_PEAK = 0.17;              // 主旋律（方波）单音峰值
  var BASS_PEAK = 0.3;               // 贝斯（三角波）单音峰值
  var LOOKAHEAD = 0.12;              // 调度器提前量（秒）
  var TICK_MS = 25;                  // 调度器轮询间隔
  var MUTE_KEY = 'eldoria99_mute';

  var ctx = null;                    // AudioContext（unlock 时创建）
  var master = null;                 // 主增益（静音开关作用于此）
  var limiter = null;                // 尾端压限，防多音叠加削波
  var sfxBus = null;
  var musicBus = null;
  var noiseBuf = null;               // 1s 白噪声缓冲（打击乐/噪声音效共用）

  var muted = false;
  try { muted = localStorage.getItem(MUTE_KEY) === '1'; } catch (e) { /* 无 localStorage 环境忽略 */ }

  function ready() { return !!(ctx && master); }

  /* ================= 基础合成工具 ================= */

  function mfreq(m) { return 440 * Math.pow(2, (m - 69) / 12); }

  // 音阶度数 -> MIDI 音高（deg 可为负、可跨八度）
  function degMidi(scale, root, deg) {
    var n = scale.length, oct = Math.floor(deg / n);
    return root + oct * 12 + scale[deg - oct * n];
  }

  function makeNoise() {
    var len = Math.floor(ctx.sampleRate);
    var buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  // 单振荡器 + 指数包络（起止均为 ramp，无爆音）；f1>0 时做频率滑音
  function tone(dest, type, t, dur, peak, f0, f1, slideDur, attack) {
    var o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 > 0) o.frequency.exponentialRampToValueAtTime(f1, t + (slideDur || dur));
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.001), t + (attack || 0.005));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(dest);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  // 滤波噪声爆发（hi-hat / 撞击 / 射击等）
  function noiseBurst(dest, t, dur, peak, ftype, f0, f1, attack, q) {
    var s = ctx.createBufferSource();
    s.buffer = noiseBuf;
    s.loop = true;
    var f = ctx.createBiquadFilter();
    f.type = ftype;
    f.frequency.setValueAtTime(f0, t);
    if (f1 > 0) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    f.Q.value = q || 0.9;
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.001), t + (attack || 0.002));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f);
    f.connect(g);
    g.connect(dest);
    s.start(t, Math.random() * 0.4);
    s.stop(t + dur + 0.05);
  }

  // 总线音量平滑过渡（换曲/静音/淡出共用）
  function ramp(param, v, dur) {
    var t = ctx.currentTime;
    param.cancelScheduledValues(t);
    param.setValueAtTime(Math.max(param.value, 0.0001), t);
    param.linearRampToValueAtTime(v, t + dur);
  }

  /* ================= 音效 ================= */

  var SFX = {
    // 方波快速上滑
    jump: function (t) {
      tone(sfxBus, 'square', t, 0.13, 0.16, 170, 540, 0.11, 0.004);
    },
    // 两个高音叮（经典 B5 -> E6）
    coin: function (t) {
      tone(sfxBus, 'square', t, 0.09, 0.13, 987.8, 0, 0, 0.002);
      tone(sfxBus, 'square', t + 0.085, 0.32, 0.13, 1318.5, 0, 0, 0.002);
    },
    // 三音琶音 + 高八度闪光
    gem: function (t) {
      var fs = [1046.5, 1318.5, 1568];
      for (var i = 0; i < 3; i++) {
        var tt = t + i * 0.07, dur = (i === 2) ? 0.36 : 0.2;
        tone(sfxBus, 'triangle', tt, dur, 0.13, fs[i], 0, 0, 0.004);
        tone(sfxBus, 'sine', tt, dur, 0.05, fs[i] * 2, 0, 0, 0.004);
      }
    },
    // 金属叮当：基频 + 非谐泛音(×2.53) + 高 Q 带通噪声，两次敲击
    key: function (t) {
      var clink = function (tt, f, p) {
        tone(sfxBus, 'square', tt, 0.1, p, f, 0, 0, 0.002);
        tone(sfxBus, 'square', tt, 0.07, p * 0.55, f * 2.53, 0, 0, 0.002);
        noiseBurst(sfxBus, tt, 0.045, 0.07, 'bandpass', 5200, 0, 0.001, 6);
      };
      clink(t, 1560, 0.1);
      clink(t + 0.1, 1170, 0.09);
    },
    // 低沉开锁：低频下滑 + 闷噪声 + 机簧短响，双声闷响
    door: function (t) {
      tone(sfxBus, 'sine', t, 0.34, 0.28, 115, 58, 0.3, 0.006);
      noiseBurst(sfxBus, t, 0.2, 0.16, 'lowpass', 520, 160, 0.004, 0.9);
      tone(sfxBus, 'square', t, 0.1, 0.06, 320, 160, 0.09, 0.003);
      tone(sfxBus, 'sine', t + 0.17, 0.3, 0.24, 88, 48, 0.26, 0.006);
    },
    // 锯齿下滑
    hurt: function (t) {
      tone(sfxBus, 'sawtooth', t, 0.3, 0.18, 430, 130, 0.26, 0.004);
    },
    // 短促噪声啪 + 低频砸地
    stomp: function (t) {
      noiseBurst(sfxBus, t, 0.11, 0.28, 'lowpass', 1100, 240, 0.002, 0.9);
      tone(sfxBus, 'sine', t, 0.13, 0.22, 190, 72, 0.1, 0.003);
    },
    // 短噪声 + 方波下滑
    shoot: function (t) {
      noiseBurst(sfxBus, t, 0.06, 0.15, 'highpass', 1700, 0, 0.001, 0.9);
      tone(sfxBus, 'square', t, 0.1, 0.11, 920, 250, 0.08, 0.002);
    },
    // 弹簧 boing：先坠后弹的频率轨迹，双八度声部
    spring: function (t) {
      var mk = function (type, mul, peak) {
        var o = ctx.createOscillator();
        o.type = type;
        o.frequency.setValueAtTime(380 * mul, t);
        o.frequency.exponentialRampToValueAtTime(150 * mul, t + 0.045);
        o.frequency.exponentialRampToValueAtTime(840 * mul, t + 0.21);
        var g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(peak, t + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
        o.connect(g);
        g.connect(sfxBus);
        o.start(t);
        o.stop(t + 0.3);
      };
      mk('square', 1, 0.14);
      mk('triangle', 0.5, 0.1);
    },
    // 温暖双音（G4 -> D5，附低八度垫底）
    checkpoint: function (t) {
      tone(sfxBus, 'triangle', t, 0.32, 0.15, 392, 0, 0, 0.01);
      tone(sfxBus, 'sine', t, 0.4, 0.08, 196, 0, 0, 0.01);
      tone(sfxBus, 'triangle', t + 0.13, 0.5, 0.15, 587.3, 0, 0, 0.01);
    },
    // 上行小凯旋琶音 C5-E5-G5-C6（末音延长，三角波垫厚）
    win: function (t) {
      var fs = [523.25, 659.25, 784, 1046.5];
      for (var i = 0; i < 4; i++) {
        var tt = t + i * 0.11, dur = (i === 3) ? 0.6 : 0.14;
        tone(sfxBus, 'square', tt, dur, 0.14, fs[i], 0, 0, 0.004);
        tone(sfxBus, 'triangle', tt, dur, 0.07, fs[i] / 2, 0, 0, 0.004);
      }
    },
    // 下行三音，末音长滑落
    die: function (t) {
      tone(sfxBus, 'square', t, 0.13, 0.15, 440, 0, 0, 0.003);
      tone(sfxBus, 'square', t + 0.13, 0.13, 0.15, 330, 0, 0, 0.003);
      tone(sfxBus, 'square', t + 0.26, 0.42, 0.15, 240, 110, 0.38, 0.003);
      tone(sfxBus, 'triangle', t + 0.26, 0.42, 0.08, 120, 55, 0.38, 0.003);
    },
    // UI 短哒
    click: function (t) {
      tone(sfxBus, 'square', t, 0.045, 0.09, 620, 0, 0, 0.001);
    },
  };

  /* ================= 音乐（chiptune 循环） =================
   * 4 套 8 小节底模式（明快/幽暗/神秘/史诗），按世界移调变速复用。
   * 声部：三角波 bass + 方波 lead + 噪声 hi-hat。
   * lead 写法：[音阶度数|null(休止), 十六分音符时值] 顺序铺满 8×16 步。
   * bass 写法：每小节模板 [步位, 相对和弦根音的度数偏移, 时值]，按 chords 逐小节实例化。 */

  var PATTERNS = {
    // 明快（伊奥尼亚/大调，C 调根音）
    bright: {
      scale: [0, 2, 4, 5, 7, 9, 11],
      bassRoot: 48, leadRoot: 72,
      chords: [0, 5, 3, 4, 0, 5, 1, 4],          // C Am F G | C Am Dm G
      bass: [[0, 0, 3], [4, 4, 3], [8, 7, 3], [12, 4, 3]],
      bassLast: [[0, 0, 3], [4, 2, 3], [8, 4, 3], [12, 6, 3]],   // 属七走句回主
      lead: [
        [2, 2], [4, 2], [7, 3], [null, 1], [4, 2], [2, 2], [0, 3], [null, 1],
        [5, 2], [7, 2], [9, 3], [null, 1], [7, 2], [5, 2], [4, 3], [null, 1],
        [3, 2], [5, 2], [8, 3], [null, 1], [7, 2], [5, 2], [3, 3], [null, 1],
        [4, 2], [6, 2], [8, 4], [7, 2], [6, 2], [4, 2], [1, 2],
        [7, 4], [4, 2], [2, 2], [4, 4], [0, 4],
        [5, 4], [7, 2], [9, 2], [7, 4], [5, 4],
        [1, 2], [3, 2], [5, 3], [null, 1], [8, 2], [7, 2], [5, 2], [3, 2],
        [4, 2], [5, 2], [6, 2], [7, 2], [8, 6], [6, 1], [7, 1],
      ],
      hat: [3, 0, 1, 0, 2, 0, 1, 0, 3, 0, 1, 0, 2, 0, 1, 1],
    },
    // 幽暗（自然小调，A 调根音，长音稀疏）
    dark: {
      scale: [0, 2, 3, 5, 7, 8, 10],
      bassRoot: 45, leadRoot: 69,
      chords: [0, 0, 5, 4, 0, 6, 5, 4],          // Am Am F Em | Am G F Em
      bass: [[0, 0, 7], [8, 4, 7]],
      lead: [
        [4, 6], [5, 2], [4, 6], [2, 2],
        [3, 6], [2, 2], [0, 8],
        [5, 4], [7, 4], [5, 4], [4, 4],
        [4, 10], [null, 2], [2, 2], [3, 2],
        [4, 6], [5, 2], [7, 6], [5, 2],
        [6, 4], [5, 4], [3, 4], [2, 4],
        [5, 6], [3, 2], [4, 4], [2, 4],
        [1, 6], [2, 2], [0, 8],
      ],
      hat: [2, 0, 0, 0, 1, 0, 0, 0, 2, 0, 0, 0, 1, 0, 1, 0],
    },
    // 神秘（多利亚，D 调根音，切分漂浮）
    mystic: {
      scale: [0, 2, 3, 5, 7, 9, 10],
      bassRoot: 50, leadRoot: 74,
      chords: [0, 0, 3, 3, 6, 4, 0, 0],          // Dm Dm G G | C Am Dm Dm
      bass: [[0, 0, 5], [6, 7, 2], [8, 4, 5], [14, 7, 2]],
      lead: [
        [0, 4], [2, 4], [4, 4], [5, 4],
        [4, 4], [5, 2], [4, 2], [2, 8],
        [3, 4], [5, 4], [7, 4], [5, 4],
        [4, 2], [3, 2], [4, 2], [5, 2], [4, 8],
        [6, 4], [5, 4], [7, 4], [5, 4],
        [4, 6], [5, 2], [4, 4], [3, 4],
        [2, 4], [4, 4], [5, 4], [7, 4],
        [7, 2], [5, 2], [4, 2], [2, 2], [0, 8],
      ],
      hat: [2, 0, 0, 1, 0, 0, 2, 0, 1, 0, 0, 1, 0, 0, 2, 0],
    },
    // 史诗（小调驱动，八分推进贝斯，旋律大跨度）
    epic: {
      scale: [0, 2, 3, 5, 7, 8, 10],
      bassRoot: 45, leadRoot: 69,
      chords: [0, 5, 3, 4, 0, 5, 6, 4],          // Am F Dm Em | Am F G Em
      bass: [[0, 0, 2], [2, 0, 2], [4, 0, 2], [6, 0, 2], [8, 0, 2], [10, 7, 2], [12, 0, 2], [14, 4, 2]],
      lead: [
        [0, 4], [2, 2], [3, 2], [4, 6], [3, 1], [2, 1],
        [2, 4], [3, 2], [4, 2], [5, 6], [null, 2],
        [3, 4], [5, 2], [4, 2], [3, 4], [2, 4],
        [4, 8], [2, 2], [3, 2], [4, 4],
        [7, 4], [4, 2], [5, 2], [7, 6], [8, 2],
        [9, 4], [8, 2], [7, 2], [5, 4], [7, 4],
        [6, 4], [8, 2], [6, 2], [4, 4], [3, 2], [2, 2],
        [4, 6], [2, 2], [1, 4], [4, 4],
      ],
      hat: [3, 0, 2, 1, 3, 0, 2, 1, 3, 0, 2, 1, 3, 1, 2, 2],
    },
  };

  // 世界 -> 模式/移调(半音)/速度/摇摆/收敛
  var WORLDS = {
    1: { pat: 'bright', semi: 0, bpm: 112 },                  // 明快 C 大调
    2: { pat: 'dark', semi: 0, bpm: 80 },                     // 幽暗小调·慢
    3: { pat: 'mystic', semi: 0, bpm: 100 },                  // 神秘多利亚
    4: { pat: 'dark', semi: -3, bpm: 94, swing: 0.17 },       // 阴郁摇摆
    5: { pat: 'bright', semi: 12, bpm: 88, soft: true },      // 清冷高音（上移八度、音量收敛）
    6: { pat: 'epic', semi: 5, bpm: 142 },                    // 热烈快板
    7: { pat: 'mystic', semi: -5, bpm: 72 },                  // 深邃缓慢
    8: { pat: 'bright', semi: 7, bpm: 120, lv: 0.9 },         // 飘逸大调
    9: { pat: 'epic', semi: 0, bpm: 132 },                    // 史诗小调·快
  };

  var songs = {};   // world -> 编译后歌曲缓存

  // 把模式 + 世界配置编译为逐步（16 分音符）事件表
  function compile(world) {
    var conf = WORLDS[world], pat = PATTERNS[conf.pat];
    var scale = pat.scale, bars = pat.chords.length, total = bars * 16;
    var s16 = 15 / conf.bpm;                    // 一个十六分音符的秒数
    var lead = new Array(total), bass = new Array(total);
    var i, pos = 0;
    for (i = 0; i < pat.lead.length; i++) {
      var ev = pat.lead[i];
      if (ev[0] !== null && pos < total) {
        lead[pos] = { f: mfreq(degMidi(scale, pat.leadRoot + conf.semi, ev[0])), d: Math.max(0.06, ev[1] * s16 * 0.92) };
      }
      pos += ev[1];
    }
    for (var b = 0; b < bars; b++) {
      var tpl = (b === bars - 1 && pat.bassLast) ? pat.bassLast : pat.bass;
      var croot = pat.chords[b];
      for (i = 0; i < tpl.length; i++) {
        bass[b * 16 + tpl[i][0]] = {
          f: mfreq(degMidi(scale, pat.bassRoot + conf.semi, croot + tpl[i][1])),
          d: Math.max(0.06, tpl[i][2] * s16 * 0.9),
        };
      }
    }
    return {
      bpm: conf.bpm, swing: conf.swing || 0, total: total,
      lead: lead, bass: bass, hat: pat.hat,
      leadVol: (conf.lv || 1) * (conf.soft ? 0.62 : 1),
      bassVol: conf.soft ? 0.8 : 1,
      hatVol: conf.soft ? 0.55 : 1,
    };
  }

  function getSong(w) {
    if (!(w in songs)) {
      try { songs[w] = compile(w); } catch (e) { songs[w] = null; }
    }
    return songs[w];
  }

  /* ---------- lookahead 调度器 ---------- */

  var mus = { world: 0, song: null, timer: 0, step: 0, nextTime: 0 };

  function stepDur(song, step) {
    var base = 15 / song.bpm;
    if (!song.swing) return base;
    return (step % 2 === 0) ? base * (1 + song.swing) : base * (1 - song.swing);
  }

  function scheduleStep(song, step, t) {
    var ev = song.lead[step];
    if (ev) tone(musicBus, 'square', t, ev.d, LEAD_PEAK * song.leadVol, ev.f, 0, 0, 0.006);
    ev = song.bass[step];
    if (ev) tone(musicBus, 'triangle', t, ev.d, BASS_PEAK * song.bassVol, ev.f, 0, 0, 0.008);
    var p16 = step % 16;
    var v = song.hat[p16];
    if (step >= song.total - 16 && p16 >= 12) v = Math.max(v, 2);   // 每循环末小节小加花
    if (v) {
      var hp = (v === 3 ? 0.085 : v === 2 ? 0.06 : 0.038) * song.hatVol;
      noiseBurst(musicBus, t, v === 3 ? 0.07 : 0.035, hp, 'highpass', 6200, 0, 0.001, 0.8);
    }
  }

  function tick() {
    if (!ready() || !mus.song) return;
    try {
      var now = ctx.currentTime;
      if (mus.nextTime < now - 0.1) mus.nextTime = now + 0.03;   // 后台节流后重新对齐，避免补音爆发
      while (mus.nextTime < now + LOOKAHEAD) {
        scheduleStep(mus.song, mus.step, mus.nextTime);
        mus.nextTime += stepDur(mus.song, mus.step);
        mus.step = (mus.step + 1) % mus.song.total;
      }
    } catch (e) {
      clearInterval(mus.timer);
      mus.timer = 0;
    }
  }

  function beginSong(w) {
    var song = getSong(w);
    if (!song) return;
    mus.song = song;
    mus.step = 0;
    mus.nextTime = ctx.currentTime + 0.06;
    ramp(musicBus.gain, MUSIC_VOL, 0.2);
    if (!mus.timer) mus.timer = setInterval(tick, TICK_MS);
  }

  /* ================= 公开 API ================= */

  function unlock() {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!ctx) {
        ctx = new AC();
        limiter = ctx.createDynamicsCompressor();
        try {
          limiter.threshold.value = -14;
          limiter.knee.value = 18;
          limiter.ratio.value = 6;
          limiter.attack.value = 0.004;
          limiter.release.value = 0.2;
        } catch (e2) { /* 老实现只读属性时忽略 */ }
        limiter.connect(ctx.destination);
        master = ctx.createGain();
        master.gain.value = muted ? 0 : MASTER_VOL;
        master.connect(limiter);
        sfxBus = ctx.createGain();
        sfxBus.gain.value = SFX_VOL;
        sfxBus.connect(master);
        musicBus = ctx.createGain();
        musicBus.gain.value = MUSIC_VOL;
        musicBus.connect(master);
        noiseBuf = makeNoise();
      }
      if (ctx.state !== 'running' && ctx.resume) {
        var p = ctx.resume();
        if (p && p.catch) p.catch(function () {});
      }
      // 解锁前若已请求过 music(world)，此刻补开
      if (mus.world && !mus.timer) beginSong(mus.world);
    } catch (e) { /* 音频不可用不影响游戏 */ }
  }

  function sfx(name) {
    if (!ready()) return;
    var fn = SFX[name];
    if (!fn) return;
    try { fn(ctx.currentTime + 0.005); } catch (e) { /* 静默 */ }
  }

  function music(world) {
    var w = Math.floor(Number(world));
    if (!(w >= 1 && w <= 9)) return;
    if (!ready()) { mus.world = w; return; }        // 记住请求，unlock 后自动开播
    if (w === mus.world && mus.timer) return;       // 同世界重复调用不重启
    try {
      var switching = !!mus.timer;
      mus.world = w;
      if (switching) {
        // 无缝切换：沿用同一调度时间轴，仅换歌并回到曲首
        var song = getSong(w);
        if (!song) return;
        mus.song = song;
        mus.step = 0;
        ramp(musicBus.gain, MUSIC_VOL, 0.2);
      } else {
        beginSong(w);
      }
    } catch (e) { /* 静默 */ }
  }

  function stopMusic() {
    mus.world = 0;
    mus.song = null;
    if (mus.timer) {
      clearInterval(mus.timer);
      mus.timer = 0;
    }
    if (ready()) {
      try { ramp(musicBus.gain, 0.0001, 0.35); } catch (e) { /* 静默 */ }
    }
  }

  function toggleMute() {
    muted = !muted;
    api.muted = muted;
    try { localStorage.setItem(MUTE_KEY, muted ? '1' : '0'); } catch (e) { /* 静默 */ }
    if (ready()) {
      try { ramp(master.gain, muted ? 0 : MASTER_VOL, 0.08); } catch (e2) { /* 静默 */ }
    }
    return muted;
  }

  var api = {
    muted: muted,
    unlock: unlock,
    sfx: sfx,
    music: music,
    stopMusic: stopMusic,
    toggleMute: toggleMute,
  };

  window.G = window.G || {};
  window.G.audio = api;
})();
