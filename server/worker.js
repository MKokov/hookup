/* Посредник между игрой и GitHub (Cloudflare Worker).
   Рекорды лежат в твоём репозитории: ветка data, файл scores.json.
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
let cache = null, cachedAt = 0;

function gh(env, opt = {}, q = '') {
  return fetch(`https://api.github.com/repos/${env.REPO}/contents/scores.json${q}`, {
    ...opt, headers: { authorization: `Bearer ${env.GITHUB_TOKEN}`, accept: 'application/vnd.github+json', 'user-agent': 'kryuk' }
  });
}
async function read(env) {
  const r = await gh(env, {}, '?ref=data');
  if (r.status === 404) return { list: [], sha: undefined };
  if (!r.ok) throw new Error('github ' + r.status);
  const j = await r.json();
  return { list: JSON.parse(unb64(j.content)), sha: j.sha };
}
const view = list => {
  const day = mskDay(), top = [...list].sort((a, b) => b.b - a.b).slice(0, 100);
  const today = list.filter(p => p.d === day).sort((a, b) => b.v - a.v).slice(0, 100);
  return { v: 2, total: list.length, all: top.map(p => ({ n: p.n, s: p.b })), today: today.map(p => ({ n: p.n, s: p.v })) };
};
async function submit(env, q) {
  const n = clean(q.name), key = keyOf(n), len = [...n].length, best = q.best | 0, val = Math.min(q.today | 0, best), day = mskDay();
  if (typeof q.id !== 'string' || q.id.length < 30 || q.id.length > 60 || len < 2 || len > 27 || key.length < 2 || best < 1 || best > LIMIT || val < 0) return [400, { error: 'bad' }];
  if (RESERVED.some(r => keyOf(r) === key)) return [409, { error: 'taken' }];
  const o = await hash(q.id);
  for (let i = 0; i < 5; i++) {
    const { list, sha } = await read(env), me = list.find(p => p.o === o);
    if (list.some(p => p.o !== o && keyOf(p.n) === key)) return [409, { error: 'taken' }];
    if (!fromDice(n) && me?.n !== n) return [400, { error: 'name' }]; // своё слово вписать нельзя, старые имена остаются у хозяев
    const was = JSON.stringify(me);
    const p = me ?? { o, n, b: 0, d: 0, v: 0 };
    p.n = n; p.b = Math.max(p.b, best);
    if (val) { p.v = p.d === day ? Math.max(p.v, val) : val; p.d = day }
    if (!me) list.push(p);
    if (JSON.stringify(p) !== was) {
      const out = [...list].sort((a, b) => b.b - a.b).slice(0, KEEP);
      const r = await gh(env, { method: 'PUT', body: JSON.stringify({ message: 'рекорд', branch: 'data', sha, content: b64(JSON.stringify(out).replaceAll('},{', '},\n{')) }) });
      if (r.status === 409 || r.status === 422) { await new Promise(f => setTimeout(f, 150 + Math.random() * 500)); continue } // кто-то записал раньше: читаем заново
      if (!r.ok) throw new Error('github ' + r.status);
    }
    cache = view(list); cachedAt = Date.now();
    return [200, cache];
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
      if (!cache || Date.now() - cachedAt > 15000) { cache = view((await read(env)).list); cachedAt = Date.now() }
      return send(200, cache);
    } catch { return send(502, { error: 'github' }) }
  }
};
