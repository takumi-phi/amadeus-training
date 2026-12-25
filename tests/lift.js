// 計算・集計・CSVの単体試験（ブラウザ不要）: node tests/lift.js。値はすべて架空
const {ok, finish} = require('./helpers.js');
(async () => {
  const L = await import('../js/lift.js'), {SEEDS} = await import('../js/seed.js'), {NORMALIZE, PARTS, normalizeSettings} = await import('../js/schema.js');
  const near = (a, b) => Math.abs(a - b) < .06;
  ok(L.e1rm({kg: 100, reps: 1, rpe: 10, load: 'バーベル'}) === 100, '1回・RPE10 はその重量');
  ok(near(L.e1rm({kg: 100, reps: 5, rpe: null, load: 'バーベル'}), 112.5), 'RPEなしは余力0（100×5 → 112.5）');
  ok(near(L.e1rm({kg: 100, reps: 3, rpe: 8, load: 'バーベル'}), 112.5), 'RPE8は余力2回を足す（100×3@8 ＝ 100×5@10）');
  ok(L.e1rm({kg: 60, reps: 13, rpe: null, load: 'バーベル'}) === null && L.e1rm({kg: 20, reps: 5, rpe: 9, load: '追加重量'}) === null, '高回数と追加重量は推定しない');
  ok(JSON.stringify(L.loadOf('追加重量', 0)) === '{"load":"自重","kg":null}' && L.loadOf('追加重量', 10).kg === 10, '追加0kgは自重（重量なし）になる');

  let n = 0; const T = Date.parse('2026-12-01T21:00:00+09:00');
  const S = (sessionId, exId, kg, reps, o = {}) => ({id: 's' + ++n, sessionId, exId, block: 'b', at: new Date(T + (o.day || 0) * 864e5 + n * 6e4).toISOString(), name: exId, master: 'M-' + exId, variation: '', load: kg == null ? '自重' : 'バーベル', kind: 'work', kg, reps, rpe: null, plan: {reps, sets: 3}, note: '', ...o});
  const sessions = [{id: 'A', started: new Date(T).toISOString(), ended: '', note: ''}, {id: 'B', started: new Date(T + 2 * 864e5 + 3.5 * 3600e3).toISOString(), ended: '', note: ''}];
  const sets = [S('A', 'bp-comp', 60, 5, {kind: 'warm'}), S('A', 'bp-comp', 100, 3), S('A', 'bp-comp', 100, 3), S('A', 'bp-comp', 100, 3, {rpe: 8}), S('A', 'bp-dips', null, 10), S('A', 'sq-high', 120, 1, {kind: 'top', plan: {reps: 1, sets: 1}}), S('B', 'bp-comp', 102.5, 3, {day: 2.15})];
  const ex = id => SEEDS.find(e => e.id === id);
  ok(L.previous(sets, 'bp-comp', 'B').length === 3 && L.previous(sets, 'bp-comp', 'B').every(s => s.exId === 'bp-comp' && s.sessionId === 'A'), '前回は同じ種目だけ・ウォームアップを除く（TR01）');
  ok(L.startKg(sets, ex('bp-comp'), 'B', 3) === 102.5 && L.startKg(sets, ex('bp-comp'), 'C', 3) === 102.5 && L.startKg([], ex('bp-comp'), '', 3) === 20, '最初の重量は今回→前回→バーだけの順');
  const r = L.review(sessions, sets, SEEDS, '2026-11-30', 4), part = k => r.parts.find(p => p.name === k).n;
  ok(r.count === 2 && r.sets === 6 && r.volume === 1327.5, '週のセット数とVolume（TR07）');
  ok(near(part('胸'), 4 + .8) && near(part('四頭'), 1) && near(part('三頭'), 2 + .8), 'Effective Sets ＝ セット数×部位係数（TR07）');
  ok(L.review(sessions, [...sets, S('A', '消えた種目', 50, 5)], SEEDS, '2026-11-30', 4).unknown === 1, '係数の分からないセットは数えて知らせる');
  const tr = L.trend(sessions, sets, 'bp-comp', 4);
  ok(tr.length === 2 && near(tr[0].v, 112.5) && tr[1].day === '2026-12-03', '推移は回ごとの最高値、0時半の回は前日に入る');
  const rows = L.recordsCSV(sessions, sets, 4).trim().split('\r\n');
  ok(rows[1] === 'M-bp-comp,2026-12-01,100,3,2,,No,バーベル,,,600,' && rows[2] === 'M-bp-comp,2026-12-01,100,3,1,8,No,バーベル,,,300,', '同じ条件だけをまとめ、RPE未記入は空のまま（TR05の列）');
  ok(rows.length === 6 && rows[3] === 'M-bp-dips,2026-12-01,,10,1,,No,自重,,自重,,' && rows[4] === 'M-sq-high,2026-12-01,120,1,1,,Yes,バーベル,,,120,120', '自重は重量が空、Top set に推定1RM');
  ok(L.setsCSV(sessions, sets, 4).trim().split('\r\n').length === 8, '1セット1行のCSVはウォームアップも含む');
  ok(L.setsCSV(sessions, [S('A', 'x', 1, 1, {note: '=1+1'})], 4).includes("'=1+1"), 'CSVに式を入れない');
  const life = L.lifeCSV([{id: 'Z', started: '2026-12-01T14:30:00.000Z', ended: '2026-12-01T15:20:00.000Z'}], [], '筋トレ').trim().split('\r\n');
  ok(life.length === 3 && life[1] === '筋トレ,2026-12-01 23:30:00,2026-12-02 00:00:00,1800', 'Life Log のCSVは0時で分かれる');

  ok(SEEDS.length === new Set(SEEDS.map(e => e.id)).size && SEEDS.every(e => JSON.stringify(NORMALIZE.exercises(e)) === JSON.stringify(e) && e.coef.length === PARTS.length), '最初の種目の形が正しい');
  const bad = (k, x) => { try { NORMALIZE[k](x); return false; } catch { return true; } };
  ok(bad('sets', {id: 'x', at: 'x'}) && bad('sessions', {id: 'x'}) && bad('exercises', {id: 'x', name: 'a', lifts: ['XX']}), '壊れた記録は受け取らない');
  ok(NORMALIZE.sets({...sets[1], rpe: 8.3}).rpe === null && normalizeSettings({limit: 5}).limit === 60, '範囲外の値は既定か未記入に戻す');
  finish();
})();
