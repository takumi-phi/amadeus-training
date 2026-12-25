// 重量・回数の計算と集計、CSV（純粋関数）。DOMにもIndexedDBにも依存しない
import {PARTS} from './schema.js';
import {lifeDay, jstDate, jstDateTime, jstMidnight, addDays} from './time.js';

const round = (n, d = 1) => Math.round(n * 10 ** d) / 10 ** d;
export const fmtKg = n => String(round(n, 2));
export const byTime = (a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id);
export const isWork = s => s.kind !== 'warm';     // 集計に入れるセット

// 推定1RM（Brzycki式。RPEがあれば余力 10-RPE 回を足す）。RPEなしは余力0として計算するので控えめに出る。
// 体重を含まない追加重量・自重と、12回を超えるものは推定しない
export function e1rm({kg, reps, rpe, load}) {
  if (!kg || !reps || load === '追加重量' || load === '自重') return null;
  const x = reps + (rpe == null ? 0 : 10 - rpe);
  return x > 12 ? null : round(kg * 36 / (37 - x));
}
// 重量×回数。重量のないもの（自重）は 0 ではなく「なし」
export const volume = s => s.kg == null ? null : s.kg * s.reps;
export const sumVolume = list => list.reduce((a, s) => a + (volume(s) || 0), 0);

// 追加重量の種目で 0kg のときは自重として、重量を空にして記録する（既存の Training Log の規約）
export const loadOf = (load, kg) => load === '自重' || load === '追加重量' && !kg ? {load: '自重', kg: null} : {load, kg};
export const kgText = s => s.kg == null ? '自重' : (s.load === '追加重量' ? '+' : '') + fmtKg(s.kg) + 'kg';
export const setText = s => kgText(s) + ' × ' + s.reps + (s.rpe == null ? '' : ' @' + s.rpe);

// 前回：いま行っているトレーニングより前で、その種目をした最後の1回のセット（ウォームアップを除く）
export function previous(sets, exId, sessionId = '') {
  const list = sets.filter(s => s.exId === exId && isWork(s) && s.sessionId !== sessionId).sort(byTime);
  const last = list[list.length - 1];
  return last ? list.filter(s => s.sessionId === last.sessionId) : [];
}
// 最初に表示する重量：今回すでに行っていればその重量、なければ前回の同じ回数の組、なければ前回の最後のセット
export function startKg(sets, ex, sessionId, reps) {
  const now = sets.filter(s => s.exId === ex.id && s.sessionId === sessionId && isWork(s)).sort(byTime);
  const prev = previous(sets, ex.id, sessionId), same = prev.filter(s => s.plan.reps === reps);
  const from = now.length ? now : same.length ? same : prev;
  if (from.length) return from[from.length - 1].kg ?? 0;
  return ex.load === 'バーベル' ? 20 : 0;       // 初めての種目はバーだけの重さから
}
// 続けて行った同じ条件のセットをまとめる：[{...set, count}]
export function group(sets) {
  const out = [], key = s => JSON.stringify([s.sessionId, s.exId, s.name, s.master, s.variation, s.load, s.kg, s.reps, s.rpe, s.kind, s.note]);
  for (const s of [...sets].sort(byTime)) {
    const last = out[out.length - 1];
    if (last && key(last) === key(s)) last.count++; else out.push({...s, count: 1});
  }
  return out;
}
export const summary = list => group(list).map(g => setText(g) + (g.count > 1 ? ' × ' + g.count + 'セット' : '')).join('、');

export const endOf = (ses, sets) => ses.ended || sets.filter(s => s.sessionId === ses.id).sort(byTime).pop()?.at || ses.started;
export const secOf = (ses, sets) => Math.max(0, Math.round((Date.parse(endOf(ses, sets)) - Date.parse(ses.started)) / 1000));

// 週の集計（生活日。日をまたいでもトレーニングを始めた日に入れる）。
// 部位別 Effective Sets ＝ セット数 × 種目の部位係数（いまの係数で数え直す。Notion の Rollup と同じ）
export function review(sessions, sets, exercises, from, h) {
  const to = addDays(from, 6), inWeek = sessions.filter(s => { const d = lifeDay(s.started, h); return d >= from && d <= to; });
  const ids = new Set(inWeek.map(s => s.id)), list = sets.filter(s => ids.has(s.sessionId) && isWork(s));
  const coef = new Map(exercises.map(e => [e.id, e.coef])), parts = PARTS.map(name => ({name, n: 0}));
  let unknown = 0;
  for (const s of list) { const c = coef.get(s.exId); if (c) c.forEach((v, i) => { parts[i].n += v; }); else unknown++; }
  for (const p of parts) p.n = round(p.n, 2);
  return {count: inWeek.length, sec: inWeek.reduce((a, s) => a + secOf(s, sets), 0), sets: list.length, volume: round(sumVolume(list)), parts, unknown};
}

// 推移：トレーニングごとに、その種目で推定1RMが最も高かったセット
export function trend(sessions, sets, exId, h) {
  const best = new Map();
  for (const s of sets) {
    if (s.exId !== exId || !isWork(s)) continue;
    const v = e1rm(s); if (v == null) continue;
    if (!best.has(s.sessionId) || v > best.get(s.sessionId).v) best.set(s.sessionId, {v, set: s});
  }
  return sessions.filter(s => best.has(s.id)).map(s => ({at: Date.parse(s.started), day: lifeDay(s.started, h), ...best.get(s.id)})).sort((a, b) => a.at - b.at);
}

// ---- CSV ----
const cell = v => { v = v == null ? '' : String(v); if (/^[=+\-@\t]/.test(v) && Number.isNaN(+v)) v = "'" + v; return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
const csv = rows => rows.map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
const KIND = {warm: 'ウォームアップ', work: 'ワーク', top: 'Top set', back: 'バックオフ'};

// Notion の Training Records と同じ列。1行＝同じ条件のセット群。ウォームアップは入れない（部位別の集計を狂わせないため）
export function recordsCSV(sessions, sets, h) {
  const day = new Map(sessions.map(s => [s.id, lifeDay(s.started, h)]));
  const rows = group(sets.filter(s => isWork(s) && day.has(s.sessionId))).map(g => {
    const top = g.kind === 'top', memo = [g.load === '自重' && '自重', g.kind === 'back' && 'バックオフ', g.note].filter(Boolean).join('・'), v = volume(g);
    return [g.master, day.get(g.sessionId), g.kg, g.reps, g.count, g.rpe, top ? 'Yes' : 'No', g.load, g.variation, memo, v == null ? null : round(v * g.count, 2), top ? e1rm(g) : null];
  });
  return csv([['種目', '日付', '重量kg', 'Reps', 'Sets', 'RPE', 'Top set', '負荷種別', 'バリエーション', 'メモ', 'Volume', 'e1RM'], ...rows]);
}
// 解析用。1行＝1セットで、予定・時刻・IDも残す
export function setsCSV(sessions, sets, h) {
  const by = new Map(sessions.map(s => [s.id, s]));
  return csv([['session_id', 'set_id', 'block_id', '生活日', '実施日時(JST)', '種目ID', '種目', '種目マスター', 'バリエーション', '負荷種別', '区分', '予定Reps', '予定Sets', '重量kg', 'Reps', 'RPE', 'メモ'],
    ...[...sets].sort(byTime).map(s => [s.sessionId, s.id, s.block, lifeDay(by.get(s.sessionId)?.started || s.at, h), jstDateTime(Date.parse(s.at)), s.exId, s.name, s.master, s.variation, s.load, KIND[s.kind], s.plan.reps, s.plan.sets, s.kg, s.reps, s.rpe, s.note])]);
}
// Life Log・Tempo と同じ列。日本時間0時で分ける
export function lifeCSV(sessions, sets, act) {
  const rows = [];
  for (const x of sessions) {
    let s = Math.floor(Date.parse(x.started) / 1000) * 1000; const end = Math.floor(Date.parse(endOf(x, sets)) / 1000) * 1000;
    while (s < end) { const stop = Math.min(end, jstMidnight(addDays(jstDate(s), 1))); rows.push([s, stop]); s = stop; }
  }
  rows.sort((a, b) => a[0] - b[0]);
  return csv([['活動', '開始日時(JST)', '終了日時(JST)', '秒数'], ...rows.map(([a, b]) => [act, jstDateTime(a), jstDateTime(b), (b - a) / 1000])]);
}
