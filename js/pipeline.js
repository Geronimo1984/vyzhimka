// Обработка видео в браузере: ключевые кадры, текст на кадрах (OCR), речь (Whisper).

// На телефоне просматриваем меньше кадров и читаем текст с уменьшенных картинок:
// перемотка видео и распознавание — основная нагрузка на процессор (нагрев, подтормаживания).
export const IS_MOBILE = /iPhone|iPad|iPod|Android/.test(navigator.userAgent)
  || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const SAMPLE_LIMIT = IS_MOBILE ? 60 : 160;  // сколько кадров максимум просматриваем для поиска смены сцен
const SCENE_DIFF = 22;                      // порог отличия кадров (0–255), выше — новая сцена
const MAX_FRAMES = IS_MOBILE ? 10 : 14;     // сколько ключевых кадров передаём дальше
const OCR_WIDTH = IS_MOBILE ? 480 : 640;    // ширина кадра для распознавания текста
const MIN_SCENE_SEC = 0.7;     // слишком короткие сцены (переходы) пропускаем
const FRAME_WIDTH = 720;       // ширина сохраняемого кадра

const wait = ms => new Promise(r => setTimeout(r, ms));

// Обещание с ограничением по времени: если браузер «молчит», не висим вечно
// (рилсы обрабатываются по очереди, и одно зависшее видео остановило бы все следующие).
function withTimeout(promise, ms, message) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(message)), ms); }),
  ]).finally(() => clearTimeout(timer));
}

// Открывает видео в скрытом <video> и ждёт метаданных.
export async function loadVideo(file) {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = URL.createObjectURL(file);
  try {
    await withTimeout(new Promise((resolve, reject) => {
      video.onloadeddata = resolve;
      video.onerror = () => reject(new Error('Браузер не смог открыть это видео'));
    }), 30000, 'Видео не открывается. Попробуйте другой файл (MP4 или MOV)');
    if (!isFinite(video.duration)) {
      // У записей экрана и webm длительность иногда неизвестна до перемотки в конец.
      video.currentTime = 1e7;
      await withTimeout(new Promise(r => { video.ontimeupdate = () => { video.ontimeupdate = null; r(); }; }),
        15000, 'Не удалось узнать длину видео. Попробуйте другой файл');
    }
  } catch (err) {
    URL.revokeObjectURL(video.src);
    throw err;
  }
  return video;
}

// Перемотка; если браузер не сообщил о ней за 5 секунд, берём кадр как есть.
function seek(video, t) {
  return new Promise(resolve => {
    let timer;
    const done = () => { clearTimeout(timer); video.removeEventListener('seeked', done); resolve(); };
    video.addEventListener('seeked', done);
    timer = setTimeout(done, 5000);
    video.currentTime = Math.min(Math.max(t, 0), Math.max(video.duration - 0.05, 0));
  });
}

// Маленький цветной «отпечаток» кадра для сравнения соседних кадров
// (в оттенках серого разные цвета фона могут выглядеть одинаково).
function fingerprint(video, canvas) {
  const w = 48, h = Math.max(12, Math.round(48 * video.videoHeight / Math.max(video.videoWidth, 1)));
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(video, 0, 0, w, h);
  const px = ctx.getImageData(0, 0, w, h).data;
  const rgb = new Uint8Array(w * h * 3);
  for (let i = 0, j = 0; i < px.length; i += 4) { rgb[j++] = px[i]; rgb[j++] = px[i + 1]; rgb[j++] = px[i + 2]; }
  return rgb;
}

// Среднее отличие по пикселям; отдельно учитываем долю сильно изменившихся пикселей,
// чтобы ловить смену подписи поверх одинакового фона.
function diff(a, b) {
  let s = 0, changed = 0;
  for (let i = 0; i < a.length; i += 3) {
    const d = (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2])) / 3;
    s += d;
    if (d > 60) changed++;
  }
  const n = a.length / 3;
  return Math.max(s / n, (changed / n) * 255);
}

function captureFrame(video) {
  const scale = Math.min(1, FRAME_WIDTH / video.videoWidth);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(video.videoWidth * scale);
  canvas.height = Math.round(video.videoHeight * scale);
  canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
  return new Promise(resolve => canvas.toBlob(blob => resolve({ blob, canvas }), 'image/jpeg', 0.82));
}

// Делит видео на сцены и берёт по кадру из середины каждой сцены.
export async function extractKeyFrames(video, onProgress) {
  const duration = video.duration;
  const step = Math.max(IS_MOBILE ? 0.6 : 0.4, duration / SAMPLE_LIMIT);
  const probe = document.createElement('canvas');
  const scenes = [];
  let prev = null, sceneStart = 0;
  for (let t = 0.05; t < duration; t += step) {
    await seek(video, t);
    const fp = fingerprint(video, probe);
    if (prev && diff(prev, fp) > SCENE_DIFF) {
      scenes.push({ start: sceneStart, end: t });
      sceneStart = t;
    }
    prev = fp;
    onProgress?.(Math.min(0.6, (t / duration) * 0.6));
    if (IS_MOBILE) await wait(8); // даём телефону «передохнуть» между перемотками
  }
  scenes.push({ start: sceneStart, end: duration });

  let picked = scenes.filter(s => s.end - s.start >= MIN_SCENE_SEC);
  if (picked.length > MAX_FRAMES) {
    picked = [...picked].sort((a, b) => (b.end - b.start) - (a.end - a.start)).slice(0, MAX_FRAMES);
    picked.sort((a, b) => a.start - b.start);
  }
  // Длинные куски без смены сцены (человек говорит в камеру) — добавляем кадры через каждые ~8 секунд.
  const GAP = 8;
  const marks = picked.map(s => s.start + (s.end - s.start) / 2);
  const points = [0, ...marks, duration];
  for (let i = 0; i < points.length - 1 && picked.length < MAX_FRAMES; i++) {
    const gap = points[i + 1] - points[i];
    for (let k = 1; gap > GAP * 1.5 && k < Math.round(gap / GAP); k++) {
      const t = points[i] + (gap * k) / Math.round(gap / GAP);
      picked.push({ start: t, end: t });
    }
  }
  picked.sort((a, b) => a.start - b.start);
  picked = picked.slice(0, MAX_FRAMES);

  const frames = [];
  for (let i = 0; i < picked.length; i++) {
    const s = picked[i];
    const t = s.start === s.end ? s.start : s.start + (s.end - s.start) / 2;
    await seek(video, t);
    await wait(30);
    const { blob } = await captureFrame(video);
    frames.push({ id: `f${i + 1}`, t: Math.round(t * 10) / 10, blob, ocr: '' });
    onProgress?.(0.6 + 0.4 * ((i + 1) / picked.length));
  }
  return frames;
}

// Текст на кадрах через Tesseract.js (русский + английский).
let ocrWorkerPromise = null;
async function getOcrWorker(onLoad) {
  if (!window.Tesseract) throw new Error('Модуль распознавания текста не загрузился');
  if (!ocrWorkerPromise) {
    ocrWorkerPromise = window.Tesseract.createWorker(['rus', 'eng'], 1, {
      logger: m => { if (m.status && m.progress != null && m.status.includes('load')) onLoad?.(m.progress); },
    });
  }
  return ocrWorkerPromise;
}

function cleanOcr(text) {
  return text
    .split('\n')
    .map(l => l.replace(/[|_~^`]+/g, ' ').replace(/\s+/g, ' ').trim())
    .filter(l => l.length >= 3 && /[a-zа-яё]{2,}/i.test(l))
    .filter(l => (l.match(/[a-zа-яё0-9]/gi) || []).length / l.length > 0.6)
    .join('\n');
}

// Уменьшенная копия кадра для OCR: текст в рилсах крупный, а работы в разы меньше.
async function ocrImage(blob) {
  const bmp = await createImageBitmap(blob);
  const scale = Math.min(1, OCR_WIDTH / bmp.width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close?.();
  return canvas;
}

export async function readFramesText(frames, onProgress) {
  const worker = await getOcrWorker(p => onProgress?.(p * 0.2));
  for (let i = 0; i < frames.length; i++) {
    try {
      const { data } = await worker.recognize(await ocrImage(frames[i].blob));
      frames[i].ocr = data.confidence >= 45 ? cleanOcr(data.text) : '';
    } catch { frames[i].ocr = ''; }
    onProgress?.(0.2 + 0.8 * ((i + 1) / frames.length));
    if (IS_MOBILE) await wait(30);
  }
  return frames;
}

// Достаёт звук из видео: моно, 16 кГц — как нужно Whisper.
export async function extractAudio(file) {
  const buf = await file.arrayBuffer();
  const Ctx = window.AudioContext || window.webkitAudioContext;
  const ctx = new Ctx();
  let decoded;
  try {
    decoded = await ctx.decodeAudioData(buf);
  } catch {
    return null; // в видео нет звуковой дорожки или формат не поддерживается
  } finally {
    ctx.close?.();
  }
  const offline = new OfflineAudioContext(1, Math.ceil(decoded.duration * 16000), 16000);
  const src = offline.createBufferSource();
  src.buffer = decoded;
  src.connect(offline.destination);
  src.start();
  const rendered = await offline.startRendering();
  const audio = rendered.getChannelData(0);
  let sum = 0;
  for (let i = 0; i < audio.length; i += 16) sum += audio[i] * audio[i];
  const rms = Math.sqrt(sum / (audio.length / 16));
  return rms < 0.003 ? null : audio;
}

// Типичные «галлюцинации» Whisper на музыке и тишине.
const HALLUCINATIONS = [
  /продолжение следует/i, /субтитры (сделал|создавал|подготовил)/i, /редактор субтитров/i,
  /спасибо за просмотр/i, /подписывайтесь на канал/i, /thanks for watching/i, /^\s*\[?музыка\]?\s*$/i,
  /^\s*\[?(music|applause)\]?\s*$/i, /dimatorzok/i, /amara\.org/i,
];

function cleanTranscript(chunks, text) {
  const list = (chunks && chunks.length ? chunks : [{ text, timestamp: [0, null] }])
    .map(c => ({ t: c.timestamp?.[0] ?? 0, text: (c.text || '').trim() }))
    .filter(c => c.text && !HALLUCINATIONS.some(r => r.test(c.text)));
  // убираем повторы одной и той же фразы подряд
  return list.filter((c, i) => i === 0 || c.text !== list[i - 1].text);
}

// Whisper в браузере без явного языка переводит речь на английский, поэтому в режиме «Авто»
// угадываем язык по подписи и тексту на кадрах, а если текста нет — по языку устройства.
export function guessSpeechLanguage(text) {
  const cyr = (text.match(/[а-яё]/gi) || []).length;
  const ukr = (text.match(/[іїєґ]/gi) || []).length;
  const lat = (text.match(/[a-z]/gi) || []).length;
  if (cyr + lat >= 12) {
    if (cyr > lat) return ukr >= 2 ? 'ukrainian' : 'russian';
    return 'english';
  }
  const byCode = { ru: 'russian', uk: 'ukrainian', en: 'english', de: 'german', nl: 'dutch', es: 'spanish', fr: 'french', it: 'italian', pt: 'portuguese', tr: 'turkish', pl: 'polish', kk: 'kazakh' };
  return byCode[(navigator.language || 'en').slice(0, 2).toLowerCase()] || 'english';
}

let whisperWorker = null;
export function transcribe(audio, { size, language }, onEvent) {
  if (!whisperWorker) whisperWorker = new Worker(new URL('./whisper-worker.js', import.meta.url), { type: 'module' });
  return new Promise((resolve, reject) => {
    let finished = false; // запоздалые сообщения о загрузке после результата игнорируем
    whisperWorker.onmessage = ({ data }) => {
      if (finished) return;
      if (data.type === 'result' || data.type === 'error') finished = true;
      if (data.type === 'download') onEvent?.({ type: 'download', loaded: data.loaded, total: data.total });
      else if (data.type === 'status') onEvent?.({ type: 'transcribing' });
      else if (data.type === 'result') resolve(cleanTranscript(data.chunks, data.text));
      else if (data.type === 'error') reject(new Error(data.message));
    };
    whisperWorker.onerror = e => reject(new Error(e.message || 'Ошибка распознавания речи'));
    whisperWorker.postMessage({ type: 'transcribe', audio, size, language });
  });
}
