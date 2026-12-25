// データの形。JSONバックアップの schema 版番号もここで管理する。
// 記録はリポジトリに入れない（端末のIndexedDBとJSONバックアップだけに置く）。
import {isDate} from './merge.js';
import {DEFAULTS, LIMITS, LIFTS, KINDS, RPES} from './config.js';

export const APP = 'amadeus-training';
export const SCHEMA = 1;            // JSONバックアップの形式版。形を変えたら上げ、migrate() に変換を足す
export const DB_NAME = 'amadeus-training';
export const DB_VERSION = 1;        // IndexedDBの版。ストアを増やしたら上げる
export const STORES = ['exercises', 'sessions', 'sets']; // バックアップ・統合の対象
export const BACKUP_WARN_DAYS = 7;  // 最終書き出しからこの日数を超えたら警告
export const PARTS = ['胸', '三頭', '前肩', '広背筋', '上背部', '後肩', '二頭', '四頭', 'ハム', '臀部', '脊柱起立筋'];
export const LOADS = ['バーベル', 'ダンベル片手', '追加重量', '自重', 'マシン', 'その他'];   // Training Records の負荷種別と同じ

export const uid = () => crypto.randomUUID();
export const now = () => new Date().toISOString();

const str = v => typeof v === 'string' ? v : '';
const num = (v, lo, hi, or) => Number.isFinite(v) && v >= lo && v <= hi ? v : or;
const int = (v, lo, hi, or) => Number.isInteger(v) && v >= lo && v <= hi ? v : or;
const base = x => {
  if (!x || typeof x !== 'object' || typeof x.id !== 'string' || !x.id) throw Error('IDがない');
  return {id: x.id, created: isDate(x.created) ? x.created : '', updated: isDate(x.updated) ? x.updated : ''};
};
const planOf = p => ({reps: int(p?.reps, 1, 100, 3), sets: int(p?.sets, 1, 20, 3)});

// 種目：画面の分類 lifts（複数可）と、集計・Notion用の master（Exercise Master の種目名）を分けて持つ
export function normalizeExercise(x) {
  const e = base(x);
  e.name = str(x.name).trim();
  if (!e.name) throw Error('種目名がない');
  const ids = LIFTS.map(l => l[0]);
  e.lifts = Array.isArray(x.lifts) ? ids.filter(l => x.lifts.includes(l)) : [];
  if (!e.lifts.length) throw Error('分類がない');
  e.master = str(x.master).trim() || e.name; e.variation = str(x.variation).trim();
  e.load = LOADS.includes(x.load) ? x.load : 'その他';
  e.plan = planOf(x.plan);
  e.step = num(x.step, .25, 50, 2.5); e.rest = int(x.rest, 0, 1800, 180);
  e.coef = PARTS.map((_, i) => num(x.coef?.[i], 0, 2, 0));
  e.order = num(x.order, 0, 1e15, 999); e.hidden = x.hidden === true;
  return e;
}

// トレーニング1回。ended が空なら終わりの操作をしていない（表示では最後のセットの時刻を使う）
function normalizeSession(x) {
  const s = base(x);
  if (!isDate(x.started)) throw Error('開始時刻がない');
  s.started = x.started; s.ended = isDate(x.ended) && x.ended >= x.started ? x.ended : ''; s.note = str(x.note);
  return s;
}

// 1セット1件。plan は予定、kg・reps は実績。測っていない値は null のまま残し、補わない。
// name・master・variation・load は記録したときの写し（種目を直しても過去は変わらない）。block は同じ組のセットを束ねる
function normalizeSet(x) {
  const s = base(x);
  if (!isDate(x.at) || !str(x.sessionId) || !str(x.exId)) throw Error('セットの形が不正');
  s.sessionId = x.sessionId; s.exId = x.exId; s.block = str(x.block); s.at = x.at;
  s.name = str(x.name) || x.exId; s.master = str(x.master) || s.name; s.variation = str(x.variation);
  s.load = LOADS.includes(x.load) ? x.load : 'その他';
  s.kind = KINDS.some(k => k[0] === x.kind) ? x.kind : 'work';
  s.kg = num(x.kg, 0, 999, null); s.reps = int(x.reps, 0, 100, null);
  if (s.reps === null) throw Error('回数がない');
  s.rpe = RPES.includes(x.rpe) ? x.rpe : null;
  s.plan = planOf(x.plan); s.note = str(x.note);
  return s;
}
export const NORMALIZE = {exercises: normalizeExercise, sessions: normalizeSession, sets: normalizeSet};

// 設定：範囲の外や壊れた値は既定に戻す
export function normalizeSettings(x) {
  const c = {...DEFAULTS}, v = x && typeof x === 'object' ? x : {};
  for (const [k, [lo, hi]] of Object.entries(LIMITS)) c[k] = int(v[k], lo, hi, c[k]);
  for (const k of ['sound', 'awake']) if (typeof v[k] === 'boolean') c[k] = v[k];
  c.act = str(v.act).trim() || DEFAULTS.act;
  return c;
}

// 古い schema のバックアップを現在の形へ変換する
export function migrate(data) {
  if (data.schema === SCHEMA) return data;
  throw Error('対応していない形式版です（schema ' + data.schema + '）');
}
