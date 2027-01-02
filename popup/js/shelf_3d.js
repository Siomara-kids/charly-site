/* Proper Three.js 3D Nursery Bookshelf for Charly's Pop-Up Boek
 * - Relief/textured nursery wall (embossed storybook diamond wallpaper + wood beadboard wainscoting with bumpMap)
 * - Sculpted 3D honey-oak wooden bookshelf ledge + decorative corbel brackets + woodgrain bumpMap + PCF soft shadows
 * - 4 real 3D hardcover books (curved cloth spine, thick layered cream page block, linen-embossed drawn covers)
 * - Animated inviting motion on playable book, lift-off opening animation, wiggle on coming-soon books
 * - Warm sunlit nursery lighting + drifting golden sunbeam dust motes + live 24fps 2D Charly standee */
'use strict';

const Shelf3D = (() => {
  let container, renderer, scene, camera;
  let shelfRoot, raycaster, pointer;
  let bookEntries = []; // { world, group, coverMat, basePos, baseRotY, baseRotX, bounceTimer, openingProgress, hoverLerp }
  let charlyObj = null;
  let dustMotes = [];
  let hoveredEntry = null;

  let active = true;
  let clock = null;
  let rafId = null;
  let onSelectWorld = null;
  let onTapCharly = null;

  let parallaxX = 0, parallaxY = 0;
  let targetParX = 0, targetParY = 0;
  let discoveredCount = 0;

  /* ==================== PROCEDURAL RELIEF & WOODGRAIN TEXTURES ==================== */
  function createReliefWallTextures() {
    const W = 1024, H = 1024;
    const diffC = document.createElement('canvas');
    diffC.width = W; diffC.height = H;
    const dctx = diffC.getContext('2d');

    const bumpC = document.createElement('canvas');
    bumpC.width = W; bumpC.height = H;
    const bctx = bumpC.getContext('2d');

    // Upper nursery wall: warm sunlit cream-peach plaster with embossed diamond-and-star relief wallpaper
    const wallGrad = dctx.createLinearGradient(0, 0, 0, H * 0.68);
    wallGrad.addColorStop(0, '#f9eed9');
    wallGrad.addColorStop(1, '#f0ddc0');
    dctx.fillStyle = wallGrad;
    dctx.fillRect(0, 0, W, H * 0.68);

    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, W, H * 0.68);

    // Subtle embossed botanical diamond lattice + tiny raised stars
    const step = 64;
    for (let y = 0; y < H * 0.68; y += step) {
      for (let x = 0; x < W; x += step) {
        const cx = x + step / 2;
        const cy = y + step / 2;

        // Diffuse gentle warm tone
        dctx.strokeStyle = 'rgba(182, 146, 102, 0.16)';
        dctx.lineWidth = 2;
        dctx.beginPath();
        dctx.moveTo(cx, y + 4); dctx.lineTo(x + step - 4, cy);
        dctx.lineTo(cx, y + step - 4); dctx.lineTo(x + 4, cy);
        dctx.closePath();
        dctx.stroke();

        // Raised relief in bumpMap
        bctx.strokeStyle = '#b4b4b4';
        bctx.lineWidth = 3;
        bctx.beginPath();
        bctx.moveTo(cx, y + 4); bctx.lineTo(x + step - 4, cy);
        bctx.lineTo(cx, y + step - 4); bctx.lineTo(x + 4, cy);
        bctx.closePath();
        bctx.stroke();

        // Tiny raised dot / blossom at center
        dctx.fillStyle = 'rgba(205, 168, 120, 0.18)';
        dctx.beginPath(); dctx.arc(cx, cy, 4.5, 0, Math.PI * 2); dctx.fill();
        bctx.fillStyle = '#dcdcdc';
        bctx.beginPath(); bctx.arc(cx, cy, 5, 0, Math.PI * 2); bctx.fill();
      }
    }

    // Lower nursery wall: cozy vertical wooden beadboard wainscoting with chair rail!
    const wainY = Math.round(H * 0.68);
    dctx.fillStyle = '#ead7b8';
    dctx.fillRect(0, wainY, W, H - wainY);
    bctx.fillStyle = '#909090';
    bctx.fillRect(0, wainY, W, H - wainY);

    for (let x = 0; x < W; x += 48) {
      // Vertical groove
      dctx.fillStyle = 'rgba(115, 76, 40, 0.18)';
      dctx.fillRect(x, wainY, 4, H - wainY);
      dctx.fillStyle = 'rgba(255, 250, 240, 0.45)';
      dctx.fillRect(x + 4, wainY, 3, H - wainY);

      bctx.fillStyle = '#383838';
      bctx.fillRect(x, wainY, 5, H - wainY);
      bctx.fillStyle = '#c8c8c8';
      bctx.fillRect(x + 5, wainY, 4, H - wainY);
    }

    // Horizontal chair-rail trim molding
    dctx.fillStyle = '#d8bc93';
    dctx.fillRect(0, wainY - 14, W, 24);
    dctx.fillStyle = 'rgba(69, 43, 28, 0.25)';
    dctx.fillRect(0, wainY + 10, W, 6);
    bctx.fillStyle = '#f0f0f0';
    bctx.fillRect(0, wainY - 14, W, 22);
    bctx.fillStyle = '#303030';
    bctx.fillRect(0, wainY + 8, W, 8);

    const diff = new THREE.CanvasTexture(diffC);
    diff.encoding = THREE.sRGBEncoding;
    const bump = new THREE.CanvasTexture(bumpC);
    return { diff, bump };
  }

  function createHoneyOakTextures() {
    const W = 512, H = 512;
    const diffC = document.createElement('canvas');
    diffC.width = W; diffC.height = H;
    const dctx = diffC.getContext('2d');

    const bumpC = document.createElement('canvas');
    bumpC.width = W; bumpC.height = H;
    const bctx = bumpC.getContext('2d');

    const grad = dctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#c08d57');
    grad.addColorStop(0.5, '#a97745');
    grad.addColorStop(1, '#8c5f34');
    dctx.fillStyle = grad;
    dctx.fillRect(0, 0, W, H);

    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, W, H);

    for (let y = 0; y < H; y += 6) {
      const wave = Math.sin(y * 0.05) * 8;
      dctx.strokeStyle = y % 12 === 0 ? 'rgba(69, 43, 28, 0.16)' : 'rgba(255, 232, 194, 0.14)';
      dctx.lineWidth = 2.5;
      dctx.beginPath();
      dctx.moveTo(0, y);
      dctx.bezierCurveTo(W * 0.33, y + wave, W * 0.66, y - wave, W, y);
      dctx.stroke();

      bctx.strokeStyle = y % 12 === 0 ? '#555555' : '#aaaaaa';
      bctx.lineWidth = 2;
      bctx.beginPath();
      bctx.moveTo(0, y);
      bctx.bezierCurveTo(W * 0.33, y + wave, W * 0.66, y - wave, W, y);
      bctx.stroke();
    }

    const diff = new THREE.CanvasTexture(diffC);
    diff.encoding = THREE.sRGBEncoding;
    const bump = new THREE.CanvasTexture(bumpC);
    return { diff, bump };
  }

  function createLinenBumpTexture() {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 256; i += 4) {
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(i, 0, 1, 256);
      ctx.fillRect(0, i, 256, 1);
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(3, 4);
    return t;
  }

  function createPageEdgeTexture() {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#f8f1dc';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#d5c49e';
    for (let x = 5; x < 128; x += 8) ctx.fillRect(x, 0, 2.5, 128);
    const t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    return t;
  }

  /* Composites the drawn cover artwork + embossed title plaque + discovery badge onto a crisp book cover texture */
  function buildCoverCanvasTexture(world, count) {
    const W = 600, H = 800;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const ctx = c.getContext('2d');

    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = 4;

    function drawOverlay(img) {
      ctx.clearRect(0, 0, W, H);
      if (img) {
        // Cover-fit image cleanly
        const ir = img.naturalWidth / img.naturalHeight;
        const cr = W / H;
        let sw = img.naturalWidth, sh = img.naturalHeight, sx = 0, sy = 0;
        if (ir > cr) { sw = sh * cr; sx = (img.naturalWidth - sw) / 2; }
        else { sh = sw / cr; sy = (img.naturalHeight - sh) / 2; }
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, W, H);
      } else {
        ctx.fillStyle = '#f8f1dc';
        ctx.fillRect(0, 0, W, H);
      }

      if (!world.playable) {
        ctx.fillStyle = 'rgba(248, 241, 220, 0.18)';
        ctx.fillRect(0, 0, W, H);
      }

      // Subtle bookbinding groove on left edge
      const sp = ctx.createLinearGradient(0, 0, 38, 0);
      sp.addColorStop(0, 'rgba(69, 43, 28, 0.42)');
      sp.addColorStop(0.55, 'rgba(69, 43, 28, 0.14)');
      sp.addColorStop(0.78, 'rgba(255, 253, 241, 0.35)');
      sp.addColorStop(1, 'rgba(69, 43, 28, 0)');
      ctx.fillStyle = sp;
      ctx.fillRect(0, 0, 38, H);

      // Subtle stitched cream inner frame
      ctx.strokeStyle = 'rgba(248, 241, 220, 0.65)';
      ctx.lineWidth = 4;
      ctx.strokeRect(22, 18, W - 40, H - 36);

      // Top-right Discovery / Binnenkort pill
      const badgeText = world.playable ? `🐾 ${count}/${world.totalDiscoverable}` : 'Binnenkort';
      ctx.font = '900 30px "Nunito", "Segoe UI Rounded", sans-serif';
      const bw = ctx.measureText(badgeText).width + 44;
      const bx = W - bw - 26;
      const by = 26;
      ctx.fillStyle = '#f8f1dc';
      ctx.strokeStyle = '#452b1c';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, 54, 27);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = world.playable ? '#452b1c' : '#734c28';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badgeText, bx + bw / 2, by + 28);

      // Bottom storybook title plaque
      const pw = W - 76;
      const ph = 78;
      const px = 44;
      const py = H - ph - 26;
      ctx.fillStyle = 'rgba(248, 241, 220, 0.96)';
      ctx.strokeStyle = '#452b1c';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.roundRect(px, py, pw, ph, 22);
      ctx.fill();
      ctx.stroke();

      ctx.font = '900 42px "Nunito", "Segoe UI Rounded", sans-serif';
      ctx.fillStyle = '#452b1c';
      ctx.fillText(world.title, px + pw / 2, py + ph / 2 + 2);

      tex.needsUpdate = true;
    }

    drawOverlay(null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => drawOverlay(img);
    img.src = world.coverImg;

    return { tex, refresh: (newCount) => { count = newCount; if (img.complete && img.naturalWidth) drawOverlay(img); } };
  }

  /* ==================== INIT 3D NURSERY BOOKSHELF ==================== */
  function init(callbacks) {
    container = document.getElementById('shelf-3d-wrap');
    if (!container) return;
    onSelectWorld = callbacks && callbacks.onSelectWorld;
    onTapCharly = callbacks && callbacks.onTapCharly;

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(34, 1, 0.1, 80);
    camera.position.set(0, 1.45, 13.4);
    camera.lookAt(0, 0.45, 0);

    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.setClearColor(0xf4e3c6, 1);
    renderer.domElement.id = 'shelf-webgl-canvas';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Warm sunlit nursery studio lighting!
    const hemi = new THREE.HemisphereLight(0xfff7e6, 0x9c7449, 0.85);
    scene.add(hemi);

    const sunLight = new THREE.DirectionalLight(0xfff1d2, 1.18);
    sunLight.position.set(-5.5, 9.5, 9.0);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.width = 2048;
    sunLight.shadow.mapSize.height = 2048;
    sunLight.shadow.camera.near = 2;
    sunLight.shadow.camera.far = 30;
    const d = 9.5;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.bias = -0.0006;
    scene.add(sunLight);

    // Warm golden rim/bounce light from right-bottom
    const fillLight = new THREE.PointLight(0xffdca8, 0.55, 22);
    fillLight.position.set(6.5, 2.5, 6.0);
    scene.add(fillLight);

    raycaster = new THREE.Raycaster();
    pointer = new THREE.Vector2();

    shelfRoot = new THREE.Group();
    scene.add(shelfRoot);

    buildReliefWallAndShelf();
    build3DBooks();
    buildShelfCharly();
    buildSunbeamDust();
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
    const narrow = w / h < 1.38 ? (1.38 / (w / h)) : 1;
    camera.fov = Math.min(48, 34 * Math.pow(narrow, 0.58));
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  }

  function buildReliefWallAndShelf() {
    // 1. Relief / Textured Nursery Back Wall
    const wallTex = createReliefWallTextures();
    const wallMat = new THREE.MeshStandardMaterial({
      map: wallTex.diff,
      bumpMap: wallTex.bump,
      bumpScale: 0.08,
      roughness: 0.88,
      metalness: 0.02,
    });
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(34, 20), wallMat);
    wall.position.set(0, 1.0, -2.15);
    wall.receiveShadow = true;
    shelfRoot.add(wall);

    // 2. Sculpted 3D Honey-Oak Wooden Bookshelf Plank
    const oak = createHoneyOakTextures();
    const woodMat = new THREE.MeshStandardMaterial({
      map: oak.diff,
      bumpMap: oak.bump,
      bumpScale: 0.06,
      roughness: 0.62,
      metalness: 0.04,
    });
    const darkWoodMat = new THREE.MeshStandardMaterial({
      color: 0x6f4724,
      bumpMap: oak.bump,
      bumpScale: 0.05,
      roughness: 0.72,
    });

    // Main horizontal shelf ledge
    const shelfPlank = new THREE.Mesh(new THREE.BoxGeometry(13.6, 0.42, 2.55), woodMat);
    shelfPlank.position.set(0, -1.55, -0.88);
    shelfPlank.castShadow = true;
    shelfPlank.receiveShadow = true;
    shelfRoot.add(shelfPlank);

    // Raised decorative front lip rail (keeps books cozily seated!)
    const frontLip = new THREE.Mesh(new THREE.BoxGeometry(13.7, 0.24, 0.18), darkWoodMat);
    frontLip.position.set(0, -1.32, 0.34);
    frontLip.castShadow = true;
    frontLip.receiveShadow = true;
    shelfRoot.add(frontLip);

    // Rear wall cleat strip under shelf
    const backCleat = new THREE.Mesh(new THREE.BoxGeometry(13.0, 0.34, 0.24), darkWoodMat);
    backCleat.position.set(0, -1.86, -2.02);
    backCleat.castShadow = true;
    shelfRoot.add(backCleat);

    // Curved 3D wooden corbel brackets underneath the shelf
    const bracketShape = new THREE.Shape();
    bracketShape.moveTo(0, 0);
    bracketShape.lineTo(1.45, 0);
    bracketShape.bezierCurveTo(1.25, -0.55, 0.55, -0.75, 0.32, -1.45);
    bracketShape.lineTo(0, -1.45);
    bracketShape.closePath();
    const bracketGeo = new THREE.ExtrudeGeometry(bracketShape, {
      depth: 0.28,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.04,
      bevelSegments: 2,
    });
    bracketGeo.rotateY(-Math.PI / 2);

    [-4.9, 4.9].forEach((bx) => {
      const br = new THREE.Mesh(bracketGeo, woodMat);
      br.position.set(bx, -1.72, -2.08);
      br.castShadow = true;
      br.receiveShadow = true;
      shelfRoot.add(br);
    });
  }

  function build3DBooks() {
    const linenBump = createLinenBumpTexture();
    const pageEdgeTex = createPageEdgeTexture();
    const pageEdgeMat = new THREE.MeshStandardMaterial({ map: pageEdgeTex, roughness: 0.85 });

    const spineColors = [0x3d7337, 0xb86624, 0x25689e, 0x335d40];
    const spacing = 2.68;
    const startX = -((POPUP_WORLDS.length - 1) * spacing) / 2 + 0.55;

    bookEntries = [];
    POPUP_WORLDS.forEach((world, i) => {
      const group = new THREE.Group();
      const bw = 2.22;
      const bh = 2.96;
      const bd = 0.34;

      const coverBundle = buildCoverCanvasTexture(world, discoveredCount);
      const frontMat = new THREE.MeshStandardMaterial({
        map: coverBundle.tex,
        bumpMap: linenBump,
        bumpScale: 0.018,
        roughness: 0.55,
        metalness: 0.04,
      });
      const spineMat = new THREE.MeshStandardMaterial({
        color: spineColors[i % spineColors.length],
        bumpMap: linenBump,
        bumpScale: 0.03,
        roughness: 0.65,
      });

      // Book hardcover body (6 faces: +x pages, -x spine, +y pages, -y pages, +z front cover, -z back cover)
      const mats = [pageEdgeMat, spineMat, pageEdgeMat, pageEdgeMat, frontMat, spineMat];
      const bookMesh = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), mats);
      bookMesh.position.y = bh / 2;
      bookMesh.castShadow = true;
      bookMesh.receiveShadow = true;
      bookMesh.userData.bookIndex = i;
      group.add(bookMesh);

      // Rounded 3D cloth spine cylinder along left edge
      const spineCyl = new THREE.Mesh(new THREE.CylinderGeometry(bd / 2, bd / 2, bh, 16), spineMat);
      spineCyl.position.set(-bw / 2, bh / 2, 0);
      spineCyl.castShadow = true;
      spineCyl.userData.bookIndex = i;
      group.add(spineCyl);

      // Slight cozy natural display angle on the shelf!
      const bx = startX + i * spacing;
      const by = -1.32;
      const bz = -0.82;
      const rotY = (i - 1.5) * -0.055;
      const rotX = -0.11;

      group.position.set(bx, by, bz);
      group.rotation.set(rotX, rotY, 0);
      shelfRoot.add(group);

      bookEntries.push({
        world,
        group,
        bookMesh,
        coverBundle,
        baseX: bx,
        baseY: by,
        baseZ: bz,
        baseRotX: rotX,
        baseRotY: rotY,
        hoverLerp: 0,
        bounceTimer: 0,
        opening: false,
        openProgress: 0,
      });
    });
  }

  function buildShelfCharly() {
    // Live 24fps 2D cel-animated Charly standing proudly on the left end of the 3D wooden shelf!
    const canvas = document.createElement('canvas');
    canvas.width = 440;
    canvas.height = 486;
    const tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;

    const h = 2.45;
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
    mesh.position.set(-5.55, -1.32, -0.35);
    mesh.rotation.y = 0.22;
    mesh.castShadow = true;
    mesh.userData.isCharly = true;
    shelfRoot.add(mesh);

    const standee = new CharlyStandee(canvas);
    standee.start();
    standee.play('wave');
    charlyObj = { standee, tex, mesh };
  }

  function buildSunbeamDust() {
    const c = document.createElement('canvas');
    c.width = 32; c.height = 32;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(16, 16, 1, 16, 16, 15);
    g.addColorStop(0, 'rgba(255, 250, 220, 0.95)');
    g.addColorStop(1, 'rgba(255, 250, 220, 0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 32, 32);
    const tex = new THREE.CanvasTexture(c);

    for (let i = 0; i < 18; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0.45, depthWrite: false }));
      const sz = 0.12 + Math.random() * 0.16;
      sp.scale.set(sz, sz, 1);
      sp.userData = {
        bx: (Math.random() - 0.5) * 14,
        by: -0.5 + Math.random() * 4.8,
        bz: -1.4 + Math.random() * 3.2,
        phase: Math.random() * Math.PI * 2,
      };
      sp.position.set(sp.userData.bx, sp.userData.by, sp.userData.bz);
      shelfRoot.add(sp);
      dustMotes.push(sp);
    }
  }

  function setupInput() {
    const dom = renderer.domElement;

    dom.addEventListener('pointermove', (e) => {
      if (!active) return;
      const rect = dom.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      targetParX = nx * 0.55;
      targetParY = ny * 0.28;

      pointer.set(nx, ny);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(shelfRoot.children, true);
      hoveredEntry = null;
      let hitAny = false;
      for (const h of hits) {
        if (h.object.userData.bookIndex !== undefined) {
          hoveredEntry = bookEntries[h.object.userData.bookIndex];
          hitAny = true;
          break;
        }
        if (h.object.userData.isCharly) {
          hitAny = true;
          break;
        }
      }
      dom.style.cursor = hitAny ? 'pointer' : 'default';
    });

    dom.addEventListener('pointerup', (e) => {
      if (!active) return;
      const rect = dom.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);

      const hits = raycaster.intersectObjects(shelfRoot.children, true);
      for (const h of hits) {
        if (h.object.userData.isCharly) {
          if (charlyObj) charlyObj.standee.play('cheer');
          if (onTapCharly) onTapCharly();
          return;
        }
        if (h.object.userData.bookIndex !== undefined) {
          const entry = bookEntries[h.object.userData.bookIndex];
          triggerBook(entry);
          return;
        }
      }
    });
  }

  function triggerBook(entry) {
    if (!entry) return;
    if (entry.world.playable) {
      if (entry.opening) return;
      entry.opening = true;
      entry.openProgress = 0;
      if (charlyObj) charlyObj.standee.play('cheer');
      setTimeout(() => {
        if (onSelectWorld) onSelectWorld(entry.world);
        entry.opening = false;
        entry.openProgress = 0;
      }, 420);
    } else {
      entry.bounceTimer = 0.7;
      if (charlyObj) charlyObj.standee.play('wave');
      if (onSelectWorld) onSelectWorld(entry.world);
    }
  }

  function animate() {
    rafId = requestAnimationFrame(animate);
    if (!active) return;

    const dt = Math.min(0.05, clock.getDelta());
    const t = clock.elapsedTime;

    if (charlyObj && charlyObj.tex) charlyObj.tex.needsUpdate = true;

    // Gentle camera parallax so user feels the real 3D shelf depth & relief wall!
    parallaxX += (targetParX - parallaxX) * Math.min(1, dt * 4);
    parallaxY += (targetParY - parallaxY) * Math.min(1, dt * 4);
    camera.position.set(parallaxX, 1.42 + parallaxY, 13.2);
    camera.lookAt(0, 0.35, -0.6);

    // Animate 3D books on the shelf
    for (const b of bookEntries) {
      const isHover = hoveredEntry === b;
      b.hoverLerp += ((isHover ? 1 : 0) - b.hoverLerp) * Math.min(1, dt * 8);

      if (b.opening) {
        b.openProgress = Math.min(1, b.openProgress + dt * 2.6);
        const p = b.openProgress;
        b.group.position.set(
          b.baseX * (1 - p),
          b.baseY + Math.sin(p * Math.PI) * 0.9 + p * 0.4,
          b.baseZ + p * 5.2
        );
        b.group.rotation.set(b.baseRotX * (1 - p), b.baseRotY * (1 - p) - p * 0.4, 0);
        continue;
      }

      // Playable book has a gentle inviting float/tilt; hovered books slide forward slightly off the shelf!
      const invite = b.world.playable ? (Math.sin(t * 2.2) * 0.07) : 0;
      let bounceY = 0, bounceZRot = 0;
      if (b.bounceTimer > 0) {
        b.bounceTimer = Math.max(0, b.bounceTimer - dt);
        const u = 1 - b.bounceTimer / 0.7;
        bounceY = Math.abs(Math.sin(u * Math.PI * 2)) * 0.35 * (1 - u);
        bounceZRot = Math.sin(u * Math.PI * 4) * 0.1 * (1 - u);
      }

      b.group.position.set(
        b.baseX,
        b.baseY + invite + b.hoverLerp * 0.22 + bounceY,
        b.baseZ + b.hoverLerp * 0.55 + (b.world.playable ? 0.14 : 0)
      );
      b.group.rotation.set(
        b.baseRotX * (1 - b.hoverLerp * 0.65),
        b.baseRotY + (b.world.playable ? Math.sin(t * 1.4) * 0.04 : 0),
        bounceZRot
      );
    }

    // Floating sunlit dust motes
    for (const sp of dustMotes) {
      sp.position.x = sp.userData.bx + Math.sin(t * 0.45 + sp.userData.phase) * 0.45;
      sp.position.y = sp.userData.by + Math.cos(t * 0.55 + sp.userData.phase) * 0.28;
      sp.material.opacity = 0.22 + 0.25 * Math.sin(t * 1.5 + sp.userData.phase);
    }

    renderer.render(scene, camera);
  }

  return {
    init,
    setActive(on) {
      active = !!on;
      if (active && charlyObj) charlyObj.standee.play('wave');
    },
    updateProgress(count) {
      discoveredCount = count;
      bookEntries.forEach((b) => {
        if (b.world.playable) b.coverBundle.refresh(count);
      });
    },
    openPlayableBook() {
      const first = bookEntries.find((b) => b.world.playable);
      if (first) triggerBook(first);
    },
  };
})();
