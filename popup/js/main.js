/* Main controller for Charly's Pop-Up Boek (v2 — True 3D Folding Pop-Up Book)
 * - Bookshelf rendering & opening flagship 3-spread world De Boerderij
 * - Physical 3D page-turns (< / > + swipe), spread dot indicator, Day/Night mode
 * - Toddler-friendly discovery counter, floating toast, Kiekeboe helper & 2s Parent Corner */
'use strict';

(() => {
  const STORAGE_KEY = 'charly_popup_v2';
  let discovered = new Set();
  let nightMode = false;
  let currentWorld = POPUP_WORLDS[0];
  let toastTimer = null;
  let shelfCharly = null;

  function loadProgress() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
      if (Array.isArray(raw.discovered)) discovered = new Set(raw.discovered);
    } catch (e) {}
  }

  function saveProgress() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ discovered: Array.from(discovered) }));
    } catch (e) {}
  }

  /* ==================== BOOKSHELF ==================== */
  function renderBookshelf() {
    const row = document.getElementById('bookshelf-row');
    row.innerHTML = '';

    for (const world of POPUP_WORLDS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'shelf-book ' + (world.playable ? 'playable' : 'locked');
      btn.setAttribute('aria-label', world.title + (world.playable ? '' : ' (binnenkort)'));

      const countStr = world.playable ? `🐾 ${discovered.size}/${world.totalDiscoverable}` : 'Binnenkort';
      const badgeClass = world.playable ? 'book-progress-pill' : 'book-soon-pill';

      btn.innerHTML = `
        <div class="shelf-book-cover" style="background: ${world.coverGradient};">
          <div class="book-badge-top">
            <span class="${badgeClass}">${countStr}</span>
          </div>
          <div class="book-cover-art">
            <img src="${world.coverMainImg}" alt="" draggable="false">
            ${world.coverSubImg ? `<img class="cover-sub-img" src="${world.coverSubImg}" alt="" draggable="false">` : ''}
          </div>
          <div class="book-cover-title">${world.title}</div>
        </div>
      `;

      btn.addEventListener('click', () => {
        PopupAudio.unlock();
        if (world.playable) {
          openWorld(world);
        } else {
          PopupAudio.playSfx('chime');
          if (shelfCharly) shelfCharly.play('wave');
          const speech = document.getElementById('shelf-speech');
          if (speech) speech.textContent = `${world.title} komt binnenkort! Tik op De Boerderij! 🐾`;
        }
      });

      row.appendChild(btn);
    }
  }

  function updateSpreadUi(idx, total, spread) {
    document.getElementById('world-title-pill').textContent = spread ? spread.title : currentWorld.title;
    document.getElementById('prev-page-btn').classList.toggle('hidden', idx <= 0);
    document.getElementById('next-page-btn').classList.toggle('hidden', idx >= total - 1);

    const dotsEl = document.getElementById('spread-dots');
    dotsEl.innerHTML = '';
    for (let i = 0; i < total; i++) {
      const dot = document.createElement('span');
      dot.className = 'spread-dot' + (i === idx ? ' active' : '');
      dotsEl.appendChild(dot);
    }
  }

  function openWorld(world) {
    currentWorld = world;
    updateDiscoveryHud(false);
    BookEngine.loadWorld(world, discovered, 0);

    document.body.classList.remove('view-shelf');
    document.body.classList.add('view-book');
    document.getElementById('book-view').setAttribute('aria-hidden', 'false');

    PopupAudio.playSfx('pageOpen');
    BookEngine.openBookAnimation();
  }

  function returnToShelf() {
    PopupAudio.playSfx('rustle');
    BookEngine.closeBookAnimation();
    renderBookshelf();
    document.body.classList.remove('view-book');
    document.body.classList.add('view-shelf');
    document.getElementById('book-view').setAttribute('aria-hidden', 'true');
    if (shelfCharly) shelfCharly.play('wave');
  }

  function doTurnPage(dir) {
    PopupAudio.unlock();
    if (BookEngine.turnPage(dir, discovered)) {
      PopupAudio.playSfx('pageOpen');
    }
  }

  /* ==================== INTERACTIONS & DISCOVERY ==================== */
  function showWordToast(imgSrc, name, soundText) {
    const pill = document.getElementById('word-pill');
    document.getElementById('word-pill-img').src = imgSrc || 'img/charly_head.webp';
    document.getElementById('word-pill-name').textContent = name;
    document.getElementById('word-pill-sound').textContent = soundText || '';

    pill.classList.remove('show');
    void pill.offsetWidth;
    pill.classList.add('show');

    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => pill.classList.remove('show'), 2500);
  }

  function updateDiscoveryHud(animate) {
    const countEl = document.getElementById('discovery-count');
    const pillEl = document.getElementById('discovery-pill');
    countEl.textContent = `${discovered.size}/${currentWorld.totalDiscoverable}`;
    if (animate) {
      pillEl.classList.remove('pop');
      void pillEl.offsetWidth;
      pillEl.classList.add('pop');
      setTimeout(() => pillEl.classList.remove('pop'), 400);
    }
  }

  function triggerCelebration() {
    PopupAudio.playSfx('celebrate');
    PopupAudio.speakPraise(0.45);
    BookEngine.playCharly('jump');
    const layer = document.getElementById('celebrate-layer');
    const icons = ['⭐', '🐾', '✨', '🌼', '💛'];
    for (let i = 0; i < 20; i++) {
      const s = document.createElement('div');
      s.className = 'confetti-star';
      s.textContent = icons[i % icons.length];
      s.style.left = (8 + Math.random() * 84) + '%';
      s.style.top = '-10px';
      s.style.animationDelay = (Math.random() * 0.45) + 's';
      layer.appendChild(s);
      setTimeout(() => s.remove(), 2400);
    }
  }

  function handleStandeeInteract(item, isAnimal) {
    PopupAudio.unlock();

    if (item.id === 'charly') {
      PopupAudio.playSfx('chime');
      if (nightMode) {
        BookEngine.playCharly('sleep', { holdSleep: true });
        showWordToast('img/charly_head.webp', 'Charly', 'Slaap lekker! 🌙');
      } else {
        const acts = ['wave', 'cheer', 'jump'];
        BookEngine.playCharly(acts[Math.floor(Math.random() * acts.length)]);
        PopupAudio.speakPraise(0.2);
        showWordToast('img/charly_head.webp', 'Charly', 'Woef! 🐾');
      }
      return;
    }

    if (item.sfx) PopupAudio.playSfx(item.sfx);
    if (item.word) PopupAudio.speakWord(item.word, 0.34);

    showWordToast(item.img || 'img/charly_head.webp', item.name || item.label, item.soundText);

    if (!nightMode) {
      const reactions = ['cheer', 'point', 'wave'];
      BookEngine.playCharly(reactions[Math.floor(Math.random() * reactions.length)]);
    }

    if (isAnimal && !discovered.has(item.id)) {
      discovered.add(item.id);
      saveProgress();
      BookEngine.markDiscovered(item.id);
      updateDiscoveryHud(true);

      if (discovered.size >= currentWorld.totalDiscoverable) {
        setTimeout(triggerCelebration, 1100);
      }
    }
  }

  /* ==================== DAY <-> NIGHT MODE ==================== */
  function toggleNightMode() {
    PopupAudio.unlock();
    nightMode = !nightMode;
    document.body.classList.toggle('mode-night', nightMode);
    document.body.classList.toggle('mode-day', !nightMode);
    PopupAudio.setNightMode(nightMode);
    BookEngine.setNightMode(nightMode);

    document.getElementById('night-icon').textContent = nightMode ? '☀️' : '🌙';
    document.getElementById('night-label').textContent = nightMode ? 'Dag' : 'Nacht';

    if (nightMode) {
      PopupAudio.playSfx('moon');
      BookEngine.playCharly('sleep', { holdSleep: true });
      showWordToast('img/w_maan.webp', 'Welterusten', 'Oehoe! 🌙');
    } else {
      PopupAudio.playSfx('sun');
      BookEngine.playCharly('wave');
      showWordToast('img/bg_sun_face.webp', 'Goedemorgen!', '☀️');
    }
  }

  /* ==================== 2-SECOND PRESS-AND-HOLD PARENT CORNER ==================== */
  function attachParentHold(btn) {
    const HOLD_MS = 2000;
    const CIRC = 119.4;
    const fg = btn.querySelector('.hold-ring-fg');
    let startTs = 0;
    let rafId = null;

    function cancelHold() {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = null;
      startTs = 0;
      if (fg) fg.style.strokeDashoffset = String(CIRC);
    }

    function step(ts) {
      if (!startTs) return;
      const pct = Math.min(1, (ts - startTs) / HOLD_MS);
      if (fg) fg.style.strokeDashoffset = String(CIRC * (1 - pct));
      if (pct >= 1) {
        cancelHold();
        openParentModal();
      } else {
        rafId = requestAnimationFrame(step);
      }
    }

    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      PopupAudio.unlock();
      startTs = performance.now();
      rafId = requestAnimationFrame(step);
    });
    btn.addEventListener('pointerup', cancelHold);
    btn.addEventListener('pointerleave', cancelHold);
    btn.addEventListener('pointercancel', cancelHold);
  }

  function openParentModal() {
    const modal = document.getElementById('parent-modal');
    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
  }
  function closeParentModal() {
    const modal = document.getElementById('parent-modal');
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
  }

  function syncMusicButtons() {
    const on = PopupAudio.getState().musicOn;
    document.querySelectorAll('#shelf-music-btn, #book-music-btn').forEach((b) => {
      b.classList.toggle('muted', !on);
      b.querySelector('.btn-icon').textContent = on ? '🎵' : '🔇';
    });
    document.getElementById('opt-music').checked = on;
  }

  /* ==================== BOOT ==================== */
  document.addEventListener('DOMContentLoaded', () => {
    loadProgress();
    renderBookshelf();

    const shelfCanvas = document.getElementById('shelf-charly-canvas');
    if (shelfCanvas) {
      shelfCharly = new CharlyStandee(shelfCanvas);
      shelfCharly.start();
      shelfCharly.play('wave');
      document.getElementById('shelf-charly-btn').addEventListener('click', () => {
        PopupAudio.unlock();
        PopupAudio.playSfx('chime');
        PopupAudio.speakPraise(0.15);
        shelfCharly.play('cheer');
      });
    }

    BookEngine.init({
      onInteract: handleStandeeInteract,
      onSpreadChange: updateSpreadUi,
    });

    // Expose tiny test hook for E2E playtest verification
    window.__popupTest = {
      turnPage: (dir) => doTurnPage(dir),
      triggerAnimal: (id) => BookEngine.triggerAnimalById(id),
      getSpread: () => BookEngine.getCurrentSpreadIndex(),
    };

    document.getElementById('back-shelf-btn').addEventListener('click', returnToShelf);
    document.getElementById('toggle-night-btn').addEventListener('click', toggleNightMode);
    document.getElementById('prev-page-btn').addEventListener('click', () => doTurnPage(-1));
    document.getElementById('next-page-btn').addEventListener('click', () => doTurnPage(1));
    window.addEventListener('popup-swipe-turn', (e) => {
      if (e.detail && e.detail.dir) doTurnPage(e.detail.dir);
    });

    document.getElementById('peek-btn').addEventListener('click', () => {
      PopupAudio.unlock();
      const animals = BookEngine.getCurrentSpreadAnimals();
      const undiscovered = animals.filter((a) => !discovered.has(a.id));
      const pool = undiscovered.length ? undiscovered : animals;
      if (pool.length) {
        const pick = pool[Math.floor(Math.random() * pool.length)];
        BookEngine.triggerAnimalById(pick.id);
      }
    });

    document.getElementById('charly-guide-btn').addEventListener('click', () => {
      handleStandeeInteract({ id: 'charly', name: 'Charly', soundText: 'Woef!', img: 'img/charly_head.webp' }, false);
    });

    document.querySelectorAll('#shelf-music-btn, #book-music-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        PopupAudio.unlock();
        const cur = PopupAudio.getState().musicOn;
        PopupAudio.setMusic(!cur);
        syncMusicButtons();
      });
    });

    document.querySelectorAll('.parent-hold-btn').forEach(attachParentHold);
    document.getElementById('parent-close-btn').addEventListener('click', closeParentModal);
    document.getElementById('parent-modal').addEventListener('click', (e) => {
      if (e.target.id === 'parent-modal') closeParentModal();
    });

    document.getElementById('opt-music').addEventListener('change', (e) => {
      PopupAudio.setMusic(e.target.checked);
      syncMusicButtons();
    });
    document.getElementById('opt-voice').addEventListener('change', (e) => {
      PopupAudio.setVoice(e.target.checked);
    });
    document.getElementById('opt-bedtime').addEventListener('change', (e) => {
      PopupAudio.setBedtimeQuiet(e.target.checked);
    });
    document.getElementById('reset-progress-btn').addEventListener('click', () => {
      discovered.clear();
      saveProgress();
      BookEngine.clearDiscoveredMarks();
      updateDiscoveryHud(false);
      renderBookshelf();
      closeParentModal();
    });
  });
})();
