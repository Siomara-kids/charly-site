/* True 3D WebGL Pop-Up Book Engine (Three.js r149) for Charly's Pop-Up Boek
 * - Real 3D hardcover book with curved open pages, layered cream page blocks & center spine
 * - Actual 3D hinged page-turn leaf animation (0° -> 180° curved paper arc!)
 * - Real pop-up paper-fold physics: every standee & sky arch unfolds upright from flat -> 90°
 * - Thick die-cut cream paper sticker borders + real cardstock backing + V-fold support tabs + dynamic soft shadows
 * - Big, bold, hero-sized animated animals + live 24fps 2D cel-animated Charly standee (never 3D dog!)
 * - Smooth Day <-> Night lighting, 3D glowing fireflies, twinkling stars, glowing owl & sleeping Charly
 * - Gentle drag-to-orbit 3D parallax + smooth camera focus zoom on tapped animals */
'use strict';

const BookEngine = (() => {
  let container, renderer, scene, camera;
  let bookRoot, leftPageMesh, rightPageMesh, turningPageGroup, turningFrontMesh, turningBackMesh;
  let popupsGroup, skyGroup, skyDayMat, skyNightMat, sunGroup, moonMesh, cloudsGroup, starsGroup, firefliesGroup;
  let dirLight, hemiLight, nightGlowLight;
  let raycaster, pointer;

  let currentWorld = null;
  let currentSpreadIdx = 0;
  let onInteractCallback = null;
  let onSpreadChangeCallback = null;

  // Interactive & animated entities on current spread
  let standees = []; // { id, item, isAnimal, pivot, cardGroup, frontMesh, vFold, baseX, baseZ, baseH, foldDelay, animTimer, animType, bushPivot, bunnyGroup, sailsGroup, badgeMesh }
  let particles = []; // 3D sparkle/star burst sprites
  let charlyObj = null; // { standee, canvas, texture, pivot, cardGroup }
  let sheepObj = null; // { mesh, textures, timer, baaUntil }

  // Book open / fold / page-turn state
  let bookOpenTarget = 0; // 0 = closed, 1 = open
  let bookOpenVal = 0;
  let pageTurnState = null; // { dir: 1|-1, progress: 0..1, nextSpreadIdx, swapped: false }
  let nightMode = false;
  let nightLerp = 0;

  // Camera orbit & tap focus
  let orbitYaw = 0, orbitPitch = 0;
  let targetYaw = 0, targetPitch = 0;
  let focusTarget = new THREE.Vector3(0, 0.7, 0.15);
  let focusPosOffset = new THREE.Vector3(0, 0, 0);
  let focusUntil = 0;

  let dragging = false, dragMoved = false, dragStartX = 0, dragStartY = 0;
  let swipeStartX = 0;

  // Texture caches
  const textureLoader = new THREE.TextureLoader();
  const stickerTexCache = new Map();
  const rawTexCache = new Map();

  let clock = null;
  let rafId = null;

  const BOOK_W = 11.4; // total open spread width
  const BOOK_D = 7.2;  // spread depth (front to back)
  const HALF_W = BOOK_W / 2;

  /* ==================== DIE-CUT CREAM PAPER STICKER TEXTURE ==================== */
  function loadStickerTexture(imgUrl, onReady) {
    if (stickerTexCache.has(imgUrl)) {
      const cached = stickerTexCache.get(imgUrl);
      if (onReady) onReady(cached);
      return cached;
    }
    const placeholder = new THREE.Texture();
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const pad = 28;
      const w = img.naturalWidth + pad * 2;
      const h = img.naturalHeight + pad * 2;
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');

      // 1. Crisp warm-cream #f8f1dc die-cut paper sticker border around alpha silhouette
      const off = document.createElement('canvas');
      off.width = w;
      off.height = h;
      const octx = off.getContext('2d');
      octx.drawImage(img, pad, pad);
      octx.globalCompositeOperation = 'source-in';
      octx.fillStyle = '#f8f1dc';
      octx.fillRect(0, 0, w, h);

      // Subtle outer espresso ink rim (#452b1c) for physical die-cut edge
      const ink = document.createElement('canvas');
      ink.width = w;
      ink.height = h;
      const ictx = ink.getContext('2d');
      ictx.drawImage(img, pad, pad);
      ictx.globalCompositeOperation = 'source-in';
      ictx.fillStyle = '#452b1c';
      ictx.fillRect(0, 0, w, h);

      const outerR = Math.max(10, Math.round(Math.min(w, h) * 0.028));
      const innerR = Math.max(7, outerR - 3);
      for (let a = 0; a < 16; a++) {
        const ang = (a * Math.PI * 2) / 16;
        ctx.drawImage(ink, Math.cos(ang) * outerR, Math.sin(ang) * outerR);
      }
      for (let a = 0; a < 16; a++) {
        const ang = (a * Math.PI * 2) / 16;
        ctx.drawImage(off, Math.cos(ang) * innerR, Math.sin(ang) * innerR);
      }
      // 2. Crisp original cel-shaded 2D illustration on top
      ctx.drawImage(img, pad, pad);

      const tex = new THREE.CanvasTexture(c);
      tex.encoding = THREE.sRGBEncoding;
      tex.anisotropy = 4;
      tex.needsUpdate = true;
      const result = { tex, aspect: w / h };
      stickerTexCache.set(imgUrl, result);
      if (onReady) onReady(result);
    };
    img.src = imgUrl;
    return { tex: placeholder, aspect: 1 };
  }

  function loadRawTexture(url) {
    if (rawTexCache.has(url)) return rawTexCache.get(url);
    const t = textureLoader.load(url);
    t.encoding = THREE.sRGBEncoding;
    t.anisotropy = 4;
    rawTexCache.set(url, t);
    return t;
  }

  /* ==================== PROCEDURAL CEL-SHADED WINDMILL & BUSH & HILLS ==================== */
  function createWindmillBaseTexture() {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 600;
    const ctx = c.getContext('2d');
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // Cream sticker backing glow
    ctx.save();
    ctx.shadowColor = '#f8f1dc';
    ctx.shadowBlur = 0;
    // Tower body
    ctx.beginPath();
    ctx.moveTo(118, 565); ctx.lineTo(175, 195); ctx.lineTo(337, 195); ctx.lineTo(394, 565); ctx.closePath();
    ctx.fillStyle = '#a87447';
    ctx.fill();
    ctx.lineWidth = 14;
    ctx.strokeStyle = '#452b1c';
    ctx.stroke();

    // Warm sunlit left wood panel
    ctx.beginPath();
    ctx.moveTo(132, 558); ctx.lineTo(185, 206); ctx.lineTo(255, 206); ctx.lineTo(240, 558); ctx.closePath();
    ctx.fillStyle = '#c48d5a';
    ctx.fill();

    // Red rounded cap roof
    ctx.beginPath();
    ctx.moveTo(150, 205);
    ctx.bezierCurveTo(150, 95, 362, 95, 362, 205);
    ctx.closePath();
    ctx.fillStyle = '#d24a47';
    ctx.fill();
    ctx.stroke();

    // Cute wooden arched door
    ctx.beginPath();
    ctx.moveTo(205, 562); ctx.lineTo(205, 445);
    ctx.arc(256, 445, 51, Math.PI, 0, false);
    ctx.lineTo(307, 562); ctx.closePath();
    ctx.fillStyle = '#734c28';
    ctx.fill();
    ctx.lineWidth = 11;
    ctx.stroke();

    // Window
    ctx.fillStyle = '#ccebfa';
    ctx.fillRect(216, 285, 80, 74);
    ctx.strokeRect(216, 285, 80, 74);
    ctx.beginPath();
    ctx.moveTo(256, 285); ctx.lineTo(256, 359);
    ctx.moveTo(216, 322); ctx.lineTo(296, 322);
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.restore();

    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function createWindmillSailsTexture() {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 512;
    const ctx = c.getContext('2d');
    ctx.translate(256, 256);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    for (let i = 0; i < 4; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 2);
      // Wooden spar
      ctx.strokeStyle = '#452b1c';
      ctx.lineWidth = 22;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -230); ctx.stroke();
      ctx.strokeStyle = '#97764b';
      ctx.lineWidth = 10;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -225); ctx.stroke();

      // Cream sail lattice
      ctx.fillStyle = '#f8f1dc';
      ctx.strokeStyle = '#452b1c';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.roundRect(10, -220, 62, 165, 10);
      ctx.fill();
      ctx.stroke();

      // Cross bars
      ctx.lineWidth = 5;
      for (let y = -185; y <= -85; y += 34) {
        ctx.beginPath(); ctx.moveTo(10, y); ctx.lineTo(72, y); ctx.stroke();
      }
      ctx.restore();
    }

    // Center golden hub
    ctx.beginPath();
    ctx.arc(0, 0, 28, 0, Math.PI * 2);
    ctx.fillStyle = '#ffe066';
    ctx.fill();
    ctx.lineWidth = 11;
    ctx.strokeStyle = '#452b1c';
    ctx.stroke();

    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function createBushFlapTexture() {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 360;
    const ctx = c.getContext('2d');
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // Cream sticker rim
    ctx.beginPath();
    ctx.moveTo(42, 330);
    ctx.bezierCurveTo(18, 225, 76, 130, 152, 145);
    ctx.bezierCurveTo(175, 45, 335, 45, 360, 145);
    ctx.bezierCurveTo(436, 130, 494, 225, 470, 330);
    ctx.closePath();
    ctx.lineWidth = 28;
    ctx.strokeStyle = '#f8f1dc';
    ctx.stroke();
    ctx.fillStyle = '#67a832';
    ctx.fill();
    ctx.lineWidth = 13;
    ctx.strokeStyle = '#452b1c';
    ctx.stroke();

    // Sunlit inner foliage puff
    ctx.beginPath();
    ctx.moveTo(88, 308);
    ctx.bezierCurveTo(78, 232, 128, 172, 185, 184);
    ctx.bezierCurveTo(212, 110, 312, 112, 332, 184);
    ctx.bezierCurveTo(388, 176, 430, 236, 420, 308);
    ctx.closePath();
    ctx.fillStyle = '#8ec242';
    ctx.fill();

    // Colorful flowers on the bush
    const fl = [[140, 245, '#ffe066'], [256, 168, '#fffdf1'], [365, 240, '#f59ab0'], [210, 272, '#fffdf1'], [312, 278, '#ffe066']];
    for (const [fx, fy, col] of fl) {
      ctx.beginPath(); ctx.arc(fx, fy, 18, 0, Math.PI * 2);
      ctx.fillStyle = col; ctx.fill();
      ctx.lineWidth = 6; ctx.strokeStyle = '#452b1c'; ctx.stroke();
      ctx.beginPath(); ctx.arc(fx, fy, 6, 0, Math.PI * 2);
      ctx.fillStyle = '#f4b942'; ctx.fill();
    }

    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function createRollingHillsTexture() {
    const c = document.createElement('canvas');
    c.width = 1400; c.height = 360;
    const ctx = c.getContext('2d');
    ctx.lineJoin = 'round';

    // Back hill
    ctx.beginPath();
    ctx.moveTo(0, 360);
    ctx.lineTo(0, 210);
    ctx.quadraticCurveTo(260, 75, 580, 170);
    ctx.quadraticCurveTo(960, 50, 1400, 185);
    ctx.lineTo(1400, 360);
    ctx.closePath();
    ctx.fillStyle = '#7bb842';
    ctx.fill();
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#452b1c';
    ctx.stroke();

    // Front sunny hill
    ctx.beginPath();
    ctx.moveTo(0, 360);
    ctx.lineTo(0, 255);
    ctx.quadraticCurveTo(380, 165, 720, 235);
    ctx.quadraticCurveTo(1080, 155, 1400, 250);
    ctx.lineTo(1400, 360);
    ctx.closePath();
    ctx.fillStyle = '#97cc4d';
    ctx.fill();
    ctx.lineWidth = 9;
    ctx.strokeStyle = '#452b1c';
    ctx.stroke();

    // Tiny distant cozy cottage silhouette on hill
    ctx.fillStyle = '#f8f1dc';
    ctx.fillRect(620, 138, 52, 34);
    ctx.strokeRect(620, 138, 52, 34);
    ctx.beginPath();
    ctx.moveTo(612, 140); ctx.lineTo(646, 108); ctx.lineTo(680, 140); ctx.closePath();
    ctx.fillStyle = '#d24a47'; ctx.fill(); ctx.stroke();

    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function createGrassStripTexture() {
    const c = document.createElement('canvas');
    c.width = 1200; c.height = 180;
    const ctx = c.getContext('2d');
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    const tufts = [60, 155, 260, 390, 520, 680, 815, 945, 1060, 1140];
    for (let i = 0; i < tufts.length; i++) {
      const tx = tufts[i];
      const th = 72 + (i % 3) * 24;
      ctx.beginPath();
      ctx.moveTo(tx - 44, 180);
      ctx.quadraticCurveTo(tx - 24, 180 - th, tx - 10, 180 - th + 10);
      ctx.quadraticCurveTo(tx, 180 - th - 16, tx + 14, 180 - th + 14);
      ctx.quadraticCurveTo(tx + 32, 180 - th + 4, tx + 46, 180);
      ctx.closePath();
      ctx.fillStyle = i % 2 === 0 ? '#78b336' : '#8ec242';
      ctx.fill();
      ctx.lineWidth = 7;
      ctx.strokeStyle = '#452b1c';
      ctx.stroke();

      if (i % 2 === 0) {
        ctx.beginPath(); ctx.arc(tx + 6, 180 - th + 32, 12, 0, Math.PI * 2);
        ctx.fillStyle = i % 4 === 0 ? '#fffdf1' : '#ffe066';
        ctx.fill();
        ctx.lineWidth = 5; ctx.strokeStyle = '#452b1c'; ctx.stroke();
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function createSkyArchTexture(isNight) {
    const c = document.createElement('canvas');
    c.width = 1400; c.height = 720;
    const ctx = c.getContext('2d');

    // Scalloped / rounded storybook arch mask
    ctx.beginPath();
    ctx.moveTo(16, 720);
    ctx.lineTo(16, 110);
    ctx.quadraticCurveTo(16, 16, 120, 16);
    ctx.lineTo(1280, 16);
    ctx.quadraticCurveTo(1384, 16, 1384, 110);
    ctx.lineTo(1384, 720);
    ctx.closePath();

    // Cream paper outer rim
    ctx.lineWidth = 26;
    ctx.strokeStyle = '#f8f1dc';
    ctx.stroke();
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#452b1c';
    ctx.stroke();
    ctx.clip();

    const grad = ctx.createLinearGradient(0, 0, 0, 720);
    if (isNight) {
      grad.addColorStop(0, '#131d40');
      grad.addColorStop(0.55, '#24356e');
      grad.addColorStop(1, '#3b5194');
    } else {
      grad.addColorStop(0, '#6bbef0');
      grad.addColorStop(0.58, '#9cd8f7');
      grad.addColorStop(1, '#d8f1fc');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1400, 720);

    // Subtle paper grain vertical fold line in middle
    const fold = ctx.createLinearGradient(680, 0, 720, 0);
    fold.addColorStop(0, 'rgba(69,43,28,0)');
    fold.addColorStop(0.5, isNight ? 'rgba(0,0,0,0.28)' : 'rgba(69,43,28,0.14)');
    fold.addColorStop(1, 'rgba(69,43,28,0)');
    ctx.fillStyle = fold;
    ctx.fillRect(680, 0, 40, 720);

    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function createStarBadgeTexture() {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    const ctx = c.getContext('2d');
    ctx.translate(64, 64);
    ctx.beginPath();
    ctx.arc(0, 0, 52, 0, Math.PI * 2);
    ctx.fillStyle = '#ffe066';
    ctx.fill();
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#452b1c';
    ctx.stroke();

    // Crisp 5-point star
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 32 : 14;
      const a = (i * Math.PI) / 5 - Math.PI / 2;
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fillStyle = '#fffdf1';
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#452b1c';
    ctx.stroke();

    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }
  let starBadgeTex = null;

  /* ==================== CURVED OPEN-BOOK PAGE GEOMETRY ==================== */
  function createCurvedPageGeometry(width, depth, isRight) {
    const geo = new THREE.PlaneGeometry(width, depth, 24, 4);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      // Shift so hinge is at x = 0 (center spine)
      const localX = pos.getX(i) + (isRight ? width / 2 : -width / 2);
      const u = Math.abs(localX) / width; // 0 at spine .. 1 at outer edge
      // Authentic hardcover page arch: dips into spine, arches gently up in middle, settles at edge
      const archY = Math.sin(u * Math.PI) * 0.24 + (1 - Math.exp(-u * 6)) * 0.08;
      pos.setX(i, localX);
      pos.setY(i, archY);
    }
    geo.computeVertexNormals();
    return geo;
  }

  function pageSurfaceY(x) {
    const u = Math.min(1, Math.abs(x) / HALF_W);
    return Math.sin(u * Math.PI) * 0.24 + (1 - Math.exp(-u * 6)) * 0.08;
  }

  /* ==================== SCENE INITIALIZATION ==================== */
  function init(callbacks) {
    container = document.getElementById('stage-wrap');
    onInteractCallback = callbacks && callbacks.onInteract;
    onSpreadChangeCallback = callbacks && callbacks.onSpreadChange;

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
    camera.position.set(0, 9.4, 13.1);
    camera.lookAt(0, 0.72, 0.1);

    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.domElement.id = 'book-webgl-canvas';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Warm studio & storybook lighting
    hemiLight = new THREE.HemisphereLight(0xdff4ff, 0x8ec242, 0.82);
    scene.add(hemiLight);

    dirLight = new THREE.DirectionalLight(0xfff5de, 1.15);
    dirLight.position.set(6.5, 13.5, 7.5);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 2048;
    dirLight.shadow.mapSize.height = 2048;
    dirLight.shadow.camera.near = 2;
    dirLight.shadow.camera.far = 32;
    const d = 8.5;
    dirLight.shadow.camera.left = -d;
    dirLight.shadow.camera.right = d;
    dirLight.shadow.camera.top = d;
    dirLight.shadow.camera.bottom = -d;
    dirLight.shadow.bias = -0.0008;
    scene.add(dirLight);

    // Cozy nighttime warm point light (illuminates the book gently in Night mode)
    nightGlowLight = new THREE.PointLight(0xffdc85, 0, 14);
    nightGlowLight.position.set(2.5, 4.2, -1.5);
    scene.add(nightGlowLight);

    raycaster = new THREE.Raycaster();
    pointer = new THREE.Vector2();
    starBadgeTex = createStarBadgeTexture();

    buildPhysicalBook();
    buildSkyBackdrop();
    setupInput();

    handleResize();
    window.addEventListener('resize', handleResize);

    clock = new THREE.Clock();
    animate();
  }

  function handleResize() {
    if (!container || !renderer) return;
    const w = Math.max(320, container.clientWidth);
    const h = Math.max(240, container.clientHeight);
    camera.aspect = w / h;
    // Pull camera slightly back on narrow/portrait screens so the whole book fits edge-to-edge
    const narrowFactor = w / h < 1.35 ? (1.35 / (w / h)) : 1;
    camera.fov = Math.min(50, 35 * Math.pow(narrowFactor, 0.55));
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  }

  function buildPhysicalBook() {
    bookRoot = new THREE.Group();
    scene.add(bookRoot);

    // Soft contact shadow directly under the hardcover on the desk
    const shadowGeo = new THREE.PlaneGeometry(BOOK_W + 2.4, BOOK_D + 2.0);
    shadowGeo.rotateX(-Math.PI / 2);
    const sc = document.createElement('canvas');
    sc.width = 256; sc.height = 256;
    const sctx = sc.getContext('2d');
    const sg = sctx.createRadialGradient(128, 128, 40, 128, 128, 124);
    sg.addColorStop(0, 'rgba(42, 24, 12, 0.55)');
    sg.addColorStop(0.7, 'rgba(42, 24, 12, 0.25)');
    sg.addColorStop(1, 'rgba(42, 24, 12, 0)');
    sctx.fillStyle = sg;
    sctx.fillRect(0, 0, 256, 256);
    const deskShadow = new THREE.Mesh(
      shadowGeo,
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false })
    );
    deskShadow.position.y = -0.52;
    bookRoot.add(deskShadow);

    // Hardcover board (warm sage-green linen + espresso outer rim)
    const coverRim = new THREE.Mesh(
      new THREE.BoxGeometry(BOOK_W + 0.82, 0.22, BOOK_D + 0.72),
      new THREE.MeshStandardMaterial({ color: 0x452b1c, roughness: 0.85 })
    );
    coverRim.position.y = -0.38;
    coverRim.receiveShadow = true;
    bookRoot.add(coverRim);

    const coverMat = new THREE.MeshStandardMaterial({ color: 0x4b7d57, roughness: 0.78 });
    const coverBase = new THREE.Mesh(new THREE.BoxGeometry(BOOK_W + 0.65, 0.25, BOOK_D + 0.55), coverMat);
    coverBase.position.y = -0.35;
    coverBase.receiveShadow = true;
    bookRoot.add(coverBase);

    // Thick layered cream page-stack blocks (left & right)
    const stackTexCanvas = document.createElement('canvas');
    stackTexCanvas.width = 64; stackTexCanvas.height = 64;
    const stx = stackTexCanvas.getContext('2d');
    stx.fillStyle = '#f8f1dc';
    stx.fillRect(0, 0, 64, 64);
    stx.fillStyle = '#d9caa8';
    for (let y = 4; y < 64; y += 7) stx.fillRect(0, y, 64, 2);
    const stackTex = new THREE.CanvasTexture(stackTexCanvas);
    stackTex.wrapS = stackTex.wrapT = THREE.RepeatWrapping;
    const stackMat = new THREE.MeshStandardMaterial({ map: stackTex, roughness: 0.85 });

    const leftStack = new THREE.Mesh(new THREE.BoxGeometry(HALF_W - 0.04, 0.28, BOOK_D), stackMat);
    leftStack.position.set(-HALF_W / 2 - 0.02, -0.12, 0);
    leftStack.receiveShadow = true;
    bookRoot.add(leftStack);

    const rightStack = new THREE.Mesh(new THREE.BoxGeometry(HALF_W - 0.04, 0.28, BOOK_D), stackMat);
    rightStack.position.set(HALF_W / 2 + 0.02, -0.12, 0);
    rightStack.receiveShadow = true;
    bookRoot.add(rightStack);

    // Center dark spine groove
    const spineMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.14, BOOK_D + 0.52, 16),
      new THREE.MeshStandardMaterial({ color: 0x385e42, roughness: 0.8 })
    );
    spineMesh.rotation.x = Math.PI / 2;
    spineMesh.position.set(0, -0.26, 0);
    bookRoot.add(spineMesh);

    // Left & Right Curved Spread Pages (receive shadows from every pop-up!)
    const leftGeo = createCurvedPageGeometry(HALF_W, BOOK_D, false);
    const rightGeo = createCurvedPageGeometry(HALF_W, BOOK_D, true);

    // Split UVs so one 16:9 illustrated spread maps seamlessly across left (0..0.5) and right (0.5..1)
    const lUv = leftGeo.attributes.uv;
    for (let i = 0; i < lUv.count; i++) lUv.setX(i, lUv.getX(i) * 0.5);
    const rUv = rightGeo.attributes.uv;
    for (let i = 0; i < rUv.count; i++) rUv.setX(i, 0.5 + rUv.getX(i) * 0.5);

    const pageMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, metalness: 0.02 });
    leftPageMesh = new THREE.Mesh(leftGeo, pageMat.clone());
    leftPageMesh.receiveShadow = true;
    leftPageMesh.position.y = 0.02;
    bookRoot.add(leftPageMesh);

    rightPageMesh = new THREE.Mesh(rightGeo, pageMat.clone());
    rightPageMesh.receiveShadow = true;
    rightPageMesh.position.y = 0.02;
    bookRoot.add(rightPageMesh);

    // Physical 3D Double-Sided Textured Turning Page Leaf (hinged at center spine x = 0)
    turningPageGroup = new THREE.Group();
    turningPageGroup.position.set(0, 0.08, 0);
    turningPageGroup.visible = false;

    const frontTurnGeo = new THREE.PlaneGeometry(HALF_W, BOOK_D, 20, 4);
    frontTurnGeo.rotateX(-Math.PI / 2);
    frontTurnGeo.translate(HALF_W / 2, 0.008, 0);
    const fUv = frontTurnGeo.attributes.uv;
    for (let i = 0; i < fUv.count; i++) fUv.setX(i, 0.5 + fUv.getX(i) * 0.5);

    const backTurnGeo = new THREE.PlaneGeometry(HALF_W, BOOK_D, 20, 4);
    backTurnGeo.rotateX(-Math.PI / 2);
    backTurnGeo.translate(HALF_W / 2, -0.008, 0);
    const bUv = backTurnGeo.attributes.uv;
    for (let i = 0; i < bUv.count; i++) bUv.setX(i, 0.5 - bUv.getX(i) * 0.5);

    turningFrontMesh = new THREE.Mesh(
      frontTurnGeo,
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, side: THREE.FrontSide })
    );
    turningFrontMesh.castShadow = true;
    turningFrontMesh.receiveShadow = true;

    turningBackMesh = new THREE.Mesh(
      backTurnGeo,
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, side: THREE.BackSide })
    );
    turningBackMesh.castShadow = true;
    turningBackMesh.receiveShadow = true;

    turningPageGroup.add(turningFrontMesh, turningBackMesh);
    bookRoot.add(turningPageGroup);

    // Container for all pop-up standees on the active spread
    popupsGroup = new THREE.Group();
    bookRoot.add(popupsGroup);
  }

  function buildSkyBackdrop() {
    skyGroup = new THREE.Group();
    skyGroup.position.set(0, 0.14, -BOOK_D / 2 + 0.05);
    bookRoot.add(skyGroup);

    const skyW = BOOK_W - 0.15;
    const skyH = 4.05;
    const skyGeo = new THREE.PlaneGeometry(skyW, skyH);
    skyGeo.translate(0, skyH / 2, 0);

    skyDayMat = new THREE.MeshStandardMaterial({
      map: createSkyArchTexture(false),
      transparent: true,
      roughness: 0.88,
      side: THREE.DoubleSide,
    });
    const skyDayMesh = new THREE.Mesh(skyGeo, skyDayMat);
    skyDayMesh.receiveShadow = true;
    skyGroup.add(skyDayMesh);

    skyNightMat = new THREE.MeshStandardMaterial({
      map: createSkyArchTexture(true),
      transparent: true,
      opacity: 0,
      roughness: 0.88,
      side: THREE.DoubleSide,
    });
    const skyNightMesh = new THREE.Mesh(skyGeo, skyNightMat);
    skyNightMesh.position.z = 0.02;
    skyGroup.add(skyNightMesh);

    // Layered rolling green Dutch polder hills standing slightly in front of the sky arch
    const hillsTex = createRollingHillsTexture();
    const hillsMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(skyW - 0.25, 2.35),
      new THREE.MeshStandardMaterial({ map: hillsTex, transparent: true, alphaTest: 0.15, roughness: 0.85, side: THREE.DoubleSide })
    );
    hillsMesh.position.set(0, 1.15, 0.18);
    hillsMesh.receiveShadow = true;
    skyGroup.add(hillsMesh);

    // Drifting 3D Paper Clouds (Day)
    cloudsGroup = new THREE.Group();
    const cloudDefs = [
      { img: 'img/bg_cloud_1.webp', x: -3.5, y: 3.0, w: 2.1, h: 1.15 },
      { img: 'img/bg_cloud_2.webp', x: -0.2, y: 3.2, w: 1.85, h: 1.0 },
      { img: 'img/bg_cloud_3.webp', x: 2.25, y: 2.8, w: 1.65, h: 0.92 },
    ];
    cloudDefs.forEach((cd, i) => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(cd.w, cd.h),
        new THREE.MeshBasicMaterial({ map: loadRawTexture(cd.img), transparent: true, opacity: 1, depthWrite: false })
      );
      m.position.set(cd.x, cd.y, 0.25 + i * 0.05);
      m.userData.baseX = cd.x;
      m.userData.phase = i * 2.1;
      cloudsGroup.add(m);
    });
    skyGroup.add(cloudsGroup);

    // Smiling Rotating Sun (Day, tappable!)
    sunGroup = new THREE.Group();
    sunGroup.position.set(4.15, 3.05, 0.34);
    const rays = new THREE.Mesh(
      new THREE.PlaneGeometry(1.75, 1.75),
      new THREE.MeshBasicMaterial({ map: loadRawTexture('img/bg_sun_rays.webp'), transparent: true, opacity: 1, depthWrite: false })
    );
    rays.name = 'sunRays';
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(1.15, 1.15),
      new THREE.MeshBasicMaterial({ map: loadRawTexture('img/bg_sun_face.webp'), transparent: true, opacity: 1, depthWrite: false })
    );
    face.position.z = 0.03;
    face.userData.specialTap = 'sun';
    sunGroup.add(rays, face);
    skyGroup.add(sunGroup);

    // Glowing Crescent Moon (Night, tappable!)
    moonMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.42, 1.42),
      new THREE.MeshBasicMaterial({ map: loadRawTexture('img/w_maan.webp'), transparent: true, opacity: 0, depthWrite: false })
    );
    moonMesh.position.set(4.05, 3.05, 0.35);
    moonMesh.userData.specialTap = 'moon';
    skyGroup.add(moonMesh);

    // Twinkling Stars (Night)
    starsGroup = new THREE.Group();
    const starTex = loadRawTexture('img/w_ster.webp');
    const starCoords = [[-4.4, 3.25], [-3.2, 2.55], [-2.1, 3.4], [-0.8, 2.8], [0.5, 3.35], [1.7, 2.7], [2.7, 3.25], [-4.1, 2.05]];
    starCoords.forEach(([sx, sy], i) => {
      const s = new THREE.Mesh(
        new THREE.PlaneGeometry(0.42, 0.42),
        new THREE.MeshBasicMaterial({ map: starTex, transparent: true, opacity: 0, depthWrite: false })
      );
      s.position.set(sx, sy, 0.28);
      s.userData.phase = i * 0.9;
      starsGroup.add(s);
    });
    skyGroup.add(starsGroup);

    // 3D Floating Golden Fireflies (Night)
    firefliesGroup = new THREE.Group();
    const ffCanvas = document.createElement('canvas');
    ffCanvas.width = 64; ffCanvas.height = 64;
    const fctx = ffCanvas.getContext('2d');
    const fg = fctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    fg.addColorStop(0, 'rgba(255, 250, 190, 1)');
    fg.addColorStop(0.4, 'rgba(255, 224, 102, 0.75)');
    fg.addColorStop(1, 'rgba(255, 224, 102, 0)');
    fctx.fillStyle = fg; fctx.fillRect(0, 0, 64, 64);
    const ffTex = new THREE.CanvasTexture(ffCanvas);

    for (let i = 0; i < 12; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: ffTex, transparent: true, opacity: 0, depthWrite: false }));
      sp.scale.set(0.48, 0.48, 1);
      sp.userData = {
        bx: (Math.random() - 0.5) * 9.5,
        by: 0.7 + Math.random() * 2.2,
        bz: (Math.random() - 0.5) * 5.2,
        phase: Math.random() * Math.PI * 2,
      };
      sp.position.set(sp.userData.bx, sp.userData.by, sp.userData.bz);
      firefliesGroup.add(sp);
    }
    bookRoot.add(firefliesGroup);
  }

  /* ==================== BUILD SPREAD STANDEES ==================== */
  function clearPopups() {
    while (popupsGroup.children.length) {
      popupsGroup.remove(popupsGroup.children[0]);
    }
    standees = [];
    particles = [];
    if (charlyObj && charlyObj.standee) charlyObj.standee.stop();
    charlyObj = null;
    sheepObj = null;
  }

  function addVFoldBrace(parent, height) {
    // Authentic folded cream paper triangular brace behind each standee
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(0, height * 0.42);
    shape.lineTo(height * 0.24, 0);
    shape.closePath();
    const geo = new THREE.ShapeGeometry(shape);
    geo.rotateY(Math.PI / 2);
    const brace = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({ color: 0xf4ead0, roughness: 0.9, side: THREE.DoubleSide })
    );
    brace.position.set(0, 0, -0.05);
    brace.castShadow = true;
    parent.add(brace);
  }

  function createPaperCutoutStandee(item, isAnimal, index, discoveredSet) {
    const pivot = new THREE.Group();
    const groundY = pageSurfaceY(item.x) + 0.03 + (item.yOffset || 0);
    pivot.position.set(item.x, groundY, item.z);

    const cardGroup = new THREE.Group();
    pivot.add(cardGroup);

    const h = item.h || 2.1;
    let frontMesh = null;
    let backMesh = null;
    let sailsGroup = null;
    let bushPivot = null;
    let bunnyGroup = null;

    if (item.kind === 'windmill') {
      const baseTex = createWindmillBaseTexture();
      const w = h * 0.85;
      const geo = new THREE.PlaneGeometry(w, h);
      geo.translate(0, h / 2, 0);
      frontMesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
        map: baseTex, transparent: true, alphaTest: 0.25, roughness: 0.72, side: THREE.DoubleSide,
      }));
      frontMesh.castShadow = true;
      frontMesh.receiveShadow = true;
      frontMesh.userData.standeeId = item.id;
      cardGroup.add(frontMesh);

      // Rotating 3D Windmill Sails mounted cleanly in front of the tower!
      sailsGroup = new THREE.Group();
      sailsGroup.position.set(0, h * 0.68, 0.09);
      const sailsMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(h * 0.88, h * 0.88),
        new THREE.MeshStandardMaterial({
          map: createWindmillSailsTexture(), transparent: true, alphaTest: 0.25, roughness: 0.7, side: THREE.DoubleSide,
        })
      );
      sailsMesh.castShadow = true;
      sailsMesh.userData.standeeId = item.id;
      sailsGroup.add(sailsMesh);
      cardGroup.add(sailsGroup);
      addVFoldBrace(cardGroup, h);
    } else if (item.kind === 'peekaboo') {
      // Real 3D Lift-the-Flap Flower Bush + Huge Bunny behind it!
      bunnyGroup = new THREE.Group();
      bunnyGroup.position.set(0, -0.35, -0.06);
      bunnyGroup.scale.set(0.62, 0.62, 0.62);
      cardGroup.add(bunnyGroup);

      const bMat = new THREE.MeshStandardMaterial({ transparent: true, alphaTest: 0.25, roughness: 0.72, side: THREE.DoubleSide });
      const bGeo = new THREE.PlaneGeometry(h, h);
      bGeo.translate(0, h / 2, 0);
      const bMesh = new THREE.Mesh(bGeo, bMat);
      bMesh.castShadow = true;
      bMesh.userData.standeeId = item.id;
      bunnyGroup.add(bMesh);
      loadStickerTexture(item.img, ({ tex, aspect }) => {
        bMat.map = tex;
        bMat.needsUpdate = true;
        bMesh.scale.x = aspect;
      });

      // Hinged 3D Bush Flap in front of bunny
      bushPivot = new THREE.Group();
      bushPivot.position.set(0, 0, 0.14);
      const bushTex = createBushFlapTexture();
      const bushGeo = new THREE.PlaneGeometry(h * 1.15, h * 0.78);
      bushGeo.translate(0, (h * 0.78) / 2, 0);
      frontMesh = new THREE.Mesh(bushGeo, new THREE.MeshStandardMaterial({
        map: bushTex, transparent: true, alphaTest: 0.25, roughness: 0.78, side: THREE.DoubleSide,
      }));
      frontMesh.castShadow = true;
      frontMesh.userData.standeeId = item.id;
      bushPivot.add(frontMesh);
      cardGroup.add(bushPivot);
    } else {
      const mat = new THREE.MeshStandardMaterial({
        transparent: true,
        alphaTest: 0.25,
        roughness: 0.72,
        metalness: 0.02,
        side: THREE.FrontSide,
      });
      const backMat = new THREE.MeshStandardMaterial({
        color: 0xf4ead0,
        transparent: true,
        alphaTest: 0.25,
        roughness: 0.9,
        side: THREE.BackSide,
      });

      const geo = new THREE.PlaneGeometry(h, h);
      geo.translate(0, h / 2, 0);
      frontMesh = new THREE.Mesh(geo, mat);
      frontMesh.castShadow = true;
      frontMesh.receiveShadow = true;
      frontMesh.userData.standeeId = item.id;
      cardGroup.add(frontMesh);

      // Physical cream cardstock backing layer slightly behind front
      backMesh = new THREE.Mesh(geo, backMat);
      backMesh.position.z = -0.045;
      backMesh.castShadow = true;
      cardGroup.add(backMesh);

      if (!item.yOffset && item.kind !== 'butterfly') {
        addVFoldBrace(cardGroup, h);
      }

      loadStickerTexture(item.img, ({ tex, aspect }) => {
        mat.map = tex;
        mat.needsUpdate = true;
        backMat.alphaMap = null;
        backMat.map = tex;
        backMat.needsUpdate = true;
        frontMesh.scale.x = aspect;
        backMesh.scale.x = aspect;
      });

      // Live animated Sheep frames
      if (item.kind === 'sheep') {
        const frameUrls = [
          'img/sheep_body.webp', 'img/sheep_blink.webp', 'img/sheep_chew1.webp',
          'img/sheep_chew2.webp', 'img/sheep_ears.webp', 'img/sheep_tilt.webp', 'img/sheep_baa.webp',
        ];
        const loaded = {};
        frameUrls.forEach((u) => loadStickerTexture(u, (res) => { loaded[u] = res; }));
        sheepObj = { mesh: frontMesh, backMesh, mat, backMat, loaded, nextSwitch: 1.5, baaUntil: 0 };
      }
    }

    // Golden discovered star badge hovering cleanly at upper-right of animal
    let badgeMesh = null;
    if (isAnimal) {
      badgeMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(0.54, 0.54),
        new THREE.MeshBasicMaterial({ map: starBadgeTex, transparent: true, depthWrite: false })
      );
      badgeMesh.position.set(h * 0.42, h * 0.92, 0.16);
      badgeMesh.visible = discoveredSet.has(item.id);
      cardGroup.add(badgeMesh);
    }

    popupsGroup.add(pivot);
    const entry = {
      id: item.id,
      item,
      isAnimal,
      pivot,
      cardGroup,
      frontMesh,
      sailsGroup,
      bushPivot,
      bunnyGroup,
      badgeMesh,
      baseX: item.x,
      baseY: groundY,
      baseZ: item.z,
      baseH: h,
      foldDelay: (index % 7) * 0.06,
      animTimer: 0,
      animType: item.anim || 'hop',
      fastSpinUntil: 0,
      flapOpenUntil: 0,
      phase: index * 1.37,
    };
    standees.push(entry);
    return entry;
  }

  function addForegroundGrassStrips() {
    const grassTex = createGrassStripTexture();
    const stripGeo = new THREE.PlaneGeometry(BOOK_W - 0.5, 0.95);
    stripGeo.translate(0, 0.475, 0);
    const strip = new THREE.Mesh(
      stripGeo,
      new THREE.MeshStandardMaterial({ map: grassTex, transparent: true, alphaTest: 0.25, roughness: 0.82, side: THREE.DoubleSide })
    );
    strip.position.set(0, 0.05, BOOK_D / 2 - 0.28);
    strip.castShadow = true;
    popupsGroup.add(strip);
    standees.push({
      id: '_fg_grass',
      item: {},
      isAnimal: false,
      pivot: strip,
      cardGroup: strip,
      baseX: 0, baseY: 0.05, baseZ: BOOK_D / 2 - 0.28, baseH: 0.95,
      foldDelay: 0.22, animTimer: 0, phase: 0,
    });
  }

  function addCharlyStandee(cPos) {
    const pivot = new THREE.Group();
    const groundY = pageSurfaceY(cPos.x) + 0.03;
    pivot.position.set(cPos.x, groundY, cPos.z);

    const cardGroup = new THREE.Group();
    pivot.add(cardGroup);

    const canvas = document.createElement('canvas');
    canvas.width = 440;
    canvas.height = 486;
    const tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;

    const h = cPos.h || 2.35;
    const w = h * (440 / 486);
    const geo = new THREE.PlaneGeometry(w, h);
    geo.translate(0, h / 2, 0);

    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      transparent: true,
      alphaTest: 0.18,
      roughness: 0.72,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.standeeId = 'charly';
    cardGroup.add(mesh);
    addVFoldBrace(cardGroup, h * 0.85);

    popupsGroup.add(pivot);

    const standee = new CharlyStandee(canvas);
    standee.start();
    standee.play(nightMode ? 'sleep' : 'wave', { holdSleep: nightMode });

    charlyObj = { standee, canvas, tex, pivot, cardGroup };
    standees.push({
      id: 'charly',
      item: { id: 'charly', name: 'Charly', soundText: 'Woef!', img: 'img/charly_head.webp' },
      isAnimal: false,
      pivot,
      cardGroup,
      frontMesh: mesh,
      baseX: cPos.x, baseY: groundY, baseZ: cPos.z, baseH: h,
      foldDelay: 0.18, animTimer: 0, animType: 'charly', phase: 0,
    });
  }

  /* ==================== LOAD WORLD & SPREADS ==================== */
  function loadWorld(world, discoveredSet, spreadIdx = 0) {
    currentWorld = world;
    currentSpreadIdx = Math.max(0, Math.min((world.spreads || []).length - 1, spreadIdx));
    buildSpread(currentSpreadIdx, discoveredSet);
  }

  function buildSpread(spreadIdx, discoveredSet) {
    if (!currentWorld || !currentWorld.spreads) return;
    const spread = currentWorld.spreads[spreadIdx];
    if (!spread) return;

    const gTex = loadRawTexture(spread.groundImg);
    leftPageMesh.material.map = gTex;
    leftPageMesh.material.needsUpdate = true;
    rightPageMesh.material.map = gTex;
    rightPageMesh.material.needsUpdate = true;

    clearPopups();

    let idx = 0;
    for (const p of (spread.props || [])) {
      createPaperCutoutStandee(p, false, idx++, discoveredSet);
    }
    for (const a of (spread.animals || [])) {
      createPaperCutoutStandee(a, true, idx++, discoveredSet);
    }
    addCharlyStandee(spread.charly || { x: 0, z: 2.0, h: 2.35 });

    if (onSpreadChangeCallback) {
      onSpreadChangeCallback(spreadIdx, currentWorld.spreads.length, spread);
    }
  }

  function openBookAnimation() {
    bookOpenVal = 0.02;
    bookOpenTarget = 1;
    // Start pop-ups folded flat so they spring upright as the book opens!
    applyFoldAmount(0);
  }

  function closeBookAnimation() {
    bookOpenTarget = 0;
  }

  function turnPage(dir, discoveredSet) {
    if (!currentWorld || !currentWorld.spreads || pageTurnState) return false;
    const nextIdx = currentSpreadIdx + dir;
    if (nextIdx < 0 || nextIdx >= currentWorld.spreads.length) return false;

    const curSpread = currentWorld.spreads[currentSpreadIdx];
    const nextSpread = currentWorld.spreads[nextIdx];
    const curTex = loadRawTexture(curSpread.groundImg);
    const nextTex = loadRawTexture(nextSpread.groundImg);

    pageTurnState = {
      dir,
      progress: 0,
      nextSpreadIdx: nextIdx,
      discoveredSet,
      curTex,
      nextTex,
      leafStarted: false,
      leafLanded: false,
    };
    return true;
  }

  function updateTurningPageCurl(angleRad) {
    // Graceful physical paper flex as the leaf arcs through the air (0 -> PI -> 0)
    const flex = Math.sin(angleRad) * 0.42;
    [turningFrontMesh, turningBackMesh].forEach((mesh, idx) => {
      const pos = mesh.geometry.attributes.position;
      const yBias = idx === 0 ? 0.008 : -0.008;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const u = Math.max(0, Math.min(1, x / HALF_W));
        const arch = Math.sin(u * Math.PI) * (0.18 + flex);
        pos.setY(i, arch + yBias);
      }
      pos.needsUpdate = true;
      mesh.geometry.computeVertexNormals();
    });
  }

  /* ==================== 3D SPARKLE BURST PARTICLES ==================== */
  function spawnBurst(x, y, z) {
    const colors = [0xffe066, 0xff8fab, 0x78c4ee, 0x9bd04e, 0xffffff];
    for (let i = 0; i < 10; i++) {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: starBadgeTex,
          color: colors[i % colors.length],
          transparent: true,
          opacity: 1,
          depthWrite: false,
        })
      );
      sp.position.set(x, y, z + 0.25);
      const sz = 0.34 + Math.random() * 0.26;
      sp.scale.set(sz, sz, 1);
      const angle = (i / 10) * Math.PI * 2 + Math.random() * 0.4;
      const spd = 1.6 + Math.random() * 1.4;
      sp.userData = {
        vx: Math.cos(angle) * spd,
        vy: 2.2 + Math.random() * 1.8,
        vz: (Math.random() - 0.5) * 1.2,
        life: 0.95,
        maxLife: 0.95,
      };
      bookRoot.add(sp);
      particles.push(sp);
    }
  }

  /* ==================== INTERACTION & RAYCASTING ==================== */
  function triggerStandeeById(id) {
    const s = standees.find((x) => x.id === id);
    if (!s) return;
    activateStandee(s);
  }

  function activateStandee(s) {
    if (s.id === '_fg_grass') return;
    s.animTimer = 1.15;

    if (s.item.kind === 'windmill') {
      s.fastSpinUntil = performance.now() + 3600;
    }
    if (s.item.kind === 'peekaboo') {
      s.flapOpenUntil = performance.now() + 3200;
    }
    if (s.item.kind === 'sheep' && sheepObj) {
      sheepObj.baaUntil = performance.now() + 1000;
    }

    spawnBurst(s.baseX, s.baseY + s.baseH * 0.72, s.baseZ);

    // Smoothly glide camera slightly toward tapped hero animal for 1.8s!
    if (s.isAnimal || s.id === 'charly') {
      focusTarget.set(s.baseX * 0.32, 0.95, s.baseZ * 0.25);
      focusPosOffset.set(s.baseX * 0.24, -0.7, -1.25);
      focusUntil = performance.now() + 1850;
    }

    if (onInteractCallback) {
      onInteractCallback(s.item, s.isAnimal);
    }
  }

  function setupInput() {
    const dom = renderer.domElement;
    dom.addEventListener('pointerdown', (e) => {
      dragging = true;
      dragMoved = false;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      swipeStartX = e.clientX;
    });

    window.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - dragStartX;
      const dy = e.clientY - dragStartY;
      if (Math.hypot(dx, dy) > 10) dragMoved = true;
      if (!dragMoved) return;
      targetYaw = Math.max(-0.34, Math.min(0.34, dx * 0.0024));
      targetPitch = Math.max(-0.18, Math.min(0.22, dy * 0.0018));
    });

    window.addEventListener('pointerup', (e) => {
      if (!dragging) return;
      dragging = false;
      const totalDx = e.clientX - swipeStartX;

      if (!dragMoved) {
        // Raycast tap against all 3D standees + sun/moon!
        const rect = dom.getBoundingClientRect();
        pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointer, camera);

        const hits = raycaster.intersectObjects(bookRoot.children, true);
        for (const hit of hits) {
          const obj = hit.object;
          if (obj.userData && obj.userData.specialTap) {
            if (onInteractCallback) {
              if (obj.userData.specialTap === 'sun' && !nightMode) {
                spawnBurst(4.15, 3.6, -3.1);
                onInteractCallback({ id: 'zon', name: 'Zon', word: 'zon', soundText: 'Straal! ☀️', sfx: 'sun', img: 'img/bg_sun_face.webp' }, false);
                return;
              }
              if (obj.userData.specialTap === 'moon' && nightMode) {
                spawnBurst(4.0, 3.6, -3.1);
                onInteractCallback({ id: 'maan', name: 'Maan', word: 'maan', soundText: 'Twinkel! 🌙', sfx: 'moon', img: 'img/w_maan.webp' }, false);
                return;
              }
            }
          }
          if (obj.userData && obj.userData.standeeId) {
            triggerStandeeById(obj.userData.standeeId);
            return;
          }
        }
      } else {
        // Spring orbit back gently
        targetYaw = 0;
        targetPitch = 0;
        // Horizontal swipe > 120px turns the physical page!
        if (Math.abs(totalDx) > 120 && onInteractCallback) {
          window.dispatchEvent(new CustomEvent('popup-swipe-turn', { detail: { dir: totalDx < 0 ? 1 : -1 } }));
        }
      }
      setTimeout(() => { dragMoved = false; }, 30);
    });
  }

  /* ==================== ANIMATION LOOP ==================== */
  function easeOutBack(x) {
    const c1 = 1.65;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
  }

  function applyFoldAmount(globalFold, isClosing = false) {
    // Sky arch unfolds smoothly from flat (-PI/2) to upright (-0.04)
    const clamped = Math.max(0, Math.min(1, globalFold));
    const skyT = Math.max(0, Math.min(1, clamped * 1.12));
    const skyEase = isClosing ? (skyT * skyT) : (skyT >= 1 ? 1 : easeOutBack(skyT));
    skyGroup.rotation.x = -Math.PI / 2 * (1 - skyEase) - 0.04;
    skyGroup.visible = clamped > 0.03;

    for (const s of standees) {
      const delay = isClosing ? (0.18 - Math.min(0.18, s.foldDelay)) : s.foldDelay;
      const localT = Math.max(0, Math.min(1, (clamped - delay) / Math.max(0.25, 1 - delay)));
      const eased = isClosing ? (localT * localT) : (localT >= 1 ? 1 : easeOutBack(localT));
      s.pivot.rotation.x = -Math.PI / 2 * (1 - eased);
      // Tuck completely flush onto page when folded flat so turning leaf NEVER clips a standee!
      s.pivot.visible = localT > 0.03;
    }
  }

  function animate() {
    rafId = requestAnimationFrame(animate);
    const dt = Math.min(0.05, clock.getDelta());
    const t = clock.elapsedTime;
    const now = performance.now();

    // 1. Update live 2D Charly CanvasTexture
    if (charlyObj && charlyObj.tex) {
      charlyObj.tex.needsUpdate = true;
    }

    // 2. Book opening & physical 3-phase double-sided 3D page-turn animation
    //    Phase 1 (0.00 -> 0.30): Fold all pop-ups flat onto the page (zero clipping!)
    //    Phase 2 (0.30 -> 0.72): Textured double-sided paper leaf turns 180° across the spine!
    //    Phase 3 (0.72 -> 1.00): New spread's pop-ups spring upright with staggered elastic bounce!
    if (pageTurnState) {
      pageTurnState.progress = Math.min(1, pageTurnState.progress + dt * 0.85);
      const p = pageTurnState.progress;

      if (p < 0.30) {
        const fold = 1 - (p / 0.30);
        applyFoldAmount(fold, true);
      } else if (p < 0.72) {
        if (!pageTurnState.leafStarted) {
          pageTurnState.leafStarted = true;
          applyFoldAmount(0, true);
          popupsGroup.visible = false;
          skyGroup.visible = false;

          if (pageTurnState.dir > 0) {
            // Turning forward (right -> left): front of leaf = current right, back = next left
            turningFrontMesh.material.map = pageTurnState.curTex;
            turningBackMesh.material.map = pageTurnState.nextTex;
            // Immediately reveal next spread's right half underneath!
            rightPageMesh.material.map = pageTurnState.nextTex;
            rightPageMesh.material.needsUpdate = true;
          } else {
            // Turning backward (left -> right): back of leaf = current left, front = next right
            turningBackMesh.material.map = pageTurnState.curTex;
            turningFrontMesh.material.map = pageTurnState.nextTex;
            // Immediately reveal next spread's left half underneath!
            leftPageMesh.material.map = pageTurnState.nextTex;
            leftPageMesh.material.needsUpdate = true;
          }
          turningFrontMesh.material.needsUpdate = true;
          turningBackMesh.material.needsUpdate = true;
          turningPageGroup.visible = true;
        }

        const tp = (p - 0.30) / 0.42; // 0..1
        const easeP = tp < 0.5 ? 2 * tp * tp : 1 - Math.pow(-2 * tp + 2, 2) / 2;
        const ang = pageTurnState.dir > 0 ? (easeP * Math.PI) : ((1 - easeP) * Math.PI);
        turningPageGroup.rotation.z = ang;
        turningPageGroup.position.y = 0.08 + Math.sin(ang) * 0.14;
        updateTurningPageCurl(ang);
      } else {
        if (!pageTurnState.leafLanded) {
          pageTurnState.leafLanded = true;
          turningPageGroup.visible = false;
          currentSpreadIdx = pageTurnState.nextSpreadIdx;
          buildSpread(currentSpreadIdx, pageTurnState.discoveredSet);
          popupsGroup.visible = true;
          skyGroup.visible = true;
          applyFoldAmount(0, false);
        }
        const unfold = (p - 0.72) / 0.28;
        applyFoldAmount(unfold, false);
      }

      if (p >= 1) {
        turningPageGroup.visible = false;
        popupsGroup.visible = true;
        skyGroup.visible = true;
        pageTurnState = null;
        bookOpenVal = 1;
        applyFoldAmount(1, false);
      }
    } else {
      if (Math.abs(bookOpenVal - bookOpenTarget) > 0.002) {
        bookOpenVal += (bookOpenTarget - bookOpenVal) * Math.min(1, dt * 3.8);
        applyFoldAmount(bookOpenVal, bookOpenTarget < bookOpenVal);
      } else {
        bookOpenVal = bookOpenTarget;
        if (bookOpenVal >= 0.99) applyFoldAmount(1, false);
      }
    }

    // 3. Lively idle & tap animations on every standee
    for (const s of standees) {
      if (s.id === '_fg_grass') continue;

      // Windmill continuous 3D sail spin
      if (s.sailsGroup) {
        const speed = now < s.fastSpinUntil ? 7.5 : 1.05;
        s.sailsGroup.rotation.z -= dt * speed;
      }

      // Peekaboo 3D Bush Flap + Bunny pop-up
      if (s.bushPivot && s.bunnyGroup) {
        const isOpen = now < s.flapOpenUntil;
        const targetFlapRot = isOpen ? 1.18 : 0;
        const targetBunnyY = isOpen ? 0.42 : -0.35;
        const targetBunnyScale = isOpen ? 1.04 : 0.62;
        s.bushPivot.rotation.x += (targetFlapRot - s.bushPivot.rotation.x) * Math.min(1, dt * 9);
        s.bunnyGroup.position.y += (targetBunnyY - s.bunnyGroup.position.y) * Math.min(1, dt * 9);
        const curS = s.bunnyGroup.scale.x + (targetBunnyScale - s.bunnyGroup.scale.x) * Math.min(1, dt * 9);
        s.bunnyGroup.scale.set(curS, curS, curS);
      }

      // Butterfly 3D figure-8 flight (centered over meadow path, never blocking Goat!)
      if (s.item.kind === 'butterfly') {
        s.pivot.position.x = s.baseX + Math.sin(t * 1.1) * 0.72;
        s.pivot.position.y = s.baseY + 1.25 + Math.sin(t * 2.6) * 0.3;
        s.pivot.position.z = s.baseZ + Math.cos(t * 0.9) * 0.45;
        s.cardGroup.rotation.z = Math.sin(t * 6.5) * 0.16;
      } else if (s.id !== 'charly') {
        // Gentle breathing/sway idle life on animals (NEVER on Charly!)
        if (s.animType === 'glide') {
          s.pivot.position.x = s.baseX + Math.sin(t * 0.75) * 0.55;
          s.pivot.position.z = s.baseZ + Math.cos(t * 0.75) * 0.25;
          s.cardGroup.rotation.z = Math.sin(t * 2.2) * 0.05;
        } else if (s.isAnimal) {
          s.cardGroup.rotation.z = Math.sin(t * 1.8 + s.phase) * 0.032;
        }
      }

      // Dramatic multi-stage tap choreography!
      if (s.animTimer > 0) {
        s.animTimer = Math.max(0, s.animTimer - dt);
        const u = 1 - s.animTimer / 1.15; // 0..1
        if (s.id !== 'charly') {
          const hopH = s.animType === 'leap' ? 1.35 : (s.animType === 'bounce' ? 0.95 : 0.72);
          const jump = Math.abs(Math.sin(u * Math.PI * 2)) * hopH * (1 - u * 0.35);
          s.cardGroup.position.y = jump;
          s.cardGroup.rotation.z = Math.sin(u * Math.PI * 4) * 0.18 * (1 - u);
          const squash = 1 + Math.sin(u * Math.PI * 4) * 0.09 * (1 - u);
          s.cardGroup.scale.set(1 / Math.sqrt(squash), squash, 1);
        }
      } else if (s.id !== 'charly' && s.item.kind !== 'butterfly') {
        s.cardGroup.position.y *= 0.85;
        s.cardGroup.scale.lerp(new THREE.Vector3(1, 1, 1), 0.2);
      }

      // Night owl soft glow pulse in Night mode
      if (s.id === 'uil' && s.frontMesh && s.frontMesh.material) {
        const em = nightLerp > 0.2 ? (0.35 + Math.sin(t * 3) * 0.12) * nightLerp : 0;
        s.frontMesh.material.emissive = new THREE.Color(0xffe082);
        s.frontMesh.material.emissiveIntensity = em;
      }
    }

    // 4. Live animated Sheep frames
    if (sheepObj) {
      if (now < sheepObj.baaUntil && sheepObj.loaded['img/sheep_baa.webp']) {
        sheepObj.mat.map = sheepObj.loaded['img/sheep_baa.webp'].tex;
        sheepObj.mat.needsUpdate = true;
      } else if (t > sheepObj.nextSwitch) {
        sheepObj.nextSwitch = t + 1.6 + Math.random() * 1.4;
        const pool = ['img/sheep_body.webp', 'img/sheep_body.webp', 'img/sheep_blink.webp', 'img/sheep_chew1.webp', 'img/sheep_chew2.webp', 'img/sheep_ears.webp', 'img/sheep_tilt.webp'];
        const pick = pool[Math.floor(Math.random() * pool.length)];
        if (sheepObj.loaded[pick]) {
          sheepObj.mat.map = sheepObj.loaded[pick].tex;
          sheepObj.mat.needsUpdate = true;
        }
      }
    }

    // 5. Sky clouds, rotating sun, twinkling stars & 3D fireflies
    cloudsGroup.children.forEach((c) => {
      c.position.x = c.userData.baseX + Math.sin(t * 0.22 + c.userData.phase) * 0.45;
    });
    const rays = sunGroup.getObjectByName('sunRays');
    if (rays) rays.rotation.z = t * 0.25;

    // Smooth Day <-> Night transition (crisp fade of clouds & sun!)
    const nightTarget = nightMode ? 1 : 0;
    nightLerp += (nightTarget - nightLerp) * Math.min(1, dt * 4.2);

    skyNightMat.opacity = nightLerp;
    const daySkyAlpha = Math.max(0, 1 - nightLerp * 2.1);
    cloudsGroup.visible = daySkyAlpha > 0.02;
    cloudsGroup.children.forEach((c) => { c.material.opacity = daySkyAlpha; });
    sunGroup.visible = daySkyAlpha > 0.02;
    sunGroup.children.forEach((c) => { c.material.opacity = daySkyAlpha; });
    sunGroup.scale.setScalar(1 - nightLerp * 0.35);
    moonMesh.material.opacity = Math.max(0, (nightLerp - 0.15) / 0.85);
    moonMesh.visible = nightLerp > 0.15;

    starsGroup.children.forEach((s) => {
      s.material.opacity = nightLerp * (0.55 + 0.45 * Math.sin(t * 2.5 + s.userData.phase));
      s.visible = nightLerp > 0.05;
    });

    firefliesGroup.children.forEach((ff) => {
      ff.visible = nightLerp > 0.05;
      ff.material.opacity = nightLerp * (0.45 + 0.55 * Math.sin(t * 2.8 + ff.userData.phase));
      ff.position.x = ff.userData.bx + Math.sin(t * 0.8 + ff.userData.phase) * 0.55;
      ff.position.y = ff.userData.by + Math.cos(t * 1.2 + ff.userData.phase) * 0.32;
    });

    // Dynamic lighting shift Day <-> Night
    dirLight.color.setRGB(1 - 0.52 * nightLerp, 0.96 - 0.36 * nightLerp, 0.87 + 0.08 * nightLerp);
    dirLight.intensity = 1.15 - 0.58 * nightLerp;
    hemiLight.color.setRGB(0.87 - 0.65 * nightLerp, 0.95 - 0.68 * nightLerp, 1 - 0.45 * nightLerp);
    hemiLight.intensity = 0.82 - 0.45 * nightLerp;
    nightGlowLight.intensity = nightLerp * 1.35;

    // 6. 3D Particle bursts
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.userData.life -= dt;
      if (p.userData.life <= 0) {
        bookRoot.remove(p);
        particles.splice(i, 1);
        continue;
      }
      p.position.x += p.userData.vx * dt;
      p.position.y += p.userData.vy * dt;
      p.position.z += p.userData.vz * dt;
      p.userData.vy -= 4.2 * dt;
      p.material.opacity = p.userData.life / p.userData.maxLife;
    }

    // 7. Smooth camera orbit + subtle breathing + tap focus glide
    if (now > focusUntil) {
      focusTarget.lerp(new THREE.Vector3(0, 0.72, 0.08), Math.min(1, dt * 3));
      focusPosOffset.lerp(new THREE.Vector3(0, 0, 0), Math.min(1, dt * 3));
    }
    orbitYaw += (targetYaw - orbitYaw) * Math.min(1, dt * 6);
    orbitPitch += (targetPitch - orbitPitch) * Math.min(1, dt * 6);

    const breathe = Math.sin(t * 0.65) * 0.07;
    const baseCamX = Math.sin(orbitYaw) * 13.1 + focusPosOffset.x;
    const baseCamY = 9.4 + orbitPitch * 6.5 + breathe + focusPosOffset.y;
    const baseCamZ = Math.cos(orbitYaw) * 13.1 + focusPosOffset.z;
    camera.position.lerp(new THREE.Vector3(baseCamX, baseCamY, baseCamZ), Math.min(1, dt * 5));
    camera.lookAt(focusTarget);

    renderer.render(scene, camera);
  }

  return {
    init,
    loadWorld,
    openBookAnimation,
    closeBookAnimation,
    turnPage,
    setNightMode(on) { nightMode = !!on; },
    playCharly(action, opts) {
      if (charlyObj && charlyObj.standee) charlyObj.standee.play(action, opts);
    },
    markDiscovered(id) {
      const s = standees.find((x) => x.id === id);
      if (s && s.badgeMesh) s.badgeMesh.visible = true;
    },
    clearDiscoveredMarks() {
      standees.forEach((s) => { if (s.badgeMesh) s.badgeMesh.visible = false; });
    },
    triggerAnimalById: triggerStandeeById,
    getCurrentSpreadIndex() { return currentSpreadIdx; },
    getCurrentSpreadAnimals() {
      if (!currentWorld || !currentWorld.spreads) return [];
      return (currentWorld.spreads[currentSpreadIdx] || {}).animals || [];
    },
  };
})();
