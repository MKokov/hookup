/* Посредник между игрой и GitHub (Cloudflare Worker).
   Рекорды лежат в твоём репозитории: ветка data, файл scores.json.
   Победители недель и ники, которые они попросили: файл winners.json. Одобрить ник: поменять "ok": false на true.
   Настройки: секрет GITHUB_TOKEN, переменные REPO (имя/репозиторий) и ORIGIN (адрес игры). */
/* Ники собираются только из этих слов, в игре тот же список. Меняешь здесь, меняй и в index.html. */
const ADJ='Сонный Дерзкий Хитрый Шустрый Весёлый Ленивый Бодрый Важный Храбрый Упрямый Летучий Прыгучий Космический Ночной Лунный Звёздный Морозный Дождливый Солнечный Пушистый Колючий Полосатый Пятнистый Карманный Секретный Загадочный Задумчивый Голодный Довольный Счастливый Удивлённый Рассеянный Мечтательный Скромный Вежливый Болтливый Молчаливый Танцующий Поющий Бешеный Реактивный Турбо Электрический Магнитный Пиксельный Ретро Супер Мега Быстрый Ловкий Цепкий Смелый Дикий Домашний Дачный Зимний Летний Новогодний Праздничный Сладкий Хрустящий Воздушный Плюшевый Резиновый Бумажный Стеклянный Бронзовый Серебряный Золотой Невидимый'.split(' ');
const NOUN='Енот Пельмень Батон Кактус Пингвин Хомяк Бобёр Ёжик Чайник Тостер Пончик Кекс Зефир Пирожок Сырник Блинчик Краб Жираф Тюлень Суслик Лемур Ленивец Хорёк Лис Волк Тигр Дракон Робот Пират Самурай Ковбой Космонавт Турист Гном Носок Зонтик Тапок Чемодан Утюг Пылесос Кефир Компот Бублик Сухарик Орех Арбуз Кабачок Помидор Гусь Филин Попугай Кузнечик Жук Шмель Мамонт Динозавр Крокодил Карась Бегемот Верблюд Кролик Щенок Магнит Фонарик Самокат Крендель Пряник Ананас Лимон'.split(' ');
const fromDice = n => { const [a, b, c, ...x] = n.split(' '); return ADJ.includes(a) && NOUN.includes(b) && !x.length && (c === undefined || /^[1-9]\d{0,2}$/.test(c)) };
const LIMIT = 3000, KEEP = 2000;
const RESERVED = ['Кошка', 'Голубь', 'Сосед сверху', 'Дрон', 'Воздушный шар', 'Облако', 'Самолёт', 'Метеозонд', 'Спутник', 'Луна', 'Ты'];
const LOOK = { a: 'а', b: 'в', c: 'с', e: 'е', h: 'н', k: 'к', m: 'м', o: 'о', p: 'р', t: 'т', x: 'х', y: 'у', 'ё': 'е', '0': 'о', '3': 'з' };
const clean = s => String(s ?? '').normalize('NFKC').replace(/[\p{C}<>]/gu, '').replace(/\s+/g, ' ').trim();
const keyOf = s => [...clean(s).toLowerCase().replace(/[\s._-]/g, '')].map(c => LOOK[c] ?? c).join('');
const mskDay = () => Math.floor((Date.now() + 108e5) / 864e5);
const b64 = s => { let r = ""; for (const v of new TextEncoder().encode(s)) r += String.fromCharCode(v); return btoa(r) };
const unb64 = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, '')), c => c.charCodeAt(0)));
const hash = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].slice(0, 12).map(v => v.toString(16).padStart(2, '0')).join('');
const weekOf = d => Math.floor((d + 3) / 7); // неделя начинается в понедельник по Москве
const inWeek = (p, w) => p.w === w ? p.u : p.w === undefined && weekOf(p.d) === w ? p.v : 0; // второй случай: записи до появления недель
let cache = null, cachedAt = 0;

function gh(env, file, opt = {}, q = '') {
  return fetch(`https://api.github.com/repos/${env.REPO}/contents/${file}${q}`, {
    ...opt, headers: { authorization: `Bearer ${env.GITHUB_TOKEN}`, accept: 'application/vnd.github+json', 'user-agent': 'kryuk' }
  });
}
async function read(env, file = 'scores.json') {
  const r = await gh(env, file, {}, '?ref=data');
  if (r.status === 404) return { list: [], sha: undefined };
  if (!r.ok) throw new Error('github ' + r.status);
  const j = await r.json();
  return { list: JSON.parse(unb64(j.content)), sha: j.sha };
}
/* true: записано, false: кто-то записал раньше, надо перечитать */
async function write(env, file, list, sha, message) {
  const text = file === 'winners.json' ? JSON.stringify(list, null, 2) : JSON.stringify(list).replaceAll('},{', '},\n{');
  const r = await gh(env, file, { method: 'PUT', body: JSON.stringify({ message, branch: 'data', sha, content: b64(text) }) });
  if (r.status === 409 || r.status === 422) { await new Promise(f => setTimeout(f, 150 + Math.random() * 500)); return false }
  if (!r.ok) throw new Error('github ' + r.status);
  return true;
}
const vip = (wins, o) => wins.findLast(e => e.o === o && e.ok && e.wish)?.wish; // одобренный призовой ник
const view = (list, wins) => {
  const day = mskDay(), W = weekOf(day), N = p => vip(wins, p.o) ?? p.n;
  const top = f => list.filter(p => f(p) > 0).sort((a, b) => f(b) - f(a)).slice(0, 100).map(p => ({ n: N(p), s: f(p) }));
  const c = wins.at(-1);
  return { v: 3, total: list.length, all: top(p => p.b), today: top(p => p.d === day ? p.v : 0), week: top(p => inWeek(p, W)), champ: c ? { n: N(c), s: c.s } : null };
};
/* в начале новой недели записывает победителя прошлой, пока его результат не затёрт */
async function settle(env, list) {
  for (let i = 0; i < 5; i++) {
    const { list: wins, sha } = await read(env, 'winners.json'), W = weekOf(mskDay());
    const past = [...new Set(list.map(p => p.w ?? weekOf(p.d)))].filter(w => w < W && w > 0 && !wins.some(e => e.w === w)).sort((a, b) => a - b);
    if (!past.length) return { wins, sha };
    for (const w of past) { const p = list.reduce((a, b) => inWeek(b, w) > inWeek(a, w) ? b : a); if (inWeek(p, w) > 0) wins.push({ w, o: p.o, n: p.n, s: inWeek(p, w), wish: '', ok: false }) }
    await write(env, 'winners.json', wins, sha, 'победитель недели');
  }
  throw new Error('busy');
}
const done = (list, wins, o) => {
  cache = view(list, wins); cachedAt = Date.now();
  const e = wins.findLast(e => e.o === o);
  return [200, { ...cache, you: e ? { state: e.ok && e.wish ? 'ok' : e.wish ? 'wait' : 'none', wish: e.wish, name: vip(wins, o) } : null }];
};
async function submit(env, q) {
  if (typeof q.id !== 'string' || q.id.length < 30 || q.id.length > 60) return [400, { error: 'bad' }];
  const o = await hash(q.id), okName = n => { const l = [...n].length; return l >= 2 && l <= 27 && keyOf(n).length >= 2 };
  const taken = (list, wins, n) => RESERVED.some(r => keyOf(r) === keyOf(n)) || list.some(p => p.o !== o && keyOf(p.n) === keyOf(n)) || wins.some(e => e.o !== o && e.wish && keyOf(e.wish) === keyOf(n));
  for (let i = 0; i < 5; i++) {
    const { list, sha } = await read(env), { wins, sha: wsha } = await settle(env, list);
    if (q.ask) return done(list, wins, o);
    if (q.wish !== undefined) { // победитель просит свой ник
      const n = clean(q.wish), e = wins.findLast(e => e.o === o);
      if (!e || e.ok) return [403, { error: 'no' }];
      if (!okName(n) || [...n].length > 14) return [400, { error: 'bad' }];
      if (taken(list, wins, n)) return [409, { error: 'taken' }];
      if (e.wish !== n) { e.wish = n; if (!await write(env, 'winners.json', wins, wsha, 'победитель просит ник')) continue }
      return done(list, wins, o);
    }
    const me = list.find(p => p.o === o), own = vip(wins, o), n = own ?? clean(q.name), day = mskDay(), W = weekOf(day);
    const best = q.best | 0, val = Math.min(q.today | 0, best), wk = Math.max(val, Math.min(q.week | 0, best));
    if (!okName(n) || best < 1 || best > LIMIT || val < 0) return [400, { error: 'bad' }];
    if (!own && taken(list, wins, n)) return [409, { error: 'taken' }];
    if (!own && !fromDice(n) && me?.n !== n) return [400, { error: 'name' }]; // своё слово вписать нельзя, старые имена остаются у хозяев
    const was = JSON.stringify(me), p = me ?? { o, n, b: 0, d: 0, v: 0 };
    const u = Math.max(inWeek(p, W), wk);
    p.n = n; p.b = Math.max(p.b, best);
    if (val) { p.v = p.d === day ? Math.max(p.v, val) : val; p.d = day }
    if (u) { p.w = W; p.u = u }
    if (!me) list.push(p);
    if (JSON.stringify(p) !== was && !await write(env, 'scores.json', [...list].sort((a, b) => b.b - a.b).slice(0, KEEP), sha, 'рекорд')) continue;
    return done(list, wins, o);
  }
  return [503, { error: 'busy' }];
}
export default {
  async fetch(req, env) {
    const head = { 'access-control-allow-origin': env.ORIGIN, 'access-control-allow-headers': 'content-type', 'content-type': 'application/json;charset=utf-8', vary: 'origin' };
    const send = (s, b) => new Response(b ? JSON.stringify(b) : null, { status: s, headers: head });
    if (req.method === 'OPTIONS') return send(204);
    try {
      if (req.method === 'POST') {
        if (req.headers.get('origin') !== env.ORIGIN) return send(403, { error: 'origin' });
        const t = await req.text(); if (t.length > 500) return send(400, { error: 'bad' });
        let q; try { q = JSON.parse(t) } catch { return send(400, { error: 'bad' }) }
        return send(...await submit(env, q ?? {}));
      }
      if (!cache || Date.now() - cachedAt > 15000) { const [a, b] = await Promise.all([read(env), read(env, 'winners.json')]); cache = view(a.list, b.list); cachedAt = Date.now() }
      return send(200, cache);
    } catch { return send(502, { error: 'github' }) }
  }
};
