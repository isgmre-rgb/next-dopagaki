// ねくすてドパガキ — ゲームロジック（DOMに触れない純粋な関数だけ。node --test で検証できる）

export const STAGE_SIZE = 6;
export const SPEED_WINDOW = 8000;   // この時間内ならスピードボーナス
export const FAST_MS = 4000;        // ⚡FAST の基準
export const BOSS_SECONDS = 15;
export const TA_SECONDS = 60;
export const COST = { one: 50, ten: 450, hint: 10, freeze: 300 };
// 正解するたびに箱が1つ上がり、次の出題までの間隔が伸びる（間隔反復）
export const INTERVALS = [10 * 60e3, 864e5, 3 * 864e5, 7 * 864e5, 16 * 864e5, 35 * 864e5];
export const MASTER_BOX = 3;

/* ---------- 日付 ---------- */
export const dayKey = (t = Date.now()) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const dayNum = key => { const [y, m, d] = key.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / 864e5); };
export const dayDiff = (a, b) => dayNum(b) - dayNum(a);

/* ---------- 状態 ---------- */
export function freshState() {
  return {
    v: 1, xp: 0, gems: 0, q: {}, stages: {}, pets: {}, partner: '', pity: 0,
    streak: { count: 0, last: '', best: 0 }, freeze: 0,
    login: { last: '', count: 0, welcome: false },
    daily: null, log: {}, best: { combo: 0, ta: 0 },
    totals: { answered: 0, correct: 0, crits: 0, jackpots: 0, pulls: 0, bosses: 0, stages: 0 },
    settings: { sound: true, fx: true, haptic: true, autoNext: true },
    lastWorld: '',
  };
}
export function normalizeState(s) {
  const f = freshState();
  s = s && typeof s === 'object' && !Array.isArray(s) ? s : {};
  for (const k of Object.keys(f)) {
    if (s[k] == null) s[k] = f[k];
    else if (f[k] && typeof f[k] === 'object' && !Array.isArray(f[k])) s[k] = { ...f[k], ...s[k] };
  }
  return s;
}

/* ---------- レベル ---------- */
export const xpToNext = lv => 150 + (lv - 1) * 50;
export function levelInfo(xp) {
  let lv = 1, rest = Math.max(0, xp);
  while (rest >= xpToNext(lv)) { rest -= xpToNext(lv); lv++; }
  return { lv, cur: rest, need: xpToNext(lv) };
}

/* ---------- ワールドとステージ ---------- */
export function buildWorlds(bank) {
  const map = new Map();
  for (const q of bank) { if (!map.has(q.field)) map.set(q.field, []); map.get(q.field).push(q); }
  return [...map].map(([field, qs], wi) => {
    const chunks = [];
    for (let i = 0; i < qs.length; i += STAGE_SIZE) chunks.push(qs.slice(i, i + STAGE_SIZE));
    if (chunks.length > 1 && chunks.at(-1).length < 3) { const tail = chunks.pop(); chunks[chunks.length - 1] = chunks.at(-1).concat(tail); }
    const n = chunks.length;
    const stages = chunks.map((c, i) => ({
      key: `${field}#${i + 1}`, world: field, no: i + 1, ids: c.map(q => q.id),
      boss: (i + 1) % 4 === 0 || (i === n - 1 && n >= 3),
    }));
    return { id: field, name: field, index: wi, stages, size: qs.length };
  });
}
export const isUnlocked = (world, i, stars) => i === 0 || (stars[world.stages[i - 1].key] || 0) > 0;
export function nextStage(worlds, stars, preferWorld) {
  const order = preferWorld ? [...worlds.filter(w => w.id === preferWorld), ...worlds.filter(w => w.id !== preferWorld)] : worlds;
  for (const w of order) { const s = w.stages.find(s => !stars[s.key]); if (s) return s; }
  return null;
}
// ボス戦: 自分のステージの問題 + 直前3ステージから最大4問の総復習
export function bossIds(world, stage, rand = Math.random) {
  const prev = world.stages.slice(Math.max(0, stage.no - 4), stage.no - 1).flatMap(s => s.ids);
  return [...stage.ids, ...shuffle(prev, rand).slice(0, 4)];
}

/* ---------- 間隔反復 ---------- */
export function updateCard(card, correct, ms, now = Date.now()) {
  const c = { box: 0, seen: 0, ok: 0, ng: 0, due: 0, ...card };
  c.seen++; c.lastMs = ms; c.last = now;
  if (correct) { c.ok++; c.box = Math.min(5, c.box + 1 + (c.seen === 1 && ms < SPEED_WINDOW ? 1 : 0)); }
  else { c.ng++; c.box = 0; }
  c.due = now + INTERVALS[c.box];
  return c;
}
export const dueIds = (cards, ids, now = Date.now()) =>
  ids.filter(id => cards[id]?.seen && cards[id].due <= now).sort((a, b) => cards[a].due - cards[b].due);
export const notebookIds = (cards, ids) =>
  ids.filter(id => cards[id]?.ng > 0 && cards[id].box < MASTER_BOX).sort((a, b) => cards[b].ng - cards[a].ng || cards[a].box - cards[b].box);
export const mastered = (cards, ids) => ids.filter(id => (cards[id]?.box || 0) >= MASTER_BOX).length;

/* ---------- 採点 ---------- */
export const feverOf = combo => combo >= 25 ? 3 : combo >= 10 ? 2 : 1;
export function scoreAnswer({ correct, ms, combo, buffs = noBuffs(), rand = Math.random }) {
  if (!correct) return { xp: 0, gems: 0, mult: 1, luck: '', fever: 1, fast: false, speed: 0 };
  const win = SPEED_WINDOW + buffs.time * 1000;
  const speed = Math.max(0, Math.round(10 * (1 - ms / win)));
  const comboBonus = Math.min(20, Math.floor(combo / 3) * 2);
  const fever = feverOf(combo);
  const r = rand();
  let luck = 1, name = '';
  if (r < 0.003) { luck = 10; name = 'GOD'; }
  else if (r < 0.023) { luck = 5; name = 'JACKPOT'; }
  else if (r < 0.12 + buffs.luck / 100) { luck = 2; name = 'CRITICAL'; }
  const xp = Math.round((10 + speed + comboBonus) * fever * luck * (1 + buffs.xp / 100));
  const fast = ms < FAST_MS + buffs.time * 500;
  const gems = Math.round((1 + (fast ? 1 : 0) + (luck === 2 ? 3 : luck === 5 ? 20 : luck === 10 ? 100 : 0)) * (1 + buffs.gem / 100));
  return { xp, gems, mult: fever * luck, luck: name, fever, fast, speed };
}
export const bossDamage = (len, speed, luck) => Math.ceil((100 / Math.max(1, len)) * (1 + speed / 20) * luck);
export function starsFor(mode, { firstCorrect, firstTotal, hearts, maxHearts }) {
  if (mode === 'boss') return hearts >= maxHearts ? 3 : hearts >= 2 ? 2 : 1;
  const r = firstTotal ? firstCorrect / firstTotal : 0;
  return r >= 1 ? 3 : r >= 0.6 ? 2 : 1;
}
export function rankOf(correct, answered) {
  const r = answered ? correct / answered : 0;
  return answered >= 5 && r >= 0.9 ? 'S' : r >= 0.75 ? 'A' : r >= 0.5 ? 'B' : 'C';
}

/* ---------- 連続記録・ログイン ---------- */
export function markStudy(S, today) {
  const st = S.streak;
  if (st.last === today) return null;
  let used = 0;
  if (!st.last) st.count = 1;
  else {
    const gap = dayDiff(st.last, today) - 1;   // 休んだ日数
    if (gap <= 0) st.count++;
    else if (gap <= S.freeze) { S.freeze -= gap; used = gap; st.count++; }
    else st.count = 1;
  }
  st.last = today; st.best = Math.max(st.best, st.count);
  return { count: st.count, used };
}
export function currentStreak(S, today) {
  const st = S.streak;
  if (!st.last) return 0;
  const gap = dayDiff(st.last, today) - 1;
  return gap <= 0 || gap <= S.freeze ? st.count : 0;
}
export function checkLogin(S, today) {
  const l = S.login;
  if (l.last === today) return null;
  l.count = l.last && dayDiff(l.last, today) === 1 ? l.count + 1 : 1;
  l.last = today;
  let gems = Math.min(100, 10 + l.count * 10), welcome = false;
  if (!l.welcome) { l.welcome = true; welcome = true; gems += COST.ten; }
  S.gems += gems;
  return { gems, count: l.count, welcome };
}

/* ---------- デイリーミッション ---------- */
export const MISSIONS = [
  { id: 'answer', text: n => `${n}問 解く`, goals: [20, 30, 40] },
  { id: 'correct', text: n => `${n}問 正解する`, goals: [15, 25] },
  { id: 'combo', text: n => `${n}コンボを出す`, goals: [5, 8, 12], max: true },
  { id: 'fast', text: n => `⚡FASTで${n}回 正解`, goals: [5, 10] },
  { id: 'stage', text: n => `ステージを${n}つクリア`, goals: [2, 3] },
  { id: 'star3', text: n => `★3クリアを${n}回`, goals: [1, 2] },
  { id: 'review', text: n => `復習・まちがいノートで${n}問`, goals: [5, 10], needSeen: true },
  { id: 'ta', text: n => `タイムアタックで${n}問 正解`, goals: [8, 12], max: true },
];
export const MISSION_REWARD = 30, MISSION_ALL_BONUS = 60;
export function makeDaily(day, { hasSeen = false } = {}, rand = Math.random) {
  const pool = shuffle(MISSIONS.filter(m => hasSeen || !m.needSeen), rand).slice(0, 3);
  return { day, bonus: false, list: pool.map(m => ({ id: m.id, goal: m.goals[Math.floor(rand() * m.goals.length)], prog: 0, claimed: false })) };
}
export function bumpMission(daily, id, value = 1) {
  const done = [];
  if (!daily) return done;
  for (const m of daily.list) {
    if (m.id !== id || m.prog >= m.goal) continue;
    const def = MISSIONS.find(d => d.id === id);
    m.prog = Math.min(m.goal, def?.max ? Math.max(m.prog, value) : m.prog + value);
    if (m.prog >= m.goal) done.push(m);
  }
  return done;
}
export const missionText = m => MISSIONS.find(d => d.id === m.id)?.text(m.goal) ?? m.id;

/* ---------- 相棒（ガチャ） ---------- */
export const RARITY = {
  N: { w: 55, color: '#b9c4b5', refund: 5 },
  R: { w: 30, color: '#6ec6ff', refund: 15 },
  SR: { w: 11, color: '#c9a2ff', refund: 50 },
  SSR: { w: 3.5, color: '#ffd34d', refund: 150 },
  UR: { w: 0.5, color: 'rainbow', refund: 500 },
};
export const RARITY_KEYS = Object.keys(RARITY);
export const MAX_PET_LV = 5, PITY = 60;
const P = (id, e, name, r, buff, base, line) => ({ id, e, name, r, buff, base, line });
export const PETS = [
  P('slime', '🫧', 'あわスライム', 'N', 'gem', 3, 'ぷるぷる…ジェムちょうだい'),
  P('chick', '🐣', 'ひよこ先生', 'N', 'xp', 3, 'ピヨ！ 今日も一歩ずつ！'),
  P('snail', '🐌', 'のんびりマイマイ', 'N', 'time', 0.5, 'あせらない あせらない'),
  P('frog', '🐸', 'ケロ単語', 'N', 'luck', 1, 'ケロッと正解しよ'),
  P('hamster', '🐹', 'ほおばりハム', 'N', 'gem', 3, 'ほっぺにジェム貯金中'),
  P('octo', '🐙', 'タコ足ノート', 'N', 'xp', 3, '8本の手でメモるよ'),
  P('fox', '🦊', 'キツネの勘', 'R', 'luck', 2, 'ピンときたら それが答え'),
  P('owl', '🦉', '夜ふかしフクロウ', 'R', 'xp', 6, 'ホゥ…いい問題だ'),
  P('turtle', '🐢', 'カメの持久力', 'R', 'time', 1, 'ゆっくり確実に'),
  P('cat', '🐈', 'まねきニャン', 'R', 'gem', 6, 'ジェムがにゃんにゃん'),
  P('bee', '🐝', 'ハチミツ係', 'R', 'hint', 1, '2択まで しぼってあげる'),
  P('unicorn', '🦄', 'ユニコーン', 'SR', 'guard', 1, 'コンボは わたしが守る'),
  P('dino', '🦖', 'ティラノ文法', 'SR', 'xp', 12, 'ガオー！ 経験値もりもり'),
  P('robot', '🤖', '暗記ロボ', 'SR', 'hint', 2, 'ピピッ 不正解を除去シマス'),
  P('alien', '👾', 'ドパエイリアン', 'SR', 'luck', 4, 'クリティカル電波 受信中'),
  P('dragon', '🐉', '英龍', 'SSR', 'heart', 1, 'ボス戦は 任せておけ'),
  P('whale', '🐋', 'ジェムクジラ', 'SSR', 'gem', 20, 'ジェムを潮吹きするよ'),
  P('angel', '👼', '天使の加護', 'SSR', 'guard', 2, 'ミスしても だいじょうぶ'),
  P('brain', '🧠', '覚醒ノウミソ', 'UR', 'all', 1, '脳汁…あふれてる…！'),
];
export const petById = id => PETS.find(p => p.id === id);
export const BUFF_LABEL = { gem: 'ジェム', xp: 'XP', luck: 'クリティカル率', time: '考える時間', hint: '50:50 無料', guard: 'コンボガード', heart: 'ボス戦ハート', all: '全能力' };
export function noBuffs() { return { gem: 0, xp: 0, luck: 0, time: 0, hint: 0, guard: 0, heart: 0 }; }
export function petBuffValue(pet, lv) {
  if (['hint', 'guard', 'heart'].includes(pet.buff)) return pet.base + Math.floor((lv - 1) / 2);
  return Math.round(pet.base * (1 + (lv - 1) * 0.5) * 10) / 10;
}
export function petBuffText(pet, lv) {
  if (pet.buff === 'all') return `XP+${10 + lv * 5}% ジェム+${10 + lv * 5}% クリ率+${2 + lv}% ハート+1`;
  const v = petBuffValue(pet, lv), label = BUFF_LABEL[pet.buff];
  if (pet.buff === 'time') return `${label} +${v}秒`;
  if (['hint', 'guard'].includes(pet.buff)) return `${label} ${v}回/プレイ`;
  if (pet.buff === 'heart') return `${label} +${v}`;
  return `${label} +${v}%`;
}
export function buffsOf(S) {
  const b = noBuffs(), pet = petById(S.partner), lv = Math.min(MAX_PET_LV, S.pets[S.partner] || 0);
  if (!pet || !lv) return b;
  if (pet.buff === 'all') { b.xp = b.gem = 10 + lv * 5; b.luck = 2 + lv; b.heart = 1; b.guard = 1; return b; }
  b[pet.buff] = petBuffValue(pet, lv);
  return b;
}
export function rollPet(rand = Math.random, minRarity = '') {
  const pool = minRarity ? RARITY_KEYS.slice(RARITY_KEYS.indexOf(minRarity)) : RARITY_KEYS;
  const total = pool.reduce((a, k) => a + RARITY[k].w, 0);
  let x = rand() * total, r = pool.at(-1);
  for (const k of pool) { if ((x -= RARITY[k].w) < 0) { r = k; break; } }
  const list = PETS.filter(p => p.r === r);
  return list[Math.floor(rand() * list.length)];
}
// n連ガチャ: 10連は最後の1枠がSR以上確定。PITY回SSRが出なければSSR以上確定（天井）
export function pull(S, n, rand = Math.random) {
  const cost = n === 10 ? COST.ten : COST.one * n;
  if (S.gems < cost) throw Error(`ジェムが足りません（あと💎${cost - S.gems}）`);
  S.gems -= cost;
  const out = [];
  for (let i = 0; i < n; i++) {
    let min = '';
    if (S.pity + 1 >= PITY) min = 'SSR';
    else if (n === 10 && i === 9 && !out.some(o => RARITY_KEYS.indexOf(o.pet.r) >= 2)) min = 'SR';
    const pet = rollPet(rand, min);
    S.pity = RARITY_KEYS.indexOf(pet.r) >= 3 ? 0 : S.pity + 1;
    const had = S.pets[pet.id] || 0;
    let refund = 0;
    if (had >= MAX_PET_LV) { refund = RARITY[pet.r].refund; S.gems += refund; }
    else S.pets[pet.id] = had + 1;
    out.push({ pet, isNew: !had, lv: S.pets[pet.id], refund });
  }
  if (!S.partner) S.partner = out.reduce((b, o) => RARITY_KEYS.indexOf(o.pet.r) > RARITY_KEYS.indexOf(b.pet.r) ? o : b).pet.id;
  S.totals.pulls += n;
  return out;
}

/* ---------- 問題データの読み込み ---------- */
export function shuffle(items, rand = Math.random) {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
export function normalizeBank(list) {
  if (!Array.isArray(list)) throw Error('問題の一覧（配列）ではありません');
  const ids = new Set(), out = [];
  for (const q of list) {
    if (!q || typeof q !== 'object') continue;
    const id = String(q.id ?? '').trim();
    const choices = Array.isArray(q.choices) ? q.choices.map(c => String(c ?? '').trim()) : [];
    const answer = Number(q.answer);
    if (!id || ids.has(id) || !q.prompt || choices.length !== 4 || choices.some(c => !c) || !Number.isInteger(answer) || answer < 0 || answer > 3) continue;
    ids.add(id);
    out.push({
      id, field: String(q.field || 'その他').trim(), section: String(q.section || '').trim(),
      prompt: String(q.prompt), choices, answer,
      explanation: String(q.explanation || ''), translation: String(q.translation || ''), hint: String(q.hint || ''),
    });
  }
  if (!out.length) throw Error('使える問題が1問もありませんでした');
  return out;
}
export function parseCSV(text) {
  text = text.replace(/^﻿/, '');
  const rows = []; let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c; }
    else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some(v => v.trim())) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell); if (row.some(v => v.trim())) rows.push(row);
  return rows;
}
// CSV列: id, field, section, prompt, choice1〜4, answer(1〜4), explanation, translation, hint
export function csvToBank(text) {
  const rows = parseCSV(text);
  if (rows.length < 2) throw Error('ヘッダー行と問題行が必要です');
  const h = rows.shift().map(v => v.trim());
  for (const k of ['id', 'prompt', 'choice1', 'choice2', 'choice3', 'choice4', 'answer']) if (!h.includes(k)) throw Error(`列 ${k} がありません`);
  return normalizeBank(rows.map(r => {
    const d = Object.fromEntries(h.map((k, j) => [k, (r[j] ?? '').trim()]));
    return { ...d, choices: [d.choice1, d.choice2, d.choice3, d.choice4], answer: Number(d.answer) - 1 };
  }));
}
// 原作（Next Stage DOPA）のバックアップから学習記録を引き継ぐ
export function importOriginalBackup(S, data, now = Date.now()) {
  const stats = data?.state?.stats;
  if (data?.app !== 'next-stage-dopa' || !stats || typeof stats !== 'object') throw Error('原作のバックアップファイルではありません');
  let n = 0;
  for (const [id, s] of Object.entries(stats)) {
    if (!s?.attempts || S.q[id]?.seen) continue;
    const box = s.mastery === 'いける' ? Math.min(MASTER_BOX, Math.max(1, s.correct - s.wrong)) : 0;
    const last = Number(s.lastAt) || now;
    S.q[id] = { box, seen: s.attempts, ok: s.correct || 0, ng: s.wrong || 0, lastMs: s.lastMs || 0, last, due: last + INTERVALS[box] };
    n++;
  }
  const xp = Math.max(0, Number(data.state.xp) || 0), gems = Math.max(0, Number(data.state.dopa?.gems) || 0);
  S.xp += xp; S.gems += gems;
  return { cards: n, xp, gems, custom: Array.isArray(data.state.custom) ? data.state.custom : [] };
}
