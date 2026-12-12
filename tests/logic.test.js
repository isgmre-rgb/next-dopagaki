import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/logic.js';
import { STARTER } from '../js/questions.js';

const seq = (...v) => { let i = 0; return () => v[i++ % v.length]; };

test('スターター問題はすべて正しい形', () => {
  assert.deepEqual(L.normalizeBank(STARTER).length, STARTER.length);
  for (const q of STARTER) assert.equal(new Set(q.choices.map(c => c.toLowerCase())).size, 4, q.id);
});
test('ワールド分けとボス配置', () => {
  const w = L.buildWorlds(STARTER);
  assert.equal(w.length, 4);
  assert.deepEqual(w[0].stages.map(s => s.boss), [false, false, true]);
  assert.deepEqual(w[2].stages.map(s => s.boss), [false, false]);
  const big = L.buildWorlds(Array.from({ length: 50 }, (_, i) => ({ id: 'x' + i, field: 'F' })))[0];
  assert.equal(big.stages.length, 8);           // 端数2問は前のステージに合流
  assert.equal(big.stages.at(-1).ids.length, 8);
  assert.deepEqual(big.stages.map(s => s.boss), [false, false, false, true, false, false, false, true]);
  assert.equal(L.bossIds(big, big.stages[3], seq(0)).length, 10);
});
test('間隔反復: 正解で箱が上がり、不正解で0に戻る', () => {
  let c = L.updateCard(undefined, true, 3000, 0);
  assert.equal(c.box, 2); assert.equal(c.due, L.INTERVALS[2]);
  c = L.updateCard(c, true, 3000, 0); assert.equal(c.box, 3);
  c = L.updateCard(c, false, 3000, 0); assert.equal(c.box, 0); assert.equal(c.ng, 1);
  assert.deepEqual(L.dueIds({ a: { seen: 1, due: 5 }, b: { seen: 1, due: 50 } }, ['a', 'b', 'c'], 10), ['a']);
});
test('採点: フィーバーと運', () => {
  const s = L.scoreAnswer({ correct: true, ms: 0, combo: 10, rand: () => .5 });
  assert.equal(s.fever, 2); assert.equal(s.xp, (10 + 10 + 6) * 2); assert.equal(s.luck, '');
  assert.equal(L.scoreAnswer({ correct: true, ms: 9000, combo: 1, rand: () => .001 }).luck, 'GOD');
  assert.equal(L.scoreAnswer({ correct: false, ms: 0, combo: 0 }).xp, 0);
  assert.ok(L.bossDamage(6, 0, 1) * 6 >= 100);
});
test('連続記録とフリーズ', () => {
  const S = L.freshState();
  L.markStudy(S, '2026-12-01'); L.markStudy(S, '2026-12-02');
  assert.equal(S.streak.count, 2);
  S.freeze = 1; L.markStudy(S, '2026-12-04');
  assert.equal(S.streak.count, 3); assert.equal(S.freeze, 0);
  L.markStudy(S, '2026-12-07'); assert.equal(S.streak.count, 1);
  assert.equal(L.currentStreak(S, '2026-12-09'), 0);
});
test('ログインボーナスとミッション', () => {
  const S = L.freshState();
  assert.equal(L.checkLogin(S, '2026-12-01').welcome, true);
  assert.equal(L.checkLogin(S, '2026-12-01'), null);
  assert.equal(L.checkLogin(S, '2026-12-02').count, 2);
  const d = L.makeDaily('2026-12-01', { hasSeen: false }, seq(.1, .5, .9, .3));
  assert.equal(d.list.length, 3);
  assert.ok(!d.list.some(m => m.id === 'review'));
  d.list[0] = { id: 'combo', goal: 5, prog: 0 };
  L.bumpMission(d, 'combo', 3); L.bumpMission(d, 'combo', 1);
  assert.equal(d.list[0].prog, 3);
  assert.equal(L.bumpMission(d, 'combo', 6).length, 1);
});
test('ガチャ: 10連のSR確定・天井・最大Lvの還元', () => {
  const S = L.freshState(); S.gems = 10000;
  const r = L.pull(S, 10, () => 0);            // 全部N…のはずが最後はSR以上
  assert.ok(['SR', 'SSR', 'UR'].includes(r[9].pet.r));
  assert.equal(S.gems, 10000 - L.COST.ten + r.reduce((a, x) => a + x.refund, 0));
  S.pity = L.PITY - 1;
  assert.ok(['SSR', 'UR'].includes(L.pull(S, 1, () => 0)[0].pet.r));
  assert.equal(S.pity, 0);
  assert.throws(() => L.pull({ ...L.freshState(), gems: 0 }, 1));
});
test('CSVと原作バックアップの取り込み', () => {
  const csv = 'id,field,section,prompt,choice1,choice2,choice3,choice4,answer,explanation\n1,時制,P1,"He ( ) ""fast"".",a,b,c,d,2,解説';
  const b = L.csvToBank(csv);
  assert.equal(b[0].answer, 1); assert.equal(b[0].prompt, 'He ( ) "fast".');
  const S = L.freshState();
  const r = L.importOriginalBackup(S, { app: 'next-stage-dopa', state: { xp: 500, dopa: { gems: 70 }, stats: { 1: { attempts: 3, correct: 3, wrong: 0, mastery: 'いける', lastAt: 1 } } } });
  assert.equal(r.cards, 1); assert.equal(S.q['1'].box, 3); assert.equal(S.xp, 500); assert.equal(S.gems, 70);
});
