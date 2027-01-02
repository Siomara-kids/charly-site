/* Audio engine for Charly's Pop-Up Boek
 * - Sample-accurate Marleen Dutch voice playback (voice/popup_nl_pack.mp3 + native Dutch voice/varken_nl.mp3)
 * - REAL farm animal recordings packed offline in sfx/farm_sfx_pack.mp3 (zero buzzy synth animal calls!)
 * - Soft musical chimes & paper rustle for UI/page turns + gentle theme music with auto-ducking & lockscreen silence */
'use strict';

const PopupAudio = (() => {
  let ctx = null;
  let voiceBuffer = null;
  let varkenBuffer = null;
  let sfxBuffer = null;
  let loading = false;
  let activeVoiceSource = null;
  let activeSfxSource = null;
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
    return state.bedtimeQuiet ? 0.45 : 0.88;
  }

  function decodeUrl(url) {
    const ac = ensureCtx();
    if (!ac) return Promise.resolve(null);
    return fetch(url)
      .then((r) => r.ok ? r.arrayBuffer() : null)
      .then((ab) => ab ? ac.decodeAudioData(ab) : null)
      .catch(() => null);
  }

  function loadAudioPacks() {
    if (loading) return;
    loading = true;
    decodeUrl('voice/popup_nl_pack.mp3').then((b) => { if (b) voiceBuffer = b; });
    decodeUrl('voice/varken_nl.mp3').then((b) => { if (b) varkenBuffer = b; });
    decodeUrl('sfx/farm_sfx_pack.mp3').then((b) => { if (b) sfxBuffer = b; });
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
    if (state.bedtimeQuiet) return 0.05;
    if (state.nightMode) return 0.07;
    return 0.13;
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
    loadAudioPacks();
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

  function stopSfx() {
    if (activeSfxSource) {
      try { activeSfxSource.stop(); } catch (e) {}
      activeSfxSource = null;
    }
  }

  function playBufferRange(buf, start, dur, gainVal, delaySec, isVoice) {
    const ac = ensureCtx();
    if (!ac || !buf) return false;
    if (isVoice) stopVoice();
    else stopSfx();

    const src = ac.createBufferSource();
    src.buffer = buf;
    const g = ac.createGain();
    g.gain.value = (gainVal || 1) * masterVol();
    src.connect(g);
    g.connect(ac.destination);

    if (isVoice && bgm && state.musicOn) bgm.volume = Math.min(bgm.volume, 0.04);
    src.onended = () => {
      if (isVoice && activeVoiceSource === src) activeVoiceSource = null;
      if (!isVoice && activeSfxSource === src) activeSfxSource = null;
      if (isVoice && bgm && state.musicOn) bgm.volume = targetBgmVolume();
    };

    const when = ac.currentTime + Math.max(0, delaySec || 0);
    if (dur > 0) src.start(when, Math.max(0, start || 0), dur);
    else src.start(when);

    if (isVoice) activeVoiceSource = src;
    else activeSfxSource = src;
    return true;
  }

  function playVoiceRef(ref, delaySec = 0) {
    if (!state.voiceOn || !ref) return;
    if (!voiceBuffer) { loadAudioPacks(); return; }
    const parts = ref.split('#');
    if (parts.length < 2) return;
    const [start, dur, gainVal] = parts[1].split(',').map(Number);
    playBufferRange(voiceBuffer, start, dur, (gainVal || 1) * 1.08, delaySec, true);
  }

  function speakWord(wordKey, delaySec = 0.65) {
    if (!state.voiceOn || !wordKey) return;
    if (wordKey === 'varken') {
      if (varkenBuffer) playBufferRange(varkenBuffer, 0, 0, 1.05, delaySec, true);
      else loadAudioPacks();
      return;
    }
    if (typeof VOICE_POPUP === 'undefined' || !VOICE_POPUP.words) return;
    const ref = VOICE_POPUP.words[wordKey];
    if (ref) playVoiceRef(ref, delaySec);
  }

  function speakPraise(delaySec = 0.15) {
    if (!state.voiceOn) return;
    if (typeof VOICE_POPUP === 'undefined' || !VOICE_POPUP.praise || !VOICE_POPUP.praise.length) return;
    const ref = VOICE_POPUP.praise[Math.floor(Math.random() * VOICE_POPUP.praise.length)];
    playVoiceRef(ref, delaySec);
  }

  /* Soft musical UI chimes & gentle paper swish (ONLY for non-animal UI/nature sounds) */
  function softNote(ac, freq, dur, delay, vol) {
    const t = ac.currentTime + (delay || 0);
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol * masterVol(), t + 0.025);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(ac.destination);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  }

  function softNoise(ac, dur, delay, vol, freq) {
    const t = ac.currentTime + (delay || 0);
    const len = Math.max(1, Math.floor(ac.sampleRate * dur));
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ac.createBufferSource();
    src.buffer = buf;
    const flt = ac.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.value = freq || 1100;
    flt.Q.value = 0.9;
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol * masterVol(), t + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(flt); flt.connect(g); g.connect(ac.destination);
    src.start(t);
  }

  function playSfx(name) {
    const ac = ensureCtx();
    if (!ac) return;

    // 1. Play REAL recorded animal sound from sfx/farm_sfx_pack.mp3 whenever available!
    if (typeof SFX_PACK !== 'undefined' && SFX_PACK[name] && sfxBuffer) {
      const parts = SFX_PACK[name].split('#');
      if (parts.length >= 2) {
        const [start, dur, gainVal] = parts[1].split(',').map(Number);
        playBufferRange(sfxBuffer, start, dur, (gainVal || 1) * 0.92, 0, false);
        return;
      }
    }

    // 2. Gentle, warm musical chimes & paper rustle for UI / props / nature
    switch (name) {
      case 'pageOpen':
        softNoise(ac, 0.36, 0, 0.14, 1300);
        [523.25, 659.25, 783.99].forEach((f, i) => softNote(ac, f, 0.35, 0.08 + i * 0.06, 0.08));
        break;
      case 'windmill':
      case 'rustle':
        softNoise(ac, 0.45, 0, 0.14, 900);
        softNote(ac, 783.99, 0.25, 0.1, 0.07);
        break;
      case 'barn':
      case 'tractor':
        softNote(ac, 392.0, 0.18, 0, 0.14);
        softNote(ac, 523.25, 0.26, 0.12, 0.14);
        break;
      case 'bunny':
        softNote(ac, 523.25, 0.16, 0, 0.14);
        softNote(ac, 783.99, 0.24, 0.1, 0.15);
        break;
      case 'sun':
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => softNote(ac, f, 0.32, i * 0.06, 0.11));
        break;
      case 'moon':
        [523.25, 493.88, 392.0, 329.63].forEach((f, i) => softNote(ac, f, 0.55, i * 0.15, 0.1));
        break;
      case 'celebrate':
        [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => softNote(ac, f, 0.42, i * 0.08, 0.13));
        break;
      default:
        softNote(ac, 659.25, 0.22, 0, 0.11);
        softNote(ac, 880.0, 0.28, 0.09, 0.1);
        break;
    }
  }

  // KinderKiosk & mobile lockscreen silence hooks
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (bgm) bgm.pause();
      stopVoice();
      stopSfx();
    } else {
      updateBgm();
    }
  });
  window.addEventListener('pagehide', () => {
    if (bgm) bgm.pause();
    stopVoice();
    stopSfx();
  });

  return {
    unlock,
    playSfx,
    speakWord,
    speakPraise,
    setMusic(on) { state.musicOn = !!on; updateBgm(); },
    setVoice(on) { state.voiceOn = !!on; if (!on) stopVoice(); },
    setBedtimeQuiet(on) { state.bedtimeQuiet = !!on; updateBgm(); },
    setNightMode(on) { state.nightMode = !!on; updateBgm(); },
    getState() { return { ...state }; },
  };
})();
