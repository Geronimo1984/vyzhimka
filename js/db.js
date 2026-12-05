// Хранилище заметок в IndexedDB браузера: всё лежит только на устройстве пользователя.

const DB_NAME = 'vyzhimka';
const DB_VERSION = 1;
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
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx(mode, fn) {
  return openDb().then(db => new Promise((resolve, reject) => {
    const t = db.transaction('notes', mode);
    const result = fn(t.objectStore('notes'));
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
