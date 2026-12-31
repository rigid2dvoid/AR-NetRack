// AR-NetRack — router hash, Mode 3D per komponen, dan Mode AR (A-Frame + AR.js).
import { PROJECT, ASSETS, PARTS } from './data.js';
import { icon } from './icons.js';

const view = document.getElementById('view');
const ROUTES = ['3d', 'katalog', 'ar', 'panduan'];
const DEFAULT_ROUTE = '3d';
let cleanup = [];
let currentRoute = null;

// ---------------------------------------------------------------------------
// komponen A-Frame: putar model otomatis
// ---------------------------------------------------------------------------
if (window.AFRAME && !window.AFRAME.components['auto-spin']) {
  window.AFRAME.registerComponent('auto-spin', {
    schema: { enabled: { default: false }, speed: { default: 0.55 }, amplitude: { default: 0.62 } },
    init() { this.phase = 0; },
    tick(_time, delta) {
      if (!this.data.enabled) return;
      this.phase += this.data.speed * (delta / 1000);
      this.el.object3D.rotation.y = Math.sin(this.phase) * this.data.amplitude;
    },
  });
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtNum = (n) => new Intl.NumberFormat('id-ID').format(n);
const fmtDec = (n) => new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 }).format(n);

const assetBySlug = Object.fromEntries(ASSETS.map((a) => [a.slug, a]));

// ---------------------------------------------------------------------------
// navigasi & header
// ---------------------------------------------------------------------------
function parseHash() {
  const raw = (window.location.hash || `#/${DEFAULT_ROUTE}`).replace(/^#\/?/, '');
  const [pathPart, queryPart = ''] = raw.split('?');
  const route = pathPart || DEFAULT_ROUTE;
  return { route, known: ROUTES.includes(route), query: new URLSearchParams(queryPart) };
}

function navigate(hash) {
  if (window.location.hash === hash) renderRoute();
  else window.location.hash = hash;
}

function setActiveNav(route) {
  document.querySelectorAll('[data-nav-route]').forEach((a) => {
    const on = a.dataset.navRoute === route;
    a.classList.toggle('is-active', on);
    if (on) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  document.getElementById('mainNav')?.classList.remove('is-open');
  document.getElementById('navToggle')?.setAttribute('aria-expanded', 'false');
}

function addCleanup(fn) { cleanup.push(fn); }
function runCleanup() {
  cleanup.forEach((fn) => { try { fn(); } catch (_) { /* noop */ } });
  cleanup = [];
}

// ---------------------------------------------------------------------------
// komponen UI bersama
// ---------------------------------------------------------------------------
function partStats(partId) {
  if (partId === 'ringkasan') {
    return {
      tri: PROJECT.totalTris,
      mats: 17,
      glb: PROJECT.glbKb,
      dims: '0,552 × 0,482 × 0,786 m',
      image: 'rak_lengkap_hero',
    };
  }
  const a = assetBySlug[partId];
  return a ? {
    tri: a.tri,
    mats: a.mats,
    glb: a.glb,
    dims: a.dims,
    image: partId,
  } : null;
}

function partBodyHtml(partId) {
  const p = PARTS.find((x) => x.id === partId) || PARTS[0];
  const stats = partStats(p.id) || partStats('ringkasan');
  const role = p.role || assetBySlug[p.id]?.role || '';
  return `
    <div class="part-media"><img src="assets/renders/${stats.image}.png" alt="Render 3D ${esc(p.title)}" loading="lazy"></div>
    <div class="part-copy">
      <span class="badge badge--teal">${esc(p.badge)}</span>
      <h3>${esc(p.title)}</h3>
      <p>${esc(p.desc)}</p>
      ${role ? `<p class="part-role"><strong>Fungsi dalam server:</strong> ${esc(role)}</p>` : ''}
      <ul class="spec-list">${p.specs.map((s) => `<li>${icon('check')}<span>${esc(s)}</span></li>`).join('')}</ul>
      <div class="part-stats">
        <span><b>${fmtNum(stats.tri)}</b> segitiga</span>
        <span><b>${stats.mats}</b> material</span>
        <span><b>${fmtDec(stats.glb)}</b> KB GLB</span>
        <span><b>${esc(stats.dims)}</b></span>
      </div>
    </div>`;
}

function inspectorHtml(scope, hint) {
  return `
    <aside class="inspector panel" aria-label="Panel eksplorasi komponen rack">
      <div class="panel-head">
        <div>
          <span class="panel-kicker">Pilih tampilan</span>
          <h2>Komponen rack</h2>
        </div>
        <span class="badge badge--teal">${PARTS.length} pilihan</span>
      </div>
      <div class="part-tabs" role="tablist" aria-label="Pilih komponen">
        ${PARTS.map((p) => `<button type="button" class="part-tab${p.id === 'ringkasan' ? ' is-active' : ''}" data-part="${p.id}" role="tab" aria-selected="${p.id === 'ringkasan'}">${esc(p.label)}</button>`).join('')}
      </div>
      <div class="part-body" id="partBody-${scope}">${partBodyHtml('ringkasan')}</div>
      <div class="inspector-foot">${icon('info')}<span>${esc(hint)}</span></div>
    </aside>`;
}

function bindInspector(scopeEl, onChange) {
  const tabs = [...scopeEl.querySelectorAll('.part-tab')];
  const body = scopeEl.querySelector('.part-body');
  tabs.forEach((btn) => {
    btn.addEventListener('click', () => {
      tabs.forEach((b) => {
        const on = b === btn;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      body.innerHTML = partBodyHtml(btn.dataset.part);
      onChange(btn.dataset.part);
    });
  });
}

function nameMatches(obj, prefixes) {
  let n = obj;
  for (let depth = 0; n && depth < 5; depth += 1) {
    const nm = n.name || '';
    if (prefixes.some((p) => nm === p || nm.startsWith(p + '_') || nm.startsWith(p))) return true;
    n = n.parent;
  }
  return false;
}

function highlightPart(model, partId) {
  if (!model) return;
  const part = PARTS.find((p) => p.id === partId);
  const prefixes = part?.mesh || [];
  model.traverse((o) => {
    if (!o.isMesh) return;
    if (!o.userData.arnOrigMat) {
      const mat = Array.isArray(o.material) ? o.material[0] : o.material;
      o.userData.arnOrigMat = o.material;
      o.material = mat.clone();
      if (Array.isArray(o.material)) o.material = o.material[0];
      o.userData.arnEmissive = o.material.emissive ? o.material.emissive.getHex() : 0;
      o.userData.arnEmissiveInt = o.material.emissiveIntensity ?? 1;
    }
    if (!o.material.emissive) return;
    if (prefixes.length && nameMatches(o, prefixes)) {
      o.material.emissive.setHex(0x0d9488);
      o.material.emissiveIntensity = 0.95;
    } else {
      o.material.emissive.setHex(o.userData.arnEmissive);
      o.material.emissiveIntensity = o.userData.arnEmissiveInt;
    }
  });
}

function stopMedia(host) {
  host.querySelectorAll('video').forEach((v) => {
    try { (v.srcObject?.getTracks?.() || []).forEach((t) => t.stop()); } catch (_) { /* noop */ }
    try { v.pause?.(); } catch (_) { /* noop */ }
  });
  const scene = host.querySelector('a-scene');
  try { scene?.pause?.(); } catch (_) { /* noop */ }
  host.innerHTML = '';
}

// AR.js menempelkan <video id="arjs-video"> ke document.body secara async
// setelah izin kamera selesai. Bersihkan juga video yang muncul terlambat
// agar kamera tidak tertinggal di belakang halaman non-AR.
function stopArVideo(video) {
  if (!video) return;
  try { (video.srcObject?.getTracks?.() || []).forEach((track) => track.stop()); } catch (_) { /* noop */ }
  try { video.pause?.(); } catch (_) { /* noop */ }
  try { video.srcObject = null; } catch (_) { /* noop */ }
  video.remove();
}

function sweepArVideos() {
  const videos = new Set([
    ...document.querySelectorAll('#arjs-video, video.ar-video-feed, body > video'),
  ]);
  videos.forEach(stopArVideo);
}

function arRouteActive() {
  return currentRoute === 'ar' && !!document.getElementById('arStage');
}

if (typeof MutationObserver === 'function') {
  new MutationObserver(() => {
    if (arRouteActive()) return;
    sweepArVideos();
  }).observe(document.body, { childList: true, subtree: true });
}

function bindStageTools(scopeEl, { auto, setAuto, reset, fullscreen }) {
  const btnAuto = scopeEl.querySelector('[data-stage-action="auto"]');
  const btnReset = scopeEl.querySelector('[data-stage-action="reset"]');
  const btnFull = scopeEl.querySelector('[data-stage-action="fullscreen"]');
  const stage = scopeEl.querySelector('.stage');
  const sync = () => {
    if (btnAuto) {
      btnAuto.classList.toggle('is-active', auto());
      btnAuto.setAttribute('aria-pressed', auto() ? 'true' : 'false');
    }
  };
  if (btnAuto) btnAuto.addEventListener('click', () => { setAuto(!auto()); sync(); });
  if (btnReset) btnReset.addEventListener('click', () => { reset(); sync(); });
  if (btnFull) btnFull.addEventListener('click', () => {
    if (!document.fullscreenElement) stage?.requestFullscreen?.().catch(() => {});
    else document.exitFullscreen?.().catch(() => {});
  });
  return { sync };
}

function stageControlsHtml() {
  return `
    <div class="stage-toolbar" role="group" aria-label="Kontrol tampilan">
      <button type="button" class="stage-btn is-active" data-stage-action="auto" aria-pressed="true">${icon('rotate')} Putar</button>
      <button type="button" class="stage-btn" data-stage-action="reset">${icon('refresh')} Reset</button>
      <button type="button" class="stage-btn" data-stage-action="fullscreen">${icon('expand')} Layar penuh</button>
    </div>`;
}

// ---------------------------------------------------------------------------
// MODE 3D (tanpa kamera)
// ---------------------------------------------------------------------------
const PART_MODELS = {
  ringkasan: 'models/rack.glb',
  rack_12u: 'models/rack_12u.glb',
  patch_panel: 'models/patch_panel.glb',
  switch_24: 'models/switch_24.glb',
  router: 'models/router.glb',
  server_1u: 'models/server_1u.glb',
  access_point: 'models/access_point.glb',
  kabel_utp: 'models/kabel_utp.glb',
};

function view3dHtml() {
  return `
  <section class="studio-page container">
    <div class="studio-head">
      <div>
        <span class="eyebrow">${icon('cube')} Mode 3D · tanpa kamera</span>
        <h1>Pilih komponen, lihat <span class="grad-text">bentuk 3D-nya</span>.</h1>
      </div>
      <p class="section-note">Rak lengkap tampil tersusun dan berwarna. Pilih tab komponen di panel kanan untuk mengganti model 3D di panggung dan membaca detailnya. Mode ini tidak mengakses kamera.</p>
    </div>
    <div class="studio-layout">
      <section class="stage stage--3d" id="stage3d" aria-label="Panggung 3D rack jaringan">
        <div id="host3d" class="aframe-host"></div>
        <div class="stage-topbar">
          <span class="stage-chip"><i class="pulse"></i> Mode 3D</span>
          <span class="stage-chip stage-chip--muted" id="modelStatus3d">Memuat model…</span>
        </div>
        <div class="stage-drag-hint">${icon('rotate')} Tarik untuk memutar · gulir untuk zoom</div>
        ${stageControlsHtml()}
      </section>
      ${inspectorHtml('3d', 'Klik tab komponen untuk mengganti model 3D di panggung. Mode 3D tidak mengakses kamera.')}
    </div>
  </section>`;
}

function init3dView() {
  const host = document.getElementById('host3d');
  const stage = document.getElementById('stage3d');
  const status = document.getElementById('modelStatus3d');
  if (!host || !stage) return;
  let model = null;
  let currentPart = 'ringkasan';
  let auto = true;
  let yaw = -24;
  let pitch = 0;

  host.innerHTML = `
    <a-scene embedded renderer="alpha: true; antialias: true; colorManagement: true" vr-mode-ui="enabled: false" loading-screen="enabled: false">
      <a-entity id="stageRig" rotation="0 -24 0" scale="1 1 1"></a-entity>
      <a-circle rotation="-90 0 0" radius="0.56" color="#0b1c2e" opacity="0.94" segments="64" position="0 0 0"></a-circle>
      <a-ring rotation="-90 0 0" radius-inner="0.575" radius-outer="0.588" color="#14b8a6" opacity="0.85" segments="72" position="0 0.001 0"></a-ring>
      <a-ring rotation="-90 0 0" radius-inner="0.66" radius-outer="0.664" color="#38bdf8" opacity="0.32" segments="72" position="0 0.001 0"></a-ring>
      <a-circle rotation="-90 0 0" radius="0.30" color="#000000" opacity="0.38" segments="48" position="0 0.002 0"></a-circle>
      <a-camera position="0 0.82 1.68" rotation="-15.2 0 0" fov="38" look-controls="enabled: false" wasd-controls="enabled: false"></a-camera>
      <a-entity light="type: ambient; color: #dbeafe; intensity: 0.9"></a-entity>
      <a-entity light="type: directional; color: #ffffff; intensity: 1.7" position="1.5 2.6 2"></a-entity>
      <a-entity light="type: point; color: #14b8a6; intensity: 1.4; distance: 5" position="-1.2 0.9 1.3"></a-entity>
    </a-scene>`;

  const scene = host.querySelector('a-scene');
  let rack = null;
  const rig = host.querySelector('#stageRig');
  const cam = host.querySelector('a-camera');
  const THREE = window.THREE || window.AFRAME?.THREE;

  const fitModelToStage = (object) => {
    if (!THREE || !object) return;
    yaw = -24;
    pitch = 0;
    rig.object3D.rotation.set(0, 0, 0);
    rig.object3D.scale.set(1, 1, 1);
    rack.object3D.rotation.set(0, 0, 0);
    rack.object3D.position.set(0, 0, 0);
    rack.object3D.scale.set(1, 1, 1);
    object.position.set(0, 0, 0);
    object.scale.set(1, 1, 1);
    object.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(object);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z) || 1;
    const flat = ['patch_panel', 'switch_24', 'router', 'server_1u', 'kabel_utp'].includes(currentPart);
    const fit = (flat ? 0.92 : 0.78) / maxDim;
    object.scale.setScalar(fit);
    object.position.set(-center.x * fit, -box.min.y * fit + 0.02, -center.z * fit);
    object.updateMatrixWorld(true);
    rig.setAttribute('rotation', { x: 0, y: yaw, z: 0 });
  };

  const loadPart = (partId) => {
    currentPart = partId;
    if (status) status.textContent = 'Memuat model…';
    delete document.body.dataset.model3d;
    document.body.dataset.modelPart = partId;
    yaw = -24;
    pitch = 0;
    rig.setAttribute('rotation', { x: 0, y: yaw, z: 0 });
    rig.setAttribute('scale', '1 1 1');
    if (rack) rack.remove();
    const entity = document.createElement('a-entity');
    entity.setAttribute('id', 'stageRack');
    entity.setAttribute('auto-spin', `enabled: ${auto}; speed: 0.50`);
    entity.addEventListener('model-loaded', () => {
      if (rack !== entity) return;
      model = entity.getObject3D('mesh');
      fitModelToStage(model);
      if (entity.components['auto-spin']) entity.components['auto-spin'].phase = 0;
      const stats = partStats(currentPart) || partStats('ringkasan');
      if (status) status.textContent = `Model siap · ${fmtNum(stats.tri)} segitiga`;
      document.body.dataset.model3d = 'loaded';
    });
    entity.addEventListener('model-error', () => {
      if (rack !== entity) return;
      if (status) status.textContent = 'Model gagal dimuat — jalankan lewat server lokal';
    });
    rig.appendChild(entity);
    rack = entity;
    entity.setAttribute('gltf-model', `url(${PART_MODELS[partId] || PART_MODELS.ringkasan})`);
  };

  bindInspector(stage.parentElement.querySelector('.inspector'), (partId) => {
    loadPart(partId);
  });

  bindStageTools(stage, {
    auto: () => auto,
    setAuto: (v) => {
      auto = v;
      rack?.setAttribute('auto-spin', 'enabled', v);
    },
    reset: () => {
      auto = true;
      rack?.setAttribute('auto-spin', 'enabled', true);
      if (rack?.components['auto-spin']) rack.components['auto-spin'].phase = 0;
      if (rack?.object3D) rack.object3D.rotation.set(0, 0, 0);
      yaw = -24;
      pitch = 0;
      rig.setAttribute('rotation', { x: 0, y: yaw, z: 0 });
      rig.setAttribute('scale', '1 1 1');
      if (cam) cam.setAttribute('position', '0 0.82 1.68');
    },
    fullscreen: null,
  });

  // drag untuk memutar rig
  let dragging = false, lastX = 0, lastY = 0;
  const onDown = (e) => {
    if (e.target.closest('.stage-toolbar, .stage-topbar')) return;
    dragging = true; lastX = e.clientX; lastY = e.clientY;
    stage.classList.add('is-dragging');
    stage.setPointerCapture?.(e.pointerId);
  };
  const onMove = (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    lastX = e.clientX; lastY = e.clientY;
    yaw += dx * 0.45;
    pitch = Math.max(-14, Math.min(14, pitch + dy * 0.18));
    rig.setAttribute('rotation', { x: pitch, y: yaw, z: 0 });
  };
  const onUp = (e) => {
    if (!dragging) return;
    dragging = false; stage.classList.remove('is-dragging');
    try { stage.releasePointerCapture?.(e.pointerId); } catch (_) { /* noop */ }
  };
  const onWheel = (e) => {
    e.preventDefault();
    const cur = rig.object3D.scale.x || 1;
    const next = Math.max(0.72, Math.min(1.28, cur - e.deltaY * 0.0012));
    rig.object3D.scale.set(next, next, next);
  };
  stage.addEventListener('pointerdown', onDown);
  stage.addEventListener('pointermove', onMove);
  stage.addEventListener('pointerup', onUp);
  stage.addEventListener('pointercancel', onUp);
  stage.addEventListener('wheel', onWheel, { passive: false });

  const requestedPart = parseHash().query?.get('part');
  const startPart = requestedPart && PART_MODELS[requestedPart] ? requestedPart : 'ringkasan';
  if (startPart !== 'ringkasan') {
    const startTab = stage.parentElement.querySelector(`.part-tab[data-part="${startPart}"]`);
    if (startTab) startTab.click();
    else loadPart('ringkasan');
  } else {
    loadPart('ringkasan');
  }

  addCleanup(() => {
    stage.removeEventListener('pointerdown', onDown);
    stage.removeEventListener('pointermove', onMove);
    stage.removeEventListener('pointerup', onUp);
    stage.removeEventListener('pointercancel', onUp);
    stage.removeEventListener('wheel', onWheel);
    delete document.body.dataset.model3d;
    delete document.body.dataset.modelPart;
    stopMedia(host);
  });
}

// ---------------------------------------------------------------------------
// MODE AR (kamera + marker Hiro)
// ---------------------------------------------------------------------------
function arView() {
  return `
  <section class="studio-page container">
    <div class="studio-head">
      <div>
        <span class="eyebrow">${icon('camera')} Mode AR · marker Hiro</span>
        <h1>Arahkan kamera, <span class="grad-text">rak muncul</span> di atas marker.</h1>
      </div>
      <p class="section-note">Gunakan kartu marker Hiro yang sudah dicetak. Jarak ideal ±20–40 cm dengan pencahayaan cukup.</p>
    </div>
    <div class="studio-layout">
      <section class="stage stage--ar" id="arStage" aria-label="Tampilan kamera Augmented Reality">
        <div id="arHost" class="aframe-host"></div>
        <div class="stage-topbar">
          <span class="stage-chip" id="arStatus"><i class="pulse"></i> Menyiapkan kamera…</span>
          <span class="stage-chip stage-chip--muted" id="arModelStatus">Memuat model…</span>
        </div>
        <div class="ar-reticle" aria-hidden="true"><span></span></div>
        <div class="stage-fallback" id="arFallback" hidden>
          <div class="fallback-card">
            <span class="fallback-icon">${icon('camera')}</span>
            <h2>Kamera belum tersedia</h2>
            <p id="arFallbackText">Mode AR memerlukan izin kamera dan alamat aman (<code>localhost</code> atau <code>https</code>). Kamu tetap bisa menjelajahi rack lewat Mode 3D.</p>
            <div class="fallback-actions">
              <a class="btn btn--primary" href="#/3d">${icon('cube')} Buka Mode 3D</a>
              <button type="button" class="btn btn--secondary" id="arRetry">${icon('refresh')} Coba lagi</button>
              <a class="btn btn--ghost" href="#/panduan">${icon('book')} Panduan</a>
            </div>
          </div>
        </div>
        <div class="stage-drag-hint stage-drag-hint--ar">${icon('target')} Dekatkan kamera ke marker Hiro sampai pola terdeteksi</div>
        ${stageControlsHtml()}
      </section>
      ${inspectorHtml('ar', 'Pilih komponen untuk menyorot bagian rack dan membaca detailnya.')}
    </div>
  </section>`;
}

function initARView() {
  const host = document.getElementById('arHost');
  const stage = document.getElementById('arStage');
  const statusEl = document.getElementById('arStatus');
  const modelStatus = document.getElementById('arModelStatus');
  const fallback = document.getElementById('arFallback');
  const fallbackText = document.getElementById('arFallbackText');
  if (!host || !stage) return;

  let model = null;
  let currentPart = 'ringkasan';
  let auto = false;
  let markerVisible = false;
  let cameraReady = false;
  let disposed = false;
  let pollTimer = null;
  let fallbackTimer = null;

  const setStatus = (text, mode = 'idle') => {
    if (!statusEl) return;
    statusEl.innerHTML = `<i class="pulse"></i> ${esc(text)}`;
    statusEl.dataset.state = mode;
  };
  const showFallback = (reason) => {
    if (!fallback || disposed) return;
    if (reason && fallbackText) fallbackText.textContent = reason;
    fallback.hidden = false;
  };
  const hideFallback = () => { if (fallback) fallback.hidden = true; };

  const onCameraError = () => {
    if (disposed || cameraReady) return;
    showFallback('Kamera tidak dapat diakses. Pastikan izin kamera sudah diberikan, tidak ada aplikasi lain yang memakainya, lalu coba lagi atau gunakan Mode 3D.');
    setStatus('Kamera tidak dapat diakses', 'error');
  };
  window.addEventListener('camera-error', onCameraError);

  if (!navigator.mediaDevices?.getUserMedia) {
    showFallback('Browser ini tidak menyediakan akses kamera, atau halaman dibuka tanpa HTTPS/localhost. Gunakan Mode 3D untuk tetap menjelajahi rack.');
    setStatus('Kamera tidak tersedia', 'error');
  } else {
    fallbackTimer = window.setTimeout(() => {
      if (!cameraReady && !disposed) {
        showFallback('Kamera belum aktif. Pastikan izin kamera sudah diberikan dan tidak ada aplikasi lain yang memakainya. Kamu bisa mencoba lagi atau beralih ke Mode 3D.');
        setStatus('Kamera belum aktif', 'error');
      }
    }, 7000);
  }

  host.innerHTML = `
    <a-scene embedded
      arjs="sourceType: webcam; debugUIEnabled: false; trackingMethod: best; detectionMode: mono_and_matrix; matrixCodeType: 3x3;"
      renderer="logarithmicDepthBuffer: true; antialias: true;"
      vr-mode-ui="enabled: false"
      device-orientation-permission-ui="enabled: false"
      loading-screen="enabled: false">
      <a-marker preset="hiro" id="hiroMarker">
        <a-circle rotation="-90 0 0" radius="0.44" color="#000000" opacity="0.30" segments="48" position="0 0.002 0"></a-circle>
        <a-entity id="arRack" gltf-model="url(models/rack.glb)" scale="0.5 0.5 0.5" position="0 0.04 0" auto-spin="enabled: false; speed: 0.42"></a-entity>
      </a-marker>
      <a-entity camera></a-entity>
      <a-entity light="type: ambient; color: #ffffff; intensity: 0.95"></a-entity>
      <a-entity light="type: directional; color: #ffffff; intensity: 1.1" position="1 2 2"></a-entity>
    </a-scene>`;

  const scene = host.querySelector('a-scene');
  const marker = host.querySelector('#hiroMarker');
  const rack = host.querySelector('#arRack');

  rack.addEventListener('model-loaded', () => {
    model = rack.getObject3D('mesh');
    if (modelStatus) modelStatus.textContent = 'Model siap · 10.160 segitiga';
    highlightPart(model, currentPart);
    document.body.dataset.modelAr = 'loaded';
  });
  rack.addEventListener('model-error', () => {
    if (modelStatus) modelStatus.textContent = 'Model gagal dimuat';
  });
  marker.addEventListener('markerFound', () => {
    markerVisible = true;
    stage.classList.add('is-tracking');
    if (cameraReady) setStatus('Marker terdeteksi · rack tampil', 'ok');
    document.body.dataset.markerFound = 'true';
  });
  marker.addEventListener('markerLost', () => {
    markerVisible = false;
    stage.classList.remove('is-tracking');
    if (cameraReady) setStatus('Kamera aktif · arahkan ke marker Hiro', 'idle');
    delete document.body.dataset.markerFound;
  });

  const adoptVideo = (video) => {
    if (!video || video.dataset.arnAdopted) return;
    video.dataset.arnAdopted = '1';
    video.classList.add('ar-video-feed');
    ['position:absolute', 'inset:0', 'width:100%', 'height:100%', 'margin:0', 'object-fit:cover', 'z-index:0', 'opacity:1', 'display:block']
      .forEach((decl) => {
        const [prop, val] = decl.split(':');
        video.style.setProperty(prop, val, 'important');
      });
    stage.insertBefore(video, host);
  };
  const checkVideo = () => {
    if (disposed) return;
    const video = document.getElementById('arjs-video') || host.querySelector('video');
    if (video) adoptVideo(video);
    if (video && video.readyState >= 2 && video.videoWidth > 0) {
      if (!cameraReady) {
        cameraReady = true;
        window.clearTimeout(fallbackTimer);
        hideFallback();
        setStatus(markerVisible ? 'Marker terdeteksi · rack tampil' : 'Kamera aktif · arahkan ke marker Hiro', markerVisible ? 'ok' : 'idle');
      }
    }
  };
  pollTimer = window.setInterval(checkVideo, 250);

  bindInspector(stage.parentElement.querySelector('.inspector'), (partId) => {
    currentPart = partId;
    highlightPart(model, partId);
  });

  bindStageTools(stage, {
    auto: () => auto,
    setAuto: (v) => { auto = v; rack.setAttribute('auto-spin', 'enabled', v); },
    reset: () => {
      auto = false;
      rack.setAttribute('auto-spin', 'enabled', false);
      if (rack.object3D) rack.object3D.rotation.set(0, 0, 0);
      rack.setAttribute('rotation', '0 0 0');
    },
    fullscreen: null,
  });

  document.getElementById('arRetry')?.addEventListener('click', () => window.location.reload());

  addCleanup(() => {
    disposed = true;
    window.clearInterval(pollTimer);
    window.clearTimeout(fallbackTimer);
    window.removeEventListener('camera-error', onCameraError);
    delete document.body.dataset.modelAr;
    delete document.body.dataset.markerFound;
    sweepArVideos();
    stopMedia(host);
    try { scene?.pause?.(); } catch (_) { /* noop */ }
  });
}

// ---------------------------------------------------------------------------
// KATALOG KOMPONEN
// ---------------------------------------------------------------------------
function katalogView() {
  const featured = `
    <a class="asset-card asset-card--feature catalog-card" href="#/3d?part=ringkasan" aria-label="Buka rak lengkap di Mode 3D">
      <div class="asset-card__media asset-card__media--feature">
        <span class="asset-card__unit">Assembly</span>
        <img src="assets/renders/rak_lengkap_hero.png" alt="Render rak lengkap 12U" loading="lazy" width="1600" height="1200">
      </div>
      <div class="asset-card__body">
        <span class="asset-card__cat">Rak lengkap</span>
        <h3>Rak Jaringan 12U Lengkap</h3>
        <p>Satu rak terpadu berisi rack 12U, patch panel, switch, router, dua server, access point, dan kabel UTP.</p>
        <p class="catalog-role"><strong>Fungsi dalam server:</strong> Menggabungkan seluruh komponen dalam satu rak 12U sebagai gambaran topologi fisik jaringan laboratorium atau server skala kecil.</p>
        <div class="mini-stats">
          <span><b>${fmtNum(PROJECT.totalTris)}</b> segitiga</span>
          <span><b>17</b> material</span>
          <span><b>${fmtDec(PROJECT.glbKb)}</b> KB GLB</span>
          <span><b>0,552 × 0,482 × 0,786 m</b></span>
        </div>
        <span class="card-link">Buka di Mode 3D ${icon('arrow')}</span>
      </div>
    </a>`;
  const cards = ASSETS.map((a) => `
    <a class="asset-card catalog-card" href="#/3d?part=${esc(a.slug)}" aria-label="Buka ${esc(a.name)} di Mode 3D">
      <div class="asset-card__media">
        <span class="asset-card__unit">${esc(a.unit)}</span>
        <img src="assets/renders/${esc(a.slug)}.png" alt="Render 3D ${esc(a.name)}" loading="lazy" width="1000" height="1000">
      </div>
      <div class="asset-card__body">
        <span class="asset-card__cat">${esc(a.category)}</span>
        <h3>${esc(a.name)}</h3>
        <p>${esc(a.desc)}</p>
        <p class="catalog-role"><strong>Fungsi dalam server:</strong> ${esc(a.role || '')}</p>
        <div class="mini-stats">
          <span><b>${fmtNum(a.tri)}</b> segitiga</span>
          <span><b>${a.mats}</b> material</span>
          <span><b>${fmtDec(a.glb)}</b> KB GLB</span>
        </div>
        <span class="card-link">Lihat 3D ${icon('arrow')}</span>
      </div>
    </a>`).join('');
  return `
  <section class="page-head container">
    <span class="eyebrow">${icon('grid')} Katalog komponen</span>
    <h1>Katalog barang <span class="grad-text">rack jaringan</span>.</h1>
    <p class="lead">Delapan aset 3D yang tersedia beserta fungsi masing-masing komponen di dalam server atau jaringan. Klik kartu untuk membuka modelnya langsung di Mode 3D.</p>
    <div class="summary-chips">
      <span class="chip chip--teal">${icon('cube')} 7 aset + rak lengkap</span>
      <span class="chip">${icon('layers')} 8.552 segitiga (7 aset)</span>
      <span class="chip">${icon('rack')} 10.160 segitiga (rak lengkap)</span>
      <span class="chip">${icon('download')} 8 model GLB lokal</span>
    </div>
  </section>
  <section class="container catalog-grid" aria-label="Katalog komponen rack">
    ${featured}
    ${cards}
  </section>`;
}

// ---------------------------------------------------------------------------
// PANDUAN
// ---------------------------------------------------------------------------
function panduanView() {
  const steps = [
    { n: '01', title: 'Siapkan marker Hiro', text: 'Cetak halaman marker minimal 8 × 8 cm atau tampilkan di layar perangkat lain. Pastikan seluruh kotak hitam dan tepi putih terlihat utuh.' },
    { n: '02', title: 'Jalankan server lokal', text: 'Dari folder aplikasi, jalankan perintah di samping lalu buka http://localhost:8000 di Chrome, Edge, atau Firefox terbaru. Kamera memerlukan localhost atau HTTPS.' },
    { n: '03', title: 'Pindai marker', text: 'Buka Mode AR dan izinkan kamera. Arahkan kamera ke marker pada jarak ±20–40 cm. Saat pola terdeteksi, chip status berubah menjadi “Marker terdeteksi”.' },
    { n: '04', title: 'Jelajahi dan uji', text: 'Di Mode 3D, pilih komponen di panel kanan untuk mengganti model 3D dan membaca detailnya. Kamera hanya diakses saat Anda membuka Mode AR.' },
  ];
  return `
  <section class="page-head container">
    <span class="eyebrow">${icon('book')} Panduan penggunaan</span>
    <h1>Cetak marker, jalankan server, <span class="grad-text">mulai memindai</span>.</h1>
    <p class="lead">AR-NetRack berjalan sepenuhnya di browser tanpa backend. Semua library (A-Frame dan AR.js), model GLB, serta font disimpan lokal di folder aplikasi.</p>
  </section>
  <section class="container guide-layout">
    <div class="panel guide-steps">
      <div class="panel-head"><span class="panel-kicker">Langkah penggunaan</span><span class="badge badge--teal">± 3 menit</span></div>
      <ol class="guide-list">
        ${steps.map((s) => `<li class="guide-step"><span class="guide-step__num">${s.n}</span><div><h3>${esc(s.title)}</h3><p>${esc(s.text)}</p></div></li>`).join('')}
      </ol>
      <div class="guide-callout">${icon('wifi')}<div><strong>Butuh HTTPS untuk kamera di perangkat lain?</strong><p>Untuk demo di HP, folder <code>aplikasi/</code> dapat diunggah ke hosting statis HTTPS. Untuk presentasi lokal di laptop, <code>localhost</code> sudah dianggap aman oleh browser.</p></div></div>
    </div>
    <aside class="guide-side">
      <div class="panel marker-card">
        <div class="panel-head"><span class="panel-kicker">Marker yang digunakan</span><span class="badge badge--teal">Hiro · 3×3</span></div>
        <div class="marker-frame"><img src="assets/marker-hiro.jpg" alt="Marker Hiro hitam putih untuk AR.js" width="480" height="480"></div>
        <h3>Marker Hiro</h3>
        <p>Pola marker bawaan AR.js yang dikenali tanpa file pola tambahan. Jangan memotong bagian tepi putih di sekeliling kotak hitam.</p>
        <div class="marker-actions">
          <a class="btn btn--primary" href="assets/marker-hiro.jpg" download="marker-hiro-arnetrack.jpg">${icon('download')} Unduh PNG</a>
          <a class="btn btn--secondary" href="marker.html" target="_blank" rel="noopener">${icon('printer')} Halaman Cetak</a>
        </div>
      </div>
      <div class="panel tech-box">
        <span class="panel-kicker">Menjalankan lokal</span>
        <pre><code>cd aplikasi
perl serve.pl 8000</code></pre>
        <p>Lalu buka <code>http://localhost:8000</code>. Di laptop tanpa kamera, gunakan tombol <strong>Mode 3D tanpa kamera</strong>.</p>
      </div>
    </aside>
  </section>
  <section class="container guide-faq">
    <div class="section-head"><div><span class="eyebrow">${icon('info')} Tips</span><h2>Jika marker tidak terbaca</h2></div></div>
    <div class="tips-grid">
      <div class="panel tip-card"><strong>Terlalu dekat atau jauh</strong><p>Mulai dari jarak ±30 cm, lalu dekatkan perlahan sampai seluruh marker masuk kotak pandang kamera.</p></div>
      <div class="panel tip-card"><strong>Cahaya kurang</strong><p>Hindari pantulan layar dan bayangan tangan. Marker hitam-putih paling mudah dikenali pada cahaya merata.</p></div>
      <div class="panel tip-card"><strong>Kamera dipakai aplikasi lain</strong><p>Tutup aplikasi rapat-rapat yang menggunakan webcam, lalu tekan “Coba lagi” atau muat ulang halaman.</p></div>
    </div>
  </section>`;
}

// ---------------------------------------------------------------------------
// router utama
// ---------------------------------------------------------------------------
const VIEWS = {
  '3d': { title: 'Mode 3D', render: view3dHtml, init: init3dView },
  katalog: { title: 'Katalog Komponen', render: katalogView, init: () => {} },
  ar: { title: 'Mode AR', render: arView, init: initARView },
  panduan: { title: 'Panduan', render: panduanView, init: () => {} },
};

function renderRoute() {
  runCleanup();
  const { route, known } = parseHash();
  if (!known) {
    window.location.replace('#/3d');
    return;
  }
  currentRoute = route;
  setActiveNav(route);
  if (route !== 'ar') sweepArVideos();
  window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
  const entry = VIEWS[route];
  document.title = `${entry.title} · AR-NetRack`;
  view.innerHTML = entry.render();
  entry.init();
}

document.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-nav]');
  if (btn) { e.preventDefault(); navigate(btn.dataset.nav); }
});

document.getElementById('navToggle')?.addEventListener('click', (e) => {
  const nav = document.getElementById('mainNav');
  const open = !nav.classList.contains('is-open');
  nav.classList.toggle('is-open', open);
  e.currentTarget.setAttribute('aria-expanded', open ? 'true' : 'false');
});

document.getElementById('year')?.append(document.createTextNode(String(new Date().getFullYear())));
window.addEventListener('hashchange', renderRoute);
renderRoute();
