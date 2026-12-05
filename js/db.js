// Хранилище заметок в IndexedDB браузера: всё лежит только на устройстве пользователя.

const DB_NAME = 'vyzhimka';
const DB_VERSION = 2;
let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('notes')) {
        const store = db.createObjectStore('notes', { keyPath: 'id' });
        store.createIndex('created', 'created');
      }
      // Незавершённые обработки: видео и уже готовые шаги, чтобы продолжить после выгрузки вкладки.
      if (!db.objectStoreNames.contains('jobs')) db.createObjectStore('jobs', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx(mode, fn, storeName = 'notes') {
  return openDb().then(db => new Promise((resolve, reject) => {
    const t = db.transaction(storeName, mode);
    const result = fn(t.objectStore(storeName));
    t.oncomplete = () => resolve(result && 'result' in result ? result.result : result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  }));
}

export const db = {
  all: () => tx('readonly', s => s.getAll()).then(list => list.sort((a, b) => b.created - a.created)),
  get: id => tx('readonly', s => s.get(id)),
  put: note => tx('readwrite', s => s.put(note)),
  remove: id => tx('readwrite', s => s.delete(id)),
};

export const jobsDb = {
  all: () => tx('readonly', s => s.getAll(), 'jobs').then(list => list.sort((a, b) => a.created - b.created)),
  put: job => tx('readwrite', s => s.put(job), 'jobs'),
  remove: id => tx('readwrite', s => s.delete(id), 'jobs'),
};

// Настройки (ключ API, размер модели) — в localStorage этого устройства.
const SETTINGS_KEY = 'vyzhimka.settings';
const DEFAULTS = { apiKey: '', whisperSize: 'base', speechLang: 'auto', noteLang: 'ru' };

export const settings = {
  get() {
    try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') }; }
    catch { return { ...DEFAULTS }; }
  },
  set(patch) {
    const next = { ...settings.get(), ...patch };
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
    return next;
  },
};
