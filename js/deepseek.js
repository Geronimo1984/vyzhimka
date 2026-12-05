// Составление заметки через DeepSeek API ключом самого пользователя (запрос идёт прямо из браузера).

const ENDPOINT = 'https://api.deepseek.com/chat/completions';

const LANG_NAMES = { ru: 'русском', en: 'English', uk: 'українській', de: 'Deutsch', nl: 'Nederlands', es: 'español' };

function fmtTime(sec) {
  const s = Math.round(sec || 0);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function buildPrompt({ caption, transcript, frames, topics, noteLang }) {
  const speech = transcript.length
    ? transcript.map(c => `[${fmtTime(c.t)}] ${c.text}`).join('\n')
    : '(речи нет или она не распознана)';
  const framesText = frames
    .map(f => `${f.id} [${fmtTime(f.t)}]: ${f.ocr ? f.ocr.replace(/\n/g, ' / ') : '(текста на кадре нет)'}`)
    .join('\n');
  return [
    `ПОДПИСЬ К РИЛСУ:\n${caption?.trim() || '(нет)'}`,
    `РЕЧЬ (расшифровка, могут быть ошибки распознавания):\n${speech}`,
    `КАДРЫ (id [время]: текст на кадре, распознан автоматически, возможны ошибки):\n${framesText}`,
    `ПАПКИ, КОТОРЫЕ УЖЕ ЕСТЬ У ПОЛЬЗОВАТЕЛЯ: ${topics.length ? topics.join(', ') : '(пока нет)'}`,
    `Язык заметки: ${LANG_NAMES[noteLang] || noteLang}.`,
  ].join('\n\n');
}

const SYSTEM = `Ты превращаешь короткое видео (рилс) в полезную заметку, к которой человек вернётся и по которой сможет действовать.
На входе: подпись, расшифровка речи и тексты с ключевых кадров. Ошибки распознавания исправляй по смыслу, ничего не выдумывай сверх содержания видео.

Верни строго JSON:
{
  "title": "короткий конкретный заголовок, до 60 символов, без кавычек и эмодзи",
  "topic": "папка: одно-два слова с большой буквы (Рецепты, Спорт, Финансы, Дом, Красота, Путешествия, Психология, Работа, Обучение, Технологии...). Если подходит существующая папка пользователя — используй её дословно",
  "summary": "суть в 1–2 предложениях: что это и зачем",
  "sections": [
    { "heading": "подзаголовок", "text": "текст раздела; списки — строками, начинающимися с '- ' или '1. '", "frame": "id кадра, который стоит показать в этом разделе, или null" }
  ],
  "checklist": ["конкретные действия, которые можно отметить галочкой; для рецепта — ингредиенты с количеством и шаги"],
  "cover": "id самого наглядного кадра для обложки или null"
}

Правила:
- 2–6 разделов, без воды и пересказа «в этом видео автор говорит».
- Если в видео несколько шагов, упражнений, блюд или мест и для них есть отдельные кадры — делай отдельный раздел на каждый со своим кадром, чтобы было видно, как это выглядит.
- Кадр прикрепляй, только если он реально что-то показывает (упражнение, блюдо, слайд с текстом, результат). Один кадр — не больше одного раза.
- Цифры, количества, названия, ссылки и промокоды сохраняй точно.
- checklist: 3–12 пунктов; если действий нет — пустой массив.
- Если видео — только музыка/настроение без пользы, честно так и напиши в summary, sections может быть одна.`;

export async function makeNote(input, apiKey) {
  if (!apiKey) throw new Error('Добавьте ключ DeepSeek в настройках');
  let res;
  try {
    res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: 'deepseek-chat',
        temperature: 0.4,
        max_tokens: 8000,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: SYSTEM },
          { role: 'user', content: buildPrompt(input) },
        ],
      }),
    });
  } catch {
    throw new Error('Нет связи с DeepSeek. Проверьте интернет');
  }
  if (res.status === 401) throw new Error('DeepSeek не принял ключ. Проверьте его в настройках');
  if (res.status === 402) throw new Error('На балансе DeepSeek закончились средства');
  if (res.status === 429) throw new Error('DeepSeek просит подождать. Попробуйте через минуту');
  if (!res.ok) throw new Error(`DeepSeek ответил ошибкой ${res.status}`);
  const data = await res.json();
  if (data.choices?.[0]?.finish_reason === 'length') throw new Error('Заметка получилась слишком длинной и оборвалась. Попробуйте ещё раз');
  const content = data.choices?.[0]?.message?.content || '{}';
  let note;
  try { note = JSON.parse(content); } catch { throw new Error('DeepSeek вернул непонятный ответ, попробуйте ещё раз'); }
  return normalize(note, input.frames);
}

function normalize(note, frames) {
  const ids = new Set(frames.map(f => f.id));
  const used = new Set();
  const sections = (Array.isArray(note.sections) ? note.sections : [])
    .filter(s => s && (s.heading || s.text))
    .map(s => {
      let frame = ids.has(s.frame) && !used.has(s.frame) ? s.frame : null;
      if (frame) used.add(frame);
      return { heading: String(s.heading || ''), text: String(s.text || ''), frame };
    });
  return {
    title: String(note.title || 'Без названия').slice(0, 90),
    topic: String(note.topic || 'Разное').slice(0, 30),
    summary: String(note.summary || ''),
    sections,
    checklist: (Array.isArray(note.checklist) ? note.checklist : []).map(String).filter(Boolean).slice(0, 20),
    cover: ids.has(note.cover) ? note.cover : (sections.find(s => s.frame)?.frame || frames[0]?.id || null),
  };
}
