// Logika & antarmuka simulasi troubleshooting AR-NetRack.
import { SCENARIOS } from './data.js';
import { icon } from './icons.js';

export const BEST_KEY = 'arnetrack_best_score_v1';
const LETTERS = ['A', 'B', 'C', 'D'];
const ICONS = { cable: 'cable', port: 'port', vlan: 'vlan' };

export function gradeFor(score) {
  if (score >= 90) return { title: 'Siap Troubleshooting', tone: 'teal', note: 'Diagnosis tepat dan sistematis. Kamu siap menangani kasus serupa di lab.' };
  if (score >= 70) return { title: 'Terampil', tone: 'blue', note: 'Dasar diagnosis sudah kuat. Ulangi kasus yang belum tepat untuk mengasah ketelitian.' };
  if (score >= 50) return { title: 'Cukup', tone: 'amber', note: 'Beberapa langkah masih menebak. Ingat urutan: fisik/link → alamat IP → VLAN/routing.' };
  return { title: 'Perlu Latihan', tone: 'rose', note: 'Mulai lagi dari gejala fisik. Periksa lampu link dan konektor sebelum mengubah konfigurasi.' };
}

export function readBestScore() {
  try {
    const raw = window.localStorage.getItem(BEST_KEY);
    const n = raw == null ? 0 : Number(raw);
    return Number.isFinite(n) ? n : 0;
  } catch (_) {
    return 0;
  }
}

export function writeBestScore(score) {
  try {
    if (score > readBestScore()) window.localStorage.setItem(BEST_KEY, String(score));
  } catch (_) { /* penyimpanan lokal dapat dinonaktifkan */ }
}

export class SimulationGame {
  constructor(scenarios = SCENARIOS) {
    this.scenarios = scenarios;
    this.reset();
  }

  reset() {
    this.index = 0;
    this.answered = false;
    this.selected = null;
    this.records = [];
    this.finished = false;
    this.started = false;
  }

  start() {
    this.reset();
    this.started = true;
    return this.current;
  }

  get current() {
    return this.scenarios[this.index];
  }

  get total() {
    return this.scenarios.length;
  }

  get correctCount() {
    return this.records.filter((r) => r.correct).length;
  }

  get score() {
    if (!this.total) return 0;
    return Math.round((this.correctCount / this.total) * 100);
  }

  answer(optionIndex) {
    if (!this.started || this.answered || this.finished) return null;
    const s = this.current;
    const selected = Number(optionIndex);
    if (!Number.isInteger(selected) || selected < 0 || selected >= s.options.length) return null;
    const correct = selected === s.correct;
    this.answered = true;
    this.selected = selected;
    this.records.push({ id: s.id, selected, correct, correctIndex: s.correct });
    return { correct, correctIndex: s.correct, explanation: s.explain, lesson: s.lesson };
  }

  next() {
    if (!this.started || !this.answered) return { moved: false, finished: this.finished };
    if (this.index >= this.total - 1) {
      this.finished = true;
      writeBestScore(this.score);
      return { moved: false, finished: true };
    }
    this.index += 1;
    this.answered = false;
    this.selected = null;
    return { moved: true, finished: false };
  }

  get result() {
    const score = this.score;
    return { score, correctCount: this.correctCount, total: this.total, grade: gradeFor(score), records: this.records };
  }
}

function optionClass(i, s, answered, selected) {
  if (!answered) return 'option-btn';
  if (i === s.correct) return 'option-btn is-correct';
  if (i === selected) return 'option-btn is-wrong';
  return 'option-btn is-dim';
}

function introHtml(game, best) {
  const cards = game.scenarios.map((s, i) => `
    <li class="case-preview">
      <span class="case-preview__icon">${icon(ICONS[s.icon] || 'info')}</span>
      <span class="case-preview__text">
        <strong>${s.code} · ${s.title}</strong>
        <small>${s.symptoms.length} gejala · tingkat ${s.difficulty.toLowerCase()}</small>
      </span>
      <span class="case-preview__num">0${i + 1}</span>
    </li>`).join('');
  return `
  <div class="sim-layout sim-layout--intro">
    <section class="sim-brief panel">
      <span class="eyebrow">${icon('spark')} Simulasi Troubleshooting</span>
      <h1>Latih naluri <span class="grad-text">diagnosis jaringan</span> lewat tiga kasus singkat.</h1>
      <p class="lead">Setiap kasus menampilkan gejala nyata pada rack 12U. Pilih satu tindakan paling tepat, lalu pelajari umpan baliknya sebelum lanjut ke kasus berikutnya.</p>
      <div class="sim-rules">
        <div class="sim-rule"><span class="sim-rule__num">3</span><span><strong>Kasus</strong><small>kabel, port, VLAN</small></span></div>
        <div class="sim-rule"><span class="sim-rule__num">1</span><span><strong>Pilihan</strong><small>tindakan paling tepat</small></span></div>
        <div class="sim-rule"><span class="sim-rule__num">100</span><span><strong>Skor maks.</strong><small>umpan balik langsung</small></span></div>
      </div>
      <div class="sim-actions">
        <button type="button" class="btn btn--primary btn--lg" id="sim-start">${icon('play')} Mulai Simulasi</button>
        <button type="button" class="btn btn--ghost" data-nav="#/3d">${icon('cube')} Lihat Rack 3D</button>
      </div>
      ${best > 0 ? `<p class="best-chip">${icon('trophy')} Skor terbaikmu: <strong>${best}</strong> / 100</p>` : `<p class="best-chip best-chip--muted">${icon('clock')} Belum ada skor tersimpan — mulai dari kasus pertama.</p>`}
    </section>
    <aside class="panel sim-cases" aria-label="Daftar kasus">
      <div class="panel-head">
        <span class="panel-kicker">Daftar kasus</span>
        <span class="badge badge--teal">3 skenario</span>
      </div>
      <ol class="case-list">${cards}</ol>
      <div class="sim-tip">${icon('info')}<p>Urutan diagnosis yang disarankan: periksa <strong>fisik &amp; lampu link</strong>, lalu <strong>alamat IP</strong>, baru <strong>VLAN/routing</strong>.</p></div>
    </aside>
  </div>`;
}

function quizHtml(game) {
  const s = game.current;
  const n = game.index + 1;
  const answered = game.answered;
  const selected = game.selected;
  const dots = game.scenarios.map((sc, i) => {
    const cls = i < game.index || (i === game.index && answered) ? 'is-done' : i === game.index ? 'is-now' : '';
    return `<span class="step-dot ${cls}" aria-hidden="true"></span>`;
  }).join('');
  const symptoms = s.symptoms.map((t) => `<li>${icon('info')}<span>${t}</span></li>`).join('');
  const options = s.options.map((text, i) => `
      <button type="button" class="${optionClass(i, s, answered, selected)}" data-option="${i}" ${answered ? 'disabled' : ''}>
        <span class="option-letter">${LETTERS[i]}</span>
        <span class="option-text">${text}</span>
        ${answered && i === s.correct ? `<span class="option-mark">${icon('check')}</span>` : ''}
        ${answered && i === selected && i !== s.correct ? `<span class="option-mark">${icon('x')}</span>` : ''}
      </button>`).join('');
  const isLast = game.index === game.total - 1;
  const feedback = answered ? `
      <div class="feedback ${selected === s.correct ? 'is-correct' : 'is-wrong'}" role="status" aria-live="polite">
        <div class="feedback__head">
          <span class="feedback__icon">${icon(selected === s.correct ? 'check' : 'x')}</span>
          <div>
            <strong>${selected === s.correct ? 'Tepat!' : 'Belum tepat'}</strong>
            <p>${s.explain}</p>
          </div>
        </div>
        <p class="feedback__lesson">${icon('spark')} <span><strong>Catatan:</strong> ${s.lesson}</span></p>
        <button type="button" class="btn btn--primary" id="sim-next">${isLast ? 'Lihat Hasil' : 'Lanjut ke Kasus Berikutnya'} ${icon('arrow')}</button>
      </div>` : '';
  return `
  <div class="sim-layout">
    <section class="sim-brief panel sim-brief--case" aria-live="polite">
      <div class="sim-topline">
        <span class="badge badge--teal">${s.code}</span>
        <span class="badge badge--muted">Tingkat ${s.difficulty}</span>
        <span class="sim-counter">Kasus <strong>${n}</strong> / ${game.total}</span>
      </div>
      <div class="stepper" aria-label="Kemajuan simulasi">
        <div class="step-dots">${dots}</div>
        <span>${game.correctCount} benar sejauh ini</span>
      </div>
      <div class="case-hero case-hero--${s.icon}">
        <span class="case-hero__icon">${icon(ICONS[s.icon] || 'info')}</span>
        <div>
          <span class="eyebrow eyebrow--sm">Gejala yang dilaporkan</span>
          <h1>${s.title}</h1>
        </div>
      </div>
      <ul class="symptom-list">${symptoms}</ul>
      <div class="case-note">${icon('rack')} <span>Rack 12U · patch panel U12 · switch U11 · router U10 · server U9–U8 · AP di atas rack</span></div>
    </section>
    <section class="sim-quiz panel">
      <div class="panel-head">
        <span class="panel-kicker">Pilih tindakan</span>
        <span class="badge badge--muted">1 jawaban benar</span>
      </div>
      <h2 class="quiz-question">${s.question}</h2>
      <div class="options" role="group" aria-label="Pilihan tindakan">${options}</div>
      ${feedback}
      ${!answered ? `<p class="quiz-hint">${icon('info')} Pilih satu opsi. Umpan balik dan penjelasan muncul setelah kamu menjawab.</p>` : ''}
    </section>
  </div>`;
}

function resultHtml(game, best) {
  const r = game.result;
  const records = r.records.map((rec, i) => {
    const s = game.scenarios[i];
    return `<li class="${rec.correct ? 'is-correct' : 'is-wrong'}">
      <span class="review-mark">${icon(rec.correct ? 'check' : 'x')}</span>
      <span><strong>${s.code} · ${s.title}</strong><small>${rec.correct ? 'Tepat — ' + s.lesson : 'Belum tepat — jawaban benar: ' + LETTERS[rec.correctIndex] + '. ' + s.lesson}</small></span>
    </li>`;
  }).join('');
  const c = 2 * Math.PI * 54;
  const dash = c * (r.score / 100);
  return `
  <div class="sim-result panel">
    <div class="result-top">
      <div class="score-ring" style="--score:${r.score}">
        <svg viewBox="0 0 130 130" aria-hidden="true">
          <circle cx="65" cy="65" r="54" class="ring-bg"></circle>
          <circle cx="65" cy="65" r="54" class="ring-val" style="stroke-dasharray:${dash} ${c}"></circle>
        </svg>
        <div class="score-ring__text"><strong>${r.score}</strong><span>/ 100</span></div>
      </div>
      <div class="result-copy">
        <span class="eyebrow">${icon('trophy')} Hasil Simulasi</span>
        <h1>${r.grade.title}</h1>
        <p class="lead">${r.grade.note}</p>
        <div class="result-chips">
          <span class="chip chip--teal">${icon('check')} ${r.correctCount} dari ${r.total} kasus tepat</span>
          <span class="chip">${icon('trophy')} Terbaik: ${best} / 100</span>
        </div>
      </div>
    </div>
    <div class="result-review">
      <h2>Tinjauan tiap kasus</h2>
      <ol class="review-list">${records}</ol>
    </div>
    <div class="sim-actions">
      <button type="button" class="btn btn--primary btn--lg" id="sim-retry">${icon('refresh')} Ulangi Simulasi</button>
      <button type="button" class="btn btn--ghost" data-nav="#/beranda">${icon('home')} Kembali ke Beranda</button>
    </div>
  </div>`;
}

export function initSimulator(root, { navigate } = {}) {
  const game = new SimulationGame();
  let mode = 'intro';

  function go(hash) {
    if (typeof navigate === 'function') navigate(hash);
    else window.location.hash = hash;
  }

  function render() {
    if (mode === 'intro') root.innerHTML = introHtml(game, readBestScore());
    else if (mode === 'quiz') root.innerHTML = quizHtml(game);
    else root.innerHTML = resultHtml(game, readBestScore());
    bind();
  }

  function bind() {
    const start = root.querySelector('#sim-start');
    if (start) start.addEventListener('click', () => {
      game.start();
      mode = 'quiz';
      render();
      root.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    const retry = root.querySelector('#sim-retry');
    if (retry) retry.addEventListener('click', () => {
      game.start();
      mode = 'quiz';
      render();
    });
    root.querySelectorAll('[data-option]').forEach((btn) => btn.addEventListener('click', () => {
      if (game.answer(Number(btn.dataset.option))) render();
    }));
    const next = root.querySelector('#sim-next');
    if (next) next.addEventListener('click', () => {
      const res = game.next();
      if (res.finished) mode = 'result';
      render();
    });
    root.querySelectorAll('[data-nav]').forEach((el) => el.addEventListener('click', (ev) => {
      ev.preventDefault();
      go(el.dataset.nav);
    }));
  }

  render();
  return {
    get game() { return game; },
    get mode() { return mode; },
    destroy() { root.innerHTML = ''; },
  };
}
