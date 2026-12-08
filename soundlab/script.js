(function () {
  'use strict';

  // === 主画布 ===
  const canvas = document.getElementById('stage-canvas');
  const ctx = canvas.getContext('2d', { alpha: false });

  // 固定分辨率离屏瀑布频谱画布（永不随窗口 resize 或面板切换清空！）
  const WF_WIDTH = 1024;
  const WF_HEIGHT = 540;
  const wfCanvas = document.createElement('canvas');
  wfCanvas.width = WF_WIDTH;
  wfCanvas.height = WF_HEIGHT;
  const wfCtx = wfCanvas.getContext('2d', { alpha: false });
  wfCtx.fillStyle = '#040612';
  wfCtx.fillRect(0, 0, WF_WIDTH, WF_HEIGHT);

  // === DOM 引用 ===
  const startOverlay = document.getElementById('start-overlay');
  const dropOverlay = document.getElementById('drop-overlay');
  const hudTopWrap = document.getElementById('hud-top-wrap');
  const controlDock = document.getElementById('control-dock');
  const mobileDockBar = document.getElementById('mobile-dock-bar');
  const mixerBackdrop = document.getElementById('mixer-backdrop');
  const spectrumStyleBar = document.getElementById('spectrum-style-bar');
  const btnExitZen = document.getElementById('btn-exit-zen');

  const waterfallSplitter = document.getElementById('waterfall-splitter');
  const splitterRatioBadge = document.getElementById('splitter-ratio-badge');

  const btnMobilePlay = document.getElementById('btn-mobile-play');
  const btnMobileMixer = document.getElementById('btn-mobile-mixer');
  const btnMixerClose = document.getElementById('btn-mixer-close');
  const mobileSourceTag = document.getElementById('mobile-source-tag');
  const mobileStatusText = document.getElementById('mobile-status-text');

  const beatLed = document.getElementById('beat-led');
  const telFreq = document.getElementById('tel-freq');
  const telDb = document.getElementById('tel-db');
  const telFps = document.getElementById('tel-fps');

  const synthPresetEl = document.getElementById('synth-preset');
  const btnPlayToggle = document.getElementById('btn-play-toggle');
  const fileInput = document.getElementById('audio-file-input');
  const btnPickFile = document.getElementById('btn-pick-file');
  const btnFilePlay = document.getElementById('btn-file-play');
  const trackNameEl = document.getElementById('track-name');
  const trackSeek = document.getElementById('track-seek');
  const micStatusEl = document.getElementById('mic-status');
  const btnMicToggle = document.getElementById('btn-mic-toggle');

  const ctrlBpm = document.getElementById('ctrl-bpm');
  const valBpm = document.getElementById('val-bpm');
  const ctrlCutoff = document.getElementById('ctrl-cutoff');
  const valCutoff = document.getElementById('val-cutoff');
  const ctrlGain = document.getElementById('ctrl-gain');
  const valGain = document.getElementById('val-gain');
  const ctrlVol = document.getElementById('ctrl-vol');
  const valVol = document.getElementById('val-vol');

  // === 配色主题 ===
  const PALETTES = {
    cyber:  { bg: '#040612', c1: '#38bdf8', c2: '#818cf8', c3: '#c084fc', c4: '#2dd4bf', rgb1: [56, 189, 248], rgb2: [192, 132, 252], rgb3: [45, 212, 191] },
    sunset: { bg: '#0d0514', c1: '#fb7185', c2: '#f97316', c3: '#facc15', c4: '#e879f9', rgb1: [251, 113, 133], rgb2: [250, 204, 21], rgb3: [232, 121, 249] },
    matrix: { bg: '#020d0a', c1: '#2dd4bf', c2: '#34d399', c3: '#a3e635', c4: '#38bdf8', rgb1: [45, 212, 191], rgb2: [52, 211, 153], rgb3: [163, 230, 53] },
    plasma: { bg: '#0e0411', c1: '#f97316', c2: '#ec4899', c3: '#a855f7', c4: '#fde047', rgb1: [249, 115, 22], rgb2: [236, 72, 153], rgb3: [253, 224, 71] }
  };

  const SPECTRUM_STYLES = ['wave', 'step', 'segments', 'mirror'];
  const SPLIT_STORAGE_KEY = 'soundlab_waterfall_split_ratio';
  const DEFAULT_SPLIT_RATIO = 0.40;
  const MIN_SPLIT_RATIO = 0.15;
  const MAX_SPLIT_RATIO = 0.85;

  function loadSavedSplitRatio() {
    try {
      const raw = parseFloat(localStorage.getItem(SPLIT_STORAGE_KEY));
      if (Number.isFinite(raw)) {
        return Math.min(MAX_SPLIT_RATIO, Math.max(MIN_SPLIT_RATIO, raw));
      }
    } catch (_) {}
    return DEFAULT_SPLIT_RATIO;
  }

  function saveSplitRatio(val) {
    try {
      localStorage.setItem(SPLIT_STORAGE_KEY, val.toFixed(4));
    } catch (_) {}
  }

  const state = {
    mode: 'terrain',         // terrain | orbital | waterfall
    spectrumStyle: 'wave',   // wave | step | segments | mirror
    source: 'synth',         // synth | file | mic
    paletteKey: 'cyber',
    zen: false,
    mixerOpen: false,
    splitRatio: loadSavedSplitRatio(),
    draggingSplit: false,
    gain: 1.3,
    bpm: 112,
    cutoff: 4200,
    volume: 0.65,
    synthPlaying: false,
    synthPreset: 'synthwave',
    bassEnergy: 0,
    prevBass: 0,
    beatPulse: 0
  };

  // === Web Audio 节点图 ===
  let audioCtx = null;
  let masterFilter = null;
  let masterGain = null;
  let analyser = null;
  let freqData = null;
  let timeData = null;
  let envFreq = null;

  let synthTimer = null;
  let synthStep = 0;
  let audioEl = null;
  let fileSourceNode = null;
  let micStream = null;
  let micSourceNode = null;

  // 视口尺寸
  let W = window.innerWidth;
  let H = window.innerHeight;
  let DPR = Math.min(window.devicePixelRatio || 1, 2);

  function isMobileLayout() {
    return window.innerWidth <= 1024;
  }

  // 1. 3D 音频山脉缓冲
  const TERRAIN_ROWS = 28;
  const TERRAIN_COLS = 44;
  const terrainHistory = Array.from({ length: TERRAIN_ROWS }, () => new Float32Array(TERRAIN_COLS));
  const terrainRawRow = new Float32Array(TERRAIN_COLS);
  const terrainSmoothRow = new Float32Array(TERRAIN_COLS);
  let terrainScrollAccum = 0;

  // 2. 全息频谱平滑曲线 & 段落柱状峰值帽
  const SPEC_BINS = 128;
  const specBufA = new Float32Array(SPEC_BINS);
  const specBufB = new Float32Array(SPEC_BINS);
  const SEG_COLS = 48;
  const segPeaks = new Float32Array(SEG_COLS);

  // 3. 星环粒子流场
  const PARTICLE_COUNT = window.innerWidth <= 768 ? 650 : 1100;
  const particles = [];
  const RING_BARS = 120;
  const ringRaw = new Float32Array(RING_BARS);
  const ringSmooth = new Float32Array(RING_BARS);

  function initParticles() {
    particles.length = 0;
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      particles.push({
        angle: Math.random() * Math.PI * 2,
        radius: 70 + Math.random() * Math.max(W, H) * 0.48,
        speed: (0.0018 + Math.random() * 0.0052) * (Math.random() < 0.5 ? 1 : -1),
        radialVel: 0,
        size: 1 + Math.random() * 2.1,
        hueSlot: i % 3
      });
    }
  }

  // 同步移动端极简底栏状态
  function syncMobileDockStatus() {
    if (state.source === 'synth') {
      mobileSourceTag.textContent = '合成器';
      const opt = synthPresetEl.options[synthPresetEl.selectedIndex];
      mobileStatusText.textContent = opt ? opt.textContent.split('·')[0].trim() : 'Cyber Synthwave';
      btnMobilePlay.textContent = state.synthPlaying ? '❚❚' : '▶';
    } else if (state.source === 'file') {
      mobileSourceTag.textContent = '本地音乐';
      mobileStatusText.textContent = trackNameEl.textContent || '未选择音频';
      btnMobilePlay.textContent = (audioEl && !audioEl.paused) ? '❚❚' : '▶';
    } else {
      mobileSourceTag.textContent = '麦克风';
      mobileStatusText.textContent = micStatusEl.textContent || '麦克风收音';
      btnMobilePlay.textContent = micStream ? '❚❚' : '🎙';
    }
  }

  function setMixerOpen(open) {
    state.mixerOpen = Boolean(open) && isMobileLayout();
    controlDock.classList.toggle('mobile-open', state.mixerOpen);
    mixerBackdrop.classList.toggle('hidden', !state.mixerOpen);
    btnMobileMixer.classList.toggle('active', state.mixerOpen);
  }

  // 计算全息波形频谱的安全上下边界与分界线 Y（兼容桌面/移动端/纯享模式）
  function getWaterfallBounds() {
    let topPad = 24;
    let bottomBound = H - 24;

    if (!state.zen) {
      const topRect = hudTopWrap.getBoundingClientRect();
      if (topRect.bottom > 0) {
        topPad = Math.ceil(topRect.bottom) + 10;
      } else {
        topPad = isMobileLayout() ? 132 : 114;
      }

      const dockEl = isMobileLayout() ? mobileDockBar : controlDock;
      const dockRect = dockEl.getBoundingClientRect();
      if (dockRect.top > topPad + 80) {
        bottomBound = Math.floor(dockRect.top) - 10;
      }
    }

    if (bottomBound - topPad < 140) {
      topPad = Math.min(topPad, H * 0.25);
      bottomBound = Math.max(bottomBound, H * 0.85);
    }

    const usableH = Math.max(120, bottomBound - topPad);
    const splitY = Math.round(topPad + usableH * state.splitRatio);
    return { topPad, bottomBound, usableH, splitY };
  }

  function syncSplitterPosition() {
    if (state.mode !== 'waterfall') {
      waterfallSplitter.classList.add('hidden');
      return;
    }
    waterfallSplitter.classList.remove('hidden');
    const { splitY } = getWaterfallBounds();
    waterfallSplitter.style.top = `${splitY}px`;
    const upperPct = Math.round(state.splitRatio * 100);
    const lowerPct = 100 - upperPct;
    splitterRatioBadge.textContent = `频谱 ${upperPct}% · 瀑布 ${lowerPct}%`;
  }

  // 窗口大小变化仅调整主展示画布，绝不重置 wfCanvas 瀑布历史！
  function resize() {
    W = window.innerWidth;
    H = window.innerHeight;
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(W * DPR);
    canvas.height = Math.floor(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (!particles.length) initParticles();
    if (!isMobileLayout() && state.mixerOpen) setMixerOpen(false);
    syncSplitterPosition();
  }

  // === 信号平滑工具 ===
  function smooth1D(src, dst, passes, wrap = false) {
    const n = src.length;
    const tmp = new Float32Array(n);
    for (let i = 0; i < n; i++) dst[i] = src[i];

    for (let p = 0; p < passes; p++) {
      for (let i = 0; i < n; i++) {
        const idx = (k) => {
          if (wrap) return (k + n) % n;
          return k < 0 ? 0 : (k >= n ? n - 1 : k);
        };
        tmp[i] =
          dst[idx(i - 2)] * 0.12 +
          dst[idx(i - 1)] * 0.23 +
          dst[i]          * 0.30 +
          dst[idx(i + 1)] * 0.23 +
          dst[idx(i + 2)] * 0.12;
      }
      for (let i = 0; i < n; i++) dst[i] = tmp[i];
    }
  }

  function traceSmoothBezier(c, xs, ys, count) {
    if (count < 2) return;
    c.moveTo(xs[0], ys[0]);
    for (let i = 1; i < count - 1; i++) {
      const midX = (xs[i] + xs[i + 1]) * 0.5;
      const midY = (ys[i] + ys[i + 1]) * 0.5;
      c.quadraticCurveTo(xs[i], ys[i], midX, midY);
    }
    c.lineTo(xs[count - 1], ys[count - 1]);
  }

  // === 初始化 WebAudio 引擎 ===
  function ensureAudio() {
    if (audioCtx) {
      if (audioCtx.state === 'suspended') audioCtx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    audioCtx = new AC();

    masterFilter = audioCtx.createBiquadFilter();
    masterFilter.type = 'lowpass';
    masterFilter.frequency.value = state.cutoff;
    masterFilter.Q.value = 1.4;

    masterGain = audioCtx.createGain();
    masterGain.gain.value = state.volume;

    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.54;

    masterFilter.connect(masterGain);
    masterGain.connect(analyser);
    analyser.connect(audioCtx.destination);

    freqData = new Uint8Array(analyser.frequencyBinCount);
    timeData = new Uint8Array(analyser.fftSize);
    envFreq = new Float32Array(analyser.frequencyBinCount);
  }

  // === 内置实时 WebAudio 合成器 ===
  const PRESET_PATTERNS = {
    synthwave: {
      bpm: 112,
      bass: [55, 55, 65.41, 55, 73.42, 73.42, 65.41, 49],
      arp: [220, 261.63, 329.63, 392, 440, 392, 329.63, 261.63, 293.66, 349.23, 440, 523.25, 440, 349.23, 329.63, 261.63],
      kick: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0],
      hat:  [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 1]
    },
    pulse: {
      bpm: 128,
      bass: [65.41, 0, 65.41, 77.78, 87.31, 0, 98, 77.78],
      arp: [261.63, 311.13, 392, 523.25, 392, 311.13, 349.23, 466.16, 523.25, 622.25, 523.25, 466.16, 392, 349.23, 311.13, 261.63],
      kick: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1],
      hat:  [0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 1, 1, 1, 1]
    },
    ambient: {
      bpm: 82,
      bass: [110, 0, 0, 0, 87.31, 0, 0, 0],
      arp: [329.63, 0, 440, 493.88, 0, 587.33, 659.25, 0, 523.25, 0, 440, 392, 0, 329.63, 293.66, 0],
      kick: [1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0],
      hat:  [0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1, 0]
    }
  };

  function playKick(t) {
    const osc = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(150, t);
    osc.frequency.exponentialRampToValueAtTime(36, t + 0.14);
    g.gain.setValueAtTime(0.88, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    osc.connect(g);
    g.connect(masterFilter);
    osc.start(t);
    osc.stop(t + 0.25);
  }

  function playHiHat(t) {
    const len = Math.floor(audioCtx.sampleRate * 0.042);
    const buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.25));
    const src = audioCtx.createBufferSource();
    src.buffer = buf;
    const hp = audioCtx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 6500;
    const g = audioCtx.createGain();
    g.gain.setValueAtTime(0.2, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.042);
    src.connect(hp);
    hp.connect(g);
    g.connect(masterGain);
    src.start(t);
  }

  function playTone(freq, t, dur, type, vol, pan = 0) {
    if (!freq) return;
    const osc = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    const panner = audioCtx.createStereoPanner ? audioCtx.createStereoPanner() : null;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    osc.connect(g);
    if (panner) {
      panner.pan.setValueAtTime(pan, t);
      g.connect(panner);
      panner.connect(masterFilter);
    } else {
      g.connect(masterFilter);
    }
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  function stopSynth() {
    state.synthPlaying = false;
    if (synthTimer) {
      clearInterval(synthTimer);
      synthTimer = null;
    }
    btnPlayToggle.textContent = '▶';
    syncMobileDockStatus();
  }

  function startSynth() {
    ensureAudio();
    stopSynth();
    state.synthPlaying = true;
    btnPlayToggle.textContent = '❚❚';
    syncMobileDockStatus();

    const stepMs = () => (60 / state.bpm / 4) * 1000;
    const tick = () => {
      if (!state.synthPlaying || !audioCtx) return;
      const p = PRESET_PATTERNS[state.synthPreset] || PRESET_PATTERNS.synthwave;
      const now = audioCtx.currentTime;
      const step16 = synthStep % 16;
      const step8 = Math.floor(step16 / 2);

      if (p.kick[step16]) playKick(now);
      if (p.hat[step16]) playHiHat(now);
      if (step16 % 2 === 0 && p.bass[step8]) {
        playTone(p.bass[step8], now, 0.28, 'sawtooth', 0.26, -0.14);
      }
      if (p.arp[step16]) {
        const pan = Math.sin(synthStep * 0.6) * 0.65;
        playTone(p.arp[step16], now, state.synthPreset === 'ambient' ? 0.52 : 0.2, 'triangle', 0.2, pan);
      }
      synthStep++;
    };

    tick();
    synthTimer = setInterval(tick, stepMs());
  }

  function restartSynthClockIfRunning() {
    if (state.source === 'synth' && state.synthPlaying) {
      startSynth();
    }
  }

  // === 本地音频文件 ===
  function setupFileAudio(file) {
    if (!file) return;
    ensureAudio();
    stopSynth();
    stopMic();

    if (!audioEl) {
      audioEl = new Audio();
      audioEl.crossOrigin = 'anonymous';
      fileSourceNode = audioCtx.createMediaElementSource(audioEl);
      fileSourceNode.connect(masterFilter);

      audioEl.addEventListener('timeupdate', () => {
        if (audioEl.duration) {
          trackSeek.value = (audioEl.currentTime / audioEl.duration) * 100;
        }
      });
      audioEl.addEventListener('ended', () => {
        btnFilePlay.textContent = '▶';
        syncMobileDockStatus();
      });
    }

    const url = URL.createObjectURL(file);
    audioEl.src = url;
    audioEl.play().then(() => {
      btnFilePlay.textContent = '❚❚';
      syncMobileDockStatus();
    }).catch(() => {});
    trackNameEl.textContent = file.name;
    switchSourceUI('file');
  }

  // === 麦克风实时收音 ===
  function stopMic() {
    if (micSourceNode) {
      try { micSourceNode.disconnect(); } catch (_) {}
      micSourceNode = null;
    }
    if (micStream) {
      micStream.getTracks().forEach(t => t.stop());
      micStream = null;
    }
    syncMobileDockStatus();
  }

  async function startMic() {
    ensureAudio();
    stopSynth();
    if (audioEl) audioEl.pause();
    stopMic();

    micStatusEl.textContent = '请求麦克风权限…';
    syncMobileDockStatus();
    try {
      micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micSourceNode = audioCtx.createMediaStreamSource(micStream);
      micSourceNode.connect(analyser);
      micStatusEl.textContent = '🎙 收音中';
    } catch (_) {
      micStatusEl.textContent = '无麦克风权限或设备';
    }
    syncMobileDockStatus();
  }

  // === UI 状态切换 ===
  function switchSourceUI(src) {
    state.source = src;
    document.querySelectorAll('.src-btn').forEach(b => b.classList.toggle('active', b.dataset.source === src));
    document.getElementById('synth-sub').classList.toggle('hidden', src !== 'synth');
    document.getElementById('file-sub').classList.toggle('hidden', src !== 'file');
    document.getElementById('mic-sub').classList.toggle('hidden', src !== 'mic');
    document.getElementById('knob-bpm-wrap').style.opacity = src === 'synth' ? '1' : '0.35';
    syncMobileDockStatus();
  }

  function switchMode(mode) {
    state.mode = mode;
    document.querySelectorAll('.mode-tab').forEach(b => b.classList.toggle('active', b.dataset.mode === mode));
    spectrumStyleBar.classList.toggle('hidden', mode !== 'waterfall');
    ctx.fillStyle = PALETTES[state.paletteKey].bg;
    ctx.fillRect(0, 0, W, H);
    requestAnimationFrame(syncSplitterPosition);
  }

  function switchSpectrumStyle(styleKey) {
    state.spectrumStyle = styleKey;
    document.querySelectorAll('.style-pill').forEach(p => {
      p.classList.toggle('active', p.dataset.style === styleKey);
    });
  }

  function dismissStartOverlay() {
    startOverlay.classList.add('fade-out');
  }

  // === 高响应音频分析 ===
  function analyzeAudio(dt) {
    if (!analyser || !freqData) return { peakHz: 0, db: -60, avg: 0, bass: 0, mid: 0, high: 0 };

    analyser.getByteFrequencyData(freqData);
    analyser.getByteTimeDomainData(timeData);

    const len = freqData.length;
    const attack = 1 - Math.exp(-dt * 28);
    const release = 1 - Math.exp(-dt * 11);

    let maxVal = 0, maxIdx = 0;
    let sum = 0, bassSum = 0, midSum = 0, highSum = 0;

    for (let i = 0; i < len; i++) {
      const norm = freqData[i] / 255;
      const prev = envFreq[i];
      envFreq[i] = norm > prev ? prev + (norm - prev) * attack : prev + (norm - prev) * release;

      const v = envFreq[i];
      sum += v;
      if (v > maxVal) { maxVal = v; maxIdx = i; }
      if (i < 18) bassSum += v;
      else if (i < 120) midSum += v;
      else if (i < 420) highSum += v;
    }

    const bass = (bassSum / 18) * state.gain;
    const mid = (midSum / 102) * state.gain;
    const high = (highSum / 300) * state.gain;
    const avg = (sum / len) * state.gain;

    if (bass - state.prevBass > 0.08 && bass > 0.28) {
      state.beatPulse = 1.0;
    }
    state.prevBass = state.prevBass * 0.8 + bass * 0.2;
    state.bassEnergy = bass;
    state.beatPulse = Math.max(0, state.beatPulse - dt * 4.2);

    let rmsSq = 0;
    for (let i = 0; i < timeData.length; i++) {
      const n = (timeData[i] - 128) / 128;
      rmsSq += n * n;
    }
    const rms = Math.sqrt(rmsSq / timeData.length);
    const db = rms > 0.0005 ? Math.max(-60, Math.round(20 * Math.log10(rms))) : -60;
    const peakHz = audioCtx ? Math.round((maxIdx * audioCtx.sampleRate) / analyser.fftSize) : 0;

    return { peakHz, db, avg, bass, mid, high };
  }

  // === 后台持续更新瀑布历史 ===
  function pushWaterfallRow(pal) {
    if (!envFreq) return;
    const shiftPx = 2;
    wfCtx.drawImage(wfCanvas, 0, 0, WF_WIDTH, WF_HEIGHT - shiftPx, 0, shiftPx, WF_WIDTH, WF_HEIGHT - shiftPx);

    for (let i = 0; i < SPEC_BINS; i++) {
      const logIdx = Math.floor(Math.pow(i / SPEC_BINS, 1.5) * 440) + 1;
      specBufA[i] = Math.min(1.2, envFreq[logIdx] * state.gain);
    }
    smooth1D(specBufA, specBufB, 2, false);

    const colW = WF_WIDTH / SPEC_BINS;
    for (let i = 0; i < SPEC_BINS; i++) {
      const v = Math.min(1, specBufB[i]);
      let r, g, b;
      if (v < 0.32) {
        const t = v / 0.32;
        r = Math.round(4 + pal.rgb2[0] * t * 0.42);
        g = Math.round(6 + pal.rgb2[1] * t * 0.32);
        b = Math.round(18 + pal.rgb2[2] * t * 0.82);
      } else if (v < 0.7) {
        const t = (v - 0.32) / 0.38;
        r = Math.round(pal.rgb2[0] * (1 - t) + pal.rgb1[0] * t);
        g = Math.round(pal.rgb2[1] * (1 - t) + pal.rgb1[1] * t);
        b = Math.round(pal.rgb2[2] * (1 - t) + pal.rgb1[2] * t);
      } else {
        const t = (v - 0.7) / 0.3;
        r = Math.round(pal.rgb1[0] + (255 - pal.rgb1[0]) * t);
        g = Math.round(pal.rgb1[1] + (255 - pal.rgb1[1]) * t);
        b = Math.round(pal.rgb1[2] + (255 - pal.rgb1[2]) * t);
      }
      wfCtx.fillStyle = `rgb(${r},${g},${b})`;
      wfCtx.fillRect(Math.floor(i * colW), 0, Math.ceil(colW) + 1, shiftPx);
    }
  }

  // === 视觉引擎 1：3D 音频山脉 ===
  const ridgeXs = new Float32Array(TERRAIN_COLS);
  const ridgeYs = new Float32Array(TERRAIN_COLS);

  function updateTerrainBuffer(dt) {
    if (!envFreq) return;
    terrainScrollAccum += dt;
    const step = 0.018;
    while (terrainScrollAccum >= step) {
      terrainScrollAccum -= step;

      for (let c = 0; c < TERRAIN_COLS; c++) {
        const norm = Math.abs(c - (TERRAIN_COLS - 1) / 2) / ((TERRAIN_COLS - 1) / 2);
        const bin = Math.floor(Math.pow(norm, 1.35) * 180) + 2;
        const raw = Math.tanh(envFreq[bin] * state.gain * 1.15);
        const valleyMask = 0.14 + 0.86 * Math.pow(Math.sin(norm * Math.PI * 0.85), 1.35);
        terrainRawRow[c] = raw * valleyMask;
      }

      smooth1D(terrainRawRow, terrainSmoothRow, 3, false);

      const frontPrev = terrainHistory[0];
      const recycled = terrainHistory.pop();
      for (let c = 0; c < TERRAIN_COLS; c++) {
        recycled[c] = frontPrev[c] * 0.42 + terrainSmoothRow[c] * 0.58;
      }
      terrainHistory.unshift(recycled);
    }
  }

  function renderTerrain(dt, feat, pal) {
    const horizonY = H * 0.41;

    const skyGrad = ctx.createLinearGradient(0, 0, 0, H);
    skyGrad.addColorStop(0, pal.bg);
    skyGrad.addColorStop(0.41, `rgba(${pal.rgb2[0]},${pal.rgb2[1]},${pal.rgb2[2]},0.18)`);
    skyGrad.addColorStop(1, pal.bg);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, W, H);

    const sunR = Math.min(W, H) * (0.135 + feat.bass * 0.012);
    const sunY = horizonY - sunR * 0.24;
    const sunGrad = ctx.createLinearGradient(W / 2, sunY - sunR, W / 2, sunY + sunR);
    sunGrad.addColorStop(0, pal.c3);
    sunGrad.addColorStop(0.55, pal.c1);
    sunGrad.addColorStop(1, pal.c2);

    ctx.save();
    ctx.beginPath();
    ctx.arc(W / 2, sunY, sunR, 0, Math.PI * 2);
    ctx.shadowColor = pal.c1;
    ctx.shadowBlur = 32 + feat.avg * 22;
    ctx.fillStyle = sunGrad;
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = pal.bg;
    for (let i = 0; i < 5; i++) {
      const sy = sunY + sunR * (0.16 + i * 0.16);
      const sh = 1.8 + i * 1.4;
      ctx.fillRect(W / 2 - sunR - 4, sy, sunR * 2 + 8, sh);
    }

    const hGlow = ctx.createLinearGradient(0, horizonY - 12, 0, horizonY + 18);
    hGlow.addColorStop(0, 'rgba(0,0,0,0)');
    hGlow.addColorStop(0.5, `rgba(${pal.rgb1[0]},${pal.rgb1[1]},${pal.rgb1[2]},0.22)`);
    hGlow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = hGlow;
    ctx.fillRect(0, horizonY - 12, W, 30);

    const fov = Math.min(W, H) * 0.92;
    const camHeight = 148;

    for (let r = TERRAIN_ROWS - 1; r >= 0; r--) {
      const row = terrainHistory[r];
      const depthNorm = r / (TERRAIN_ROWS - 1);
      const z = 18 + r * 14.5;
      const scale = fov / (z + 68);
      const baseY = horizonY + camHeight * scale;
      const fade = Math.pow(1 - depthNorm, 1.35);

      for (let c = 0; c < TERRAIN_COLS; c++) {
        const xNorm = (c / (TERRAIN_COLS - 1)) * 2 - 1;
        ridgeXs[c] = W / 2 + xNorm * 450 * scale;
        const elev = row[c] * 112 * scale;
        ridgeYs[c] = baseY - elev;
      }

      ctx.beginPath();
      traceSmoothBezier(ctx, ridgeXs, ridgeYs, TERRAIN_COLS);
      ctx.lineTo(W + 60, baseY + 90);
      ctx.lineTo(-60, baseY + 90);
      ctx.closePath();

      const fillGrad = ctx.createLinearGradient(0, baseY - 100 * scale, 0, baseY + 24);
      fillGrad.addColorStop(0, `rgba(${pal.rgb2[0]},${pal.rgb2[1]},${pal.rgb2[2]},${0.11 * fade})`);
      fillGrad.addColorStop(0.32, `rgba(6, 9, 24, ${0.86 + 0.1 * (1 - fade)})`);
      fillGrad.addColorStop(1, pal.bg);
      ctx.fillStyle = fillGrad;
      ctx.fill();

      ctx.beginPath();
      traceSmoothBezier(ctx, ridgeXs, ridgeYs, TERRAIN_COLS);

      const cr = Math.round(pal.rgb1[0] * (1 - depthNorm) + pal.rgb2[0] * depthNorm);
      const cg = Math.round(pal.rgb1[1] * (1 - depthNorm) + pal.rgb2[1] * depthNorm);
      const cb = Math.round(pal.rgb1[2] * (1 - depthNorm) + pal.rgb2[2] * depthNorm);

      ctx.strokeStyle = `rgba(${cr},${cg},${cb},${0.16 + fade * 0.78})`;
      ctx.lineWidth = 0.8 + fade * 1.45;
      ctx.stroke();
    }
  }

  // === 视觉引擎 2：星环粒子流体 ===
  function renderOrbital(dt, feat, pal, elapsed) {
    ctx.fillStyle = 'rgba(4, 6, 18, 0.24)';
    ctx.fillRect(0, 0, W, H);

    const cx = W / 2;
    const cy = H / 2;
    const minDim = Math.min(W, H);

    const breath = Math.sin(elapsed * 1.45) * 0.042 + Math.sin(elapsed * 0.65) * 0.018;
    const coreR = minDim * 0.145 * (1 + breath);
    const ringBaseR = minDim * 0.185 * (1 + breath * 0.6);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    const maxDist = Math.hypot(W, H) * 0.56;
    const rgbSlots = [pal.rgb1, pal.rgb2, pal.rgb3];

    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      p.angle += p.speed * (1 + feat.mid * 3.2);
      p.radialVel += state.beatPulse * 1.45 - 0.11;
      p.radialVel *= 0.92;
      p.radius += p.radialVel + feat.high * 1.3;

      if (p.radius > maxDist || p.radius < ringBaseR * 0.9) {
        p.radius = ringBaseR + Math.random() * 44;
        p.angle = Math.random() * Math.PI * 2;
        p.radialVel = 0.7 + Math.random() * 1.8;
      }

      const swirl = Math.sin(p.radius * 0.014 - elapsed * 2.0) * 0.24;
      const x = cx + Math.cos(p.angle + swirl) * p.radius;
      const y = cy + Math.sin(p.angle + swirl) * p.radius;
      const rgb = rgbSlots[p.hueSlot];
      const alpha = Math.max(0.08, 1 - p.radius / maxDist) * (0.5 + feat.avg * 0.55);

      ctx.fillStyle = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${Math.min(1, alpha)})`;
      ctx.fillRect(x, y, p.size, p.size);
    }

    const glowAlpha = 0.56 + (breath + 0.06) * 1.8 + Math.min(0.12, feat.avg * 0.12);
    const coreGrad = ctx.createRadialGradient(cx, cy, 2, cx, cy, coreR * 1.25);
    coreGrad.addColorStop(0, `rgba(255, 255, 255, ${Math.min(0.92, glowAlpha + 0.24)})`);
    coreGrad.addColorStop(0.26, `rgba(${pal.rgb1[0]},${pal.rgb1[1]},${pal.rgb1[2]}, ${Math.min(0.6, glowAlpha * 0.72)})`);
    coreGrad.addColorStop(0.65, `rgba(${pal.rgb2[0]},${pal.rgb2[1]},${pal.rgb2[2]}, 0.14)`);
    coreGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, coreR * 1.25, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx, cy, coreR * 0.76, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(${pal.rgb3[0]},${pal.rgb3[1]},${pal.rgb3[2]}, ${0.28 + (breath + 0.06) * 2.4})`;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    if (envFreq) {
      for (let i = 0; i < RING_BARS; i++) {
        const half = i < RING_BARS / 2 ? i : RING_BARS - 1 - i;
        const bin = Math.floor((half / (RING_BARS / 2)) * 210) + 2;
        ringRaw[i] = Math.min(1.15, envFreq[bin] * state.gain);
      }
      smooth1D(ringRaw, ringSmooth, 2, true);
    }

    for (let i = 0; i < RING_BARS; i++) {
      const half = i < RING_BARS / 2 ? i : RING_BARS - 1 - i;
      const amp = ringSmooth[i];
      const angle = (i / RING_BARS) * Math.PI * 2 - Math.PI / 2 + elapsed * 0.16;
      const barLen = 6 + Math.pow(amp, 1.15) * minDim * 0.23;

      const x1 = cx + Math.cos(angle) * ringBaseR;
      const y1 = cy + Math.sin(angle) * ringBaseR;
      const x2 = cx + Math.cos(angle) * (ringBaseR + barLen);
      const y2 = cy + Math.sin(angle) * (ringBaseR + barLen);

      const mix = half / (RING_BARS / 2);
      const r = Math.round(pal.rgb1[0] * (1 - mix) + pal.rgb2[0] * mix);
      const g = Math.round(pal.rgb1[1] * (1 - mix) + pal.rgb2[1] * mix);
      const b = Math.round(pal.rgb1[2] * (1 - mix) + pal.rgb2[2] * mix);

      ctx.strokeStyle = `rgba(${r},${g},${b},${0.42 + Math.min(0.58, amp * 0.6)})`;
      ctx.lineWidth = 2.3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }

    ctx.restore();
  }

  // === 视觉引擎 3：全息波形频谱（支持手动拖拽上下画面比例） ===
  const specXs = new Float32Array(SPEC_BINS);
  const specYs = new Float32Array(SPEC_BINS);

  function renderWaterfall(dt, feat, pal) {
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, W, H);

    const { topPad, splitY } = getWaterfallBounds();
    const upperH = Math.max(40, splitY - topPad);

    // 同步 DOM 拖拽把手位置（防止字号/窗口变化后漂移）
    if (waterfallSplitter.style.top !== `${splitY}px`) {
      waterfallSplitter.style.top = `${splitY}px`;
    }

    // 1. 将持久离屏瀑布平滑绘制到下半区
    ctx.drawImage(wfCanvas, 0, 0, WF_WIDTH, WF_HEIGHT, 0, splitY, W, Math.max(1, H - splitY));

    // 2. 上半区按用户选择的样式渲染实时平滑频谱
    if (envFreq) {
      const style = state.spectrumStyle;

      if (style === 'wave') {
        for (let i = 0; i < SPEC_BINS; i++) {
          specXs[i] = (i / (SPEC_BINS - 1)) * W;
          const v = Math.min(1, specBufB[i]);
          specYs[i] = splitY - v * (upperH * 0.92);
        }

        ctx.save();
        ctx.beginPath();
        traceSmoothBezier(ctx, specXs, specYs, SPEC_BINS);
        ctx.lineTo(W, splitY);
        ctx.lineTo(0, splitY);
        ctx.closePath();

        const areaGrad = ctx.createLinearGradient(0, topPad, 0, splitY);
        areaGrad.addColorStop(0, `rgba(${pal.rgb1[0]},${pal.rgb1[1]},${pal.rgb1[2]},0.52)`);
        areaGrad.addColorStop(0.65, `rgba(${pal.rgb2[0]},${pal.rgb2[1]},${pal.rgb2[2]},0.18)`);
        areaGrad.addColorStop(1, `rgba(${pal.rgb2[0]},${pal.rgb2[1]},${pal.rgb2[2]},0.02)`);
        ctx.fillStyle = areaGrad;
        ctx.fill();

        ctx.beginPath();
        traceSmoothBezier(ctx, specXs, specYs, SPEC_BINS);
        ctx.strokeStyle = pal.c1;
        ctx.lineWidth = 2.2;
        ctx.shadowColor = pal.c1;
        ctx.shadowBlur = 10;
        ctx.stroke();
        ctx.restore();

      } else if (style === 'step') {
        const steps = W < 520 ? 36 : 64;
        const stepW = W / steps;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(0, splitY);
        for (let i = 0; i < steps; i++) {
          const idx = Math.floor((i / steps) * SPEC_BINS);
          const v = Math.min(1, specBufB[idx]);
          const y = splitY - v * (upperH * 0.9);
          ctx.lineTo(i * stepW, y);
          ctx.lineTo((i + 1) * stepW, y);
        }
        ctx.lineTo(W, splitY);
        ctx.closePath();

        const fillGrad = ctx.createLinearGradient(0, topPad, 0, splitY);
        fillGrad.addColorStop(0, `rgba(${pal.rgb1[0]},${pal.rgb1[1]},${pal.rgb1[2]},0.36)`);
        fillGrad.addColorStop(1, `rgba(${pal.rgb2[0]},${pal.rgb2[1]},${pal.rgb2[2]},0.04)`);
        ctx.fillStyle = fillGrad;
        ctx.fill();

        ctx.beginPath();
        for (let i = 0; i < steps; i++) {
          const idx = Math.floor((i / steps) * SPEC_BINS);
          const v = Math.min(1, specBufB[idx]);
          const y = splitY - v * (upperH * 0.9);
          if (i === 0) ctx.moveTo(0, y);
          else ctx.lineTo(i * stepW, y);
          ctx.lineTo((i + 1) * stepW, y);
        }
        ctx.strokeStyle = pal.c1;
        ctx.lineWidth = 2;
        ctx.shadowColor = pal.c1;
        ctx.shadowBlur = 8;
        ctx.stroke();
        ctx.restore();

      } else if (style === 'segments') {
        const cols = W < 520 ? 28 : SEG_COLS;
        const gap = W < 520 ? 3 : 4;
        const colW = (W - gap * (cols + 1)) / cols;
        const segH = Math.max(4, Math.min(6, Math.floor(upperH / 24)));
        const segGap = 3;
        const maxSegs = Math.max(6, Math.floor((upperH * 0.92) / (segH + segGap)));

        for (let i = 0; i < cols; i++) {
          const idx = Math.floor((i / cols) * SPEC_BINS);
          const v = Math.min(1, specBufB[idx]);
          if (v > segPeaks[i]) segPeaks[i] = v;
          else segPeaks[i] = Math.max(0, segPeaks[i] - dt * 0.55);

          const litCount = Math.round(v * maxSegs);
          const x = gap + i * (colW + gap);

          for (let s = 0; s < litCount; s++) {
            const ratio = s / maxSegs;
            const y = splitY - (s + 1) * (segH + segGap);
            const r = Math.round(pal.rgb2[0] * (1 - ratio) + pal.rgb1[0] * ratio);
            const g = Math.round(pal.rgb2[1] * (1 - ratio) + pal.rgb1[1] * ratio);
            const b = Math.round(pal.rgb2[2] * (1 - ratio) + pal.rgb1[2] * ratio);
            ctx.fillStyle = `rgba(${r},${g},${b},0.92)`;
            ctx.fillRect(x, y, Math.max(2, colW), segH);
          }

          const peakSeg = Math.min(maxSegs, Math.floor(segPeaks[i] * maxSegs));
          if (peakSeg > 0) {
            const py = splitY - (peakSeg + 1) * (segH + segGap);
            ctx.fillStyle = pal.c3;
            ctx.fillRect(x, py, Math.max(2, colW), 3);
          }
        }

      } else if (style === 'mirror') {
        const midY = topPad + upperH * 0.5;
        const halfH = upperH * 0.45;
        const topYs = new Float32Array(SPEC_BINS);
        const botYs = new Float32Array(SPEC_BINS);

        for (let i = 0; i < SPEC_BINS; i++) {
          specXs[i] = (i / (SPEC_BINS - 1)) * W;
          const v = Math.min(1, specBufB[i]);
          topYs[i] = midY - v * halfH;
          botYs[i] = midY + v * halfH;
        }

        ctx.save();
        ctx.beginPath();
        traceSmoothBezier(ctx, specXs, topYs, SPEC_BINS);
        for (let i = SPEC_BINS - 1; i >= 0; i--) {
          if (i === SPEC_BINS - 1) ctx.lineTo(specXs[i], botYs[i]);
          else {
            const midX = (specXs[i] + specXs[i + 1]) * 0.5;
            const mY = (botYs[i] + botYs[i + 1]) * 0.5;
            ctx.quadraticCurveTo(specXs[i + 1], botYs[i + 1], midX, mY);
          }
        }
        ctx.closePath();

        const mGrad = ctx.createLinearGradient(0, topPad, 0, splitY);
        mGrad.addColorStop(0, `rgba(${pal.rgb1[0]},${pal.rgb1[1]},${pal.rgb1[2]},0.5)`);
        mGrad.addColorStop(0.5, `rgba(${pal.rgb3[0]},${pal.rgb3[1]},${pal.rgb3[2]},0.22)`);
        mGrad.addColorStop(1, `rgba(${pal.rgb2[0]},${pal.rgb2[1]},${pal.rgb2[2]},0.5)`);
        ctx.fillStyle = mGrad;
        ctx.fill();

        ctx.beginPath();
        traceSmoothBezier(ctx, specXs, topYs, SPEC_BINS);
        ctx.strokeStyle = pal.c1;
        ctx.lineWidth = 1.8;
        ctx.stroke();

        ctx.beginPath();
        traceSmoothBezier(ctx, specXs, botYs, SPEC_BINS);
        ctx.strokeStyle = pal.c3;
        ctx.lineWidth = 1.8;
        ctx.stroke();

        ctx.strokeStyle = 'rgba(255,255,255,0.12)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, midY);
        ctx.lineTo(W, midY);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 3. 频率标尺（窄屏精简刻度，避免与居中拖拽把手重叠）
    const marks = W < 520
      ? [
          { label: '100Hz', pos: 0.04 },
          { label: '1.5k', pos: 0.24 },
          { label: '10kHz', pos: 0.82 }
        ]
      : [
          { label: '100 Hz', pos: 0.06 },
          { label: '500 Hz', pos: 0.22 },
          { label: '1.5 kHz', pos: 0.37 },
          { label: '4 kHz', pos: 0.66 },
          { label: '10 kHz', pos: 0.86 }
        ];

    ctx.fillStyle = 'rgba(226, 232, 240, 0.58)';
    ctx.font = '10.5px ui-monospace, SFMono-Regular, Menlo, monospace';
    marks.forEach(m => {
      const mx = W * m.pos;
      ctx.fillRect(mx, splitY - 5, 1, 10);
      ctx.fillText(m.label, mx + 5, splitY - 6);
    });
  }

  // === 绑定全息波形频谱拖拽分屏事件（鼠标 + 触屏 + 双击复位 + localStorage 记忆） ===
  function bindSplitterEvents() {
    let activePointerId = null;
    let lastTapTime = 0;

    function applyRatioFromClientY(clientY) {
      const { topPad, usableH } = getWaterfallBounds();
      const raw = (clientY - topPad) / usableH;
      state.splitRatio = Math.min(MAX_SPLIT_RATIO, Math.max(MIN_SPLIT_RATIO, raw));
      syncSplitterPosition();
    }

    waterfallSplitter.addEventListener('pointerdown', e => {
      e.preventDefault();
      const now = performance.now();
      if (now - lastTapTime < 280) {
        // 双击 / 双点快速复位至默认 40%
        state.splitRatio = DEFAULT_SPLIT_RATIO;
        saveSplitRatio(state.splitRatio);
        syncSplitterPosition();
        lastTapTime = 0;
        return;
      }
      lastTapTime = now;

      activePointerId = e.pointerId;
      state.draggingSplit = true;
      waterfallSplitter.classList.add('dragging');
      try { waterfallSplitter.setPointerCapture(e.pointerId); } catch (_) {}
      applyRatioFromClientY(e.clientY);
    });

    waterfallSplitter.addEventListener('pointermove', e => {
      if (!state.draggingSplit || e.pointerId !== activePointerId) return;
      e.preventDefault();
      applyRatioFromClientY(e.clientY);
    });

    function endDrag(e) {
      if (!state.draggingSplit || (activePointerId !== null && e.pointerId !== activePointerId)) return;
      state.draggingSplit = false;
      activePointerId = null;
      waterfallSplitter.classList.remove('dragging');
      try { waterfallSplitter.releasePointerCapture(e.pointerId); } catch (_) {}
      saveSplitRatio(state.splitRatio);
    }

    waterfallSplitter.addEventListener('pointerup', endDrag);
    waterfallSplitter.addEventListener('pointercancel', endDrag);
  }

  // === 主循环 ===
  let lastFrame = performance.now();
  let fpsCount = 0;
  let fpsTimer = 0;
  let telTimer = 0;

  function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min((now - lastFrame) / 1000, 0.05);
    lastFrame = now;
    const elapsed = now * 0.001;

    fpsCount++;
    fpsTimer += dt;
    if (fpsTimer >= 0.4) {
      telFps.textContent = Math.round(fpsCount / fpsTimer);
      fpsCount = 0;
      fpsTimer = 0;
    }

    const feat = analyzeAudio(dt);
    const pal = PALETTES[state.paletteKey];

    telTimer += dt;
    if (telTimer >= 0.08) {
      telTimer = 0;
      telFreq.textContent = feat.peakHz;
      telDb.textContent = feat.db <= -59 ? '-∞' : feat.db;
    }

    beatLed.style.transform = `scale(${1 + state.beatPulse * 0.55})`;
    beatLed.style.background = state.beatPulse > 0.35 ? pal.c3 : pal.c1;

    updateTerrainBuffer(dt);
    pushWaterfallRow(pal);

    if (state.mode === 'terrain') renderTerrain(dt, feat, pal);
    else if (state.mode === 'orbital') renderOrbital(dt, feat, pal, elapsed);
    else renderWaterfall(dt, feat, pal);
  }

  // === 事件绑定 ===
  function bindEvents() {
    window.addEventListener('resize', resize);
    bindSplitterEvents();

    document.getElementById('btn-launch-synth').addEventListener('click', () => {
      dismissStartOverlay();
      switchSourceUI('synth');
      startSynth();
    });
    document.getElementById('btn-launch-file').addEventListener('click', () => {
      dismissStartOverlay();
      switchSourceUI('file');
      fileInput.click();
    });
    document.getElementById('btn-launch-mic').addEventListener('click', () => {
      dismissStartOverlay();
      switchSourceUI('mic');
      startMic();
    });

    document.querySelectorAll('.mode-tab').forEach(btn => {
      btn.addEventListener('click', () => switchMode(btn.dataset.mode));
    });

    document.querySelectorAll('.style-pill').forEach(btn => {
      btn.addEventListener('click', () => switchSpectrumStyle(btn.dataset.style));
    });

    // 移动端极简底栏：快捷播放与调音抽屉
    btnMobilePlay.addEventListener('click', () => {
      if (state.source === 'synth') {
        if (state.synthPlaying) stopSynth();
        else startSynth();
      } else if (state.source === 'file') {
        btnFilePlay.click();
      } else {
        if (micStream) {
          stopMic();
          micStatusEl.textContent = '收音已暂停';
          syncMobileDockStatus();
        } else {
          startMic();
        }
      }
    });

    btnMobileMixer.addEventListener('click', () => setMixerOpen(!state.mixerOpen));
    btnMixerClose.addEventListener('click', () => setMixerOpen(false));
    mixerBackdrop.addEventListener('click', () => setMixerOpen(false));

    document.querySelectorAll('.src-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const src = btn.dataset.source;
        switchSourceUI(src);
        if (src === 'synth') {
          if (audioEl) audioEl.pause();
          stopMic();
          startSynth();
        } else if (src === 'file') {
          stopSynth();
          stopMic();
          if (!audioEl || !audioEl.src) fileInput.click();
        } else if (src === 'mic') {
          startMic();
        }
      });
    });

    synthPresetEl.addEventListener('change', e => {
      state.synthPreset = e.target.value;
      const p = PRESET_PATTERNS[state.synthPreset];
      if (p) {
        state.bpm = p.bpm;
        ctrlBpm.value = p.bpm;
        valBpm.textContent = p.bpm;
      }
      if (state.source === 'synth') startSynth();
      syncMobileDockStatus();
    });

    btnPlayToggle.addEventListener('click', () => {
      if (state.synthPlaying) stopSynth();
      else startSynth();
    });

    btnPickFile.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', e => {
      if (e.target.files && e.target.files[0]) setupFileAudio(e.target.files[0]);
    });
    btnFilePlay.addEventListener('click', () => {
      if (!audioEl || !audioEl.src) { fileInput.click(); return; }
      ensureAudio();
      if (audioEl.paused) { audioEl.play(); btnFilePlay.textContent = '❚❚'; }
      else { audioEl.pause(); btnFilePlay.textContent = '▶'; }
      syncMobileDockStatus();
    });
    trackSeek.addEventListener('input', e => {
      if (audioEl && audioEl.duration) {
        audioEl.currentTime = (parseFloat(e.target.value) / 100) * audioEl.duration;
      }
    });

    btnMicToggle.addEventListener('click', startMic);

    // 拖拽本地音频
    let dragCounter = 0;
    window.addEventListener('dragenter', e => {
      e.preventDefault();
      dragCounter++;
      dropOverlay.classList.remove('hidden');
    });
    window.addEventListener('dragleave', e => {
      e.preventDefault();
      dragCounter--;
      if (dragCounter <= 0) { dragCounter = 0; dropOverlay.classList.add('hidden'); }
    });
    window.addEventListener('dragover', e => e.preventDefault());
    window.addEventListener('drop', e => {
      e.preventDefault();
      dragCounter = 0;
      dropOverlay.classList.add('hidden');
      const file = e.dataTransfer.files && e.dataTransfer.files[0];
      if (file && file.type.startsWith('audio/')) {
        dismissStartOverlay();
        setupFileAudio(file);
      }
    });

    // DSP 控制旋钮
    ctrlBpm.addEventListener('input', e => {
      state.bpm = parseInt(e.target.value, 10);
      valBpm.textContent = state.bpm;
      restartSynthClockIfRunning();
    });
    ctrlCutoff.addEventListener('input', e => {
      state.cutoff = parseInt(e.target.value, 10);
      valCutoff.textContent = state.cutoff >= 1000 ? (state.cutoff / 1000).toFixed(1) + 'k' : state.cutoff;
      if (masterFilter && audioCtx) {
        masterFilter.frequency.setTargetAtTime(state.cutoff, audioCtx.currentTime, 0.03);
      }
    });
    ctrlGain.addEventListener('input', e => {
      state.gain = parseFloat(e.target.value);
      valGain.textContent = state.gain.toFixed(1) + 'x';
    });
    ctrlVol.addEventListener('input', e => {
      state.volume = parseInt(e.target.value, 10) / 100;
      valVol.textContent = `${e.target.value}%`;
      if (masterGain && audioCtx) {
        masterGain.gain.setTargetAtTime(state.volume, audioCtx.currentTime, 0.03);
      }
    });

    // 配色切换
    document.querySelectorAll('.pal-dot').forEach(dot => {
      dot.addEventListener('click', () => {
        document.querySelectorAll('.pal-dot').forEach(d => d.classList.remove('active'));
        dot.classList.add('active');
        state.paletteKey = dot.dataset.palette;
      });
    });

    // 纯享隐藏界面 & 全屏
    const toggleZen = () => {
      state.zen = !state.zen;
      if (state.zen) setMixerOpen(false);
      hudTopWrap.classList.toggle('zen-hidden', state.zen);
      controlDock.classList.toggle('zen-hidden', state.zen);
      mobileDockBar.classList.toggle('zen-hidden', state.zen);
      waterfallSplitter.classList.toggle('zen-hidden', state.zen);
      btnExitZen.classList.toggle('hidden', !state.zen);
      requestAnimationFrame(syncSplitterPosition);
    };
    document.getElementById('btn-zen').addEventListener('click', toggleZen);
    btnExitZen.addEventListener('click', toggleZen);

    const toggleFs = () => {
      if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
      else document.exitFullscreen?.();
    };
    document.getElementById('btn-fullscreen').addEventListener('click', toggleFs);

    // 快捷键
    window.addEventListener('keydown', e => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
      if (e.key === '1') switchMode('terrain');
      else if (e.key === '2') switchMode('orbital');
      else if (e.key === '3') switchMode('waterfall');
      else if ((e.key === 'v' || e.key === 'V') && state.mode === 'waterfall') {
        const nextIdx = (SPECTRUM_STYLES.indexOf(state.spectrumStyle) + 1) % SPECTRUM_STYLES.length;
        switchSpectrumStyle(SPECTRUM_STYLES[nextIdx]);
      } else if (e.key === 'h' || e.key === 'H') toggleZen();
      else if (e.key === 'f' || e.key === 'F') toggleFs();
      else if (e.key === 'Escape' && state.mixerOpen) setMixerOpen(false);
      else if (e.code === 'Space') {
        e.preventDefault();
        if (state.source === 'synth') btnPlayToggle.click();
        else if (state.source === 'file') btnFilePlay.click();
      }
    });
  }

  resize();
  syncMobileDockStatus();
  bindEvents();
  requestAnimationFrame(loop);
})();
