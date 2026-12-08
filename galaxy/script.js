(function () {
  'use strict';

  const THREE = window.THREE;
  if (!THREE) return;

  // === DOM 引用 ===
  const canvasWrap = document.getElementById('galaxy-canvas-wrap');
  const labelsLayer = document.getElementById('labels-layer');
  const drawerBackdrop = document.getElementById('drawer-backdrop');
  const loadingOverlay = document.getElementById('loading-overlay');
  const loaderStatus = document.getElementById('loader-status');
  const statCats = document.getElementById('stat-cats');
  const statPosts = document.getElementById('stat-posts');
  const statLinks = document.getElementById('stat-links');

  const searchPanel = document.getElementById('search-panel');
  const searchInput = document.getElementById('galaxy-search');
  const searchClear = document.getElementById('search-clear');
  const searchCloseMobile = document.getElementById('search-close-mobile');
  const searchDropdown = document.getElementById('search-results');

  const btnMobileSearch = document.getElementById('btn-mobile-search');
  const btnMobileCats = document.getElementById('btn-mobile-cats');
  const btnDockClose = document.getElementById('btn-dock-close');
  const categoryDock = document.getElementById('category-dock');

  const btnCruise = document.getElementById('btn-cruise');
  const btnReset = document.getElementById('btn-reset');
  const btnFullscreen = document.getElementById('btn-fullscreen');
  const btnToggleEdges = document.getElementById('btn-toggle-edges');
  const categoryListEl = document.getElementById('category-list');

  const hoverTooltip = document.getElementById('hover-tooltip');
  const tipCat = document.getElementById('tip-cat');
  const tipTitle = document.getElementById('tip-title');
  const tipMeta = document.getElementById('tip-meta');

  const detailCard = document.getElementById('detail-card');
  const detailClose = document.getElementById('detail-close');
  const detailCoverWrap = document.getElementById('detail-cover-wrap');
  const detailCover = document.getElementById('detail-cover');
  const detailCat = document.getElementById('detail-cat');
  const detailDate = document.getElementById('detail-date');
  const detailTitle = document.getElementById('detail-title');
  const detailSummary = document.getElementById('detail-summary');
  const detailTags = document.getElementById('detail-tags');
  const detailRelatedWrap = document.getElementById('detail-related-wrap');
  const detailRelated = document.getElementById('detail-related');
  const detailLink = document.getElementById('detail-link');
  const detailFocus = document.getElementById('detail-focus');

  const btnTimelinePlay = document.getElementById('btn-timeline-play');
  const iconPlay = document.getElementById('icon-play');
  const iconPause = document.getElementById('icon-pause');
  const timelineSlider = document.getElementById('timeline-slider');
  const timelineDate = document.getElementById('timeline-date');
  const timelineCount = document.getElementById('timeline-count');

  // === 全局状态 ===
  let scene, camera, renderer, controls, raycaster;
  let galaxyData = null;

  const postMeshes = [];
  const postMap = new Map();
  const catCores = [];
  const adjacency = new Map();

  let edgeLines = null;
  let catArmLines = null;
  let bgStars = null;
  let nebulaClouds = null;
  let selectionRing = null;

  const state = {
    activeCategory: null,
    activeTag: null,
    selectedPostId: null,
    hoveredPostId: null,
    autoCruise: true,
    showEdges: true,
    timelineIndex: 0,
    timelinePlaying: false,
    timelineAccum: 0,
    flyTo: null
  };

  function getDefaultCam() {
    const isPortrait = window.innerHeight > window.innerWidth;
    return isPortrait ? new THREE.Vector3(0, 115, 295) : new THREE.Vector3(0, 95, 220);
  }

  const DEFAULT_TARGET = new THREE.Vector3(0, 0, 0);
  const pointer = new THREE.Vector2(-99, -99);
  const pointerScreen = { x: 0, y: 0 };
  let lastPointerType = 'mouse';
  let isPointerDown = false;
  let downPos = { x: 0, y: 0 };

  function isMobileView() {
    return window.innerWidth <= 900;
  }

  function closeMobileOverlays() {
    categoryDock.classList.remove('mobile-open');
    searchPanel.classList.remove('mobile-open');
    searchDropdown.classList.add('hidden');
    drawerBackdrop.classList.add('hidden');
    btnMobileCats.classList.remove('active');
    btnMobileSearch.classList.remove('active');
  }

  function openMobileCats() {
    const wasOpen = categoryDock.classList.contains('mobile-open');
    closeMobileOverlays();
    if (!wasOpen) {
      closeDetailCard();
      categoryDock.classList.add('mobile-open');
      drawerBackdrop.classList.remove('hidden');
      btnMobileCats.classList.add('active');
    }
  }

  function openMobileSearch() {
    const wasOpen = searchPanel.classList.contains('mobile-open');
    closeMobileOverlays();
    if (!wasOpen) {
      searchPanel.classList.add('mobile-open');
      drawerBackdrop.classList.remove('hidden');
      btnMobileSearch.classList.add('active');
      setTimeout(() => searchInput.focus(), 40);
    }
  }

  // === 工具函数：程序化生成柔和发光贴图 ===
  function createGlowTexture(innerColor, midColor, outerColor) {
    const size = 128;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
    grad.addColorStop(0, innerColor);
    grad.addColorStop(0.28, midColor);
    grad.addColorStop(0.65, outerColor);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  const starGlowTex = createGlowTexture(
    'rgba(255,255,255,1)',
    'rgba(255,255,255,0.65)',
    'rgba(255,255,255,0.12)'
  );

  const nebulaTex = createGlowTexture(
    'rgba(255,255,255,0.42)',
    'rgba(255,255,255,0.14)',
    'rgba(255,255,255,0.02)'
  );

  function seededRandom(seed) {
    let x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
    return x - Math.floor(x);
  }

  // === 初始化 Three.js 场景 ===
  function initScene() {
    scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x030613, 0.00145);

    camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.5, 2200);
    camera.position.copy(getDefaultCam());

    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    canvasWrap.appendChild(renderer.domElement);

    controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.rotateSpeed = 0.65;
    controls.zoomSpeed = 0.9;
    controls.minDistance = 18;
    controls.maxDistance = 620;
    controls.autoRotate = state.autoCruise;
    controls.autoRotateSpeed = 0.42;

    raycaster = new THREE.Raycaster();
    raycaster.params.Points.threshold = 2;

    scene.add(new THREE.AmbientLight(0x8bb6ff, 0.75));
    const centerLight = new THREE.PointLight(0x38bdf8, 1.4, 600);
    centerLight.position.set(0, 40, 40);
    scene.add(centerLight);

    buildDeepSpaceBackdrop();
    buildSelectionRing();
  }

  function buildDeepSpaceBackdrop() {
    const count = isMobileView() ? 1600 : 2600;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const palette = [
      new THREE.Color('#ffffff'),
      new THREE.Color('#bae6fd'),
      new THREE.Color('#e9d5ff'),
      new THREE.Color('#fde68a'),
      new THREE.Color('#99f6e4')
    ];

    for (let i = 0; i < count; i++) {
      const r = 240 + Math.random() * 880;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi) * 0.68;
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

      const c = palette[Math.floor(Math.random() * palette.length)];
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.PointsMaterial({
      size: 2.6,
      map: starGlowTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });

    bgStars = new THREE.Points(geo, mat);
    scene.add(bgStars);

    nebulaClouds = new THREE.Group();
    const cloudColors = ['#1d4ed8', '#7e22ce', '#0f766e', '#be185d', '#312e81'];
    for (let i = 0; i < 16; i++) {
      const matC = new THREE.SpriteMaterial({
        map: nebulaTex,
        color: new THREE.Color(cloudColors[i % cloudColors.length]),
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      });
      const sprite = new THREE.Sprite(matC);
      const angle = (i / 16) * Math.PI * 2;
      const dist = 70 + seededRandom(i + 10) * 140;
      sprite.position.set(
        Math.cos(angle) * dist,
        (seededRandom(i + 40) - 0.5) * 60,
        Math.sin(angle) * dist
      );
      const scale = 110 + seededRandom(i + 80) * 120;
      sprite.scale.set(scale, scale, 1);
      nebulaClouds.add(sprite);
    }
    scene.add(nebulaClouds);
  }

  function buildSelectionRing() {
    const geo = new THREE.RingGeometry(4.2, 4.9, 48);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    selectionRing = new THREE.Mesh(geo, mat);
    selectionRing.visible = false;
    scene.add(selectionRing);
  }

  // === 构建知识星系 ===
  function buildGalaxy(data) {
    galaxyData = data;
    const { categories, posts, links } = data;

    statCats.textContent = categories.length;
    statPosts.textContent = posts.length;
    statLinks.textContent = links.length;

    const catPosMap = new Map();
    const catCount = categories.length;

    categories.forEach((cat, i) => {
      let x = 0, y = 0, z = 0;
      if (catCount > 1) {
        const goldenAngle = 2.399963229728653;
        const angle = i * goldenAngle;
        const radius = i === 0 ? 18 : 48 + Math.sqrt(i) * 34;
        x = Math.cos(angle) * radius;
        z = Math.sin(angle) * radius;
        y = (seededRandom(i * 17 + 3) - 0.5) * 46;
      }
      const pos = new THREE.Vector3(x, y, z);
      catPosMap.set(cat.name, { pos, cat, postCounter: 0 });

      const group = new THREE.Group();
      group.position.copy(pos);

      const coreColor = new THREE.Color(cat.color);

      const haloSprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: nebulaTex,
        color: coreColor,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      }));
      const haloSize = 26 + Math.min(cat.count * 2.4, 24);
      haloSprite.scale.set(haloSize, haloSize, 1);
      group.add(haloSprite);

      const coreMesh = new THREE.Mesh(
        new THREE.SphereGeometry(2.6 + Math.min(cat.count * 0.14, 1.8), 20, 20),
        new THREE.MeshBasicMaterial({ color: coreColor })
      );
      group.add(coreMesh);

      const ringGeo = new THREE.RingGeometry(6.5, 7.1, 48);
      const ringMat = new THREE.MeshBasicMaterial({
        color: coreColor,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const ringMesh = new THREE.Mesh(ringGeo, ringMat);
      ringMesh.rotation.x = Math.PI / 2 + (seededRandom(i + 9) - 0.5) * 0.7;
      ringMesh.rotation.y = (seededRandom(i + 23) - 0.5) * 0.7;
      group.add(ringMesh);

      scene.add(group);

      const labelEl = document.createElement('div');
      labelEl.className = 'nebula-label';
      labelEl.style.borderColor = cat.color + '88';
      labelEl.style.color = '#f8fafc';
      labelEl.innerHTML = `<span style="color:${cat.color}">✦</span> ${escapeHtml(cat.name)}<span class="cat-count">${cat.count}</span>`;
      labelsLayer.appendChild(labelEl);

      catCores.push({ cat, position: pos, group, haloSprite, ringMesh, labelEl });
    });

    const starGeo = new THREE.SphereGeometry(1, 18, 18);
    const armPositions = [];
    const armColors = [];

    const degreeMap = new Map();
    links.forEach(l => {
      degreeMap.set(l.source, (degreeMap.get(l.source) || 0) + 1);
      degreeMap.set(l.target, (degreeMap.get(l.target) || 0) + 1);
      if (!adjacency.has(l.source)) adjacency.set(l.source, new Set());
      if (!adjacency.has(l.target)) adjacency.set(l.target, new Set());
      adjacency.get(l.source).add(l.target);
      adjacency.get(l.target).add(l.source);
    });

    posts.forEach((post, idx) => {
      const catEntry = catPosMap.get(post.category);
      const localIdx = catEntry.postCounter++;
      const totalInCat = Math.max(catEntry.cat.count, 1);

      const armAngle = localIdx * 2.39996 + seededRandom(idx + 1) * 0.4;
      const armRadius = 11 + Math.sqrt((localIdx + 1) / totalInCat) * (16 + Math.min(totalInCat * 2.1, 22));
      const verticalSpread = (seededRandom(idx * 7 + 11) - 0.5) * 20;

      const pos = new THREE.Vector3(
        catEntry.pos.x + Math.cos(armAngle) * armRadius,
        catEntry.pos.y + verticalSpread,
        catEntry.pos.z + Math.sin(armAngle) * armRadius
      );

      const degree = degreeMap.get(post.id) || 0;
      const wordFactor = Math.min(Math.sqrt((post.words || 800) / 1000), 2.2);
      const baseRadius = 1.35 + wordFactor * 0.45 + Math.min(degree * 0.14, 0.85);

      const color = new THREE.Color(post.color || '#38bdf8');
      const mat = new THREE.MeshBasicMaterial({
        color: color.clone().lerp(new THREE.Color('#ffffff'), 0.35),
        transparent: true,
        opacity: 0.96
      });

      const mesh = new THREE.Mesh(starGeo, mat);
      mesh.position.copy(pos);
      mesh.scale.setScalar(baseRadius);
      mesh.userData = { postId: post.id };

      const glow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: starGlowTex,
        color,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      }));
      glow.scale.setScalar(4.8);
      mesh.add(glow);

      scene.add(mesh);
      postMeshes.push(mesh);

      postMap.set(post.id, {
        ...post,
        orderIndex: idx,
        position: pos,
        mesh,
        glow,
        baseRadius,
        baseColor: color,
        phase: seededRandom(idx + 99) * Math.PI * 2
      });

      armPositions.push(catEntry.pos.x, catEntry.pos.y, catEntry.pos.z, pos.x, pos.y, pos.z);
      armColors.push(color.r, color.g, color.b, color.r * 0.4, color.g * 0.4, color.b * 0.4);
    });

    const armGeo = new THREE.BufferGeometry();
    armGeo.setAttribute('position', new THREE.Float32BufferAttribute(armPositions, 3));
    armGeo.setAttribute('color', new THREE.Float32BufferAttribute(armColors, 3));
    catArmLines = new THREE.LineSegments(armGeo, new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.16,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    }));
    scene.add(catArmLines);

    buildTagEdges(links);
    renderCategoryDock(categories, posts.length);
    initTimeline(posts.length);
  }

  function buildTagEdges(links) {
    const positions = [];
    const colors = [];
    const edgeMeta = [];

    links.forEach(l => {
      const a = postMap.get(l.source);
      const b = postMap.get(l.target);
      if (!a || !b) return;
      positions.push(a.position.x, a.position.y, a.position.z, b.position.x, b.position.y, b.position.z);
      const ca = a.baseColor;
      const cb = b.baseColor;
      colors.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b);
      edgeMeta.push({ source: l.source, target: l.target, baseCa: ca.clone(), baseCb: cb.clone() });
    });

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));

    edgeLines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.32,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    }));
    edgeLines.userData.edgeMeta = edgeMeta;
    scene.add(edgeLines);
  }

  // === UI 构建：分类停靠栏 / 抽屉 ===
  function renderCategoryDock(categories, totalCount) {
    categoryListEl.innerHTML = '';

    const allBtn = document.createElement('button');
    allBtn.type = 'button';
    allBtn.className = 'cat-pill active';
    allBtn.dataset.cat = '';
    allBtn.innerHTML = `
      <span class="cat-pill-left">
        <span class="cat-dot" style="background:linear-gradient(135deg,#38bdf8,#c084fc);box-shadow:0 0 8px #38bdf8"></span>
        <span class="cat-name">全部星系</span>
      </span>
      <span class="cat-badge">${totalCount}</span>
    `;
    allBtn.addEventListener('click', () => filterByCategory(null));
    categoryListEl.appendChild(allBtn);

    categories.forEach(cat => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cat-pill';
      btn.dataset.cat = cat.name;
      btn.innerHTML = `
        <span class="cat-pill-left">
          <span class="cat-dot" style="background:${cat.color};box-shadow:0 0 8px ${cat.color}"></span>
          <span class="cat-name">${escapeHtml(cat.name)}</span>
        </span>
        <span class="cat-badge">${cat.count}</span>
      `;
      btn.addEventListener('click', () => filterByCategory(cat.name));
      categoryListEl.appendChild(btn);
    });
  }

  function filterByCategory(catName) {
    state.activeCategory = catName;
    state.activeTag = null;

    document.querySelectorAll('.cat-pill').forEach(el => {
      const match = (el.dataset.cat || null) === catName;
      el.classList.toggle('active', match);
    });

    if (isMobileView()) closeMobileOverlays();

    if (catName) {
      const core = catCores.find(c => c.cat.name === catName);
      if (core) {
        const offset = isMobileView() ? new THREE.Vector3(0, 32, 96) : new THREE.Vector3(0, 26, 78);
        flyCameraTo(core.position.clone().add(offset), core.position.clone());
      }
    } else {
      flyCameraTo(getDefaultCam(), DEFAULT_TARGET.clone());
    }
    updateVisualHighlights();
  }

  function filterByTag(tagName) {
    state.activeTag = state.activeTag === tagName ? null : tagName;
    state.activeCategory = null;
    document.querySelectorAll('.cat-pill').forEach(el => {
      el.classList.toggle('active', !el.dataset.cat && !state.activeTag);
    });
    updateVisualHighlights();
  }

  // === 时间轴演化 ===
  function initTimeline(total) {
    timelineSlider.min = 1;
    timelineSlider.max = Math.max(total, 1);
    timelineSlider.value = Math.max(total, 1);
    state.timelineIndex = total;
    updateTimelineUI();
  }

  function updateTimelineUI() {
    if (!galaxyData || !galaxyData.posts.length) return;
    const total = galaxyData.posts.length;
    const idx = Math.max(1, Math.min(state.timelineIndex, total));
    timelineSlider.value = idx;
    timelineCount.textContent = `${idx} / ${total}`;
    if (idx >= total) {
      timelineDate.textContent = '全部星辰';
    } else {
      timelineDate.textContent = galaxyData.posts[idx - 1].date;
    }
    updateVisualHighlights();
  }

  function setTimelinePlaying(playing) {
    state.timelinePlaying = playing;
    iconPlay.classList.toggle('hidden', playing);
    iconPause.classList.toggle('hidden', !playing);
    if (playing && state.timelineIndex >= galaxyData.posts.length) {
      state.timelineIndex = 1;
      updateTimelineUI();
    }
  }

  // === 视觉高亮 / 过滤统一更新 ===
  function updateVisualHighlights() {
    const focusId = state.selectedPostId || state.hoveredPostId;
    const neighbors = focusId ? (adjacency.get(focusId) || new Set()) : null;

    postMap.forEach(node => {
      const withinTime = node.orderIndex < state.timelineIndex;
      node.mesh.visible = withinTime;
      if (!withinTime) return;

      let matchFilter = true;
      if (state.activeCategory && node.category !== state.activeCategory) {
        matchFilter = false;
      }
      if (state.activeTag) {
        const lower = state.activeTag.toLowerCase();
        matchFilter = node.tags.some(t => t.toLowerCase() === lower);
      }

      let isFocusRelated = true;
      if (focusId) {
        isFocusRelated = node.id === focusId || (neighbors && neighbors.has(node.id));
      }

      const active = matchFilter && isFocusRelated;
      node.mesh.material.opacity = active ? 0.98 : 0.16;
      node.glow.material.opacity = active ? (node.id === focusId ? 1.0 : 0.85) : 0.1;
    });

    if (edgeLines && edgeLines.userData.edgeMeta) {
      edgeLines.visible = state.showEdges;
      const meta = edgeLines.userData.edgeMeta;
      const colorAttr = edgeLines.geometry.getAttribute('color');
      const arr = colorAttr.array;

      for (let i = 0; i < meta.length; i++) {
        const m = meta[i];
        const a = postMap.get(m.source);
        const b = postMap.get(m.target);
        const visibleBoth = a && b && a.mesh.visible && b.mesh.visible;

        let factor = visibleBoth ? 0.55 : 0.0;
        if (visibleBoth && focusId) {
          factor = (m.source === focusId || m.target === focusId) ? 1.35 : 0.06;
        } else if (visibleBoth && (state.activeCategory || state.activeTag)) {
          const aOn = a.mesh.material.opacity > 0.5;
          const bOn = b.mesh.material.opacity > 0.5;
          factor = (aOn && bOn) ? 1.0 : 0.05;
        }

        const idx6 = i * 6;
        arr[idx6] = Math.min(1, m.baseCa.r * factor);
        arr[idx6 + 1] = Math.min(1, m.baseCa.g * factor);
        arr[idx6 + 2] = Math.min(1, m.baseCa.b * factor);
        arr[idx6 + 3] = Math.min(1, m.baseCb.r * factor);
        arr[idx6 + 4] = Math.min(1, m.baseCb.g * factor);
        arr[idx6 + 5] = Math.min(1, m.baseCb.b * factor);
      }
      colorAttr.needsUpdate = true;
    }

    catCores.forEach(c => {
      const dim = state.activeCategory && c.cat.name !== state.activeCategory;
      c.haloSprite.material.opacity = dim ? 0.14 : 0.55;
      c.labelEl.style.opacity = dim ? '0.28' : '0.92';
    });
  }

  // === 相机平滑跃迁 ===
  function flyCameraTo(camPos, target) {
    state.flyTo = {
      startCam: camera.position.clone(),
      endCam: camPos,
      startTarget: controls.target.clone(),
      endTarget: target,
      t: 0
    };
  }

  function focusPost(postId, openDetail = true) {
    const node = postMap.get(postId);
    if (!node) return;

    if (node.orderIndex >= state.timelineIndex) {
      state.timelineIndex = node.orderIndex + 1;
      updateTimelineUI();
    }

    state.selectedPostId = postId;
    selectionRing.visible = true;
    selectionRing.position.copy(node.position);
    selectionRing.material.color.copy(node.baseColor);

    const dir = camera.position.clone().sub(node.position).normalize();
    if (dir.lengthSq() < 0.01) dir.set(0, 0.3, 1).normalize();
    const dist = isMobileView() ? 38 : 32;
    const targetCam = node.position.clone().add(dir.multiplyScalar(dist)).add(new THREE.Vector3(0, 5, 0));
    flyCameraTo(targetCam, node.position.clone());

    if (openDetail) showDetailCard(node);
    updateVisualHighlights();
  }

  // === 详情全息卡片 ===
  function showDetailCard(node) {
    if (isMobileView()) closeMobileOverlays();
    detailCard.classList.remove('hidden');
    detailTitle.textContent = node.title;
    detailDate.textContent = node.date;
    detailCat.textContent = node.category;
    detailCat.style.background = node.color || '#38bdf8';
    detailSummary.textContent = node.summary || '';
    detailSummary.classList.toggle('hidden', !node.summary);
    detailLink.href = node.url;

    if (node.cover) {
      detailCover.src = node.cover;
      detailCoverWrap.classList.remove('hidden');
      detailCover.onerror = () => detailCoverWrap.classList.add('hidden');
    } else {
      detailCoverWrap.classList.add('hidden');
    }

    detailTags.innerHTML = '';
    (node.tags || []).forEach(tag => {
      const span = document.createElement('button');
      span.type = 'button';
      span.className = 'tag-chip';
      span.textContent = `# ${tag}`;
      span.addEventListener('click', () => filterByTag(tag));
      detailTags.appendChild(span);
    });

    const neighborIds = Array.from(adjacency.get(node.id) || []).slice(0, 5);
    if (neighborIds.length > 0) {
      detailRelatedWrap.classList.remove('hidden');
      detailRelated.innerHTML = '';
      neighborIds.forEach(nid => {
        const nb = postMap.get(nid);
        if (!nb) return;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'related-item';
        btn.innerHTML = `<span class="search-dot" style="background:${nb.color}"></span><span class="cat-name">${escapeHtml(nb.title)}</span>`;
        btn.addEventListener('click', () => focusPost(nb.id, true));
        detailRelated.appendChild(btn);
      });
    } else {
      detailRelatedWrap.classList.add('hidden');
    }
  }

  function closeDetailCard() {
    state.selectedPostId = null;
    selectionRing.visible = false;
    detailCard.classList.add('hidden');
    updateVisualHighlights();
  }

  // === 搜索功能 ===
  function handleSearch(query) {
    const q = query.trim().toLowerCase();
    searchClear.classList.toggle('hidden', !q);
    if (!q || !galaxyData) {
      searchDropdown.classList.add('hidden');
      return;
    }

    const matches = galaxyData.posts.filter(p =>
      p.title.toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q) ||
      (p.tags || []).some(t => t.toLowerCase().includes(q))
    ).slice(0, 8);

    if (!matches.length) {
      searchDropdown.innerHTML = '<div class="search-item"><span class="search-item-meta">未找到匹配博文</span></div>';
      searchDropdown.classList.remove('hidden');
      return;
    }

    searchDropdown.innerHTML = '';
    matches.forEach(p => {
      const item = document.createElement('div');
      item.className = 'search-item';
      item.innerHTML = `
        <span class="search-dot" style="background:${p.color};box-shadow:0 0 8px ${p.color}"></span>
        <div class="search-item-info">
          <div class="search-item-title">${escapeHtml(p.title)}</div>
          <div class="search-item-meta">${escapeHtml(p.category)} · ${p.date}</div>
        </div>
      `;
      item.addEventListener('click', () => {
        searchDropdown.classList.add('hidden');
        if (isMobileView()) closeMobileOverlays();
        focusPost(p.id, true);
      });
      searchDropdown.appendChild(item);
    });
    searchDropdown.classList.remove('hidden');
  }

  function updatePointerCoords(e) {
    pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
    pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
    pointerScreen.x = e.clientX;
    pointerScreen.y = e.clientY;
    lastPointerType = e.pointerType || 'mouse';
  }

  // === 事件监听 ===
  function bindEvents() {
    window.addEventListener('resize', () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
      if (!isMobileView()) closeMobileOverlays();
    });

    renderer.domElement.addEventListener('pointermove', e => {
      updatePointerCoords(e);
    });

    renderer.domElement.addEventListener('pointerdown', e => {
      updatePointerCoords(e);
      isPointerDown = true;
      downPos = { x: e.clientX, y: e.clientY };
      state.flyTo = null;
      if (lastPointerType === 'touch') {
        hoverTooltip.classList.add('hidden');
      }
    });

    renderer.domElement.addEventListener('pointerup', e => {
      if (!isPointerDown) return;
      isPointerDown = false;
      updatePointerCoords(e);
      const dist = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
      const tapThreshold = e.pointerType === 'touch' ? 12 : 6;
      if (dist < tapThreshold) {
        const hit = pickPostUnderPointer();
        if (hit) {
          focusPost(hit.id, true);
        } else if (state.selectedPostId) {
          closeDetailCard();
        }
      }
    });

    btnMobileSearch.addEventListener('click', openMobileSearch);
    btnMobileCats.addEventListener('click', openMobileCats);
    btnDockClose.addEventListener('click', closeMobileOverlays);
    searchCloseMobile.addEventListener('click', closeMobileOverlays);
    drawerBackdrop.addEventListener('click', closeMobileOverlays);

    searchInput.addEventListener('input', e => handleSearch(e.target.value));
    searchInput.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        const first = searchDropdown.querySelector('.search-item');
        if (first) first.click();
      } else if (e.key === 'Escape') {
        searchDropdown.classList.add('hidden');
        if (isMobileView()) closeMobileOverlays();
      }
    });

    searchClear.addEventListener('click', () => {
      searchInput.value = '';
      handleSearch('');
      searchInput.focus();
    });

    document.addEventListener('click', e => {
      if (!e.target.closest('.search-panel') && !e.target.closest('#btn-mobile-search')) {
        searchDropdown.classList.add('hidden');
      }
    });

    btnCruise.addEventListener('click', () => {
      state.autoCruise = !state.autoCruise;
      controls.autoRotate = state.autoCruise;
      btnCruise.classList.toggle('active', state.autoCruise);
    });

    btnReset.addEventListener('click', () => {
      state.activeCategory = null;
      state.activeTag = null;
      closeDetailCard();
      if (isMobileView()) closeMobileOverlays();
      document.querySelectorAll('.cat-pill').forEach(el => {
        el.classList.toggle('active', !el.dataset.cat);
      });
      flyCameraTo(getDefaultCam(), DEFAULT_TARGET.clone());
    });

    btnFullscreen.addEventListener('click', toggleFullscreen);
    btnToggleEdges.addEventListener('click', () => {
      state.showEdges = !state.showEdges;
      btnToggleEdges.classList.toggle('active', state.showEdges);
      updateVisualHighlights();
    });

    detailClose.addEventListener('click', closeDetailCard);
    detailFocus.addEventListener('click', () => {
      if (state.selectedPostId) focusPost(state.selectedPostId, false);
    });

    btnTimelinePlay.addEventListener('click', () => setTimelinePlaying(!state.timelinePlaying));
    timelineSlider.addEventListener('input', e => {
      setTimelinePlaying(false);
      state.timelineIndex = parseInt(e.target.value, 10);
      updateTimelineUI();
    });

    window.addEventListener('keydown', e => {
      if (document.activeElement === searchInput) return;
      if (e.key === 'f' || e.key === 'F') toggleFullscreen();
      if (e.key === 'Escape') {
        closeDetailCard();
        closeMobileOverlays();
      }
    });
  }

  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.();
    } else {
      document.exitFullscreen?.();
    }
  }

  function pickPostUnderPointer() {
    raycaster.setFromCamera(pointer, camera);
    const visibleMeshes = postMeshes.filter(m => m.visible);
    const intersects = raycaster.intersectObjects(visibleMeshes, false);
    if (intersects.length > 0) {
      return postMap.get(intersects[0].object.userData.postId) || null;
    }
    return null;
  }

  // === 投影更新分类星系标签 ===
  const tempVec = new THREE.Vector3();
  function updateCategoryLabels() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    for (let i = 0; i < catCores.length; i++) {
      const c = catCores[i];
      tempVec.copy(c.position);
      tempVec.y += 8.5;
      tempVec.project(camera);

      if (tempVec.z > 1) {
        c.labelEl.style.display = 'none';
        continue;
      }
      const x = (tempVec.x * 0.5 + 0.5) * w;
      const y = (-tempVec.y * 0.5 + 0.5) * h;
      if (x < -80 || x > w + 80 || y < -40 || y > h + 40) {
        c.labelEl.style.display = 'none';
      } else {
        c.labelEl.style.display = 'block';
        c.labelEl.style.left = `${x}px`;
        c.labelEl.style.top = `${y}px`;
      }
    }
  }

  // === 主渲染循环 ===
  let lastTime = performance.now();
  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;
    const elapsed = now * 0.001;

    if (state.flyTo) {
      state.flyTo.t = Math.min(1, state.flyTo.t + dt * 1.45);
      const ease = 1 - Math.pow(1 - state.flyTo.t, 3);
      camera.position.lerpVectors(state.flyTo.startCam, state.flyTo.endCam, ease);
      controls.target.lerpVectors(state.flyTo.startTarget, state.flyTo.endTarget, ease);
      if (state.flyTo.t >= 1) state.flyTo = null;
    }

    if (state.timelinePlaying && galaxyData) {
      state.timelineAccum += dt;
      if (state.timelineAccum >= 0.18) {
        state.timelineAccum = 0;
        state.timelineIndex += 1;
        if (state.timelineIndex >= galaxyData.posts.length) {
          state.timelineIndex = galaxyData.posts.length;
          setTimelinePlaying(false);
        }
        updateTimelineUI();
      }
    }

    if (bgStars) bgStars.rotation.y += dt * 0.006;
    if (nebulaClouds) nebulaClouds.rotation.y -= dt * 0.009;

    for (let i = 0; i < catCores.length; i++) {
      catCores[i].ringMesh.rotation.z += dt * 0.28;
    }

    postMap.forEach(node => {
      if (!node.mesh.visible) return;
      const isSelected = node.id === state.selectedPostId;
      const isHovered = node.id === state.hoveredPostId;
      const pulse = 1 + Math.sin(elapsed * 2.2 + node.phase) * 0.08;
      const boost = isSelected ? 1.55 : (isHovered ? 1.32 : 1.0);
      node.mesh.scale.setScalar(node.baseRadius * pulse * boost);
    });

    if (selectionRing && selectionRing.visible) {
      selectionRing.lookAt(camera.position);
      selectionRing.rotation.z = elapsed * 1.6;
    }

    // 悬停射线检测（仅桌面鼠标指针生效，避免触屏残留浮窗）
    if (!isPointerDown && pointer.x > -2 && lastPointerType !== 'touch' && !isMobileView()) {
      const hit = pickPostUnderPointer();
      const newHoverId = hit ? hit.id : null;
      if (newHoverId !== state.hoveredPostId) {
        state.hoveredPostId = newHoverId;
        canvasWrap.style.cursor = newHoverId ? 'pointer' : 'grab';
        if (hit && hit.id !== state.selectedPostId) {
          tipCat.textContent = hit.category;
          tipCat.style.color = hit.color;
          tipTitle.textContent = hit.title;
          tipMeta.textContent = `${hit.date} · ${(hit.tags || []).slice(0, 3).map(t => '#' + t).join(' ')}`;
          hoverTooltip.classList.remove('hidden');
        } else {
          hoverTooltip.classList.add('hidden');
        }
        updateVisualHighlights();
      }
      if (hit && !hoverTooltip.classList.contains('hidden')) {
        const clampedX = Math.min(pointerScreen.x, window.innerWidth - 310);
        const clampedY = Math.max(80, Math.min(pointerScreen.y, window.innerHeight - 90));
        hoverTooltip.style.left = `${clampedX}px`;
        hoverTooltip.style.top = `${clampedY}px`;
      }
    }

    controls.update();
    updateCategoryLabels();
    renderer.render(scene, camera);
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // === 数据加载与启动 ===
  async function start() {
    initScene();
    bindEvents();

    try {
      const resp = await fetch('./data.json?v=' + Date.now());
      if (!resp.ok) throw new Error('HTTP ' + resp.status);
      const data = await resp.json();
      buildGalaxy(data);

      setTimeout(() => loadingOverlay.classList.add('fade-out'), 300);
      requestAnimationFrame(animate);
    } catch (err) {
      console.error('[Galaxy] Failed to load data.json:', err);
      loaderStatus.textContent = '星图数据加载失败，请刷新重试。';
    }
  }

  start();
})();
