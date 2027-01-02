/* 3D Pop-Up Book Engine for Charly's Pop-Up Boek
 * - Draws crisp 2D cel-shaded Dutch farm spread terrain onto #spread-canvas
 * - Builds layered upright 3D paper-cutout standees (windmill, barn, sheep, peekaboo bush, animals, 2D Charly)
 * - Smooth drag-to-peek 3D camera orbit with spring return & forgiving toddler tap detection */
'use strict';

const BookEngine = (() => {
  let bookEl, stageEl, spreadCanvas, standeesLayer, skyStarsEl, firefliesEl;
  let charlyStandee = null;
  let sheepImgEl = null;
  let sheepTimer = null;
  let currentWorld = null;
  let onInteractCallback = null;

  // Gentle 3D tilt state
  let tiltX = 48; // pitch (38..58)
  let tiltY = 0;  // yaw (-18..+18)
  let dragging = false;
  let dragStartX = 0, dragStartY = 0, dragMoved = false;
  let startTiltX = 48, startTiltY = 0;

  function init(callbacks) {
    bookEl = document.getElementById('book-3d');
    stageEl = document.getElementById('stage-wrap');
    spreadCanvas = document.getElementById('spread-canvas');
    standeesLayer = document.getElementById('standees-layer');
    skyStarsEl = document.getElementById('night-stars');
    firefliesEl = document.getElementById('fireflies-layer');
    onInteractCallback = callbacks && callbacks.onInteract;

    buildNightDecor();
    setupDragPeek();
  }

  function buildNightDecor() {
    if (skyStarsEl && !skyStarsEl.children.length) {
      const coords = [
        [8, 18, 0], [18, 34, 0.8], [28, 14, 1.4], [39, 28, 0.4],
        [49, 12, 1.9], [60, 30, 1.1], [70, 16, 0.3], [88, 36, 1.6], [12, 54, 2.1], [54, 50, 0.7]
      ];
      for (const [x, y, delay] of coords) {
        const s = document.createElement('div');
        s.className = 'night-star';
        s.style.left = x + '%';
        s.style.top = y + '%';
        s.style.animationDelay = delay + 's';
        skyStarsEl.appendChild(s);
      }
    }
    if (firefliesEl && !firefliesEl.children.length) {
      const spots = [
        [18, 60, 0], [34, 42, 1.2], [52, 58, 0.6], [70, 68, 1.8], [84, 48, 2.4], [25, 78, 0.9]
      ];
      for (const [x, y, delay] of spots) {
        const f = document.createElement('div');
        f.className = 'firefly';
        f.style.left = x + '%';
        f.style.top = y + '%';
        f.style.animationDelay = delay + 's';
        firefliesEl.appendChild(f);
      }
    }
  }

  /* Crisp 2D Cel-Shaded Farm Terrain painted onto the open book spread */
  function drawFarmTerrain() {
    const ctx = spreadCanvas.getContext('2d');
    const W = spreadCanvas.width;
    const H = spreadCanvas.height;
    ctx.clearRect(0, 0, W, H);

    // 1. Lush sunny Dutch polder meadow base (#8ec242 -> #7cb335)
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#9bd04e');
    grad.addColorStop(0.55, '#8ec242');
    grad.addColorStop(1, '#79ae32');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // 2. Soft rolling meadow hill bands (two-tone cel shading)
    ctx.fillStyle = '#a3d558';
    ctx.beginPath();
    ctx.ellipse(W * 0.24, H * 0.24, W * 0.34, H * 0.16, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(W * 0.78, H * 0.22, W * 0.3, H * 0.15, 0, 0, Math.PI * 2);
    ctx.fill();

    // 3. Winding warm cobblestone/sandy farm path from barn to Charly & foreground
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // Espresso outline
    ctx.strokeStyle = '#452b1c';
    ctx.lineWidth = 104;
    ctx.beginPath();
    ctx.moveTo(W * 0.34, H * 0.24);
    ctx.bezierCurveTo(W * 0.36, H * 0.52, W * 0.54, H * 0.58, W * 0.50, H * 0.96);
    ctx.stroke();
    // Warm sand fill
    ctx.strokeStyle = '#edd59c';
    ctx.lineWidth = 94;
    ctx.stroke();
    // Soft highlight center
    ctx.strokeStyle = '#f6e4b8';
    ctx.lineWidth = 48;
    ctx.stroke();
    ctx.restore();

    // 4. Sparkling Duck & Frog Pond on the right page
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(W * 0.75, H * 0.76, W * 0.17, H * 0.15, -0.08, 0, Math.PI * 2);
    ctx.fillStyle = '#5bbce8';
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#452b1c';
    ctx.stroke();

    // Inner bright water shimmer
    ctx.beginPath();
    ctx.ellipse(W * 0.74, H * 0.75, W * 0.13, H * 0.105, -0.08, 0, Math.PI * 2);
    ctx.fillStyle = '#83d4f5';
    ctx.fill();

    // Cute lily pad for the frog
    ctx.beginPath();
    ctx.ellipse(W * 0.82, H * 0.81, 34, 22, 0.2, 0.3, Math.PI * 2 - 0.15);
    ctx.lineTo(W * 0.82, H * 0.81);
    ctx.closePath();
    ctx.fillStyle = '#67a832';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#452b1c';
    ctx.stroke();
    ctx.restore();

    // 5. Little cozy mud puddle by the piglet
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(W * 0.27, H * 0.84, 58, 28, 0.12, 0, Math.PI * 2);
    ctx.fillStyle = '#b4845a';
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = '#452b1c';
    ctx.stroke();
    ctx.restore();

    // 6. Crisp cel-shaded daisies, buttercups & red tulips scattered on the grass
    const flowers = [
      [0.09, 0.44, '#fffdf1'], [0.16, 0.56, '#ffe066'], [0.08, 0.84, '#d24a47'],
      [0.37, 0.38, '#fffdf1'], [0.57, 0.42, '#ffe066'], [0.60, 0.88, '#d24a47'],
      [0.91, 0.44, '#fffdf1'], [0.46, 0.24, '#ffe066'], [0.18, 0.88, '#fffdf1']
    ];
    for (const [fx, fy, col] of flowers) {
      drawFlower(ctx, W * fx, H * fy, col);
    }

    // 7. Subtle paper page border frame
    ctx.strokeStyle = 'rgba(69, 43, 28, 0.16)';
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 10, W - 20, H - 20);
  }

  function drawFlower(ctx, x, y, petalColor) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = petalColor;
    ctx.strokeStyle = '#452b1c';
    ctx.lineWidth = 2.2;
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 7, Math.sin(a) * 7, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(0, 0, 4.2, 0, Math.PI * 2);
    ctx.fillStyle = '#f4b942';
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function makeWindmillSvg() {
    return `
      <svg class="standee-art" viewBox="0 0 200 220" xmlns="http://www.w3.org/2000/svg">
        <!-- Mill tower -->
        <path d="M58 208 L76 74 L124 74 L142 208 Z" fill="#a87447" stroke="#452b1c" stroke-width="5.5" stroke-linejoin="round"/>
        <path d="M62 208 L78 86 L96 86 L88 208 Z" fill="#bc8858" opacity="0.65"/>
        <!-- Cap -->
        <path d="M66 78 C66 42, 134 42, 134 78 Z" fill="#d24a47" stroke="#452b1c" stroke-width="5.5" stroke-linejoin="round"/>
        <!-- Door & Window -->
        <path d="M84 208 L84 166 C84 154, 116 154, 116 166 L116 208 Z" fill="#734c28" stroke="#452b1c" stroke-width="4.5"/>
        <rect x="88" y="108" width="24" height="24" rx="4" fill="#ccebfa" stroke="#452b1c" stroke-width="4"/>
        <!-- Spinning Sails -->
        <g class="windmill-sails">
          <line x1="100" y1="14" x2="100" y2="162" stroke="#452b1c" stroke-width="8" stroke-linecap="round"/>
          <line x1="26" y1="88" x2="174" y2="88" stroke="#452b1c" stroke-width="8" stroke-linecap="round"/>
          <rect x="103" y="18" width="20" height="54" rx="4" fill="#f8f1dc" stroke="#452b1c" stroke-width="4"/>
          <rect x="77" y="104" width="20" height="54" rx="4" fill="#f8f1dc" stroke="#452b1c" stroke-width="4"/>
          <rect x="116" y="65" width="54" height="20" rx="4" fill="#f8f1dc" stroke="#452b1c" stroke-width="4"/>
          <rect x="30" y="91" width="54" height="20" rx="4" fill="#f8f1dc" stroke="#452b1c" stroke-width="4"/>
          <circle cx="100" cy="88" r="11" fill="#ffe066" stroke="#452b1c" stroke-width="4.5"/>
        </g>
      </svg>`;
  }

  function makePeekabooBushSvg() {
    return `
      <svg class="standee-art peek-bush-svg" viewBox="0 0 180 130" xmlns="http://www.w3.org/2000/svg">
        <path d="M18 116 C12 86, 30 60, 56 62 C64 36, 114 34, 124 60 C150 58, 170 84, 162 116 Z"
              fill="#67a832" stroke="#452b1c" stroke-width="5.5" stroke-linejoin="round"/>
        <path d="M36 106 C36 82, 54 70, 74 74 C82 54, 114 56, 120 76 C138 76, 148 92, 144 106 Z"
              fill="#8ec242"/>
        <circle cx="54" cy="90" r="6" fill="#ffe066" stroke="#452b1c" stroke-width="2.5"/>
        <circle cx="122" cy="86" r="6" fill="#f5b5b2" stroke="#452b1c" stroke-width="2.5"/>
        <circle cx="92" cy="66" r="5" fill="#fffdf1" stroke="#452b1c" stroke-width="2.5"/>
      </svg>`;
  }

  function createStandeeAnchor(item, isAnimal, index, discoveredSet) {
    const anchor = document.createElement('div');
    anchor.className = 'standee-anchor' + (item.extraClass ? ' ' + item.extraClass : '');
    if (isAnimal && discoveredSet.has(item.id)) anchor.classList.add('discovered');
    anchor.dataset.id = item.id;
    anchor.style.left = item.x + '%';
    anchor.style.top = item.y + '%';
    anchor.style.width = item.w + '%';
    anchor.style.zIndex = String(10 + Math.round(item.y * 2));

    const shadow = document.createElement('div');
    shadow.className = 'standee-shadow';
    anchor.appendChild(shadow);

    const card = document.createElement('div');
    card.className = 'standee-card';
    card.style.width = '100%';
    card.style.transitionDelay = (0.06 + (index % 8) * 0.045) + 's';
    card.setAttribute('role', 'button');
    card.setAttribute('aria-label', item.name || item.label || item.id);

    if (item.kind === 'windmill') {
      card.innerHTML = makeWindmillSvg();
    } else if (item.kind === 'peekaboo') {
      card.innerHTML = `
        <div class="peek-flap-wrap">
          <img class="standee-art peek-bunny" src="${item.img}" alt="${item.name}" draggable="false">
          ${makePeekabooBushSvg()}
        </div>`;
    } else {
      const img = document.createElement('img');
      img.className = 'standee-art';
      img.src = item.img;
      img.alt = item.name || item.label || '';
      img.draggable = false;
      card.appendChild(img);
      if (item.kind === 'sheep') sheepImgEl = img;
    }

    if (isAnimal) {
      const badge = document.createElement('div');
      badge.className = 'discovered-badge';
      badge.textContent = '⭐';
      card.appendChild(badge);
    }

    card.addEventListener('pointerup', (e) => {
      if (dragMoved) return;
      e.stopPropagation();
      triggerStandeeReaction(anchor, card, item, isAnimal);
    });

    anchor.appendChild(card);
    return anchor;
  }

  function triggerStandeeReaction(anchor, card, item, isAnimal) {
    // Sparkle ring
    const spark = document.createElement('div');
    spark.className = 'tap-spark';
    card.appendChild(spark);
    setTimeout(() => spark.remove(), 600);

    // Specific animations
    if (item.kind === 'windmill') {
      anchor.classList.add('fast-spin');
      setTimeout(() => anchor.classList.remove('fast-spin'), 3200);
    } else if (item.kind === 'peekaboo') {
      anchor.classList.toggle('flap-open');
      if (!anchor.classList.contains('flap-open')) {
        // Always pop open so toddler sees the bunny right away
        anchor.classList.add('flap-open');
      }
      setTimeout(() => anchor.classList.remove('flap-open'), 2800);
    } else {
      card.classList.remove('hop');
      void card.offsetWidth;
      card.classList.add('hop');
    }

    if (item.kind === 'sheep' && sheepImgEl) {
      sheepImgEl.src = 'img/sheep_baa.webp';
      setTimeout(() => { if (sheepImgEl) sheepImgEl.src = 'img/sheep_body.webp'; }, 900);
    }

    if (onInteractCallback) {
      onInteractCallback(item, isAnimal, anchor);
    }
  }

  function startSheepIdle() {
    if (sheepTimer) clearInterval(sheepTimer);
    const frames = ['img/sheep_body.webp', 'img/sheep_blink.webp', 'img/sheep_chew1.webp', 'img/sheep_chew2.webp', 'img/sheep_ears.webp', 'img/sheep_tilt.webp'];
    sheepTimer = setInterval(() => {
      if (!sheepImgEl || sheepImgEl.src.includes('sheep_baa')) return;
      const pick = Math.random() < 0.55 ? 'img/sheep_body.webp' : frames[Math.floor(Math.random() * frames.length)];
      sheepImgEl.src = pick;
    }, 1800);
  }

  function loadWorld(world, discoveredSet) {
    currentWorld = world;
    drawFarmTerrain();
    standeesLayer.innerHTML = '';
    sheepImgEl = null;

    let idx = 0;
    for (const p of (world.props || [])) {
      standeesLayer.appendChild(createStandeeAnchor(p, false, idx++, discoveredSet));
    }
    for (const a of (world.animals || [])) {
      standeesLayer.appendChild(createStandeeAnchor(a, true, idx++, discoveredSet));
    }

    // Live 24fps 2D cel-animated Charly standee!
    const cPos = world.charly || { x: 50, y: 80, w: 15.5 };
    const cAnchor = document.createElement('div');
    cAnchor.className = 'standee-anchor';
    cAnchor.dataset.id = 'charly';
    cAnchor.style.left = cPos.x + '%';
    cAnchor.style.top = cPos.y + '%';
    cAnchor.style.width = cPos.w + '%';
    cAnchor.style.zIndex = String(10 + Math.round(cPos.y * 2));

    const cShadow = document.createElement('div');
    cShadow.className = 'standee-shadow';
    cAnchor.appendChild(cShadow);

    const cCard = document.createElement('div');
    cCard.className = 'standee-card';
    cCard.style.width = '100%';
    cCard.style.transitionDelay = '0.24s';
    cCard.setAttribute('role', 'button');
    cCard.setAttribute('aria-label', 'Charly');

    const cCanvas = document.createElement('canvas');
    cCanvas.id = 'charly-canvas';
    cCanvas.width = 440;
    cCanvas.height = 486;
    cCard.appendChild(cCanvas);

    cCard.addEventListener('pointerup', (e) => {
      if (dragMoved) return;
      e.stopPropagation();
      if (onInteractCallback) {
        onInteractCallback({ id: 'charly', name: 'Charly', soundText: 'Woef!', sfx: 'chime', img: 'img/charly_head.webp' }, false, cAnchor);
      }
    });

    cAnchor.appendChild(cCard);
    standeesLayer.appendChild(cAnchor);

    if (charlyStandee) charlyStandee.stop();
    charlyStandee = new CharlyStandee(cCanvas);
    charlyStandee.start();
    startSheepIdle();
  }

  function openBookAnimation() {
    bookEl.classList.add('book-opening');
    bookEl.classList.add('book-closed');
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        bookEl.classList.remove('book-closed');
        setTimeout(() => {
          bookEl.classList.remove('book-opening');
          applyTilt();
        }, 820);
      });
    });
    if (charlyStandee) {
      charlyStandee.play(document.body.classList.contains('mode-night') ? 'sleep' : 'wave', {
        holdSleep: document.body.classList.contains('mode-night'),
      });
    }
  }

  function closeBookAnimation() {
    bookEl.classList.add('book-opening');
    bookEl.classList.add('book-closed');
  }

  function playCharly(action, opts) {
    if (charlyStandee) charlyStandee.play(action, opts);
  }

  function markDiscovered(id) {
    const el = standeesLayer.querySelector(`.standee-anchor[data-id="${id}"]`);
    if (el) el.classList.add('discovered');
  }

  function clearDiscoveredMarks() {
    standeesLayer.querySelectorAll('.standee-anchor.discovered').forEach((el) => el.classList.remove('discovered'));
  }

  function triggerAnimalById(id) {
    if (!currentWorld) return;
    const item = (currentWorld.animals || []).find((a) => a.id === id);
    const anchor = standeesLayer.querySelector(`.standee-anchor[data-id="${id}"]`);
    if (!item || !anchor) return;
    const card = anchor.querySelector('.standee-card');
    triggerStandeeReaction(anchor, card, item, true);
  }

  function applyTilt() {
    if (!bookEl || bookEl.classList.contains('book-closed')) return;
    bookEl.style.transform = `translateY(12%) rotateX(${tiltX.toFixed(1)}deg) rotateY(${tiltY.toFixed(1)}deg)`;
  }

  function setupDragPeek() {
    stageEl.addEventListener('pointerdown', (e) => {
      dragging = true;
      dragMoved = false;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      startTiltX = tiltX;
      startTiltY = tiltY;
    });
    window.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - dragStartX;
      const dy = e.clientY - dragStartY;
      if (Math.hypot(dx, dy) > 10) dragMoved = true;
      if (!dragMoved) return;
      tiltY = Math.max(-18, Math.min(18, startTiltY + dx * 0.09));
      tiltX = Math.max(36, Math.min(58, startTiltX - dy * 0.07));
      applyTilt();
    });
    window.addEventListener('pointerup', () => {
      if (!dragging) return;
      dragging = false;
      if (dragMoved) {
        // Gentle spring back toward sweet-spot 3/4 view
        tiltX = 48;
        tiltY = 0;
        bookEl.classList.add('book-opening');
        applyTilt();
        setTimeout(() => bookEl.classList.remove('book-opening'), 650);
      }
      setTimeout(() => { dragMoved = false; }, 40);
    });
  }

  return {
    init,
    loadWorld,
    openBookAnimation,
    closeBookAnimation,
    playCharly,
    markDiscovered,
    clearDiscoveredMarks,
    triggerAnimalById,
  };
})();
