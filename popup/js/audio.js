/* Audio engine for Charly's Pop-Up Boek
 * - Sample-accurate Marleen Dutch voice playback from voice/popup_nl_pack.mp3
 * - Synthesized toddler-friendly farm animal & pop-up paper sound effects (100% offline, zero latency)
 * - Gentle theme music with auto-ducking & KinderKiosk lockscreen/visibility silence hooks */
'use strict';

const PopupAudio = (() => {
  let ctx = null;
  let voiceBuffer = null;
  let voiceLoading = false;
  let activeVoiceSource = null;
  let bgm = null;

  const state = {
    musicOn: true,
    voiceOn: true,
    bedtimeQuiet: false,
    nightMode: false,
    unlocked: false,
  };

  function ensureCtx() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) ctx = new AC();
    }
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function masterVol() {
    return state.bedtimeQuiet ? 0.45 : 0.85;
  }

  function loadVoicePack() {
    if (voiceBuffer || voiceLoading) return;
    voiceLoading = true;
    const ac = ensureCtx();
    if (!ac) return;
    fetch('voice/popup_nl_pack.mp3')
      .then((r) => r.arrayBuffer())
      .then((ab) => ac.decodeAudioData(ab))
      .then((buf) => { voiceBuffer = buf; })
      .catch(() => { voiceLoading = false; });
  }

  function ensureBgm() {
    if (!bgm) {
      bgm = new Audio('music/charly_op_avontuur.mp3');
      bgm.loop = true;
      bgm.preload = 'auto';
      bgm.volume = targetBgmVolume();
    }
    return bgm;
  }

  function targetBgmVolume() {
    if (!state.musicOn) return 0;
    if (state.bedtimeQuiet) return 0.06;
    if (state.nightMode) return 0.08;
    return 0.14;
  }

  function updateBgm() {
    if (!bgm) return;
    bgm.volume = targetBgmVolume();
    if (state.musicOn && state.unlocked && !document.hidden) {
      bgm.play().catch(() => {});
    } else {
      bgm.pause();
    }
  }

  function unlock() {
    ensureCtx();
    loadVoicePack();
    state.unlocked = true;
    ensureBgm();
    updateBgm();
  }

  function stopVoice() {
    if (activeVoiceSource) {
      try { activeVoiceSource.stop(); } catch (e) {}
      activeVoiceSource = null;
    }
  }

  function playRef(ref, delaySec = 0) {
    if (!state.voiceOn || !ref) return;
    const ac = ensureCtx();
    if (!ac || !voiceBuffer) {
      loadVoicePack();
      return;
    }
    const parts = ref.split('#');
    if (parts.length < 2) return;
    const [start, dur, gainVal] = parts[1].split(',').map(Number);
    stopVoice();

    const src = ac.createBufferSource();
    src.buffer = voiceBuffer;
    const g = ac.createGain();
    const vol = (gainVal || 1) * (state.bedtimeQuiet ? 0.62 : 1.0);
    g.gain.value = vol;
    src.connect(g);
    g.connect(ac.destination);

    // Gentle ducking on background music while Marleen speaks
    if (bgm && state.musicOn) bgm.volume = Math.min(bgm.volume, 0.05);
    src.onended = () => {
      if (activeVoiceSource === src) activeVoiceSource = null;
      if (bgm && state.musicOn) bgm.volume = targetBgmVolume();
    };

    const when = ac.currentTime + Math.max(0, delaySec);
    src.start(when, Math.max(0, start), Math.max(0.1, dur));
    activeVoiceSource = src;
  }

  function speakWord(wordKey, delaySec = 0.28) {
    if (typeof VOICE_POPUP === 'undefined' || !VOICE_POPUP.words) return;
    const ref = VOICE_POPUP.words[wordKey];
    if (ref) playRef(ref, delaySec);
  }

  function speakPraise(delaySec = 0.15) {
    if (typeof VOICE_POPUP === 'undefined' || !VOICE_POPUP.praise || !VOICE_POPUP.praise.length) return;
    const ref = VOICE_POPUP.praise[Math.floor(Math.random() * VOICE_POPUP.praise.length)];
    playRef(ref, delaySec);
  }

  /* ==================== SYNTHESIZED FARM & POP-UP SFX ==================== */
  function tone(ac, type, f0, f1, dur, delay, vol, filterFreq) {
    const t = ac.currentTime + (delay || 0);
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(vol * masterVol(), t + Math.min(0.04, dur * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    if (filterFreq) {
      const flt = ac.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(filterFreq, t);
      osc.connect(flt);
      flt.connect(gain);
    } else {
      osc.connect(gain);
    }
    gain.connect(ac.destination);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  }

  function noiseBurst(ac, dur, delay, vol, bandFreq, q) {
    const t = ac.currentTime + (delay || 0);
    const len = Math.max(1, Math.floor(ac.sampleRate * dur));
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ac.createBufferSource();
    src.buffer = buf;

    const flt = ac.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.value = bandFreq || 900;
    flt.Q.value = q || 1.2;

    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol * masterVol(), t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    src.connect(flt);
    flt.connect(g);
    g.connect(ac.destination);
    src.start(t);
  }

  function playSfx(name) {
    const ac = ensureCtx();
    if (!ac) return;
    switch (name) {
      case 'cow': // Warm low "Mooo"
        tone(ac, 'sawtooth', 145, 118, 0.72, 0, 0.22, 460);
        tone(ac, 'triangle', 290, 236, 0.68, 0.02, 0.14, 700);
        break;
      case 'sheep': // Vibrato "Bèèè"
      case 'goat': {
        const base = name === 'goat' ? 370 : 295;
        const t = ac.currentTime;
        const osc = ac.createOscillator();
        const lfo = ac.createOscillator();
        const lfoG = ac.createGain();
        const flt = ac.createBiquadFilter();
        const g = ac.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(base, t);
        osc.frequency.exponentialRampToValueAtTime(base * 0.86, t + 0.56);
        lfo.frequency.value = 14;
        lfoG.gain.value = 22;
        lfo.connect(lfoG);
        lfoG.connect(osc.frequency);
        flt.type = 'bandpass';
        flt.frequency.value = 1100;
        flt.Q.value = 1.6;
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.22 * masterVol(), t + 0.04);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.58);
        osc.connect(flt); flt.connect(g); g.connect(ac.destination);
        osc.start(t); lfo.start(t);
        osc.stop(t + 0.6); lfo.stop(t + 0.6);
        break;
      }
      case 'horse': // Playful whinny descending steps
        [680, 610, 520, 440, 360].forEach((f, i) => {
          tone(ac, 'sawtooth', f, f * 0.9, 0.11, i * 0.08, 0.15, 1300);
        });
        break;
      case 'pig': // Double oink
        tone(ac, 'sawtooth', 190, 270, 0.14, 0, 0.22, 650);
        tone(ac, 'sawtooth', 180, 285, 0.16, 0.18, 0.22, 650);
        break;
      case 'duck': // Double quack
        tone(ac, 'sawtooth', 460, 310, 0.14, 0, 0.2, 1400);
        tone(ac, 'sawtooth', 490, 320, 0.16, 0.19, 0.2, 1400);
        break;
      case 'chicken': // Cluck cluck cluck
        tone(ac, 'triangle', 680, 440, 0.09, 0, 0.22, 1800);
        tone(ac, 'triangle', 740, 460, 0.09, 0.12, 0.22, 1800);
        tone(ac, 'triangle', 810, 520, 0.12, 0.24, 0.22, 1800);
        break;
      case 'frog': // Ribbit croak
        tone(ac, 'sawtooth', 140, 340, 0.16, 0, 0.2, 850);
        tone(ac, 'sawtooth', 155, 360, 0.18, 0.22, 0.2, 850);
        break;
      case 'donkey': // Hee-haw!
        tone(ac, 'sawtooth', 520, 620, 0.24, 0, 0.17, 1300);
        tone(ac, 'sawtooth', 290, 210, 0.34, 0.27, 0.2, 850);
        break;
      case 'cat': // Soft sweet meow
        tone(ac, 'triangle', 540, 760, 0.22, 0, 0.2, 1900);
        tone(ac, 'triangle', 760, 440, 0.32, 0.21, 0.18, 1500);
        break;
      case 'owl': // Cozy nighttime "Hoo-hooo"
        tone(ac, 'sine', 410, 360, 0.24, 0, 0.24);
        tone(ac, 'sine', 370, 300, 0.48, 0.28, 0.26);
        break;
      case 'bunny': // Cute bouncy pop-up boing!
        tone(ac, 'sine', 320, 780, 0.18, 0, 0.22);
        tone(ac, 'sine', 440, 960, 0.16, 0.14, 0.18);
        break;
      case 'windmill': // Breezy whoosh
        noiseBurst(ac, 0.55, 0, 0.2, 650, 1.4);
        tone(ac, 'sine', 340, 520, 0.3, 0.05, 0.08);
        break;
      case 'tractor': // Chug-chug toot!
        tone(ac, 'square', 95, 85, 0.1, 0, 0.14, 340);
        tone(ac, 'square', 95, 85, 0.1, 0.13, 0.14, 340);
        tone(ac, 'triangle', 460, 460, 0.2, 0.28, 0.2);
        break;
      case 'barn': // Warm wooden knock + bell
        tone(ac, 'triangle', 220, 140, 0.1, 0, 0.22);
        tone(ac, 'sine', 660, 660, 0.35, 0.09, 0.16);
        break;
      case 'rustle': // Leaf rustle + bird chirp
        noiseBurst(ac, 0.28, 0, 0.16, 2200, 0.9);
        tone(ac, 'sine', 1200, 1750, 0.11, 0.1, 0.12);
        break;
      case 'pageOpen': // Crisp paper fold-up swoosh + soft magic chord
        noiseBurst(ac, 0.34, 0, 0.18, 1200, 0.8);
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
          tone(ac, 'sine', f, f, 0.45, 0.06 + i * 0.06, 0.1);
        });
        break;
      case 'sun': // Sunny sparkle arpeggio
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
          tone(ac, 'triangle', f, f, 0.28, i * 0.06, 0.14);
        });
        break;
      case 'moon': // Gentle bedtime lullaby chime
        [523.25, 493.88, 392.0, 329.63].forEach((f, i) => {
          tone(ac, 'sine', f, f, 0.55, i * 0.14, 0.12);
        });
        break;
      case 'celebrate': // Joyful discovery fanfare
        [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
          tone(ac, 'triangle', f, f, 0.42, i * 0.08, 0.16);
        });
        break;
      case 'chime':
      default:
        tone(ac, 'sine', 660, 880, 0.22, 0, 0.15);
        tone(ac, 'sine', 880, 1100, 0.25, 0.09, 0.12);
        break;
    }
  }

  // KinderKiosk & mobile lockscreen silence hooks
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (bgm) bgm.pause();
      stopVoice();
    } else {
      updateBgm();
    }
  });
  window.addEventListener('pagehide', () => {
    if (bgm) bgm.pause();
    stopVoice();
  });

  return {
    unlock,
    playSfx,
    speakWord,
    speakPraise,
    setMusic(on) {
      state.musicOn = !!on;
      updateBgm();
    },
    setVoice(on) {
      state.voiceOn = !!on;
      if (!on) stopVoice();
    },
    setBedtimeQuiet(on) {
      state.bedtimeQuiet = !!on;
      updateBgm();
    },
    setNightMode(on) {
      state.nightMode = !!on;
      updateBgm();
    },
    getState() { return { ...state }; },
  };
})();
