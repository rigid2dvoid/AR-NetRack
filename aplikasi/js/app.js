// AR-NetRack — router hash, tampilan, Mode AR (A-Frame + AR.js), dan Mode 3D.
import { PROJECT, ASSETS, PARTS } from './data.js';
import { initSimulator } from './simulator.js';
import { icon } from './icons.js';

const view = document.getElementById('view');
const ROUTES = ['beranda', 'ar', '3d', 'detail', 'simulasi', 'panduan'];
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
  const raw = (window.location.hash || '#/beranda').replace(/^#\/?/, '');
  const [pathPart, queryPart = ''] = raw.split('?');
  const route = pathPart || 'beranda';
  return { route: ROUTES.includes(route) ? route : 'beranda', known: ROUTES.includes(route), query: new URLSearchParams(queryPart) };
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
function partBodyHtml(partId) {
  const p = PARTS.find((x) => x.id === partId) || PARTS[0];
  const slug = p.id === 'ringkasan' ? 'rak_lengkap_depan' : p.id;
  const a = assetBySlug[p.id];
  const stats = a ? `
      <div class="part-stats">
        <span><b>${fmtNum(a.tri)}</b> segitiga</span>
        <span><b>${a.mats}</b> material</span>
        <span><b>${fmtDec(a.glb)}</b> KB GLB</span>
      </div>` : `
      <div class="part-stats">
        <span><b>${fmtNum(PROJECT.totalTris)}</b> segitiga</span>
        <span><b>17</b> material</span>
        <span><b>${fmtDec(PROJECT.glbKb)}</b> KB GLB</span>
      </div>`;
  return `
    <div class="part-media"><img src="assets/renders/${slug}.png" alt="Render 3D ${esc(p.title)}" loading="lazy"></div>
    <div class="part-copy">
      <span class="badge badge--teal">${esc(p.badge)}</span>
      <h3>${esc(p.title)}</h3>
      <p>${esc(p.desc)}</p>
      <ul class="spec-list">${p.specs.map((s) => `<li>${icon('check')}<span>${esc(s)}</span></li>`).join('')}</ul>
      ${stats}
    </div>`;
}

function inspectorHtml(scope, hint) {
  return `
    <aside class="inspector panel" aria-label="Panel informasi komponen rack">
      <div class="panel-head">
        <div>
          <span class="panel-kicker">Isi rack</span>
          <h2>Kenali komponennya</h2>
        </div>
        <span class="badge badge--teal">7 aset</span>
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
// BERANDA
// ---------------------------------------------------------------------------
function homeView() {
  const stats = [
    { n: PROJECT.totalAset, label: 'Aset 3D low-poly', sub: '7 jenis komponen rack' },
    { n: fmtNum(PROJECT.totalTris), label: 'Segitiga', sub: 'rack lengkap, terukur di Blender' },
    { n: fmtDec(PROJECT.glbKb), label: 'KB ukuran GLB', sub: 'siap dimuat di WebAR' },
    { n: '3', label: 'Skenario troubleshooting', sub: 'kabel · port · VLAN' },
  ];
  const steps = [
    { icon: 'target', title: 'Pindai marker', text: 'Arahkan kamera ke kartu marker Hiro dan izinkan akses kamera. Rack 3D akan muncul di atas marker.' },
    { icon: 'cube', title: 'Jelajahi rack', text: 'Putar dan zoom model rack 12U. Saat kamera tidak tersedia, Mode 3D menjadi panggung cadangan.' },
    { icon: 'layers', title: 'Kenali perangkat', text: 'Pilih komponen untuk menyorot mesh di model dan membaca peran, dimensi, serta jumlah segitiganya.' },
    { icon: 'route', title: 'Latih diagnosis', text: 'Selesaikan tiga kasus troubleshooting, dapatkan skor, dan pelajari alasan setiap tindakan.' },
  ];
  const progress = [
    { name: 'Pemodelan 3D di Blender', state: 'done', text: '7 aset, 10.160 segitiga, ekspor GLB/FBX, render & validasi' },
    { name: 'Aplikasi WebAR', state: 'done', text: 'Beranda, Mode AR, Mode 3D, Detail, Simulasi, Panduan' },
    { name: 'Pengujian fungsional', state: 'done', text: 'Lulus 17/17 skenario uji otomatis; deteksi marker Hiro tervalidasi via kamera sintetis' },
    { name: 'Artikel jurnal JuTISI', state: 'progress', text: 'Naskah tersusun lokal mengikuti template; menunggu registrasi & submit OJS oleh penulis' },
    { name: 'Registrasi & submit OJS', state: 'todo', text: 'Menunggu akun penulis dan unggahan bukti submit' },
  ];
  const stateLabel = { done: 'Selesai', progress: 'Berjalan', todo: 'Berikutnya' };
  return `
  <section class="hero container">
    <div class="hero-copy">
      <span class="eyebrow">${icon('spark')} Project Besar · Grafika Komputer</span>
      <h1><span class="grad-text">AR-NetRack</span><br>Rack jaringan di atas <span class="underline-mark">marker</span>.</h1>
      <p class="lead">Visualisasi rack jaringan 12U dan simulasi troubleshooting berbasis marker Augmented Reality — ditenagai 7 aset low-poly yang dimodelkan di Blender.</p>
      <div class="hero-actions">
        <a class="btn btn--primary btn--lg" href="#/ar">${icon('camera')} Mulai Mode AR</a>
        <a class="btn btn--secondary btn--lg" href="#/3d">${icon('cube')} Mode 3D tanpa kamera</a>
      </div>
      <div class="hero-meta">
        <span class="chip">${icon('check')} Tanpa backend</span>
        <span class="chip">${icon('check')} Library lokal</span>
        <a class="chip chip--link" href="#/simulasi">${icon('route')} Coba simulasi ${icon('arrow')}</a>
      </div>
    </div>
    <div class="hero-visual">
      <div class="hero-stage">
        <div class="hero-stage__grid" aria-hidden="true"></div>
        <div class="hero-stage__glow" aria-hidden="true"></div>
        <img class="hero-render" src="assets/renders/rak_lengkap_hero.png" alt="Render 3D rack jaringan 12U lengkap hasil pemodelan Blender" width="1600" height="1200">
        <div class="float-card float-card--tl">
          <span class="float-card__icon">${icon('cube')}</span>
          <span><strong>7 aset low-poly</strong><small>prosedural · Blender ${icon('arrow')}</small></span>
        </div>
        <div class="float-card float-card--bl">
          <span class="float-card__num">${fmtNum(PROJECT.totalTris)}</span>
          <span><strong>segitiga</strong><small>${fmtDec(PROJECT.glbKb)} KB · GLB</small></span>
        </div>
        <div class="marker-mini">
          <img src="assets/marker-hiro.jpg" alt="Marker Hiro" width="92" height="92">
          <span><strong>Marker Hiro</strong><small>siap dicetak</small></span>
        </div>
        <div class="hero-tags" aria-label="Teknologi">
          <span>Blender</span><span>A-Frame</span><span>AR.js</span>
        </div>
      </div>
    </div>
  </section>

  <section class="container stats-wrap" aria-label="Ringkasan angka proyek">
    <div class="stats-grid">
      ${stats.map((s) => `<div class="stat-card"><strong>${s.n}</strong><span>${esc(s.label)}</span><small>${esc(s.sub)}</small></div>`).join('')}
    </div>
  </section>

  <section class="section container" id="alur">
    <div class="section-head">
      <div>
        <span class="eyebrow">${icon('route')} Alur pengguna</span>
        <h2>Dari marker ke <span class="grad-text">diagnosis</span> dalam empat langkah.</h2>
      </div>
      <p class="section-note">Satu halaman, tanpa instalasi aplikasi. Pengalaman utama berjalan di browser modern.</p>
    </div>
    <div class="step-grid">
      ${steps.map((s, i) => `
        <article class="step-card">
          <div class="step-card__top"><span class="step-card__icon">${icon(s.icon)}</span><span class="step-card__num">0${i + 1}</span></div>
          <h3>${esc(s.title)}</h3>
          <p>${esc(s.text)}</p>
        </article>`).join('')}
    </div>
  </section>

  <section class="section container" id="progres">
    <div class="progress-layout">
      <div class="panel progress-panel">
        <div class="panel-head">
          <div>
            <span class="panel-kicker">Status proyek</span>
            <h2>Progres yang bisa ditunjukkan</h2>
          </div>
          <span class="badge badge--teal">${icon('spark')} Live</span>
        </div>
        <ul class="progress-list">
          ${progress.map((p) => `
            <li class="progress-item">
              <span class="progress-dot progress-dot--${p.state}" aria-hidden="true"></span>
              <div class="progress-text"><strong>${esc(p.name)}</strong><small>${esc(p.text)}</small></div>
              <span class="status-tag status-tag--${p.state}">${stateLabel[p.state]}</span>
            </li>`).join('')}
        </ul>
      </div>
      <aside class="panel about-card">
        <span class="panel-kicker">Tentang proyek</span>
        <h2>Dari sketsa menjadi <span class="grad-text">artefak yang berjalan</span>.</h2>
        <p>Proyek mengembangkan rancangan AR-NetRack menjadi model 3D dan aplikasi WebAR yang dapat diuji. Seluruh aset visual dibuat prosedural dengan skrip Python Blender.</p>
        <dl class="about-list">
          <div><dt>Proyek</dt><dd>AR-NetRack — visualisasi rack jaringan 12U dan simulasi troubleshooting</dd></div>
          <div><dt>Teknologi</dt><dd>Blender · A-Frame · AR.js · JavaScript modular</dd></div>
          <div><dt>Mode</dt><dd>WebAR marker Hiro, Mode 3D tanpa kamera, inspector, dan simulasi</dd></div>
          <div><dt>Aset</dt><dd>${PROJECT.totalAset} komponen + rak lengkap · ${fmtNum(PROJECT.totalTris)} segitiga</dd></div>
        </dl>
        <div class="about-actions">
          <a class="btn btn--secondary btn--sm" href="#/detail">${icon('grid')} Lihat 7 aset</a>
          <a class="btn btn--ghost btn--sm" href="#/panduan">${icon('book')} Panduan</a>
        </div>
      </aside>
    </div>
  </section>`;
}

// ---------------------------------------------------------------------------
// DETAIL OBJEK
// ---------------------------------------------------------------------------
function assetCardHtml(a) {
  return `
    <article class="asset-card" data-asset="${a.slug}" tabindex="0" role="button" aria-label="Lihat spesifikasi ${esc(a.name)}">
      <div class="asset-card__media">
        <span class="asset-card__unit">${esc(a.unit)}</span>
        <img src="assets/renders/${a.slug}.png" alt="Render 3D ${esc(a.name)}" loading="lazy" width="1000" height="1000">
      </div>
      <div class="asset-card__body">
        <span class="asset-card__cat">${esc(a.category)}</span>
        <h3>${esc(a.name)}</h3>
        <p>${esc(a.desc.split('. ')[0])}.</p>
        <div class="mini-stats">
          <span><b>${fmtNum(a.tri)}</b> segitiga</span>
          <span><b>${a.mats}</b> material</span>
          <span><b>${fmtDec(a.glb)}</b> KB GLB</span>
        </div>
        <span class="card-link">Lihat spesifikasi ${icon('arrow')}</span>
      </div>
    </article>`;
}

function detailView() {
  return `
  <section class="page-head container">
    <span class="eyebrow">${icon('grid')} Detail objek</span>
    <h1>Tujuh aset low-poly, satu <span class="grad-text">rak terpadu</span>.</h1>
    <p class="lead">Setiap komponen dimodelkan prosedural di Blender 5.2.3 LTS menggunakan skrip <code>build_assets.py</code>, lalu diekspor ke GLB, FBX, dan render PNG. Klik kartu untuk melihat spesifikasi lengkap.</p>
    <div class="summary-chips">
      <span class="chip chip--teal">${icon('cube')} 7 aset + rak lengkap</span>
      <span class="chip">${icon('layers')} 8.552 segitiga (7 aset)</span>
      <span class="chip">${icon('rack')} 10.160 segitiga (rak lengkap)</span>
      <span class="chip">${icon('download')} ${fmtDec(589.1)} KB total GLB aset</span>
    </div>
  </section>

  <section class="container asset-grid" aria-label="Daftar aset 3D">
    ${ASSETS.map(assetCardHtml).join('')}
    <article class="asset-card asset-card--feature" tabindex="0" role="button" data-asset="rak_lengkap" aria-label="Lihat rak lengkap">
      <div class="asset-card__media asset-card__media--feature">
        <span class="asset-card__unit">Assembly</span>
        <img src="assets/renders/rak_lengkap_hero.png" alt="Render rak lengkap 12U dengan perangkat dan kabel" loading="lazy" width="1600" height="1200">
      </div>
      <div class="asset-card__body">
        <span class="asset-card__cat">Rak lengkap</span>
        <h3>Rack 12U Terpasang</h3>
        <p>Rak, patch panel, switch, router, dua server, access point, dan lima patch cord dalam satu scene GLB siap AR.</p>
        <div class="mini-stats">
          <span><b>${fmtNum(PROJECT.totalTris)}</b> segitiga</span>
          <span><b>17</b> material</span>
          <span><b>${fmtDec(PROJECT.glbKb)}</b> KB GLB</span>
        </div>
        <span class="card-link">Coba di Mode 3D ${icon('arrow')}</span>
      </div>
    </article>
  </section>

  <section class="container model-cta panel">
    <div>
      <span class="eyebrow eyebrow--sm">${icon('cube')} Model siap dipakai</span>
      <h2>Lihat rak lengkap dari dekat.</h2>
      <p>Format GLB dipakai langsung oleh A-Frame di Mode AR dan Mode 3D. File <code>.blend</code>, <code>.fbx</code>, dan render tersimpan di folder <code>blender/</code>.</p>
    </div>
    <div class="model-cta__actions">
      <a class="btn btn--primary" href="#/3d">${icon('cube')} Buka Mode 3D</a>
      <a class="btn btn--secondary" href="#/ar">${icon('camera')} Mode AR</a>
    </div>
  </section>

  <dialog class="asset-dialog" id="assetDialog" aria-labelledby="dialogTitle">
    <button type="button" class="dialog-close" id="dialogClose" aria-label="Tutup detail">${icon('x')}</button>
    <div class="dialog-media"><img id="dialogImg" src="" alt=""></div>
    <div class="dialog-body">
      <span class="badge badge--teal" id="dialogUnit"></span>
      <span class="asset-card__cat" id="dialogCat"></span>
      <h2 id="dialogTitle"></h2>
      <p id="dialogDesc"></p>
      <ul class="spec-list" id="dialogSpecs"></ul>
      <div class="dialog-stats" id="dialogStats"></div>
      <div class="dialog-formats">${icon('info')} Tersedia sebagai <code>.blend</code>, <code>.glb</code>, dan <code>.fbx</code>.</div>
    </div>
  </dialog>`;
}

function initDetailView() {
  const dialog = document.getElementById('assetDialog');
  if (!dialog) return;
  const fill = (slug) => {
    const a = assetBySlug[slug] || (slug === 'rak_lengkap' ? {
      name: 'Rack 12U Terpasang', category: 'Assembly', unit: 'Rak lengkap',
      desc: 'Gabungan model rak 12U, patch panel, switch, router, dua server, access point, dan lima patch cord. Scene ini diekspor sebagai rack.glb untuk AR dan Mode 3D.',
      specs: ['Tinggi total 0,786 m', '8 objek mesh · 17 material', 'Termasuk 5 patch cord U12 → U11'],
      tri: PROJECT.totalTris, mats: 17, glb: PROJECT.glbKb, dims: '0,552 × 0,482 × 0,786 m',
      img: 'assets/renders/rak_lengkap_hero.png',
    } : null);
    if (!a) return;
    document.getElementById('dialogImg').src = a.img || `assets/renders/${slug}.png`;
    document.getElementById('dialogImg').alt = `Render 3D ${a.name}`;
    document.getElementById('dialogUnit').textContent = a.unit;
    document.getElementById('dialogCat').textContent = a.category;
    document.getElementById('dialogTitle').textContent = a.name;
    document.getElementById('dialogDesc').textContent = a.desc;
    document.getElementById('dialogSpecs').innerHTML = a.specs.map((s) => `<li>${icon('check')}<span>${esc(s)}</span></li>`).join('');
    document.getElementById('dialogStats').innerHTML = `
      <div><small>Segitiga</small><strong>${fmtNum(a.tri)}</strong></div>
      <div><small>Material</small><strong>${a.mats}</strong></div>
      <div><small>Dimensi (P×L×T)</small><strong>${esc(a.dims)}</strong></div>
      <div><small>Ukuran GLB</small><strong>${fmtDec(a.glb)} KB</strong></div>`;
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  };
  document.querySelectorAll('.asset-card').forEach((card) => {
    const open = () => fill(card.dataset.asset);
    card.addEventListener('click', open);
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
    });
  });
  document.getElementById('dialogClose')?.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (e) => {
    const r = dialog.getBoundingClientRect();
    const outside = e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    if (outside) dialog.close();
  });
}

// ---------------------------------------------------------------------------
// MODE 3D (tanpa kamera)
// ---------------------------------------------------------------------------
function view3dHtml() {
  return `
  <section class="studio-page container">
    <div class="studio-head">
      <div>
        <span class="eyebrow">${icon('cube')} Mode 3D · tanpa kamera</span>
        <h1>Rack 12U di <span class="grad-text">panggung digital</span>.</h1>
      </div>
      <p class="section-note">Tarikh model untuk memutar, gulir untuk zoom. Pilih komponen di panel kanan untuk menyorot mesh-nya.</p>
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
      ${inspectorHtml('3d', 'Pilih tab komponen untuk menyorot bagian rack di panggung 3D.')}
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

  host.innerHTML = `
    <a-scene embedded renderer="alpha: true; antialias: true; colorManagement: true" vr-mode-ui="enabled: false" loading-screen="enabled: false">
      <a-entity id="stageRig" rotation="0 -24 0" scale="1 1 1">
        <a-entity id="stageRack" gltf-model="url(models/rack.glb)" auto-spin="enabled: true; speed: 0.50"></a-entity>
      </a-entity>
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
  const rack = host.querySelector('#stageRack');
  const rig = host.querySelector('#stageRig');
  const cam = host.querySelector('a-camera');

  rack.addEventListener('model-loaded', () => {
    model = rack.getObject3D('mesh');
    if (status) status.textContent = 'Model siap · 10.160 segitiga';
    highlightPart(model, currentPart);
    document.body.dataset.model3d = 'loaded';
  });
  rack.addEventListener('model-error', () => {
    if (status) status.textContent = 'Model gagal dimuat — jalankan lewat server lokal';
  });

  bindInspector(stage.parentElement.querySelector('.inspector'), (partId) => {
    currentPart = partId;
    highlightPart(model, partId);
  });
  const tools = bindStageTools(stage, {
    auto: () => auto,
    setAuto: (v) => {
      auto = v;
      rack.setAttribute('auto-spin', 'enabled', v);
    },
    reset: () => {
      auto = true;
      rack.setAttribute('auto-spin', 'enabled', true);
      if (rack.components['auto-spin']) rack.components['auto-spin'].phase = 0;
      rack.object3D.rotation.set(0, 0, 0);
      rig.setAttribute('rotation', { x: 0, y: -24, z: 0 });
      rig.setAttribute('scale', '1 1 1');
      if (cam) cam.setAttribute('position', '0 0.82 1.68');
    },
    fullscreen: null,
  });

  // drag untuk memutar rig
  let dragging = false, lastX = 0, lastY = 0, yaw = -24, pitch = 0;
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

  addCleanup(() => {
    stage.removeEventListener('pointerdown', onDown);
    stage.removeEventListener('pointermove', onMove);
    stage.removeEventListener('pointerup', onUp);
    stage.removeEventListener('pointercancel', onUp);
    stage.removeEventListener('wheel', onWheel);
    delete document.body.dataset.model3d;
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
// PANDUAN
// ---------------------------------------------------------------------------
function panduanView() {
  const steps = [
    { n: '01', title: 'Siapkan marker Hiro', text: 'Cetak halaman marker minimal 8 × 8 cm atau tampilkan di layar perangkat lain. Pastikan seluruh kotak hitam dan tepi putih terlihat utuh.' },
    { n: '02', title: 'Jalankan server lokal', text: 'Dari folder aplikasi, jalankan perintah di samping lalu buka http://localhost:8000 di Chrome, Edge, atau Firefox terbaru. Kamera memerlukan localhost atau HTTPS.' },
    { n: '03', title: 'Pindai marker', text: 'Buka Mode AR dan izinkan kamera. Arahkan kamera ke marker pada jarak ±20–40 cm. Saat pola terdeteksi, chip status berubah menjadi “Marker terdeteksi”.' },
    { n: '04', title: 'Jelajahi dan uji', text: 'Pilih komponen di panel kanan untuk menyorot perangkat. Jika kamera tidak tersedia, gunakan Mode 3D; semua interaksi inspector tetap berjalan.' },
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
  beranda: { title: 'Beranda', render: homeView, init: () => {} },
  detail: { title: 'Detail Objek', render: detailView, init: initDetailView },
  '3d': { title: 'Mode 3D', render: view3dHtml, init: init3dView },
  ar: { title: 'Mode AR', render: arView, init: initARView },
  simulasi: {
    title: 'Simulasi Troubleshooting',
    render: () => `<section class="page-head container sim-head"><span class="eyebrow">${icon('route')} Simulasi troubleshooting</span><h1>Satu gejala, satu <span class="grad-text">tindakan tepat</span>.</h1></section><div class="container sim-root" id="simRoot"></div>`,
    init: () => {
      const root = document.getElementById('simRoot');
      const ctrl = initSimulator(root, { navigate });
      addCleanup(() => ctrl.destroy());
    },
  },
  panduan: { title: 'Panduan', render: panduanView, init: () => {} },
};

function renderRoute() {
  runCleanup();
  const { route, known } = parseHash();
  currentRoute = route;
  setActiveNav(route);
  if (route !== 'ar') sweepArVideos();
  window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
  if (!known) {
    document.title = 'Halaman tidak ditemukan · AR-NetRack';
    view.innerHTML = `<section class="container notfound"><span class="eyebrow">404</span><h1>Halaman tidak ditemukan.</h1><p class="lead">Kembali ke beranda untuk menjelajahi AR-NetRack.</p><a class="btn btn--primary" href="#/beranda">${icon('home')} Ke Beranda</a></section>`;
    return;
  }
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
