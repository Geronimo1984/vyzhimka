// Интерфейс «Выжимки»: список заметок, заметка, добавление рилса, настройки.

import { db, jobsDb, settings } from './db.js';
import { loadVideo, extractKeyFrames, readFramesText, extractAudio, transcribe, guessSpeechLanguage, IS_MOBILE } from './pipeline.js';
import { makeNote } from './deepseek.js';

const $app = document.getElementById('app');
const $sheets = document.getElementById('sheet-root');

// ---------- Иконки (в стиле SF Symbols, обводкой) ----------
const ICONS = {
  compose: '<path d="M12 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6"/><path d="M18.4 2.6a2 2 0 0 1 2.9 2.9L12 14.8l-3.6.9.9-3.6z"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  back: '<path d="m15 18-6-6 6-6"/>',
  more: '<circle cx="12" cy="12" r="9"/><circle cx="8" cy="12" r=".6" fill="currentColor"/><circle cx="12" cy="12" r=".6" fill="currentColor"/><circle cx="16" cy="12" r=".6" fill="currentColor"/>',
  share: '<path d="M12 3v12"/><path d="m8 7 4-4 4 4"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  circle: '<circle cx="12" cy="12" r="9"/>',
  spinner: '<path d="M12 3a9 9 0 1 0 9 9"/>',
  x: '<circle cx="12" cy="12" r="9"/><path d="m9 9 6 6m0-6-6 6"/>',
  film: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M7 3v18M17 3v18M3 8h4M3 16h4M17 8h4M17 16h4M3 12h18"/>',
  notes: '<rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8 8h8M8 12h8M8 16h5"/>',
  bell: '<path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/>',
  copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m10.8 12.2 9.2-9.2M17 6l3 3M15 8l2 2"/>',
  plusSquare: '<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M12 8v8M8 12h8"/>',
  dots: '<circle cx="12" cy="5" r="1" fill="currentColor"/><circle cx="12" cy="12" r="1" fill="currentColor"/><circle cx="12" cy="19" r="1" fill="currentColor"/>',
  monitorDown: '<rect x="2" y="4" width="20" height="13" rx="2"/><path d="M8 21h8M12 7v6M9.5 10.5 12 13l2.5-2.5"/>',
  dock: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M6 16h12"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  download: '<path d="M12 4v11"/><path d="m8 11 4 4 4-4"/><path d="M5 19h14"/>',
};
const icon = (name, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Простейшая разметка: абзацы, маркированные и нумерованные списки, **жирный**.
function renderText(text) {
  const inline = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  const out = [];
  let list = null;
  const flush = () => { if (list) { out.push(`<${list.tag}>${list.items.join('')}</${list.tag}>`); list = null; } };
  for (const raw of String(text || '').split('\n')) {
    const line = raw.trim();
    const ul = line.match(/^[-•*]\s+(.*)/);
    const ol = line.match(/^\d+[.)]\s+(.*)/);
    if (ul || ol) {
      const tag = ul ? 'ul' : 'ol';
      if (!list || list.tag !== tag) { flush(); list = { tag, items: [] }; }
      list.items.push(`<li>${inline((ul || ol)[1])}</li>`);
    } else {
      flush();
      if (line) out.push(`<p>${inline(line)}</p>`);
    }
  }
  flush();
  return out.join('');
}

function fmtDate(ts) {
  const d = new Date(ts), now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  const yesterday = new Date(now - 864e5).toDateString() === d.toDateString();
  if (sameDay) return d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  if (yesterday) return 'Вчера';
  return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
}

function plural(n, one, few, many) {
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}

function toast(text) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = text;
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 300); }, 1800);
}

// Адреса картинок кадров (blob → objectURL), чтобы не пересоздавать при каждой отрисовке.
const urlCache = new Map();
function frameUrl(note, id) {
  const f = note.frames?.find(x => x.id === id);
  if (!f?.blob) return '';
  const key = `${note.id}:${id}`;
  if (!urlCache.has(key)) urlCache.set(key, URL.createObjectURL(f.blob));
  return urlCache.get(key);
}

// ---------- Состояние ----------
const state = { notes: [], folder: 'Все', query: '', processing: new Map() };

async function reload() {
  state.notes = await db.all();
}

// ---------- Маршруты ----------
function route() {
  const m = location.hash.match(/^#\/note\/(.+)$/);
  if (m) renderNote(decodeURIComponent(m[1]));
  else renderList();
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);

function onScrollNavbar() {
  const nav = document.querySelector('.navbar');
  if (nav) nav.classList.toggle('scrolled', window.scrollY > 40);
}
window.addEventListener('scroll', onScrollNavbar, { passive: true });

// ---------- Список заметок ----------
function folderCounts() {
  const counts = new Map();
  for (const n of state.notes) counts.set(n.topic, (counts.get(n.topic) || 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]);
}

function filteredNotes() {
  const q = state.query.trim().toLowerCase();
  return state.notes.filter(n => {
    if (state.folder !== 'Все' && n.topic !== state.folder) return false;
    if (!q) return true;
    const hay = [n.title, n.summary, n.topic, ...(n.sections || []).map(s => s.heading + ' ' + s.text), ...(n.checklist || []).map(c => c.text), n.caption]
      .join(' ').toLowerCase();
    return hay.includes(q);
  });
}

function noteRow(n) {
  const thumb = n.cover ? `<img class="thumb" src="${frameUrl(n, n.cover)}" alt="">` : `<div class="thumb"></div>`;
  const total = n.checklist?.length || 0;
  const done = n.checklist?.filter(c => c.done).length || 0;
  const meta = [
    `<span>${esc(n.topic)}</span>`,
    total ? `<span>· ${icon('check')}${done}/${total}</span>` : '',
    n.remindAt ? `<span>· ${icon('bell')}</span>` : '',
  ].join('');
  return `<button class="note-row" data-open="${esc(n.id)}">
    ${thumb}
    <div class="body">
      <div class="t">${esc(n.title)}</div>
      <div class="sub"><b>${fmtDate(n.created)}</b>${esc(n.summary)}</div>
      <div class="meta">${meta.replace(/<svg class="i /g, '<svg style="width:13px;height:13px" class="i ')}</div>
    </div>
  </button>`;
}

function processingRows() {
  return [...state.processing.entries()].map(([id, p]) => `
    <button class="note-row" data-job="${esc(id)}">
      <div class="thumb" style="display:grid;place-items:center;color:var(--red)">${p.job?.error ? icon('x') : '<span class="progress-dots"></span>'}</div>
      <div class="body">
        <div class="t">${esc(p.name)}</div>
        <div class="sub" ${p.job?.error ? 'style="color:var(--red)"' : ''}>${esc(p.stage)}</div>
      </div>
    </button>`).join('');
}

function renderList() {
  const folders = folderCounts();
  if (state.folder !== 'Все' && !folders.some(([f]) => f === state.folder)) state.folder = 'Все';
  const list = filteredNotes();
  const hasAny = state.notes.length || state.processing.size;

  $app.innerHTML = `
  <div class="page">
    <div class="navbar">
      <span></span>
      <span class="title-small">Заметки</span>
      <div class="nav-right">
        <button class="nav-btn gear" data-act="settings" aria-label="Настройки">${icon('gear')}${backupOverdue() ? '<span class="badge" title="Пора сохранить копию заметок"></span>' : ''}</button>
      </div>
    </div>
    <h1 class="large-title">Заметки</h1>
    ${installCardHtml()}
    ${hasAny ? `
    <label class="search">${icon('search')}<input type="search" placeholder="Поиск" value="${esc(state.query)}" data-search></label>
    ${folders.length > 1 ? `<div class="chips">
      ${[['Все', state.notes.length], ...folders].map(([f, c]) => `<button class="chip ${f === state.folder ? 'active' : ''}" data-folder="${esc(f)}">${esc(f)}<span class="count">${c}</span></button>`).join('')}
    </div>` : ''}
    <div class="group" data-list>
      ${processingRows()}
      ${list.map(noteRow).join('')}
    </div>
    ${!list.length && !state.processing.size ? `<p class="footnote" style="text-align:center;margin-top:24px">Ничего не найдено</p>` : ''}
    ` : `
    <div class="empty">
      ${icon('film')}
      <h2>Рилсы — в заметки</h2>
      <p>Добавьте сохранённое видео, и приложение сделает из него заметку: суть, важные кадры и чек-лист.</p>
      <button class="btn inline" data-act="add">Добавить рилс</button>
    </div>`}
  </div>
  <div class="toolbar"><div class="inner">
    <span></span>
    <span class="count">${state.notes.length ? `${state.notes.length} ${plural(state.notes.length, 'заметка', 'заметки', 'заметок')}` : ''}</span>
    <button class="nav-btn" data-act="add" aria-label="Новая заметка">${icon('compose')}</button>
  </div></div>`;

  const search = $app.querySelector('[data-search]');
  search?.addEventListener('input', e => {
    state.query = e.target.value;
    const box = $app.querySelector('[data-list]');
    box.innerHTML = processingRows() + filteredNotes().map(noteRow).join('');
  });
  onScrollNavbar();
}

$app.addEventListener('click', e => {
  const el = e.target.closest('[data-open],[data-folder],[data-act],[data-job]');
  if (!el) return;
  if (el.dataset.job) openProgress(el.dataset.job);
  else if (el.dataset.open) location.hash = `#/note/${encodeURIComponent(el.dataset.open)}`;
  else if (el.dataset.folder) { state.folder = el.dataset.folder; renderList(); }
  else if (el.dataset.act === 'add') openAddSheet();
  else if (el.dataset.act === 'settings') openSettings();
  else if (el.dataset.act === 'install') installNow();
  else if (el.dataset.act === 'install-help') openInstallHelp();
  else if (el.dataset.act === 'install-later') { localStorage.setItem(INSTALL_DISMISS_KEY, String(Date.now())); renderList(); }
});

// ---------- Подсказка «Установите на экран „Домой“» ----------
// Показывается в браузере (не в установленном приложении); шаги зависят от устройства и браузера.

const INSTALL_DISMISS_KEY = 'vyzhimka.installDismissed';
const INSTALL_DISMISS_DAYS = 14;
let deferredInstall = null;

window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  deferredInstall = e;
  if (!location.hash.startsWith('#/note/')) renderList();
});
window.addEventListener('appinstalled', () => { deferredInstall = null; toast('Приложение установлено'); renderList(); });

function isInstalled() {
  return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

function detectPlatform() {
  const ua = navigator.userAgent;
  const iPadOs = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
  if (/iPhone|iPod/.test(ua)) return { os: 'ios', device: 'iPhone', browser: /CriOS|FxiOS|EdgiOS|YaBrowser/.test(ua) ? 'other' : 'safari' };
  if (/iPad/.test(ua) || iPadOs) return { os: 'ios', device: 'iPad', browser: /CriOS|FxiOS|EdgiOS|YaBrowser/.test(ua) ? 'other' : 'safari' };
  if (/Android/.test(ua)) return { os: 'android', device: 'телефон', browser: /SamsungBrowser/.test(ua) ? 'samsung' : /Firefox/.test(ua) ? 'firefox' : 'chrome' };
  if (/Macintosh/.test(ua)) return { os: 'mac', device: 'Mac', browser: /Chrome|Chromium|Edg\//.test(ua) ? 'chrome' : /Firefox/.test(ua) ? 'firefox' : 'safari' };
  return { os: 'desktop', device: 'компьютер', browser: /Firefox/.test(ua) ? 'firefox' : 'chrome' };
}

// Шаги установки: [иконка, текст]. Пустой список — установить нельзя (например, Firefox на ПК).
function installSteps() {
  const p = detectPlatform();
  if (p.os === 'ios') {
    const where = p.browser === 'safari' ? 'внизу экрана' : 'в адресной строке';
    return [
      ['share', `Нажмите «Поделиться» ${where}`],
      ['plusSquare', 'Пролистайте вниз и выберите «На экран „Домой“»'],
      ['check', 'Нажмите «Добавить» — иконка «Выжимки» появится на экране'],
    ];
  }
  if (p.os === 'android') {
    if (p.browser === 'samsung') return [
      ['menu', 'Нажмите меню ☰ внизу экрана'],
      ['plusSquare', 'Выберите «Добавить страницу на» → «Главный экран»'],
    ];
    return [
      ['dots', 'Нажмите меню ⋮ в правом верхнем углу'],
      ['plusSquare', 'Выберите «Установить приложение» или «Добавить на главный экран»'],
      ['check', 'Подтвердите — иконка появится на главном экране'],
    ];
  }
  if (p.os === 'mac' && p.browser === 'safari') return [
    ['share', 'Нажмите «Поделиться» справа вверху (или откройте меню «Файл»)'],
    ['dock', 'Выберите «Добавить в Dock»'],
    ['check', 'Нажмите «Добавить» — «Выжимка» откроется отдельным окном'],
  ];
  if (p.browser === 'firefox') return [];
  return [
    ['monitorDown', 'Нажмите значок установки в правой части адресной строки'],
    ['dots', 'Или меню ⋮ → «Сохранить и поделиться» → «Установить страницу как приложение»'],
    ['check', 'Подтвердите «Установить»'],
  ];
}

function stepsHtml(steps) {
  return `<ol class="install-steps">${steps.map(([ic, text], i) => `
    <li><span class="n">${i + 1}</span><span class="txt">${text}</span><span class="ico">${icon(ic)}</span></li>`).join('')}</ol>`;
}

function installCardHtml() {
  if (isInstalled()) return '';
  const dismissed = +localStorage.getItem(INSTALL_DISMISS_KEY) || 0;
  if (Date.now() - dismissed < INSTALL_DISMISS_DAYS * 864e5) return '';
  const steps = installSteps();
  if (!steps.length && !deferredInstall) return '';
  const p = detectPlatform();
  return `
  <div class="install-card">
    <div class="install-head">
      <picture><source srcset="icons/icon-dark-192.png" media="(prefers-color-scheme: dark)"><img src="icons/icon-192.png" alt="" class="app-ico"></picture>
      <div>
        <div class="t">Установите «Выжимку»</div>
        <div class="sub">Будет открываться ${p.os === 'mac' ? 'из Dock' : 'с экрана «Домой»'} как обычное приложение — на весь экран и без адресной строки.</div>
      </div>
    </div>
    ${deferredInstall
      ? `<button class="btn" data-act="install">${icon('plusSquare')}Установить</button>`
      : stepsHtml(steps)}
    <div class="install-foot"><button class="nav-btn" data-act="install-later">Не сейчас</button></div>
  </div>`;
}

async function installNow() {
  if (!deferredInstall) { openInstallHelp(); return; }
  deferredInstall.prompt();
  const { outcome } = await deferredInstall.userChoice;
  deferredInstall = null;
  if (outcome !== 'accepted') renderList();
}

function openInstallHelp() {
  const steps = installSteps();
  const p = detectPlatform();
  const { sheet } = openSheet(`
    <div class="sheet-head"><span></span><h2>Установка</h2><button class="nav-btn bold" data-close>Готово</button></div>
    ${isInstalled()
      ? `<div class="notice">«Выжимка» уже установлена и открыта как приложение.</div>`
      : `${deferredInstall ? `<button class="btn" data-install-now style="margin-bottom:16px">${icon('plusSquare')}Установить</button>` : ''}
         ${steps.length
           ? `<p class="footnote" style="margin:0 4px 10px">Как добавить на ${esc(p.device)}:</p>${stepsHtml(steps)}`
           : `<div class="notice">Этот браузер не умеет устанавливать веб-приложения. Откройте страницу в Safari, Chrome или Edge — или просто добавьте её в закладки.</div>`}`}
  `);
  sheet.querySelector('[data-install-now]')?.addEventListener('click', installNow);
}

// ---------- Заметка ----------
async function renderNote(id) {
  const note = await db.get(id);
  if (!note) { location.hash = '#/'; return; }
  const total = note.checklist?.length || 0;
  const done = note.checklist?.filter(c => c.done).length || 0;
  const coverUsedInText = note.sections.some(s => s.frame === note.cover);

  $app.innerHTML = `
  <div class="page">
    <div class="navbar">
      <button class="nav-btn" data-act="back">${icon('back')}Заметки</button>
      <span class="title-small">${esc(note.title)}</span>
      <div class="nav-right">
        <button class="nav-btn" data-act="share" aria-label="Поделиться">${icon('share')}</button>
        <button class="nav-btn" data-act="more" aria-label="Ещё">${icon('more')}</button>
      </div>
    </div>
    ${note.cover && !coverUsedInText ? `<img class="note-cover" src="${frameUrl(note, note.cover)}" alt="">` : ''}
    <h1 class="note-title">${esc(note.title)}</h1>
    <div class="note-meta">
      <span class="pill">${icon('folder').replace('class="i ', 'style="width:13px;height:13px" class="i ')}${esc(note.topic)}</span>
      <span>${new Date(note.created).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })}</span>
      ${note.remindAt ? `<span class="pill">${icon('bell').replace('class="i ', 'style="width:13px;height:13px" class="i ')}${new Date(note.remindAt).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>` : ''}
    </div>
    ${note.summary ? `<div class="summary"><div class="label">Суть</div>${esc(note.summary)}</div>` : ''}
    <div class="prose">
      ${note.sections.map(s => `
        ${s.heading ? `<h3>${esc(s.heading)}</h3>` : ''}
        ${renderText(s.text)}
        ${s.frame ? `<figure class="frame"><img src="${frameUrl(note, s.frame)}" alt="" loading="lazy"><figcaption>Кадр ${fmtTs(note.frames.find(f => f.id === s.frame)?.t)}</figcaption></figure>` : ''}
      `).join('')}
    </div>
    ${total ? `
      <div class="section-header">Чек-лист<span class="check-progress">${done} из ${total}</span></div>
      <div class="group">
        ${note.checklist.map((c, i) => `
          <button class="check-row ${c.done ? 'done' : ''}" data-check="${i}">
            <span class="check">${icon('check')}</span><span class="txt">${esc(c.text)}</span>
          </button>`).join('')}
      </div>` : ''}
    <div class="group" style="margin-top:24px">
      <button class="cell" data-act="remind"><span class="ic" style="background:#ff3b30">${icon('bell')}</span><span class="lbl">Напомнить</span><span class="val">${note.remindAt ? 'В календаре' : ''}</span></button>
      <button class="cell" data-act="copy"><span class="ic" style="background:#8e8e93">${icon('copy')}</span><span class="lbl">Скопировать текст</span></button>
    </div>
    ${note.transcriptText || note.caption ? `
      <details class="transcript"><summary>Исходный текст рилса</summary>
        <pre>${esc([note.caption && `Подпись: ${note.caption}`, note.transcriptText && `Речь: ${note.transcriptText}`, note.ocrText && `Текст на кадрах: ${note.ocrText}`].filter(Boolean).join('\n\n'))}</pre>
      </details>` : ''}
  </div>`;
  onScrollNavbar();

  if (noteHandler) $app.removeEventListener('click', noteHandler);
  const handler = noteHandler = async e => {
    const el = e.target.closest('[data-check],[data-act]');
    if (!el || !location.hash.startsWith('#/note/')) return;
    if (el.dataset.check != null) {
      const i = +el.dataset.check;
      note.checklist[i].done = !note.checklist[i].done;
      el.classList.toggle('done', note.checklist[i].done);
      await db.put(note);
      const d = note.checklist.filter(c => c.done).length;
      $app.querySelector('.check-progress').textContent = `${d} из ${note.checklist.length}`;
      await reload();
      return;
    }
    const act = el.dataset.act;
    if (act === 'back') history.length > 1 ? history.back() : (location.hash = '#/');
    if (act === 'share') shareNote(note);
    if (act === 'copy') {
      try { await navigator.clipboard.writeText(noteToText(note)); toast('Текст скопирован'); }
      catch { toast('Не удалось скопировать'); }
    }
    if (act === 'remind') openRemind(note);
    if (act === 'more') openActions(note);
  };
  $app.addEventListener('click', handler);
}
let noteHandler = null;

const fmtTs = t => { const s = Math.round(t || 0); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

function noteToText(note) {
  const parts = [note.title, '', note.summary, ''];
  for (const s of note.sections) {
    if (s.heading) parts.push(s.heading);
    parts.push(s.text, '');
  }
  if (note.checklist?.length) {
    parts.push('Чек-лист:');
    for (const c of note.checklist) parts.push(`${c.done ? '☑' : '☐'} ${c.text}`);
  }
  return parts.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

async function shareNote(note) {
  const text = noteToText(note);
  const files = [];
  if (note.cover) {
    const f = note.frames.find(x => x.id === note.cover);
    if (f?.blob) files.push(new File([f.blob], 'кадр.jpg', { type: 'image/jpeg' }));
  }
  try {
    if (navigator.canShare?.({ files, text })) await navigator.share({ title: note.title, text, files });
    else if (navigator.share) await navigator.share({ title: note.title, text });
    else { await navigator.clipboard.writeText(text); toast('Текст скопирован'); }
  } catch { /* пользователь закрыл меню «Поделиться» */ }
}

// ---------- Листы (sheets) ----------
function openSheet(html, { onClose } = {}) {
  const backdrop = document.createElement('div');
  backdrop.className = 'backdrop';
  const sheet = document.createElement('div');
  sheet.className = 'sheet';
  sheet.setAttribute('role', 'dialog');
  sheet.innerHTML = `<div class="grabber"></div>${html}`;
  $sheets.append(backdrop, sheet);
  requestAnimationFrame(() => { backdrop.classList.add('show'); sheet.classList.add('show'); });
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    backdrop.classList.remove('show');
    sheet.classList.remove('show');
    setTimeout(() => { backdrop.remove(); sheet.remove(); }, 350);
    onClose?.();
  };
  backdrop.addEventListener('click', close);
  sheet.addEventListener('click', e => { if (e.target.closest('[data-close]')) close(); });
  return { sheet, close };
}

function openActions(note) {
  const { sheet, close } = openSheet(`
    <div class="action-list">
      <div class="group">
        <button data-a="folder">Переместить в папку…</button>
        <button data-a="rename">Переименовать</button>
        <button class="destructive" data-a="delete">Удалить заметку</button>
      </div>
      <div class="group"><button class="cancel" data-close>Отменить</button></div>
    </div>`);
  sheet.addEventListener('click', async e => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (!a) return;
    close();
    if (a === 'delete') {
      if (!confirm('Удалить заметку? Это действие нельзя отменить.')) return;
      await db.remove(note.id);
      await reload();
      location.hash = '#/';
    }
    if (a === 'rename') {
      const t = prompt('Название заметки', note.title);
      if (t && t.trim()) { note.title = t.trim(); await db.put(note); await reload(); renderNote(note.id); }
    }
    if (a === 'folder') {
      const t = prompt(`Папка (сейчас: ${note.topic})`, note.topic);
      if (t && t.trim()) { note.topic = t.trim(); await db.put(note); await reload(); renderNote(note.id); }
    }
  });
}

// Напоминание: событие календаря (.ics) — работает на iPhone, Mac, Android и Windows без сервера.
function openRemind(note) {
  const d = new Date();
  d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7 || 7));
  d.setHours(10, 0, 0, 0);
  const local = new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
  const { sheet, close } = openSheet(`
    <div class="sheet-head">
      <button class="nav-btn" data-close>Отменить</button>
      <h2>Напомнить</h2>
      <button class="nav-btn bold" data-save>Готово</button>
    </div>
    <label class="field"><input type="datetime-local" value="${local}" data-when></label>
    <p class="footnote">Событие с напоминанием добавится в ваш Календарь — уведомление придёт даже без интернета.</p>`);
  sheet.querySelector('[data-save]').addEventListener('click', async () => {
    const when = new Date(sheet.querySelector('[data-when]').value);
    if (isNaN(when)) return;
    downloadIcs(note, when);
    note.remindAt = when.getTime();
    await db.put(note);
    await reload();
    close();
    renderNote(note.id);
  });
}

function downloadIcs(note, when) {
  const stamp = dt => dt.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const escIcs = s => String(s).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[,;]/g, m => '\\' + m);
  const desc = [note.summary, ...(note.checklist || []).map(c => `☐ ${c.text}`)].join('\n');
  const ics = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Vyzhimka//RU', 'BEGIN:VEVENT',
    `UID:${note.id}-${when.getTime()}@vyzhimka`, `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(when)}`, `DTEND:${stamp(new Date(when.getTime() + 30 * 6e4))}`,
    `SUMMARY:${escIcs(note.title)}`, `DESCRIPTION:${escIcs(desc)}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escIcs(note.title)}`, 'TRIGGER:PT0M', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
  a.download = 'напоминание.ics';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

// ---------- Настройки ----------
function openSettings() {
  const s = settings.get();
  const seg = (name, value, options) => `<div class="segmented" data-seg="${name}">
    ${options.map(([v, l]) => `<button type="button" data-v="${v}" class="${v === value ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  const { sheet, close } = openSheet(`
    <div class="sheet-head">
      <span></span><h2>Настройки</h2>
      <button class="nav-btn bold" data-save>Готово</button>
    </div>
    <span class="field-label">Ключ DeepSeek API</span>
    <label class="field"><input type="password" autocomplete="off" spellcheck="false" placeholder="sk-…" value="${esc(s.apiKey)}" data-key></label>
    <p class="footnote">Ключ хранится только на этом устройстве и отправляется напрямую в DeepSeek. Получить ключ: <a href="https://platform.deepseek.com/api_keys" target="_blank" rel="noopener">platform.deepseek.com</a></p>

    <span class="field-label">Распознавание речи</span>
    ${seg('whisperSize', s.whisperSize, [['tiny', 'Быстро<small>≈50 МБ</small>'], ['base', 'Обычно<small>≈100 МБ</small>'], ['small', 'Точно<small>≈300 МБ</small>']])}
    <p class="footnote">Модель загружается один раз при первом рилсе с речью и работает прямо на устройстве.</p>

    <span class="field-label">Язык речи в рилсах</span>
    ${seg('speechLang', s.speechLang, [['auto', 'Авто'], ['russian', 'Русский'], ['english', 'English']])}

    <span class="field-label">Язык заметок</span>
    ${seg('noteLang', s.noteLang, [['ru', 'Русский'], ['en', 'English'], ['uk', 'Українська']])}

    <span class="field-label">Резервная копия</span>
    <div class="group">
      <button class="cell" data-backup-save><span class="ic" style="background:#34c759">${icon('share')}</span><span class="lbl">Сохранить копию заметок</span></button>
      <button class="cell" data-backup-load><span class="ic" style="background:#5856d6">${icon('download')}</span><span class="lbl">Восстановить из копии</span></button>
    </div>
    <input type="file" accept=".json,application/json" hidden data-backup-file>
    <p class="footnote">${backupStatusHtml()}</p>

    <div class="group" style="margin-top:28px">
      <button class="cell" data-install-help><span class="ic" style="background:#007aff">${icon('plusSquare')}</span><span class="lbl">Как установить на это устройство</span></button>
    </div>
  `);
  sheet.querySelector('[data-install-help]').addEventListener('click', () => { close(); setTimeout(openInstallHelp, 300); });
  sheet.querySelector('[data-backup-save]').addEventListener('click', async () => {
    if (await exportBackup()) { close(); renderListIfVisible(); }
  });
  const backupFile = sheet.querySelector('[data-backup-file]');
  sheet.querySelector('[data-backup-load]').addEventListener('click', () => backupFile.click());
  backupFile.addEventListener('change', async () => {
    const f = backupFile.files[0];
    if (!f) return;
    close();
    await importBackup(f);
  });
  const values = { ...s };
  sheet.querySelectorAll('[data-seg]').forEach(g => g.addEventListener('click', e => {
    const b = e.target.closest('[data-v]');
    if (!b) return;
    g.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    values[g.dataset.seg] = b.dataset.v;
  }));
  sheet.querySelector('[data-save]').addEventListener('click', () => {
    values.apiKey = sheet.querySelector('[data-key]').value.trim();
    settings.set(values);
    close();
    toast('Сохранено');
  });
}

// ---------- Резервная копия ----------
// Все заметки с кадрами — в один JSON-файл. Ключ DeepSeek в копию не попадает.
// На iPhone удаление иконки стирает данные приложения, поэтому копия — единственная страховка.

const BACKUP_KEY = 'vyzhimka.lastBackup';
const BACKUP_REMIND_DAYS = 14;

function backupOverdue() {
  if (state.notes.length < 1) return false;
  const last = +localStorage.getItem(BACKUP_KEY) || 0;
  const oldest = Math.min(...state.notes.map(n => n.created));
  const since = last || oldest;
  return Date.now() - since > BACKUP_REMIND_DAYS * 864e5;
}

function backupStatusHtml() {
  const last = +localStorage.getItem(BACKUP_KEY) || 0;
  const tail = ' Копия нужна, чтобы не потерять заметки при удалении приложения и чтобы перенести их на другое устройство. Ключ DeepSeek в копию не попадает.';
  const warn = text => `<span style="color:var(--red)">${text}</span>`;
  if (!last) return (state.notes.length ? warn('Копию ещё не сохраняли.') : 'Заметок пока нет.') + tail;
  const when = new Date(last).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
  return `Последняя копия: ${when}.` + (backupOverdue() ? ' ' + warn('Пора сохранить новую.') : '') + tail;
}

const blobToDataUrl = blob => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(r.result);
  r.onerror = () => reject(r.error);
  r.readAsDataURL(blob);
});

async function exportBackup() {
  const notes = await db.all();
  if (!notes.length) { toast('Пока нечего сохранять'); return false; }
  const out = [];
  for (const n of notes) {
    const frames = [];
    for (const f of n.frames || []) frames.push({ id: f.id, t: f.t, ocr: f.ocr || '', image: f.blob ? await blobToDataUrl(f.blob) : null });
    out.push({ ...n, frames });
  }
  const date = new Date().toISOString().slice(0, 10);
  const name = `vyzhimka-${date}.json`;
  const json = JSON.stringify({ app: 'vyzhimka', version: 1, exported: Date.now(), notes: out });
  const file = new File([json], name, { type: 'application/json' });

  // На телефоне — меню «Поделиться» (там есть «Сохранить в Файлы»), на компьютере — обычная загрузка.
  let saved = false;
  if (IS_MOBILE && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Копия заметок «Выжимки»' }); saved = true; }
    catch (err) { if (err?.name === 'AbortError') return false; }
  }
  if (!saved) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
  localStorage.setItem(BACKUP_KEY, String(Date.now()));
  toast(`Копия сохранена: ${notes.length} ${plural(notes.length, 'заметка', 'заметки', 'заметок')}`);
  return true;
}

async function importBackup(file) {
  let data;
  try { data = JSON.parse(await file.text()); }
  catch { toast('Это не файл копии «Выжимки»'); return; }
  if (data?.app !== 'vyzhimka' || !Array.isArray(data.notes)) { toast('Это не файл копии «Выжимки»'); return; }

  const existing = new Set((await db.all()).map(n => n.id));
  let added = 0, skipped = 0;
  for (const raw of data.notes) {
    const n = cleanImportedNote(raw);
    if (!n || existing.has(n.id)) { skipped++; continue; }
    const frames = [];
    for (const f of Array.isArray(raw.frames) ? raw.frames : []) {
      // Только встроенные картинки: копия не должна ничего скачивать из интернета.
      const image = typeof f?.image === 'string' && f.image.startsWith('data:image/') ? f.image : null;
      const blob = image ? await fetch(image).then(r => r.blob()).catch(() => null) : null;
      frames.push({ id: String(f?.id ?? ''), t: +f?.t || 0, ocr: String(f?.ocr || ''), blob });
    }
    await db.put({ ...n, frames });
    added++;
  }
  await reload();
  requestPersistentStorage();
  renderListIfVisible();
  toast(added
    ? `Восстановлено: ${added} ${plural(added, 'заметка', 'заметки', 'заметок')}${skipped ? `, ${skipped} уже были` : ''}`
    : 'Все заметки из копии уже есть');
}

// Заметка из файла копии — только известные поля нужных типов (файл мог быть изменён вручную).
function cleanImportedNote(n) {
  if (!n || typeof n !== 'object' || !n.id) return null;
  const str = v => (v == null ? '' : String(v));
  return {
    id: str(n.id),
    created: +n.created || Date.now(),
    title: str(n.title) || 'Без названия',
    topic: str(n.topic) || 'Разное',
    summary: str(n.summary),
    sections: (Array.isArray(n.sections) ? n.sections : [])
      .filter(s => s && typeof s === 'object')
      .map(s => ({ heading: str(s.heading), text: str(s.text), frame: s.frame ? str(s.frame) : null })),
    checklist: (Array.isArray(n.checklist) ? n.checklist : [])
      .filter(c => c && typeof c === 'object' && c.text)
      .map(c => ({ text: str(c.text), done: !!c.done })),
    cover: n.cover ? str(n.cover) : null,
    remindAt: +n.remindAt || undefined,
    caption: str(n.caption),
    transcriptText: str(n.transcriptText),
    ocrText: str(n.ocrText),
    sourceName: str(n.sourceName),
  };
}

// Просим браузер не удалять данные при нехватке места (не спасает от удаления иконки).
async function requestPersistentStorage() {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch { /* браузер не поддерживает */ }
}

function renderListIfVisible() {
  if (!location.hash.startsWith('#/note/')) renderList();
}

// ---------- Добавление рилса ----------
function openAddSheet(prefill = {}) {
  let file = prefill.file || null;
  const { sheet, close } = openSheet(`
    <div class="sheet-head">
      <button class="nav-btn" data-close>Отменить</button>
      <h2>Новый рилс</h2>
      <button class="nav-btn bold" data-go disabled>Создать</button>
    </div>
    <label class="dropzone" data-drop>
      <input type="file" accept="video/*" hidden data-file>
      <div data-empty>
        ${icon('film')}
        <div><b>Выберите видео</b></div>
        <div style="font-size:15px">Сохранённый рилс или запись экрана</div>
      </div>
    </label>
    <span class="field-label">Подпись к рилсу — по желанию</span>
    <label class="field"><textarea placeholder="Скопируйте описание из Instagram — в нём часто есть рецепт или список" data-caption>${esc(prefill.text || '')}</textarea></label>
    <div style="margin-top:22px"><button class="btn" data-go disabled>Создать заметку</button></div>
    <p class="footnote" data-hint></p>`);

  const drop = sheet.querySelector('[data-drop]');
  const input = sheet.querySelector('[data-file]');
  const goBtns = sheet.querySelectorAll('[data-go]');
  const hint = sheet.querySelector('[data-hint]');

  const setFile = f => {
    if (!f) return;
    if (!f.type.startsWith('video/') && !/\.(mp4|mov|m4v|webm)$/i.test(f.name)) { hint.textContent = 'Это не видео. Выберите файл MP4 или MOV.'; return; }
    file = f;
    drop.innerHTML = `<video src="${URL.createObjectURL(f)}" muted playsinline controls></video><div style="font-size:13px">${esc(f.name)} · ${(f.size / 1048576).toFixed(1)} МБ</div>`;
    goBtns.forEach(b => (b.disabled = false));
    hint.textContent = settings.get().apiKey ? '' : 'Сначала добавьте ключ DeepSeek в настройках (шестерёнка вверху).';
  };
  input.addEventListener('change', () => setFile(input.files[0]));
  drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('drag'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('drag'));
  drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('drag'); setFile(e.dataTransfer.files[0]); });
  drop.addEventListener('click', e => { if (file && e.target.tagName === 'VIDEO') e.preventDefault(); });
  if (file) setFile(file);

  goBtns.forEach(b => b.addEventListener('click', () => {
    if (!file) return;
    if (!settings.get().apiKey) { close(); openSettings(); return; }
    const caption = sheet.querySelector('[data-caption]').value;
    close();
    enqueue(newJob(file, caption));
  }));
}

// ---------- Обработка рилсов: очередь с сохранением прогресса ----------
// Каждый готовый шаг (кадры, текст, речь) сохраняется в IndexedDB. Если телефон выгрузит
// свёрнутую вкладку, обработка продолжится с того же шага при следующем открытии приложения.
// Рилсы обрабатываются по одному, чтобы не перегревать телефон.

let queue = Promise.resolve();
let progressSheet = null;     // открытый лист хода обработки: { jobId, sheet, close }
let wakeLock = null;

const STEPS = [
  ['frames', 'Ключевые кадры'],
  ['ocr', 'Текст на кадрах'],
  ['speech', 'Речь'],
  ['note', 'Заметка'],
];

// Не даём экрану погаснуть, пока идёт обработка (иначе телефон остановит вкладку).
async function keepAwake(on) {
  try {
    if (on && !wakeLock && 'wakeLock' in navigator && document.visibilityState === 'visible') {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } else if (!on && wakeLock) {
      await wakeLock.release();
      wakeLock = null;
    }
  } catch { wakeLock = null; }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && state.processing.size) keepAwake(true);
});

function newJob(file, caption) {
  return {
    id: `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    created: Date.now(),
    file,
    fileName: file.name || 'reel.mp4',
    fileType: file.type || 'video/mp4',
    caption: caption || '',
    frames: null,        // [{ id, t, blob, ocr }] после шага «кадры»
    ocrDone: false,
    transcript: null,    // [{ t, text }] после шага «речь»
    steps: {},           // статусы шагов для экрана прогресса: { frames: { status, info } }
    error: null,
  };
}

function enqueue(job, { showSheet = true } = {}) {
  state.processing.set(job.id, { name: job.fileName.replace(/\.[^.]+$/, '') || 'Рилс', stage: 'В очереди…', job });
  refreshListSoft();
  if (showSheet) openProgress(job.id);
  queue = queue.then(() => processJob(job)).catch(() => {});
}

// Лист с шагами обработки; его можно закрыть — обработка идёт дальше, строка видна в списке.
function openProgress(jobId) {
  const entry = state.processing.get(jobId);
  if (!entry) return;
  progressSheet?.close();
  const { sheet, close } = openSheet(`
    <div class="sheet-head"><span></span><h2>Делаю заметку</h2><button class="nav-btn bold" data-close>Скрыть</button></div>
    <div class="steps">${STEPS.map(([k, l]) => `
      <div class="step" data-step="${k}">
        <span class="st">${icon('circle')}</span>
        <div class="lbl">${l}<div class="info" data-info></div><div class="bar hidden"><i></i></div></div>
      </div>`).join('')}</div>
    <p class="footnote">Не закрывайте приложение примерно минуту. Если свернёте — обработка продолжится с того же места, когда вернётесь.</p>
    <div data-error></div>`, { onClose: () => { if (progressSheet?.jobId === jobId) progressSheet = null; refreshListSoft(); } });
  progressSheet = { jobId, sheet, close };
  for (const [k, st] of Object.entries(entry.job.steps)) paintStep(sheet, k, st);
  if (entry.job.error) paintError(entry.job);
}

function paintStep(sheet, k, { status, info, progress }) {
  const el = sheet.querySelector(`[data-step="${k}"]`);
  if (!el) return;
  el.classList.remove('active', 'done', 'error');
  if (status) el.classList.add(status);
  el.querySelector('.st').innerHTML = icon(status === 'done' ? 'check' : status === 'error' ? 'x' : status === 'active' ? 'spinner' : 'circle');
  if (status === 'active') el.querySelector('.st svg').style.animation = 'spin .9s linear infinite';
  if (info != null) el.querySelector('[data-info]').textContent = info;
  const bar = el.querySelector('.bar');
  bar.classList.toggle('hidden', progress == null);
  if (progress != null) bar.querySelector('i').style.width = `${Math.round(progress * 100)}%`;
}

function paintError(job) {
  if (progressSheet?.jobId !== job.id) return;
  const box = progressSheet.sheet.querySelector('[data-error]');
  box.innerHTML = `<p class="error-text">${esc(job.error)}</p>
    <div style="display:flex;gap:8px;margin-top:8px">
      <button class="btn secondary" data-retry>Попробовать ещё раз</button>
      <button class="btn danger" data-drop-job>Удалить</button>
    </div>`;
  box.querySelector('[data-retry]').addEventListener('click', () => retryJob(job.id));
  box.querySelector('[data-drop-job]').addEventListener('click', () => dropJob(job.id));
}

async function retryJob(id) {
  const entry = state.processing.get(id);
  if (!entry) return;
  const job = entry.job;
  job.error = null;
  for (const k of Object.keys(job.steps)) if (job.steps[k].status === 'error') delete job.steps[k];
  await jobsDb.put(job);
  progressSheet?.close();
  state.processing.delete(id);
  enqueue(job);
}

async function dropJob(id) {
  progressSheet?.close();
  state.processing.delete(id);
  await jobsDb.remove(id);
  refreshListSoft();
}

async function processJob(job) {
  const entry = state.processing.get(job.id);
  if (!entry) return;
  const setStep = (k, status, info, progress) => {
    if (status === 'active' && job.steps[k]?.status === 'done') return; // готовый шаг не «откатываем»
    job.steps[k] = { status, info: info ?? job.steps[k]?.info ?? '', progress };
    if (progressSheet?.jobId === job.id) paintStep(progressSheet.sheet, k, job.steps[k]);
  };
  const stage = text => { entry.stage = text; refreshListSoft(); };
  const save = () => jobsDb.put({ ...job, steps: Object.fromEntries(Object.entries(job.steps).map(([k, v]) => [k, { ...v, progress: undefined }])) });

  const s = settings.get();
  const file = job.file instanceof File ? job.file : new File([job.file], job.fileName, { type: job.fileType });
  let video;
  await keepAwake(true);
  try {
    await save();

    // 1. Кадры
    if (!job.frames) {
      setStep('frames', 'active', '', 0);
      stage('Ищу ключевые кадры…');
      video = await loadVideo(file);
      job.frames = await extractKeyFrames(video, p => setStep('frames', 'active', null, p));
      URL.revokeObjectURL(video.src);
      video = null;
      setStep('frames', 'done', `${job.frames.length} ${plural(job.frames.length, 'кадр', 'кадра', 'кадров')}`);
      await save();
    }
    const frames = job.frames;

    // 2. Текст на кадрах
    if (!job.ocrDone) {
      setStep('ocr', 'active', 'Загружаю распознавание текста…', 0);
      stage('Читаю текст на кадрах…');
      try {
        await readFramesText(frames, p => setStep('ocr', 'active', p < 0.2 ? 'Загружаю распознавание текста…' : 'Читаю…', p));
        const withText = frames.filter(f => f.ocr).length;
        setStep('ocr', 'done', withText ? `Текст найден на ${withText} ${plural(withText, 'кадре', 'кадрах', 'кадрах')}` : 'Текста на кадрах нет');
      } catch (err) {
        setStep('ocr', 'error', 'Пропущено: ' + err.message);
      }
      job.ocrDone = true;
      await save();
    }

    // 3. Речь
    if (!job.transcript) {
      setStep('speech', 'active', 'Извлекаю звук…');
      stage('Слушаю речь…');
      let transcript = [];
      try {
        const audio = await extractAudio(file);
        if (!audio) setStep('speech', 'done', 'Речи нет — только музыка или тишина');
        else {
          const language = s.speechLang === 'auto'
            ? guessSpeechLanguage([job.caption, ...frames.map(f => f.ocr)].join(' '))
            : s.speechLang;
          transcript = await transcribe(audio, { size: s.whisperSize, language }, ev => {
            if (ev.type === 'download') setStep('speech', 'active', `Загружаю модель речи (один раз) · ${Math.round(ev.loaded / 1048576)} из ${Math.round(ev.total / 1048576)} МБ`, ev.loaded / ev.total);
            if (ev.type === 'transcribing') setStep('speech', 'active', 'Распознаю речь…');
          });
          setStep('speech', 'done', transcript.length ? `${transcript.reduce((n, c) => n + c.text.split(/\s+/).length, 0)} слов` : 'Речь не распознана');
        }
      } catch (err) {
        setStep('speech', 'error', 'Пропущено: ' + err.message);
      }
      job.transcript = transcript;
      await save();
    }

    // 4. Заметка
    setStep('note', 'active', 'DeepSeek пишет заметку…');
    stage('Пишу заметку…');
    const topics = [...new Set(state.notes.map(n => n.topic))];
    const result = await makeNote({ caption: job.caption, transcript: job.transcript, frames, topics, noteLang: s.noteLang }, s.apiKey);

    const usedIds = new Set([result.cover, ...result.sections.map(x => x.frame)].filter(Boolean));
    const note = {
      id: job.id,
      created: Date.now(),
      ...result,
      checklist: result.checklist.map(text => ({ text, done: false })),
      frames: frames.filter(f => usedIds.has(f.id)).map(f => ({ id: f.id, t: f.t, blob: f.blob, ocr: f.ocr })),
      caption: job.caption.trim(),
      transcriptText: job.transcript.map(c => c.text).join(' '),
      ocrText: frames.map(f => f.ocr).filter(Boolean).join('\n'),
      sourceName: job.fileName,
    };
    await db.put(note);
    await jobsDb.remove(job.id);
    requestPersistentStorage();
    setStep('note', 'done', 'Готово');
    state.processing.delete(job.id);
    await reload();
    if (progressSheet?.jobId === job.id) {
      progressSheet.close();
      location.hash = `#/note/${encodeURIComponent(note.id)}`;
    } else {
      toast(`Заметка готова: ${note.title}`);
      refreshListSoft();
    }
  } catch (err) {
    const active = Object.entries(job.steps).find(([, v]) => v.status === 'active')?.[0] || 'note';
    setStep(active, 'error', err.message);
    job.error = err.message;
    entry.stage = `Ошибка: ${err.message}`;
    await save().catch(() => {});
    paintError(job);
    refreshListSoft();
  } finally {
    if (video) URL.revokeObjectURL(video.src);
    if (![...state.processing.values()].some(e => !e.job.error && e.job.id !== job.id)) keepAwake(false);
  }
}

// При запуске приложения: продолжаем незаконченные обработки, ошибки показываем в списке.
async function resumeJobs() {
  const pending = await jobsDb.all().catch(() => []);
  if (!pending.length) return;
  let resumed = 0;
  for (const job of pending) {
    if (job.error) {
      state.processing.set(job.id, { name: job.fileName.replace(/\.[^.]+$/, '') || 'Рилс', stage: `Ошибка: ${job.error}`, job });
      continue;
    }
    enqueue(job, { showSheet: false });
    resumed++;
  }
  refreshListSoft();
  if (resumed) toast(resumed === 1 ? 'Продолжаю обработку рилса' : `Продолжаю обработку: ${resumed}`);
}

function refreshListSoft() {
  if (location.hash.startsWith('#/note/')) return;
  const box = $app.querySelector('[data-list]');
  if (box) box.innerHTML = processingRows() + filteredNotes().map(noteRow).join('');
  else renderList();
}

// ---------- Видео, присланное через «Поделиться» (Android, ПК) ----------
async function takeSharedFile() {
  if (!new URLSearchParams(location.search).has('shared')) return;
  history.replaceState(null, '', location.pathname + location.hash);
  try {
    const cache = await caches.open('vyzhimka-shared');
    const res = await cache.match('shared-file');
    const textRes = await cache.match('shared-text');
    const text = textRes ? (await textRes.text()).trim() : '';
    if (res) {
      const blob = await res.blob();
      const name = decodeURIComponent(res.headers.get('x-name') || 'reel.mp4');
      openAddSheet({ file: new File([blob], name, { type: blob.type || 'video/mp4' }), text });
    } else if (text) {
      openAddSheet({ text });
    }
    await cache.delete('shared-file');
    await cache.delete('shared-text');
  } catch (err) { console.error('Не удалось открыть присланное видео', err); }
}

// ---------- Старт ----------
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

await reload();
route();
resumeJobs();
takeSharedFile();
