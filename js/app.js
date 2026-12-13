import * as L from './logic.js';
import * as FX from './fx.js';
import { STARTER } from './questions.js';

const { sfx } = FX;
const KEY = 'nd-state-v1', BANK_KEY = 'nd-bank-v1';
const $app = document.getElementById('app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nl = s => esc(s).replace(/\n/g, '<br>');
const fmt = n => Math.floor(n).toLocaleString();
const today = () => L.dayKey();

let S = L.normalizeState(load(KEY));
let bank = [], worlds = [], qById = new Map(), bankSource = 'starter';
let view = 'home', arg = null, run = null, autoTimer = 0;

/* ================= 保存・データ ================= */
function load(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } }
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { toast('⚠ 保存できませんでした（容量不足？）'); } }
function setBank(list, source) {
  bank = list; bankSource = source;
  qById = new Map(bank.map(q => [q.id, q]));
  worlds = L.buildWorlds(bank);
}
async function loadBank() {
  const custom = load(BANK_KEY);
  if (Array.isArray(custom) && custom.length) return setBank(custom, 'custom');
  // index.html と同じ場所に questions.json を置くと自動で使う（リポジトリには含めない）
  try {
    const r = await fetch('./questions.json', { cache: 'no-store' });
    if (r.ok) { const j = await r.json(); return setBank(L.normalizeBank(Array.isArray(j) ? j : j.questions), 'file'); }
  } catch { }
  setBank(STARTER, 'starter');
}
const allIds = () => bank.map(q => q.id);
const worldOf = id => worlds.find(w => w.id === id);
const stageByKey = key => { for (const w of worlds) { const s = w.stages.find(s => s.key === key); if (s) return [w, s]; } return []; };

function ensureDaily() {
  const t = today();
  if (S.daily?.day !== t) S.daily = L.makeDaily(t, { hasSeen: Object.keys(S.q).length > 0 });
}
function mission(id, v) {
  ensureDaily();
  for (const m of L.bumpMission(S.daily, id, v)) { toast(`🎯 ミッション達成！「${L.missionText(m)}」`); setTimeout(sfx.coin, 200); }
}
function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg; el.classList.add('show');
  clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('show'), 2200);
}

/* ================= 画面遷移 ================= */
function go(v, a = null) { clearTimeout(autoTimer); view = v; arg = a; render(); window.scrollTo(0, 0); }
function render() {
  FX.setOptions(S.settings);
  const pages = { home, map, world, gacha, stats, settings };
  if (view === 'play') $app.innerHTML = playHTML();
  else if (view === 'result') $app.innerHTML = resultHTML(arg);
  else $app.innerHTML = `${topBar()}<main class="page">${pages[view]()}</main>${tabBar()}`;
  document.body.dataset.view = view;
}
function topBar() {
  const li = L.levelInfo(S.xp), st = L.currentStreak(S, today());
  return `<header class="top">
    <div class="lv"><span>Lv.<b>${li.lv}</b></span><i><s style="width:${li.cur / li.need * 100}%"></s></i></div>
    <button class="chip gem" data-act="tab" data-v="gacha">💎 ${fmt(S.gems)}</button>
    <span class="chip fire ${S.streak.last === today() ? 'lit' : ''}">🔥 ${st}</span>
  </header>`;
}
function tabBar() {
  const tabs = [['home', '🏠', 'ホーム'], ['map', '🗺️', 'マップ'], ['gacha', '🎰', 'ガチャ'], ['stats', '📊', '記録'], ['settings', '⚙️', '設定']];
  const cur = view === 'world' ? 'map' : view;
  return `<nav class="tabs">${tabs.map(([v, i, t]) => `<button data-act="tab" data-v="${v}" data-nav="${v}" class="${cur === v ? 'on active' : ''}"><span>${i}</span>${t}</button>`).join('')}</nav>`;
}
const partnerEmoji = () => L.petById(S.partner)?.e || '🥚';

/* ================= ホーム ================= */
function home() {
  ensureDaily();
  const pet = L.petById(S.partner), next = L.nextStage(worlds, S.stages, S.lastWorld);
  const due = L.dueIds(S.q, allIds()).length, note = L.notebookIds(S.q, allIds()).length;
  const st = L.currentStreak(S, today()), played = S.streak.last === today();
  const d = S.daily, allDone = d.list.every(m => m.claimed);
  return `
  <section class="hero">
    <div class="partner-big" data-act="poke">${partnerEmoji()}</div>
    <p class="bubble">${pet ? esc(pet.line) : 'ガチャで相棒をゲットしよう！ 最初の10連は無料ぶんのジェムがあるよ'}</p>
    ${!played && st > 0 ? `<p class="warn">⚠ 今日まだ遊んでないよ！ 🔥${st}日連続を守ろう</p>` : ''}
    ${next ? `<button class="cta" data-act="stage" data-key="${esc(next.key)}">▶ つづきから<small>${esc(next.world)}　ステージ ${next.no}${next.boss ? '　👹BOSS' : ''}</small></button>`
      : `<button class="cta" data-act="tab" data-v="map">👑 全ステージ制覇！<small>★3コンプを目指そう</small></button>`}
  </section>
  <div class="quick">
    <button data-act="review" ${due ? '' : 'disabled'}><span>🔁</span>復習${due ? `<b class="badge">${due}</b>` : ''}<small>${due ? '今が覚えどき' : nextDueText()}</small></button>
    <button data-act="ta"><span>⏱️</span>タイムアタック<small>ベスト ${S.best.ta}問</small></button>
    <button data-act="notebook" ${note ? '' : 'disabled'}><span>📕</span>まちがい${note ? `<b class="badge">${note}</b>` : ''}<small>${note ? '苦手をつぶす' : 'まだ無し'}</small></button>
  </div>
  <section class="panel">
    <div class="row-title"><h2>🎯 デイリーミッション</h2><span class="muted">毎日0時に更新</span></div>
    ${d.list.map((m, i) => `<div class="mission ${m.claimed ? 'claimed' : ''}">
      <div><p>${esc(L.missionText(m))}</p><i class="bar"><s style="width:${m.prog / m.goal * 100}%"></s></i></div>
      ${m.claimed ? '<span class="done">✔</span>' : m.prog >= m.goal ? `<button class="claim" data-act="claim" data-i="${i}">💎${L.MISSION_REWARD}</button>` : `<span class="prog">${m.prog}/${m.goal}</span>`}
    </div>`).join('')}
    ${allDone && !d.bonus ? `<button class="primary full" data-act="bonus">🎁 全部達成ボーナス 💎${L.MISSION_ALL_BONUS}</button>` : ''}
  </section>
  <section class="panel shop-row">
    <div><h3>🧊 連続記録フリーズ</h3><p class="muted">遊べなかった日を1日ぶん自動でカバー（所持 ${S.freeze}/2）</p></div>
    <button class="secondary" data-act="freeze" ${S.freeze >= 2 || S.gems < L.COST.freeze ? 'disabled' : ''}>💎${L.COST.freeze}</button>
  </section>`;
}
function nextDueText() {
  const times = Object.values(S.q).filter(c => c.seen).map(c => c.due);
  if (!times.length) return 'まだ無し';
  const m = Math.max(0, Math.min(...times) - Date.now()) / 60e3;
  return m < 60 ? `${Math.ceil(m)}分後` : m < 1440 ? `${Math.ceil(m / 60)}時間後` : `${Math.ceil(m / 1440)}日後`;
}

/* ================= マップ ================= */
function map() {
  return `<div class="page-title"><h1>ワールドマップ</h1><p>${bank.length}問 · ${worlds.length}ワールド。6問で1ステージ、4つごとにボス。</p></div>
  ${worlds.map(w => {
    const cleared = w.stages.filter(s => S.stages[s.key]).length, stars = w.stages.reduce((a, s) => a + (S.stages[s.key] || 0), 0);
    const ids = w.stages.flatMap(s => s.ids), m = L.mastered(S.q, ids);
    return `<button class="world-card" data-act="world" data-id="${esc(w.id)}">
      <div class="wc-head"><b>${esc(w.name)}</b><span>★${stars}/${w.stages.length * 3}</span></div>
      <i class="bar"><s style="width:${cleared / w.stages.length * 100}%"></s></i>
      <div class="wc-foot"><span>ステージ ${cleared}/${w.stages.length}</span><span>マスター ${m}/${ids.length}</span></div>
    </button>`;
  }).join('')}`;
}
function world() {
  const w = worldOf(arg);
  if (!w) return map();
  return `<div class="page-title"><button class="back" data-act="tab" data-v="map">← マップ</button><h1>${esc(w.name)}</h1></div>
  <div class="path">${w.stages.map((s, i) => {
    const open = L.isUnlocked(w, i, S.stages), stars = S.stages[s.key] || 0;
    return `<button class="node ${s.boss ? 'boss' : ''} ${stars ? 'cleared' : ''} ${open && !stars ? 'current' : ''}" style="--x:${Math.sin(i * 1.1) * 32}%" ${open ? `data-act="stage" data-key="${esc(s.key)}"` : 'disabled'}>
      <b>${open ? (s.boss ? '👹' : s.no) : '🔒'}</b><span class="stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</span>
    </button>`;
  }).join('')}</div>`;
}

/* ================= プレイ ================= */
const BOSSES = ['👹', '👺', '🐲', '💀', '🦑', '🧟', '🤖', '👻', '🦂', '🐙'];
function startRun(mode, ids, extra = {}) {
  ids = ids.filter(id => qById.has(id));
  if (!ids.length) { toast('出題できる問題がありません'); return; }
  try { FX.sfx.tap(); } catch { }
  const buffs = L.buffsOf(S);
  run = {
    mode, queue: ids.map(id => ({ id, retry: 0 })), i: 0, combo: 0, maxCombo: 0, correct: 0, answered: 0,
    firstCorrect: 0, firstTotal: 0, xp: 0, gems: 0, buffs, guard: buffs.guard, hints: buffs.hint,
    feedback: null, removed: [], order: [0, 1, 2, 3], lv: L.levelInfo(S.xp).lv, ...extra,
  };
  if (mode === 'boss') { run.hp = 100; run.maxHearts = 3 + buffs.heart; run.hearts = run.maxHearts; run.len = ids.length; }
  if (mode === 'ta') { run.queue = L.shuffle(ids).map(id => ({ id, retry: 0 })); run.endAt = performance.now() + (L.TA_SECONDS + buffs.time) * 1000; }
  prepare();
  go('play');
  requestAnimationFrame(loop);
}
function prepare() {
  run.order = L.shuffle([0, 1, 2, 3]); run.removed = []; run.feedback = null;
  run.qStart = performance.now();
  if (run.mode === 'boss') run.qEnd = run.qStart + (L.BOSS_SECONDS + run.buffs.time) * 1000;
}
function loop() {
  if (view !== 'play' || !run) return;
  const now = performance.now();
  if (run.mode === 'ta') {
    const left = run.endAt - now, total = (L.TA_SECONDS + run.buffs.time) * 1000;
    const bar = document.querySelector('.timebar s'), sec = document.querySelector('.tsec');
    if (bar) bar.style.width = Math.max(0, left / total * 100) + '%';
    if (sec) sec.textContent = Math.max(0, Math.ceil(left / 1000));
    if (left <= 0) return finish(true);
  }
  if (run.mode === 'boss' && !run.feedback) {
    const left = run.qEnd - now, bar = document.querySelector('.qtimer s');
    if (bar) bar.style.width = Math.max(0, left / ((L.BOSS_SECONDS + run.buffs.time) * 1000) * 100) + '%';
    if (left <= 0) answer(null, true);
  }
  requestAnimationFrame(loop);
}
const curQ = () => qById.get(run.queue[run.i].id);
function promptHTML(q, fill) {
  const p = esc(q.prompt), re = /\(\s*\)|_{3,}/;
  const blank = fill != null ? `<span class="blank filled">${esc(fill)}</span>` : '<span class="blank">　?　</span>';
  return re.test(p) ? p.replace(re, blank) : p;
}
function playHTML() {
  const q = curQ(), f = run.feedback, fever = L.feverOf(run.combo);
  let top = '';
  if (run.mode === 'ta') top = `<div class="timebar"><s></s></div><b class="tsec">${L.TA_SECONDS}</b><span class="ta-score">✔ ${run.correct}</span>`;
  else if (run.mode === 'boss') top = `<div class="hearts">${'❤️'.repeat(Math.max(0, run.hearts))}${'🖤'.repeat(Math.max(0, run.maxHearts - run.hearts))}</div>`;
  else { const total = run.queue.length; top = `<div class="progress"><s style="width:${(run.i + (f ? 1 : 0)) / total * 100}%"></s></div><span class="count">${Math.min(run.i + 1, total)}/${total}</span>`; }
  const label = { stage: `ステージ ${run.stage?.no ?? ''}`, boss: 'BOSS', review: '復習', notebook: 'まちがいノート', ta: 'タイムアタック' }[run.mode];
  const retry = run.queue[run.i].retry > 0;
  return `<div class="play mode-${run.mode} fever-${fever}">
    <div class="play-top"><nav><button class="icon" data-act="quit" data-nav="home" aria-label="やめる">✕</button></nav>${top}
      <span class="combo-chip ${run.combo >= 3 ? 'hot' : ''}">${run.combo >= 2 ? `🔥${run.combo}` : ''}</span></div>
    ${run.mode === 'boss' ? `<div class="boss">
      <div class="boss-sprite">${BOSSES[(run.stage?.no ?? 0) % BOSSES.length]}</div>
      <div class="hp"><s style="width:${run.hp}%"></s><span>HP ${run.hp}</span></div>
      <div class="qtimer"><s></s></div></div>` : ''}
    <div class="qcard ${f ? (f.correct ? 'ok' : 'ng') : ''}">
      <div class="qmeta"><span>${esc(label)}</span><span>${esc(q.section || q.field)}</span>${retry ? '<span class="revenge">リベンジ</span>' : ''}</div>
      <p class="prompt">${promptHTML(q, f ? q.choices[q.answer] : null)}</p>
      ${q.hint ? `<p class="hint">💡 ${esc(q.hint)}</p>` : ''}
    </div>
    <div class="choices">${run.order.map((ci, k) => {
      let cls = 'choice';
      if (f) cls += ci === q.answer ? ' is-correct' : ci === f.choice ? ' is-wrong' : ' dim';
      if (run.removed.includes(ci)) cls += ' removed';
      return `<button class="${cls}" data-act="choose" data-i="${ci}" ${f || run.removed.includes(ci) ? 'disabled' : ''}><em>${'ABCD'[k]}</em>${esc(q.choices[ci])}</button>`;
    }).join('')}</div>
    ${!f && run.mode !== 'ta' ? `<div class="tools">
      <button data-act="unknown">🤔 わからない</button>
      <button data-act="hint" ${run.removed.length ? 'disabled' : ''}>✂️ 50:50 <small>${run.hints > 0 ? `無料×${run.hints}` : `💎${L.COST.hint}`}</small></button>
    </div>` : ''}
    ${f && run.mode !== 'ta' ? feedbackHTML(q, f) : ''}
    <div class="partner-mini ${f ? (f.correct ? 'hop' : 'sad') : ''}">${partnerEmoji()}</div>
  </div>`;
}
function feedbackHTML(q, f) {
  const sc = f.sc;
  const head = f.correct ? `⭕ 正解！${sc.fast ? ' ⚡FAST' : ''}` : f.timeout ? '⏰ 時間切れ…' : f.choice == null ? '🤔 ここで覚えよう' : '❌ ざんねん';
  const badges = f.correct ? `${sc.fever > 1 ? `<span class="b fever">FEVER ×${sc.fever}</span>` : ''}${sc.luck ? `<span class="b luck">${{ CRITICAL: 'CRITICAL ×2', JACKPOT: 'JACKPOT ×5', GOD: '神引き ×10' }[sc.luck]}</span>` : ''}<span class="b xp">+${sc.xp} XP</span><span class="b gem">💎+${sc.gems}</span>${f.dmg ? `<span class="b dmg">💥${f.dmg}ダメージ</span>` : ''}`
    : f.guarded ? '<span class="b guard">🛡 コンボガード発動</span>' : '';
  return `<div class="feedback ${f.correct ? 'ok' : 'ng'}">
    <div class="fb-head">${head}</div><div class="badges">${badges}</div>
    ${f.correct ? '' : `<p class="ans">正解：<b>${esc(q.choices[q.answer])}</b></p>`}
    ${q.explanation ? `<p class="exp">${nl(q.explanation)}</p>` : ''}
    ${q.translation ? `<p class="tr">${nl(q.translation)}</p>` : ''}
    <button class="primary full next" data-act="next">${nextLabel()}<i class="auto"></i></button>
  </div>`;
}
function nextLabel() {
  if (run.mode === 'boss') return run.hp <= 0 ? 'ボスを倒した！ ▶' : run.hearts <= 0 ? '結果へ ▶' : '次へ ▶';
  return run.i + 1 >= run.queue.length ? '結果へ ▶' : '次へ ▶';
}
function answer(choice, timeout = false) {
  if (!run || run.feedback) return;
  const entry = run.queue[run.i], q = qById.get(entry.id);
  const ms = performance.now() - run.qStart, correct = choice === q.answer, prevCombo = run.combo;
  S.q[q.id] = L.updateCard(S.q[q.id], correct, ms);
  let guarded = false;
  if (correct) run.combo++;
  else if (run.guard > 0 && run.combo > 0) { run.guard--; guarded = true; }
  else run.combo = 0;
  run.maxCombo = Math.max(run.maxCombo, run.combo); S.best.combo = Math.max(S.best.combo, run.combo);
  const sc = L.scoreAnswer({ correct, ms, combo: run.combo, buffs: run.buffs });
  S.xp += sc.xp; S.gems += sc.gems; run.xp += sc.xp; run.gems += sc.gems;
  run.answered++; if (correct) run.correct++;
  const t = S.totals; t.answered++; if (correct) t.correct++;
  if (sc.luck === 'CRITICAL') t.crits++; if (sc.luck === 'JACKPOT' || sc.luck === 'GOD') t.jackpots++;
  S.log[today()] = (S.log[today()] || 0) + 1;
  if (entry.retry === 0) { run.firstTotal++; if (correct) run.firstCorrect++; }
  let dmg = 0;
  if (run.mode === 'boss') {
    if (correct) { dmg = L.bossDamage(run.len, sc.speed, sc.mult / sc.fever); run.hp = Math.max(0, run.hp - dmg); }
    else { run.hearts--; run.queue.push({ id: q.id, retry: entry.retry + 1 }); }
  } else if (run.mode === 'ta') {
    if (!correct) run.endAt -= 5000;
  } else if (!correct && entry.retry === 0) run.queue.push({ id: q.id, retry: 1 });
  mission('answer'); if (correct) mission('correct'); if (correct && sc.fast) mission('fast'); mission('combo', run.combo);
  if (run.mode === 'review' || run.mode === 'notebook') mission('review');
  run.feedback = { choice, correct, ms, sc, guarded, dmg, prevCombo, timeout };
  // レベルアップ
  const lv = L.levelInfo(S.xp).lv; let lvUp = 0;
  if (lv > run.lv) { lvUp = lv; const g = 50 * (lv - run.lv); S.gems += g; run.gems += g; run.lv = lv; }
  save();
  render();
  answerFx(run.feedback, q);
  if (lvUp) setTimeout(() => levelUpFx(lvUp), sc.luck ? 1400 : 600);
  if (run.mode === 'ta') autoTimer = setTimeout(next, correct ? 280 : 1100);
  else if (correct && S.settings.autoNext) {
    const delay = sc.luck === 'JACKPOT' || sc.luck === 'GOD' || lvUp ? 2600 : 1400;
    document.querySelector('.next .auto')?.style.setProperty('--d', delay + 'ms');
    document.querySelector('.next')?.classList.add('counting');
    autoTimer = setTimeout(next, delay);
  }
}
const COMBO_WORDS = { 3: 'NICE!', 5: 'GREAT!!', 10: '🔥FEVER ×2', 15: 'AMAZING!!', 20: '⚡UNSTOPPABLE', 25: '💥FEVER ×3', 30: '👑GODLIKE', 40: '🚀BEYOND', 50: '🌈LEGENDARY' };
function answerFx(f, q) {
  const btn = document.querySelector('.choice.is-correct'), [bx, by] = FX.center(btn), sc = f.sc;
  if (f.correct) {
    sfx.correct(run.combo); FX.buzz(run.combo >= 10 ? [15, 30, 15] : 12);
    FX.burst(bx, by, Math.min(160, 25 + run.combo * 6), Math.min(2.2, .7 + run.combo * .06));
    FX.popup(`+${sc.xp} XP`, 'xp-float', 1000, bx, by - 30);
    if (run.mode === 'boss') { sfx.hit(); const b = document.querySelector('.boss-sprite'); b?.classList.add('hit'); const [x, y] = FX.center(b); FX.popup(`-${f.dmg}`, 'dmg-float', 900, x, y); if (run.hp <= 0) { setTimeout(() => { sfx.win(); FX.rain(160); FX.shake(2); }, 250); } }
    const word = COMBO_WORDS[run.combo] || (run.combo > 50 && run.combo % 10 === 0 ? '🌈LEGENDARY' : '');
    if (word) setTimeout(() => { sfx.combo(); FX.popup(`<b>${run.combo}</b><span>COMBO</span><em>${esc(word)}</em>`, 'combo-pop', 1300); if (run.combo >= 10) { FX.flash('#ffd34d55'); FX.shake(1); } }, 120);
    if (sc.luck === 'CRITICAL') setTimeout(() => { sfx.crit(); FX.flash('#6ef2ff66'); FX.popup('CRITICAL!<small>XP ×2</small>', 'luck-pop crit', 1200); }, 300);
    if (sc.luck === 'JACKPOT' || sc.luck === 'GOD') setTimeout(() => { sfx.jackpot(); FX.flash('#ffd34d99'); FX.shake(2); FX.rain(180); FX.popup(sc.luck === 'GOD' ? '神引き!!!<small>XP ×10 · 💎+100</small>' : 'JACKPOT!!<small>XP ×5 · 💎+20</small>', 'luck-pop jackpot', 2200); FX.buzz([40, 40, 40, 40, 120]); }, 300);
  } else {
    sfx.wrong(); FX.buzz([25, 35, 25]); FX.flash('#ff4d4d44'); FX.shake(1);
    if (f.guarded) { setTimeout(sfx.guard, 200); FX.popup('🛡 GUARD!<small>コンボは守られた</small>', 'luck-pop guard', 1300); }
    else if (f.prevCombo >= 5) FX.popup(`COMBO BREAK<small>${f.prevCombo}連鎖が途切れた…</small>`, 'break-pop', 1300);
    if (run.mode === 'boss') FX.popup(run.hearts > 0 ? `💔 のこり${run.hearts}` : '💔 ハートが尽きた…', 'break-pop', 1200);
  }
}
function levelUpFx(lv) {
  sfx.levelup(); FX.buzz([30, 50, 30, 50, 150]); FX.rain(160); FX.burst(innerWidth / 2, innerHeight * .4, 150, 1.8);
  FX.popup(`<span>LEVEL UP!</span><b>Lv.${lv}</b><small>ボーナス 💎+50</small>`, 'levelup-pop passive', 2600);
}
function next() {
  clearTimeout(autoTimer);
  if (!run || view !== 'play') return;
  if (run.mode === 'boss') {
    if (run.hp <= 0) return finish(true);
    if (run.hearts <= 0) return finish(false);
  }
  run.i++;
  if (run.mode === 'ta' && run.i >= run.queue.length) run.queue.push(...L.shuffle(run.queue.map(e => e.id)).map(id => ({ id, retry: 0 })));
  if (run.i >= run.queue.length) return finish(true);
  prepare(); render();
}
function useHint() {
  if (!run || run.feedback || run.removed.length) return;
  if (run.hints > 0) run.hints--;
  else if (S.gems >= L.COST.hint) S.gems -= L.COST.hint;
  else return toast(`ジェムが足りません（💎${L.COST.hint}）`);
  const q = curQ();
  run.removed = L.shuffle([0, 1, 2, 3].filter(i => i !== q.answer)).slice(0, 2);
  sfx.whoosh?.(); sfx.tick(); save(); render();
}
function finish(win) {
  clearTimeout(autoTimer);
  const r = run; run = null;
  const res = { mode: r.mode, win, correct: r.correct, answered: r.answered, maxCombo: r.maxCombo, xp: r.xp, gems: r.gems, rank: L.rankOf(r.correct, r.answered), stageKey: r.stage?.key, bonus: 0 };
  if (r.mode === 'stage' || r.mode === 'boss') {
    if (r.mode === 'boss' && !win) res.stars = 0;
    else {
      const stars = L.starsFor(r.mode, r), prev = S.stages[r.stage.key] || 0;
      res.stars = stars; res.prevStars = prev;
      if (stars > prev) { res.bonus = (prev === 0 ? (r.mode === 'boss' ? 60 : 20) : 0) + (stars - prev) * 10; S.stages[r.stage.key] = stars; }
      S.totals.stages++; if (r.mode === 'boss') S.totals.bosses++;
      mission('stage'); if (stars === 3) mission('star3');
    }
    S.lastWorld = r.stage.world;
  }
  if (r.mode === 'ta') { res.record = r.correct > S.best.ta; S.best.ta = Math.max(S.best.ta, r.correct); mission('ta', r.correct); }
  if (r.answered >= 3) res.streak = L.markStudy(S, today());
  S.gems += res.bonus;
  save();
  go('result', res);
  resultFx(res);
}

/* ================= 結果 ================= */
function resultHTML(res) {
  let title, big;
  if (res.mode === 'boss') { title = res.win ? 'BOSS 撃破！' : 'GAME OVER'; big = res.win ? starsHTML(res.stars) : '<div class="stamp lose">💀</div>'; }
  else if (res.mode === 'stage') { title = 'STAGE CLEAR!'; big = starsHTML(res.stars); }
  else if (res.mode === 'ta') { title = res.record ? '🎉 NEW RECORD!' : 'TIME UP!'; big = `<div class="ta-big"><b>${res.correct}</b><span>問 正解</span></div>`; }
  else { title = res.mode === 'review' ? '復習おわり！' : 'まちがいノート おわり！'; big = `<div class="stamp rank-${res.rank}">${res.rank}</div>`; }
  const [w, s] = res.stageKey ? stageByKey(res.stageKey) : [];
  const nxt = w && s && (res.stars > 0) ? w.stages[s.no] : null;
  return `<div class="result">
    <h1 class="r-title ${res.win === false ? 'lose' : ''}">${title}</h1>
    ${big}
    <div class="r-stats">
      <div><span>正解</span><b>${res.correct}/${res.answered}</b></div>
      <div><span>最大コンボ</span><b>${res.maxCombo}</b></div>
      <div><span>XP</span><b class="countup" data-to="${res.xp}">0</b></div>
      <div><span>ジェム</span><b>💎${res.gems + res.bonus}</b></div>
    </div>
    ${res.bonus ? `<p class="r-note">${res.prevStars ? '★更新ボーナス' : '初クリアボーナス'} 💎+${res.bonus}</p>` : ''}
    ${res.streak ? `<p class="r-note fire">🔥 ${res.streak.count}日連続！${res.streak.used ? `（フリーズ${res.streak.used}個使用）` : ''}</p>` : ''}
    <nav class="r-actions">
      ${nxt ? `<button class="primary full" data-act="stage" data-key="${esc(nxt.key)}">次のステージへ ▶${nxt.boss ? ' 👹' : ''}</button>` : ''}
      ${res.mode === 'stage' || res.mode === 'boss' ? `<button class="${nxt ? 'secondary' : 'primary'} full" data-act="stage" data-key="${esc(res.stageKey)}">もう一回</button>` : ''}
      ${res.mode === 'ta' ? '<button class="primary full" data-act="ta">もう一回</button>' : ''}
      <button class="secondary full" data-act="tab" data-v="home" data-nav="home">ホームへ</button>
    </nav>
  </div>`;
}
const starsHTML = n => `<div class="stars-big">${[1, 2, 3].map(i => `<span class="${i <= n ? 'on' : ''}" style="animation-delay:${i * .25}s">★</span>`).join('')}</div>`;
function resultFx(res) {
  FX.countUp(document.querySelector('.countup'), res.xp);
  if (res.win === false) { sfx.lose(); return; }
  if (res.stars) [1, 2, 3].forEach(i => i <= res.stars && setTimeout(() => { sfx.stamp(); FX.burst(innerWidth / 2 + (i - 2) * 70, 170, 40, 1); }, i * 250 + 100));
  else setTimeout(sfx.stamp, 200);
  if (res.stars === 3 || res.record || res.rank === 'S') setTimeout(() => { sfx.win(); FX.rain(150); }, 900);
}

/* ================= ガチャ ================= */
function gacha() {
  const pet = L.petById(S.partner), lv = S.pets[S.partner] || 0;
  const owned = L.PETS.filter(p => S.pets[p.id]).length;
  return `<div class="page-title"><h1>相棒ガチャ</h1><p>相棒を1体連れて行くと、能力でプレイを助けてくれる。かぶると成長（最大Lv${L.MAX_PET_LV}）。</p></div>
  <section class="panel gacha-panel">
    <div class="gem-big">💎 <b>${fmt(S.gems)}</b></div>
    <div class="capsule"><i></i></div>
    <div class="g-btns">
      <button class="secondary" data-act="pull" data-n="1" ${S.gems < L.COST.one ? 'disabled' : ''}>単発<small>💎${L.COST.one}</small></button>
      <button class="primary" data-act="pull" data-n="10" ${S.gems < L.COST.ten ? 'disabled' : ''}>10連<small>💎${L.COST.ten}・SR以上1体確定</small></button>
    </div>
    <p class="muted center">SSR以上確定まで あと${L.PITY - S.pity}回 ・ 排出率 N55% R30% SR11% SSR3.5% UR0.5%</p>
  </section>
  ${pet ? `<section class="panel partner-panel"><div class="pp-emoji">${pet.e}</div><div><span class="rar r-${pet.r}">${pet.r}</span><h3>${esc(pet.name)} <small>Lv.${lv}</small></h3><p>${esc(L.petBuffText(pet, lv))}</p></div></section>` : ''}
  <section class="panel"><div class="row-title"><h2>相棒ずかん</h2><span class="muted">${owned}/${L.PETS.length}</span></div>
    <p class="muted">タップで相棒にする</p>
    <div class="pet-grid">${L.PETS.map(p => {
      const l = S.pets[p.id] || 0;
      return `<button class="pet r-${p.r} ${l ? '' : 'locked'} ${S.partner === p.id ? 'on' : ''}" ${l ? `data-act="partner" data-id="${p.id}"` : 'disabled'}>
        <em>${p.r}</em><i>${l ? p.e : '？'}</i><span>${l ? esc(p.name) : '???'}</span>${l ? `<small>Lv.${l} ・ ${esc(L.petBuffText(p, l))}</small>` : ''}
      </button>`;
    }).join('')}</div></section>`;
}
function doPull(n) {
  let res;
  try { res = L.pull(S, n); } catch (e) { return toast(e.message); }
  save();
  const rank = r => L.RARITY_KEYS.indexOf(r);
  const best = res.reduce((b, r) => rank(r.pet.r) > rank(b.pet.r) ? r : b, res[0]).pet.r;
  const ov = document.createElement('div');
  ov.className = 'overlay gacha-ov';
  ov.innerHTML = `<div class="machine r-${best}"><div class="ball"></div><p>タップでスキップ</p></div>`;
  document.body.appendChild(ov);
  sfx.drum(); FX.buzz([20, 40, 20, 40, 20, 40]);
  let done = false;
  const reveal = () => {
    if (done) return; done = true;
    const col = L.RARITY[best].color;
    FX.flash(col === 'rainbow' ? '#ffffffaa' : col + '88');
    if (rank(best) >= 3) { sfx.jackpot(); FX.rain(220); FX.shake(2); FX.buzz([60, 40, 60, 40, 200]); }
    else if (best === 'SR') { sfx.crit(); FX.burst(innerWidth / 2, innerHeight / 2, 140, 1.6); }
    else sfx.coin();
    ov.innerHTML = `<div class="g-results ${n > 1 ? 'ten' : ''}">${res.map((r, i) => `<div class="g-card r-${r.pet.r}" style="animation-delay:${i * .09}s">
      <em>${r.pet.r}</em><i>${r.pet.e}</i><span>${esc(r.pet.name)}</span><small>${r.isNew ? 'NEW!' : r.refund ? `最大Lv 💎+${r.refund}` : `Lv.${r.lv}にUP`}</small></div>`).join('')}</div>
      <button class="primary g-close">OK</button>`;
    ov.querySelector('.g-close').onclick = () => { ov.remove(); render(); };
  };
  ov.addEventListener('click', e => { if (!done && !e.target.closest('.g-close')) reveal(); });
  setTimeout(reveal, 1500);
}

/* ================= 記録 ================= */
function stats() {
  const t = S.totals, ids = allIds(), m = L.mastered(S.q, ids), note = L.notebookIds(S.q, ids);
  const days = [...Array(35)].map((_, i) => L.dayKey(Date.now() - (34 - i) * 864e5));
  const lvl = n => !n ? 0 : n < 10 ? 1 : n < 30 ? 2 : n < 60 ? 3 : 4;
  return `<div class="page-title"><h1>記録</h1></div>
  <section class="panel stat-grid">
    <div><span>解いた問題</span><b>${fmt(t.answered)}</b></div>
    <div><span>正答率</span><b>${t.answered ? Math.round(t.correct / t.answered * 100) : 0}%</b></div>
    <div><span>マスター</span><b>${m}<small>/${ids.length}</small></b></div>
    <div><span>最長連続</span><b>🔥${S.streak.best}</b></div>
    <div><span>最大コンボ</span><b>${S.best.combo}</b></div>
    <div><span>TAベスト</span><b>${S.best.ta}</b></div>
    <div><span>ボス撃破</span><b>${t.bosses}</b></div>
    <div><span>CRITICAL</span><b>${t.crits}</b></div>
    <div><span>JACKPOT</span><b>${t.jackpots}</b></div>
  </section>
  <section class="panel"><h2>最近5週間</h2><div class="heat">${days.map(d => `<i class="h${lvl(S.log[d])}" title="${d}: ${S.log[d] || 0}問"></i>`).join('')}</div></section>
  <section class="panel"><h2>ワールド別マスター</h2>${worlds.map(w => { const ids = w.stages.flatMap(s => s.ids), k = L.mastered(S.q, ids); return `<div class="wm"><span>${esc(w.name)}</span><i class="bar"><s style="width:${k / ids.length * 100}%"></s></i><small>${k}/${ids.length}</small></div>`; }).join('')}
    <p class="muted">3回連続くらい正解して、間隔をあけても覚えていたら「マスター」。</p></section>
  <section class="panel"><div class="row-title"><h2>📕 まちがいノート</h2><span class="muted">${note.length}問</span></div>
    ${note.length ? `<button class="primary full" data-act="notebook">まちがいだけ解く</button>` : '<p class="muted">まちがえた問題がここにたまるよ</p>'}
    ${note.slice(0, 30).map(id => { const q = qById.get(id), c = S.q[id]; return `<div class="note"><p>${promptHTML(q, q.choices[q.answer])}</p><small>✕${c.ng} ・ ${esc(q.section || q.field)}</small></div>`; }).join('')}
  </section>`;
}

/* ================= 設定 ================= */
function settings() {
  const sw = (k, label, sub) => `<label class="switch"><span>${label}<small>${sub}</small></span><input type="checkbox" data-set="${k}" ${S.settings[k] ? 'checked' : ''}></label>`;
  const src = { starter: 'スターター問題（同梱）', custom: '読み込んだ問題', file: 'questions.json' }[bankSource];
  return `<div class="page-title"><h1>設定</h1></div>
  <section class="panel">
    ${sw('sound', '効果音', '正解音・コンボ音・ガチャ音')}
    ${sw('fx', 'エフェクト', '紙吹雪・フラッシュ・画面の揺れ')}
    ${sw('haptic', 'バイブ', '対応端末のみ')}
    ${sw('autoNext', '正解したら自動で次へ', 'まちがえたときは解説を読むまで止まる')}
  </section>
  <section class="panel"><h2>問題データ</h2>
    <p>いま使っている問題：<b>${src}</b>（${bank.length}問）</p>
    <p class="muted">JSON（id, field, section, prompt, choices[4], answer=0〜3, explanation, translation）か、CSV（id, field, section, prompt, choice1〜4, answer=1〜4, explanation, translation）を読み込めます。原作のバックアップJSONを読み込むと、学習記録・XP・ジェムを引き継ぎます。</p>
    <label class="file-btn">📂 ファイルを読み込む<input type="file" accept=".json,.csv,application/json,text/csv" data-file="import"></label>
    ${bankSource === 'custom' ? '<button class="secondary full" data-act="starter">スターター問題に戻す</button>' : ''}
  </section>
  <section class="panel"><h2>バックアップ</h2>
    <p class="muted">学習記録・ジェム・相棒・読み込んだ問題をまとめて1ファイルに保存／復元します。</p>
    <button class="secondary full" data-act="export">💾 バックアップを保存</button>
    <label class="file-btn">♻️ バックアップから復元<input type="file" data-file="restore"></label>
  </section>
  <section class="panel"><button class="danger full" data-act="reset">すべてのデータを消す</button></section>`;
}
async function importFile(file, mode) {
  try {
    const text = await file.text(), trimmed = text.trim();
    if (mode === 'restore' || /^\{/.test(trimmed)) {
      const j = JSON.parse(text);
      if (j.app === 'next-dopagaki') {
        if (!confirm('いまのデータをバックアップの内容で上書きします。よろしいですか？')) return;
        S = L.normalizeState(j.state);
        if (Array.isArray(j.bank) && j.bank.length) { localStorage.setItem(BANK_KEY, JSON.stringify(L.normalizeBank(j.bank))); }
        save(); await loadBank(); toast('復元しました'); return render();
      }
      if (j.app === 'next-stage-dopa') {
        const r = L.importOriginalBackup(S, j);
        if (r.custom.length) { const list = L.normalizeBank([...bank, ...r.custom.filter(c => !qById.has(String(c.id)))]); localStorage.setItem(BANK_KEY, JSON.stringify(list)); setBank(list, 'custom'); }
        save(); toast(`引っ越し完了：記録${r.cards}問・XP+${r.xp}・💎+${r.gems}`); return render();
      }
      if (mode === 'restore') throw Error('このアプリのバックアップファイルではありません');
    }
    const list = /^[\[{]/.test(trimmed) ? L.normalizeBank((j => Array.isArray(j) ? j : j.questions)(JSON.parse(text))) : L.csvToBank(text);
    localStorage.setItem(BANK_KEY, JSON.stringify(list));
    setBank(list, 'custom'); save();
    toast(`${list.length}問を読み込みました`); render();
  } catch (e) { toast('読み込めませんでした：' + (e.message || e)); }
}
function exportBackup() {
  const data = { app: 'next-dopagaki', v: 1, exportedAt: new Date().toISOString(), state: S, bank: bankSource === 'custom' ? bank : null };
  // Androidアプリ版では、アプリ側の保存ダイアログを使う
  if (window.NativeFiles?.save) return window.NativeFiles.save(`next-dopagaki-${today()}.json`, JSON.stringify(data));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
  a.download = `next-dopagaki-${today()}.json`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* ================= 操作 ================= */
function startStage(key) {
  const [w, s] = stageByKey(key);
  if (!s) return;
  S.lastWorld = w.id;
  if (s.boss) startRun('boss', L.bossIds(w, s), { stage: s });
  else startRun('stage', s.ids, { stage: s });
}
const actions = {
  tab: t => go(t.dataset.v),
  world: t => go('world', t.dataset.id),
  stage: t => startStage(t.dataset.key),
  review: () => startRun('review', L.dueIds(S.q, allIds()).slice(0, 15)),
  notebook: () => startRun('notebook', L.notebookIds(S.q, allIds()).slice(0, 15)),
  ta: () => startRun('ta', allIds()),
  choose: t => answer(Number(t.dataset.i)),
  unknown: () => answer(null),
  hint: useHint,
  next,
  quit: () => { if (run.mode === 'ta' || confirm('やめますか？（ここまでの記録とXPは保存されます）')) { const m = run.mode; if (m === 'ta') return finish(true); run = null; go('home'); } },
  claim: t => {
    const m = S.daily.list[Number(t.dataset.i)];
    if (!m || m.claimed || m.prog < m.goal) return;
    m.claimed = true; S.gems += L.MISSION_REWARD; save(); sfx.coin();
    const [x, y] = FX.center(t); FX.burst(x, y, 40, 1); render();
  },
  bonus: () => { if (S.daily.bonus) return; S.daily.bonus = true; S.gems += L.MISSION_ALL_BONUS; save(); sfx.levelup(); FX.rain(120); render(); },
  freeze: () => { if (S.freeze >= 2 || S.gems < L.COST.freeze) return; S.gems -= L.COST.freeze; S.freeze++; save(); sfx.coin(); toast('🧊 フリーズを買いました'); render(); },
  poke: t => { const p = L.petById(S.partner); sfx.tap(); t.classList.remove('hop'); void t.offsetWidth; t.classList.add('hop'); if (p) toast(`${p.e} ${p.line}`); },
  pull: t => doPull(Number(t.dataset.n)),
  partner: t => { S.partner = t.dataset.id; save(); sfx.coin(); render(); },
  starter: () => { if (!confirm('スターター問題に戻しますか？（学習記録は残ります）')) return; localStorage.removeItem(BANK_KEY); setBank(STARTER, 'starter'); render(); },
  export: exportBackup,
  reset: () => { if (!confirm('ジェム・相棒・学習記録をすべて消します。本当によろしいですか？')) return; localStorage.removeItem(KEY); localStorage.removeItem(BANK_KEY); location.reload(); },
};
$app.addEventListener('click', e => {
  const t = e.target.closest('[data-act]');
  if (t && !t.disabled) actions[t.dataset.act]?.(t, e);
});
$app.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.set) { S.settings[t.dataset.set] = t.checked; save(); FX.setOptions(S.settings); }
  if (t.dataset.file && t.files[0]) importFile(t.files[0], t.dataset.file);
});
document.addEventListener('keydown', e => {
  if (view !== 'play' || !run) return;
  if (run.feedback && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); next(); }
  const k = '1234'.indexOf(e.key) >= 0 ? '1234'.indexOf(e.key) : 'abcd'.indexOf(e.key.toLowerCase());
  if (!run.feedback && k >= 0 && !run.removed.includes(run.order[k])) answer(run.order[k]);
});

/* ================= 起動 ================= */
(async () => {
  await loadBank();
  ensureDaily();
  const bonus = L.checkLogin(S, today());
  save();
  render();
  if (bonus) setTimeout(() => {
    sfx.coin(); FX.rain(100);
    const el = FX.popup(`<span>${bonus.welcome ? '🎉 ようこそ！' : 'ログインボーナス'}</span><b>💎+${bonus.gems}</b><small>${bonus.welcome ? 'いきなり10連ガチャが引けるよ！' : `${bonus.count}日連続ログイン 🔥 明日はもっと増える`}</small><button class="primary">受け取る</button>`, 'levelup-pop', 0);
    el.querySelector('button').onclick = () => { el.remove(); render(); };
  }, 400);
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('./sw.js').catch(() => { });
})();
