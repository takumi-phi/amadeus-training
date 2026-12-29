import * as store from './store.js';
import * as backup from './backup.js';
import * as signal from './signal.js';
import * as L from './lift.js';
import {uid, normalizeSettings, normalizeExercise, PARTS, LOADS} from './schema.js';
import {SEEDS} from './seed.js';
import {VERSION, SPLASH, BRANCH, LOG_COUNT, TREND_COUNT, LOCK_MS, STALE_MS, LIFTS, PRESETS, RPES, KINDS, DEFAULTS, LIMITS} from './config.js';
import {lifeDay, jstTime, addDays, mondayOf, dayLabel, md, fmtDur, fmtClock} from './time.js';

const $ = id => document.getElementById(id);
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const wait = ms => new Promise(r => setTimeout(r, ms));
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
const svg = (tag, attrs, text) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (text != null) e.textContent = text; return e; };
const status = (s, warn = false) => { $('status').textContent = s; $('status').className = 'status' + (warn ? ' warn' : ''); };
const options = (sel, list, value) => { sel.replaceChildren(...list.map(([v, t]) => new Option(t, v))); if (value != null) sel.value = value; };
const link = (name, id) => '#' + name + '/' + encodeURIComponent(id);
const KIND = Object.fromEntries(KINDS);
// 全角数字や「,」で打っても読めるようにする。数でなければ NaN
const toNum = v => { const s = v.normalize('NFKC').replace(',', '.').trim(); return s === '' ? NaN : +s; };

let cfg = normalizeSettings(null);
const today = () => lifeDay(Date.now(), cfg.dayStart);
const save = async (name, rec) => { if (!await store.put(name, rec)) throw Error('保存できませんでした'); await backup.markChanged(); };

// Artifact では confirm() が使えないので、画面の中で確かめる
function ask(msg, yes = '削除') {
  $('askMsg').textContent = msg; $('askYes').textContent = yes;
  $('ask').returnValue = '';
  $('ask').showModal(); $('askNo').focus();
  return new Promise(r => $('ask').addEventListener('close', () => r($('ask').returnValue === 'yes'), {once: true}));
}
$('askYes').onclick = () => $('ask').close('yes');
$('askNo').onclick = () => $('ask').close('');

// ---- 画面切り替え ------------------------------------------------------
function show(name) {
  for (const s of document.querySelectorAll('.screen')) {
    const on = s.dataset.screen === name;
    if (on && s.hidden) { s.hidden = false; s.classList.remove('entering'); void s.offsetWidth; s.classList.add('entering'); scrollTo(0, 0); }
    else if (!on) s.hidden = true;
  }
}
const RENDER = {home: renderHome, lift: renderLift, set: renderSet, edit: renderEdit, menu: () => {}, log: renderLog, session: renderSession, review: renderReview, export: renderExport, exercise: renderExercise, config: renderConfig};
let screen = 'home', arg = '', routeSeq = 0;
// 起動直後（ハッシュなし）は種目の分類。遷移が重なったら最後の遷移だけを表示する
async function route() {
  const seq = ++routeSeq;
  const hash = location.hash, i = hash.indexOf('/'), name = hash.slice(1, i < 0 ? undefined : i);
  arg = ''; try { arg = i < 0 ? '' : decodeURIComponent(hash.slice(i + 1)); } catch {}
  delete document.body.dataset.route;
  resetBranches();
  screen = Object.hasOwn(RENDER, name) ? name : 'home';
  const found = await RENDER[screen](arg);
  if (seq !== routeSeq) return;
  if (found === false) { location.hash = {session: '#log', edit: '#log', exercise: '#config'}[screen] || '#'; return; }
  show(screen);
  if (screen === 'review') drawTrend();      // 幅が決まってから描く
  if (screen === 'menu') $('branches').querySelector('.branch').focus({preventScroll: true});
  signal.awake(cfg.awake && screen === 'set');
  await renderAlert();
  if (seq === routeSeq) document.body.dataset.route = location.hash;   // 試験用：描画が終わった印
}

// ---- A-UI-02 Branch Resolve（Amadeus と同じ） ------------------------------
let resolving = false;
const NAVS = [$('lifts'), $('branches')];
$('lifts').append(...LIFTS.map(([id, name]) => { const b = el('button', null, 'branch'); b.dataset.to = 'lift/' + id; b.append(el('b', id), el('span', name)); return b; }));
function resetBranches() {
  resolving = false;
  for (const n of NAVS) { n.classList.remove('resolving'); for (const x of n.children) { x.classList.remove('chosen'); x.style.removeProperty('--dx'); x.style.removeProperty('--dy'); } }
}
async function resolveBranch(nav, btn) {
  if (resolving) return;                 // 連打・二重遷移を防ぐ
  resolving = true;
  const from = location.hash, box = nav.getBoundingClientRect(), r = btn.getBoundingClientRect();
  if (!reduced.matches) {
    btn.style.setProperty('--dx', (box.left + box.width / 2 - (r.left + r.width / 2)) + 'px');
    btn.style.setProperty('--dy', (box.top + box.height / 2 - (r.top + r.height / 2)) + 'px');
  }
  btn.classList.add('chosen');
  nav.classList.add('resolving');
  await wait(reduced.matches ? 80 : BRANCH.fadeMs + 120);
  if (location.hash === from) location.hash = '#' + btn.dataset.to;   // 待つ間に別の画面へ移っていたら何もしない
}
for (const nav of NAVS) {
  nav.addEventListener('click', e => { const b = e.target.closest('.branch'); if (b) resolveBranch(nav, b); });
  nav.addEventListener('keydown', e => {
    const list = [...nav.children], i = list.indexOf(document.activeElement);
    const step = {ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1}[e.key];
    if (i < 0 || !step || resolving) return;
    e.preventDefault(); list[(i + step + list.length) % list.length].focus();
  });
}

// ---- 進行中のトレーニング ---------------------------------------------------
// どの回が進行中かは meta の active に置く。操作は1つずつ順に行い、毎回保存済みの状態から始める
let chain = Promise.resolve();
const inOrder = fn => { const p = chain.then(fn); chain = p.catch(() => {}); return p; };
const guard = p => p.catch(e => { status('保存できませんでした。もう一度押してください（' + e.message + '）', true); });

async function getActive() {
  const id = await store.getMeta('active'), s = id && await store.get('sessions', id);
  if (!s || s.ended) return null;
  const sets = (await store.getAll('sets')).filter(x => x.sessionId === id).sort(L.byTime);
  const last = sets.length ? sets[sets.length - 1].at : s.started;
  if (Date.now() - Date.parse(last) > STALE_MS) { await close(s, sets, last); return null; }
  return {...s, sets};
}
async function close(s, sets, at) {
  if (sets.length) await save('sessions', {id: s.id, created: s.created, started: s.started, ended: at > s.started ? at : s.started, note: s.note});
  else { await store.remove('sessions', s.id); await backup.markChanged(); }   // セットのない回は残さない
  await store.setMeta('active', '');
}
// 終える：最後のセットから30分以上たっていたら、押した時刻ではなく最後のセットの時刻で終える
const endSession = () => guard(inOrder(async () => {
  const a = await getActive();
  if (!a) { await route(); return; }
  const last = a.sets.length ? a.sets[a.sets.length - 1].at : '', now = Date.now();
  await close(a, a.sets, last && now - Date.parse(last) > 30 * 60e3 ? last : new Date(now).toISOString());
  if (a.sets.length) { status('トレーニングを終えました'); location.hash = link('session', a.id); } else { status('セットがないので記録しません'); await route(); }
}));

// ---- 種目を選ぶ ------------------------------------------------------------
const sorted = list => list.sort((a, b) => a.order - b.order || a.created.localeCompare(b.created));
// 全種目の一覧：SBD の分類順、その中は種目の順。分類が複数なら先に来る方に置く
const liftRank = e => LIFTS.findIndex(l => e.lifts.includes(l[0]));
const sortedSBD = list => sorted(list).sort((a, b) => liftRank(a) - liftRank(b));
async function renderHome() {
  const a = await getActive(), sessions = await store.getAll('sessions'), sets = await store.getAll('sets');
  $('today').textContent = dayLabel(today());
  $('now').hidden = !a;
  if (a) {
    const last = a.sets[a.sets.length - 1];
    $('nowInfo').textContent = fmtDur((Date.now() - Date.parse(a.started)) / 1000) + '・' + a.sets.length + 'セット';
    $('nowGo').hidden = !last;
    if (last) { $('nowGo').textContent = last.name + ' に戻る'; $('nowGo').onclick = () => { location.hash = link('set', last.exId); }; }
  }
  const prev = sessions.filter(s => s.id !== a?.id).sort((x, y) => y.started.localeCompare(x.started))[0];
  $('lastInfo').textContent = !a && prev ? '前回 ' + dayLabel(lifeDay(prev.started, cfg.dayStart)) + '　' + names(sets.filter(s => s.sessionId === prev.id)) : '';
}
const names = sets => [...new Set([...sets].sort(L.byTime).map(s => s.name))].join('、');
$('nowEnd').onclick = endSession;

async function renderLift(id) {
  const lift = LIFTS.find(l => l[0] === id);
  if (!lift) return false;
  const [exs, sets, a] = [sorted(await store.getAll('exercises')), await store.getAll('sets'), await getActive()];
  $('liftTitle').textContent = lift[0];
  $('exs').replaceChildren(...exs.filter(e => !e.hidden && e.lifts.includes(id)).map(e => {
    const li = el('li'), x = el('a'), p = L.previous(sets, e.id, a?.id), now = a ? a.sets.filter(s => s.exId === e.id).length : 0;
    x.href = link('set', e.id);
    x.append(el('b', e.name), el('span', now ? '今回 ' + now + 'セット' : p.length ? L.summary([p[p.length - 1]]) + '（' + md(lifeDay(p[0].at, cfg.dayStart)) + '）' : ''));
    li.append(x); return li;
  }));
  if (!$('exs').children.length) $('exs').append(el('li', 'この分類の種目がありません。SET の「種目を足す」から足せます。', 'muted'));
}

// ---- セットを記録する --------------------------------------------------------
// d：いま入力中の値（予定 plan と、次のセットに使う kg・reps）。meta に置き、再読込しても続きから始める
let ex = null, d = null, mine = [], lastSet = null, busy = false, rung = '';
const draftKey = id => 'draft:' + id;
const inBlock = () => mine.filter(s => s.block === d.block);
const doneCount = () => inBlock().filter(L.isWork).length;
const kindFor = plan => plan.reps === 1 && plan.sets === 1 ? 'top' : 'work';

async function renderSet(id) {
  const e = await store.get('exercises', id);
  if (!e) return false;
  const a = await getActive(), sets = await store.getAll('sets');
  let v = await store.getMeta(draftKey(id));
  // 別の回の入力途中は引き継がない（前回値から始める）
  if (!v || v.sid !== (a?.id || '') || !a && Date.now() - v.opened > STALE_MS / 2) {
    v = {sid: a?.id || '', opened: Date.now(), block: uid(), plan: {...e.plan}, kind: kindFor(e.plan), reps: e.plan.reps, kg: L.startKg(sets, e, a?.id || '', e.plan.reps)};
    await store.setMeta(draftKey(id), v);
  }
  ex = e; d = v;
  mine = a ? a.sets.filter(s => s.exId === id) : [];
  const newest = a?.sets[a.sets.length - 1] || null;
  if (newest?.id !== lastSet?.id && newest && Date.now() - Date.parse(newest.at) >= restOf(newest)) rung = newest.id;   // 開いたとき既に過ぎていた休憩は鳴らさない
  lastSet = newest;
  const back = LIFTS.find(l => e.lifts.includes(l[0]))[0];
  $('setBack').href = link('lift', back); $('setBack').textContent = '← ' + back;
  $('setName').textContent = e.name;
  const p = L.previous(sets, id, a?.id);
  $('setPrev').textContent = p.length ? '前回 ' + dayLabel(lifeDay(p[0].at, cfg.dayStart)) + '　' + L.summary(p) : '前回の記録なし';
  sessionStart = a ? Date.parse(a.started) : 0; sessionSets = a ? a.sets.length : 0;
  paintSet();
}
let sessionStart = 0, sessionSets = 0;
const restOf = s => (s.exId === ex?.id ? ex.rest : 180) * 1000;

function paintSet() {
  const n = doneCount(), full = n >= d.plan.sets, total = Math.max(d.plan.sets, n), body = ex.load === '自重' || ex.load === '追加重量' && !d.kg;
  $('setNo').textContent = d.kind === 'warm' ? 'WARM UP' : full ? 'COMPLETE' : 'SET ' + (n + 1) + ' / ' + d.plan.sets;
  if (document.activeElement !== $('kg')) $('kg').value = body ? '自重' : L.fmtKg(d.kg);
  $('kgUnit').textContent = ex.load === '自重' ? '' : ex.load === '追加重量' ? '追加 kg' : ex.load === 'ダンベル片手' ? 'kg（片手）' : 'kg';
  $('kg').disabled = $('kgDown').disabled = $('kgUp').disabled = ex.load === '自重';
  if (ex.load !== '自重') $('kgDown').disabled = d.kg <= 0;
  $('kgDown').setAttribute('aria-label', L.fmtKg(ex.step) + 'kg減らす'); $('kgUp').setAttribute('aria-label', L.fmtKg(ex.step) + 'kg増やす');
  $('reps').textContent = d.reps; $('repDown').disabled = d.reps <= 0;
  // 環の区画：済んだセット・次のセット・残り
  const gap = total > 1 ? 14 : 0, len = 1000 / total;
  $('ring').replaceChildren(...Array.from({length: total}, (_, i) => svg('circle', {class: 'seg' + (i < n ? ' on' : i === n ? ' next' : ''), cx: 100, cy: 100, r: 85, pathLength: 1000, 'stroke-dasharray': (len - gap) + ' 1000', 'stroke-dashoffset': -(i * len + gap / 2)})));
  $('done').textContent = d.kind !== 'warm' && full ? 'もう1セット' : 'セット完了';
  $('done').classList.toggle('primary', d.kind === 'warm' || !full);
  $('done').disabled = busy;
  // RPE は直前に終えたセットに付ける（任意）
  const r = mine[mine.length - 1];
  $('rpeFor').textContent = r ? '直前のセット（' + L.kgText(r) + ' × ' + r.reps + '）のRPE　任意' : 'RPE はセットを終えてから選ぶ（任意）';
  chips($('rpes'), RPES.map(v => [v, String(v), r?.rpe === v, !r]));
  const isPreset = !d.custom && PRESETS.some(([a, b]) => a === d.plan.reps && b === d.plan.sets);
  chips($('presets'), [...PRESETS.map(([a, b]) => [a + 'x' + b, a + '×' + b, isPreset && a === d.plan.reps && b === d.plan.sets]), ['custom', isPreset || d.custom ? 'Custom' : 'Custom ' + d.plan.reps + '×' + d.plan.sets, !isPreset]]);
  chips($('kinds'), KINDS.map(([k, t]) => [k, t, d.kind === k]));
  if (isPreset) $('custom').hidden = true;
  $('setList').replaceChildren(...setRows(mine));
  if (!mine.length) $('setList').append(el('li', 'まだありません。', 'none'));
  $('undo').disabled = !mine.length;
  tick();
}
function chips(box, list) {
  if (box.children.length !== list.length) box.replaceChildren(...list.map(([v]) => { const b = el('button'); b.dataset.v = v; return b; }));
  list.forEach(([, text, on, off], i) => { const b = box.children[i]; b.textContent = text; b.setAttribute('aria-pressed', String(!!on)); b.disabled = !!off; });
}
const setRows = list => [...list].sort(L.byTime).map(s => {
  const li = el('li'), a = el('a'), v = el('span', L.setText(s), 'v'); a.href = link('edit', s.id);
  if (s.note) v.append(el('small', s.note));
  a.append(el('span', jstTime(Date.parse(s.at)), 't'), v, el('span', s.kind === 'work' ? '' : KIND[s.kind], 'k'));
  a.setAttribute('aria-label', jstTime(Date.parse(s.at)) + ' ' + L.setText(s) + ' ' + KIND[s.kind] + ' を直す');
  li.append(a); return li;
});
// 休憩とトレーニング全体の経過（時刻から毎回計算するので、画面を消していても狂わない）
function tick() {
  if (screen !== 'set' || !ex) return;
  const now = Date.now(), gone = lastSet ? now - Date.parse(lastSet.at) : -1, goal = lastSet ? restOf(lastSet) : 0, live = gone >= 0 && gone < 20 * 60e3;
  const rest = live ? fmtClock(gone) : '', aim = live && goal ? ' / ' + fmtClock(goal) : '';
  if ($('restInfo').textContent !== (live ? 'REST ' + rest + aim : '')) $('restInfo').replaceChildren(...(live ? ['REST ', Nixie.tubes(rest), aim] : []));
  $('restRing').style.strokeDashoffset = String(live && goal ? Math.round(1000 * (1 - Math.min(1, gone / goal))) : 1000);
  if (live && goal && gone >= goal && rung !== lastSet.id) { rung = lastSet.id; if (cfg.sound && gone - goal < 5000) signal.chime(); status('休憩の目安になりました'); }
  const sec = sessionStart ? (now - sessionStart) / 1000 : 0;
  $('setInfo').textContent = sessionStart ? 'SESSION ' + fmtDur(sec) + ' / ' + cfg.limit + '分・' + sessionSets + 'セット' : '最初のセットを終えると、トレーニングの記録が始まる。';
  $('setInfo').classList.toggle('over', sec > cfg.limit * 60);
}
// 入力中の値を変える。画面を先に直し、保存は後から追いつかせる
const tweak = patch => { Object.assign(d, patch); paintSet(); keep(patch); };
// 保存済みの値に変更分だけを重ねる（直前のセット完了や別のタブが書いた値を、古い値で戻さない）
const keep = patch => { const id = ex.id; return guard(inOrder(async () => { await store.setMeta(draftKey(id), {...await store.getMeta(draftKey(id)), ...patch}); if (ex.id === id) Object.assign(d, patch); })); };
const snap = n => Math.min(999, Math.max(0, Math.round(n * 100) / 100));
$('kgDown').onclick = () => { $('kg').blur(); tweak({kg: snap(d.kg - ex.step)}); };
$('kgUp').onclick = () => { $('kg').blur(); tweak({kg: snap(d.kg + ex.step)}); };
$('repDown').onclick = () => tweak({reps: Math.max(0, d.reps - 1)});
$('repUp').onclick = () => tweak({reps: Math.min(100, d.reps + 1)});
$('kg').onfocus = () => { $('kg').value = L.fmtKg(d.kg); $('kg').select(); };
$('kg').onchange = () => {
  const v = toNum($('kg').value);
  if (v >= 0 && v <= 999) { d.kg = snap(v); keep({kg: d.kg}); } else status('重量は0〜999の数で入れてください', true);
};
$('kg').onblur = paintSet;
$('kg').onkeydown = e => { if (e.key === 'Enter') $('kg').blur(); };

// 組を始める。途中や終わった後に選んだら新しい組にし、済んだセットはそのまま残す
function startPlan(plan, custom = false) {
  const same = d.plan.reps === plan.reps && d.plan.sets === plan.sets;
  const fresh = inBlock().length && (!same || doneCount() >= d.plan.sets);
  tweak({plan, custom, reps: plan.reps, kind: kindFor(plan), ...(fresh ? {block: uid()} : {})});
}
$('presets').onclick = e => {
  const v = e.target.closest('button')?.dataset.v;
  if (!v) return;
  if (v === 'custom') { $('custom').hidden = !$('custom').hidden; $('cReps').value = d.plan.reps; $('cSets').value = d.plan.sets; return; }
  $('custom').hidden = true;
  const [reps, sets] = v.split('x').map(Number); startPlan({reps, sets});
};
$('cGo').onclick = () => {
  const reps = toNum($('cReps').value), sets = toNum($('cSets').value);
  if (!(Number.isInteger(reps) && reps >= 1 && reps <= 100 && Number.isInteger(sets) && sets >= 1 && sets <= 20)) { status('回数は1〜100、セットは1〜20で入れてください', true); return; }
  $('custom').hidden = true; startPlan({reps, sets});
};
$('kinds').onclick = e => { const v = e.target.closest('button')?.dataset.v; if (v) tweak({kind: v}); };

$('done').onclick = () => {
  if (busy) return;                       // 二重タップで同じセットを2件にしない
  if (d.reps < 1) { status('0回のセットは記録できません', true); return; }
  busy = true; $('done').disabled = true; signal.unlock();
  const t = Date.now(), id = uid(), e = ex, v = {...d, plan: {...d.plan}};
  guard(inOrder(async () => {
    const at = new Date(t).toISOString();
    let a = await getActive();
    if (!a) {
      const started = t - v.opened < 30 * 60e3 ? new Date(v.opened).toISOString() : at;
      a = {id: uid(), started, ended: '', note: ''};
      await save('sessions', a); await store.setMeta('active', a.id);
    }
    await save('sets', {id, sessionId: a.id, exId: e.id, block: v.block, at, name: e.name, master: e.master, variation: e.variation, ...L.loadOf(e.load, v.kg), kind: v.kind, reps: v.reps, rpe: null, plan: v.plan, note: ''});
    // 回数を減らして終えたセットの次は、予定の回数に戻す
    await store.setMeta(draftKey(e.id), {...v, sid: a.id, reps: v.plan.reps});
    if (screen === 'set' && arg === e.id) { await renderSet(e.id); $('dial').classList.remove('flare'); void $('dial').offsetWidth; $('dial').classList.add('flare'); }
    status(L.setText({...L.loadOf(e.load, v.kg), reps: v.reps, rpe: null}) + ' を保存しました');
    await renderAlert();
  })).finally(async () => { await wait(LOCK_MS - Math.min(LOCK_MS, Date.now() - t)); busy = false; $('done').disabled = false; });
};
$('rpes').onclick = e => {
  const v = Number(e.target.closest('button')?.dataset.v), id = mine[mine.length - 1]?.id;
  if (!v || !id) return;
  guard(inOrder(async () => { const s = await store.get('sets', id); if (!s) return; await save('sets', {...s, rpe: s.rpe === v ? null : v}); if (screen === 'set') await renderSet(ex.id); }));
};
$('undo').onclick = () => {
  const s = mine[mine.length - 1];
  if (s) guard(inOrder(async () => { await store.remove('sets', s.id); await backup.markChanged(); status(L.setText(s) + ' を取り消しました'); if (screen === 'set') await renderSet(ex.id); }));
};

// ---- セットを直す ----------------------------------------------------------
let edit = null;
async function renderEdit(id) {
  edit = await store.get('sets', id);
  if (!edit) return false;
  const exs = sortedSBD(await store.getAll('exercises')), a = await getActive();
  $('eBack').href = a?.id === edit.sessionId ? link('set', edit.exId) : link('session', edit.sessionId);
  $('eInfo').textContent = dayLabel(lifeDay(edit.at, cfg.dayStart)) + ' ' + jstTime(Date.parse(edit.at)) + '・予定 ' + edit.plan.reps + '回×' + edit.plan.sets + 'セット';
  const list = exs.filter(e => !e.hidden || e.id === edit.exId).map(e => [e.id, e.lifts.join('/') + '｜' + e.name]);
  if (!exs.some(e => e.id === edit.exId)) list.unshift([edit.exId, edit.name]);
  options($('eEx'), list, edit.exId);
  $('eKg').value = edit.kg ?? ''; $('eReps').value = edit.reps; $('eNote').value = edit.note; $('eErr').hidden = true;
  options($('eRpe'), [['', '未記入'], ...RPES.map(r => [String(r), String(r)])], edit.rpe == null ? '' : String(edit.rpe));
  options($('eKind'), KINDS, edit.kind);
}
const fail = (box, msg) => { $(box).textContent = msg; $(box).hidden = false; };
$('eSave').onclick = () => guard((async () => {
  const kg = $('eKg').value.trim() === '' ? 0 : toNum($('eKg').value), reps = toNum($('eReps').value);
  if (!(kg >= 0 && kg <= 999)) return fail('eErr', '重量は0〜999の数で入れてください。');
  if (!(Number.isInteger(reps) && reps >= 1 && reps <= 100)) return fail('eErr', '回数は1〜100の整数で入れてください。');
  const e = await store.get('exercises', $('eEx').value), moved = e && e.id !== edit.exId;
  const load = moved ? e.load : edit.load === '自重' ? e?.load ?? '自重' : edit.load;
  if (load !== '自重' && load !== '追加重量' && $('eKg').value.trim() === '') return fail('eErr', '重量を入れてください。');
  // 種目を移したら、移す前の組の進みに数えない
  await save('sets', {...edit, ...(moved ? {exId: e.id, name: e.name, master: e.master, variation: e.variation, block: uid()} : {}), ...L.loadOf(load, snap(kg)), reps, rpe: $('eRpe').value ? +$('eRpe').value : null, kind: $('eKind').value, note: $('eNote').value.trim()});
  status('セットを直しました'); location.hash = $('eBack').hash;
})());
$('eDel').onclick = async () => {
  const s = edit;
  if (!await ask('このセット（' + L.setText(s) + '）を削除しますか？')) return;
  await guard((async () => { await store.remove('sets', s.id); await backup.markChanged(); status('セットを削除しました'); location.hash = $('eBack').hash; })());
};

// ---- LOG ------------------------------------------------------------------
let logCount = LOG_COUNT;
async function renderLog() {
  const active = (await getActive())?.id;
  const all = (await store.getAll('sessions')).sort((a, b) => b.started.localeCompare(a.started)), sets = await store.getAll('sets');
  $('days').replaceChildren(...all.slice(0, logCount).map(s => {
    const list = sets.filter(x => x.sessionId === s.id), a = el('a', null, 'day'), h = el('h3', dayLabel(lifeDay(s.started, cfg.dayStart)));
    a.href = link('session', s.id);
    h.append(el('span', s.id === active ? '進行中' : fmtDur(L.secOf(s, sets)) + '・' + list.length + 'セット')); a.append(h);
    for (const [, xs] of byEx(list)) { const p = el('p'); p.append(el('b', xs[0].name), '　' + L.summary(xs.filter(L.isWork).length ? xs.filter(L.isWork) : xs)); a.append(p); }
    if (s.note) a.append(el('p', s.note));
    return a;
  }));
  if (!all.length) $('days').append(el('p', 'まだ記録がありません。', 'muted'));
  $('more').hidden = all.length <= logCount;
}
const byEx = list => { const m = new Map(); for (const s of [...list].sort(L.byTime)) m.set(s.exId, [...(m.get(s.exId) || []), s]); return m; };
$('more').onclick = () => { logCount += LOG_COUNT; renderLog(); };

let ses = null;
async function renderSession(id) {
  ses = await store.get('sessions', id);
  if (!ses) return false;
  const sets = (await store.getAll('sets')).filter(s => s.sessionId === id), work = sets.filter(L.isWork), a = await getActive();
  const end = L.endOf(ses, sets), vol = L.sumVolume(work), all = await store.getAll('sessions');
  $('sInfo').textContent = dayLabel(lifeDay(ses.started, cfg.dayStart)) + '　' + fmtDur(L.secOf(ses, sets));
  $('sSub').textContent = jstTime(Date.parse(ses.started)) + '–' + (a?.id === id ? '進行中' : jstTime(Date.parse(end))) + '・' + work.length + 'セット' + (sets.length > work.length ? '＋ウォームアップ' + (sets.length - work.length) : '') + '・Volume ' + Math.round(vol).toLocaleString('ja-JP') + 'kg';
  // 保存先から読み直した件数を出す（書いたつもりの件数ではない）
  $('sSaved').textContent = store.storageOK ? 'この端末に ' + sets.length + 'セット保存済み' : '一時保存のみ。閉じる前にバックアップを書き出してください';
  $('sSets').replaceChildren(...[...byEx(sets).values()].map(xs => {
    const box = el('section'), h = el('h2', xs[0].name), top = Math.max(0, ...xs.filter(L.isWork).map(s => L.e1rm(s) || 0)), ul = el('ul', null, 'setlist');
    if (top) h.append(el('small', '推定1RM ' + top + 'kg'));
    ul.append(...setRows(xs)); box.append(h, ul); return box;
  }));
  $('sNote').value = ses.note;
  const newest = all.every(s => s.started <= ses.started);
  $('sResume').hidden = !!a || !newest || Date.now() - Date.parse(end) > STALE_MS;
}
$('sSave').onclick = () => guard((async () => { ses = await store.get('sessions', ses.id); await save('sessions', {...ses, note: $('sNote').value.trim()}); status('メモを保存しました'); })());
$('sResume').onclick = () => guard(inOrder(async () => { if (await getActive()) return; await save('sessions', {...ses, ended: ''}); await store.setMeta('active', ses.id); status('再開しました'); location.hash = '#'; }));
$('sDel').onclick = async () => {
  const s = ses, ids = (await store.getAll('sets')).filter(x => x.sessionId === s.id).map(x => x.id);
  if (!await ask('このトレーニング（' + ids.length + 'セット）を削除しますか？')) return;
  await guard(inOrder(async () => {
    const t = new Date().toISOString();
    await store.removeMany('sets', Object.fromEntries(ids.map(i => [i, t]))); await store.remove('sessions', s.id, t);
    if (await store.getMeta('active') === s.id) await store.setMeta('active', '');
    await backup.markChanged(); status('削除しました'); location.hash = '#log';
  }));
};

// ---- REVIEW：週の集計と推移 --------------------------------------------------
let week = '', points = [], sel = -1, trendId = '';
async function renderReview() {
  week ||= mondayOf(today());
  const [sessions, sets, exs] = [await store.getAll('sessions'), await store.getAll('sets'), sorted(await store.getAll('exercises'))];
  const r = L.review(sessions, sets, exs, week, cfg.dayStart), end = addDays(week, 6), max = Math.max(...r.parts.map(p => p.n));
  $('wkLabel').textContent = week.slice(0, 4) + '年 ' + md(week) + '〜' + md(end);
  $('wkNext').disabled = end >= today();
  $('wkBig').textContent = r.sets + 'セット';
  $('wkInfo').textContent = 'トレーニング ' + r.count + '回・' + fmtDur(r.sec) + '・Volume ' + Math.round(r.volume).toLocaleString('ja-JP') + 'kg';
  $('wkParts').replaceChildren(...r.parts.map(p => {
    const li = el('li'), b = el('span', null, 'b'), box = el('span'); b.style.setProperty('--w', (max ? p.n / max * 100 : 0) + '%');
    box.append(b); li.append(el('span', p.name), box, el('span', String(Math.round(p.n * 10) / 10), 'v')); return li;
  }));
  $('wkUnknown').textContent = r.unknown ? '種目の分からない ' + r.unknown + 'セットは入っていない。' : '';
  // 推移：推定できる記録のある種目だけ選べる
  const have = exs.filter(e => L.trend(sessions, sets, e.id, cfg.dayStart).length);
  $('trEx').hidden = !have.length;
  if (!have.some(e => e.id === trendId)) trendId = have.sort((a, b) => sets.filter(s => s.exId === b.id).length - sets.filter(s => s.exId === a.id).length)[0]?.id || '';
  options($('trEx'), sortedSBD(have).map(e => [e.id, e.lifts.join('/') + '｜' + e.name]), trendId);
  points = trendId ? L.trend(sessions, sets, trendId, cfg.dayStart).slice(-TREND_COUNT) : []; sel = points.length - 1;
  $('trTable').hidden = $('trBox').hidden = !points.length;
  $('trTable').tBodies[0].replaceChildren(...[...points].reverse().map(p => { const tr = el('tr'); tr.append(el('td', dayLabel(p.day)), el('td', L.setText(p.set)), el('td', p.v + 'kg')); return tr; }));
  if (screen === 'review') drawTrend();
}
function drawTrend() {
  const s = $('trend'), W = s.clientWidth, H = 220;
  readTrend();
  if (!W || !points.length) return;
  const l = 40, r = 14, t = 12, b = 26, vs = points.map(p => p.v), lo0 = Math.min(...vs), hi0 = Math.max(...vs);
  const step = [2.5, 5, 10, 20, 50, 100].find(n => (hi0 - lo0) / n <= 3) || 200, lo = Math.floor(lo0 / step) * step, hi = Math.max(lo + step, Math.ceil(hi0 / step) * step);
  const a = points[0].at, z = points[points.length - 1].at, X = p => z === a ? (l + W - r) / 2 : l + (p.at - a) / (z - a) * (W - l - r), Y = v => t + (hi - v) / (hi - lo) * (H - t - b);
  s.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
  s.setAttribute('aria-label', '推定1RMの推移。' + points.length + '回分、' + vs[0] + 'kgから' + vs[vs.length - 1] + 'kg。左右キーで1回ずつ読める');
  const out = [];
  for (let v = lo; v <= hi + 1e-9; v += step) out.push(svg('line', {class: 'grid', x1: l, x2: W - r, y1: Y(v), y2: Y(v)}), svg('text', {x: l - 8, y: Y(v) + 4, 'text-anchor': 'end'}, String(v)));
  out.push(svg('text', {x: points.length > 1 ? l : X(points[0]), y: H - 6, 'text-anchor': points.length > 1 ? 'start' : 'middle'}, md(points[0].day)));
  if (points.length > 1) out.push(svg('text', {x: W - r, y: H - 6, 'text-anchor': 'end'}, md(points[points.length - 1].day)));
  const p = points[sel];
  if (points.length > 1) out.push(svg('line', {class: 'cross', x1: X(p), x2: X(p), y1: t, y2: H - b}));
  out.push(svg('polyline', {class: 'line', points: points.map(q => X(q) + ',' + Y(q.v)).join(' ')}));
  points.forEach((q, i) => out.push(svg('circle', {class: 'pt', cx: X(q), cy: Y(q.v), r: i === sel ? 7 : 5})));
  s.replaceChildren(...out);
  s.onpointermove = s.onpointerdown = e => {
    const x = e.clientX - s.getBoundingClientRect().left, i = points.reduce((m, q, j) => Math.abs(X(q) - x) < Math.abs(X(points[m]) - x) ? j : m, 0);
    if (i !== sel) { sel = i; drawTrend(); }
  };
}
function readTrend() {
  const p = points[sel];
  $('trRead').replaceChildren(...p ? [el('b', p.v + 'kg'), dayLabel(p.day) + '　' + L.setText(p.set)] : [el('span', '重量のあるセットを記録すると、ここに推移が出る。', 'muted')]);
}
$('trend').onkeydown = e => { const n = {ArrowLeft: -1, ArrowRight: 1}[e.key]; if (!n || !points[sel + n]) return; e.preventDefault(); sel += n; drawTrend(); };
new ResizeObserver(() => { if (screen === 'review') drawTrend(); }).observe($('trBox'));
$('trEx').onchange = () => { trendId = $('trEx').value; renderReview(); };
$('wkPrev').onclick = () => { week = addDays(week, -7); renderReview(); };
$('wkNext').onclick = () => { week = addDays(week, 7); renderReview(); };

// ---- EXPORT ----------------------------------------------------------------
async function renderExport() {
  const s = await backup.backupState();
  $('backupState').textContent = s.last ? '最終バックアップ：' + new Date(s.last).toLocaleString('ja-JP') + (s.dirty ? '（その後に変更あり）' : '') : 'まだバックアップしていません。';
}
$('json').onclick = async () => { const ok = await backup.exportJSON(); status(ok ? 'バックアップを書き出しました' : 'バックアップを保存できませんでした', !ok); await renderExport(); await renderAlert(); };
const CSV = {
  csvRec: ['records', (a, b) => L.recordsCSV(a, b, cfg.dayStart)],
  csvSets: ['sets', (a, b) => L.setsCSV(a, b, cfg.dayStart)],
  csvLife: ['lifelog', (a, b) => L.lifeCSV(a, b, cfg.act)],
};
for (const [id, [name, make]] of Object.entries(CSV)) $(id).onclick = async () => {
  const ok = await backup.download(make(await store.getAll('sessions'), await store.getAll('sets')), 'training-' + name + '-' + backup.stamp() + '.csv', 'text/csv;charset=utf-8');
  status(ok ? 'CSVを書き出しました' : 'CSVを保存できませんでした', !ok);
};

let plan = null;
const endRestore = () => { plan = null; $('restorePlan').hidden = true; $('restoreFile').value = ''; };
$('restoreFile').onchange = async () => {
  const f = $('restoreFile').files[0];
  if (!f) return;
  try {
    plan = await backup.planImport(await f.text());
    const sum = k => Object.values(plan.stores).reduce((a, p) => a + p[k], 0);
    $('restoreMsg').textContent = '追加 ' + sum('added') + '件・更新 ' + sum('updated') + '件・削除 ' + sum('removed') + '件' + (plan.bad ? '・読めない記録 ' + plan.bad + '件' : '') + '。この端末の新しい記録は残る。';
    $('restorePlan').hidden = false;
  } catch (e) { endRestore(); status('読み込めません：' + e.message, true); }
};
$('restoreGo').onclick = async () => { if (!plan) return; const p = plan; endRestore(); await backup.applyImport(p); status('復元しました'); await renderExport(); await renderAlert(); };
$('restoreCancel').onclick = endRestore;

// ---- 種目を直す・足す --------------------------------------------------------
let exEdit = null;
$('xLifts').append(...LIFTS.map(([id, name]) => { const l = el('label', null, 'chk'), i = el('input'); i.type = 'checkbox'; i.id = 'xl-' + id; l.append(i, id + '（' + name + '）'); return l; }));
$('xCoef').append(...PARTS.map((name, i) => { const box = el('div'), l = el('label', name), n = el('input'); n.id = 'xc-' + i; l.htmlFor = n.id; n.inputMode = 'decimal'; box.append(l, n); return box; }));
options($('xLoad'), LOADS.map(l => [l, l]));
async function renderExercise(id) {
  const e = id === 'new' ? {id: '', name: '', lifts: [], master: '', variation: '', load: 'バーベル', step: 2.5, rest: 120, plan: {reps: 10, sets: 5}, coef: PARTS.map(() => 0), hidden: false} : await store.get('exercises', id);
  if (!e) return false;
  exEdit = e; $('xErr').hidden = true;
  for (const [k, v] of Object.entries({xName: e.name, xMaster: e.master, xVar: e.variation, xLoad: e.load, xStep: e.step, xReps: e.plan.reps, xSets: e.plan.sets, xRest: e.rest})) $(k).value = v;
  for (const [l] of LIFTS) $('xl-' + l).checked = e.lifts.includes(l);
  e.coef.forEach((v, i) => { $('xc-' + i).value = v; });
  $('xHidden').checked = e.hidden;
}
$('xSave').onclick = () => guard((async () => {
  const n = k => toNum($(k).value), int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
  const lifts = LIFTS.map(l => l[0]).filter(l => $('xl-' + l).checked), coef = PARTS.map((_, i) => $('xc-' + i).value.trim() === '' ? 0 : n('xc-' + i));
  const bad = !$('xName').value.trim() ? '種目の名前を入れてください。' : !lifts.length ? '分類を1つ以上選んでください。'
    : !(n('xStep') >= .25 && n('xStep') <= 50) ? '刻みは0.25〜50で入れてください。' : !int(n('xReps'), 1, 100) ? '回数は1〜100の整数で入れてください。'
    : !int(n('xSets'), 1, 20) ? 'セット数は1〜20の整数で入れてください。' : !int(n('xRest'), 0, 1800) ? '休憩は0〜1800の整数で入れてください。'
    : coef.some(c => !(c >= 0 && c <= 2)) ? '部位係数は0〜2で入れてください。' : '';
  if (bad) return fail('xErr', bad);
  await save('exercises', normalizeExercise({...exEdit, id: exEdit.id || uid(), order: exEdit.order ?? Date.now(), name: $('xName').value, lifts, master: $('xMaster').value, variation: $('xVar').value, load: $('xLoad').value,
    step: n('xStep'), rest: n('xRest'), plan: {reps: n('xReps'), sets: n('xSets')}, coef, hidden: $('xHidden').checked}));
  status('種目を保存しました'); location.hash = '#config';
})());

// ---- 設定 ---------------------------------------------------------------
const NUMS = [['limit', 'トレーニング時間の目安（分）'], ['dayStart', '1日の始まり（時）']];
for (const [k, name] of NUMS) {
  const box = el('div'), l = el('label', name), i = el('input');
  i.id = 'n-' + k; l.htmlFor = i.id; i.type = 'number'; i.inputMode = 'numeric'; [i.min, i.max] = LIMITS[k]; i.dataset.k = k;
  box.append(l, i); $('nums').append(box);
}
async function saveCfg(patch) {
  cfg = normalizeSettings({...cfg, ...patch});
  await store.setMeta('settings', cfg);
  await renderConfig(); status('設定を保存しました');
}
async function renderConfig() {
  for (const i of document.querySelectorAll('[data-k]')) if (i.type === 'checkbox') i.checked = cfg[i.dataset.k]; else i.value = cfg[i.dataset.k];
  $('act').value = cfg.act;
  $('cfgExs').replaceChildren(...sortedSBD(await store.getAll('exercises')).map(e => {
    const li = el('li', null, e.hidden ? 'off' : ''), a = el('a'); a.href = link('exercise', e.id);
    a.append(el('b', e.name), el('span', e.lifts.join('/') + '　' + e.plan.reps + '×' + e.plan.sets + (e.hidden ? '　非表示' : ''))); li.append(a); return li;
  }));
  $('setStorage').textContent = store.storageOK ? 'この端末のブラウザ内（IndexedDB）' : '使えません（一時保存のみ）';
  $('setPersist').textContent = await navigator.storage?.persisted?.().catch(() => false) ? '許可済み（自動削除されにくい）' : '未許可（ホーム画面に追加すると通りやすい）';
  $('setVer').textContent = VERSION;
}
document.querySelector('[data-screen=config]').addEventListener('change', e => {
  const i = e.target, k = i.dataset.k;
  if (i.id === 'act') return saveCfg({act: i.value});
  if (!k) return;
  if (i.type === 'checkbox') return saveCfg({[k]: i.checked});
  const [lo, hi] = LIMITS[k], v = Math.round(toNum(i.value));
  if (!(v >= lo && v <= hi)) { i.value = cfg[k]; status(lo + '〜' + hi + 'の数を入れてください', true); return; }
  saveCfg({[k]: v});
});
$('test').onclick = () => { signal.unlock(); signal.chime(); };

// ---- 警告 ---------------------------------------------------------------
async function renderAlert() {
  const msgs = [];
  if (!store.storageOK) msgs.push('端末内に保存できません。ページを閉じる前に「EXPORT」からJSONバックアップを出力してください。');
  else if (screen !== 'set') {                // 記録中の画面では急かさない
    const s = await backup.backupState(), n = (await store.getAll('sessions')).length;
    if (s.warn && (s.last || n >= 3)) msgs.push(s.last ? s.days + '日以上バックアップしていません。「EXPORT」からJSONバックアップを出力してください。' : 'まだJSONバックアップがありません。ブラウザのデータが消えると復元できません。');
  }
  $('alert').textContent = msgs.join(' ');
  $('alert').hidden = !msgs.length;
}

// 別のタブで変わったら読み直す（書いている途中の欄がある画面は触らない）
store.onChange(m => inOrder(async () => {
  if (m.meta === 'settings') cfg = normalizeSettings(await store.getMeta('settings'));
  if (['home', 'lift', 'set', 'log', 'review'].includes(screen) && (m.store || m.meta === 'active' || m.meta === 'settings')) await RENDER[screen](arg);
}));

// ---- A-UI-01 起動演出（?splash=1 で必ず表示） ------------------------------
const SPLASH_SEEN = 'amadeus-training.splashShown';
async function splash() {
  const force = new URLSearchParams(location.search).has('splash');
  let seen = false; try { seen = sessionStorage.getItem(SPLASH_SEEN) === '1'; } catch {}
  if (!force && (!SPLASH.enabled || (SPLASH.oncePerLaunch && seen))) return;
  try { sessionStorage.setItem(SPLASH_SEEN, '1'); } catch {}
  const s = $('splash'); s.hidden = false;
  let skip;
  const skipped = new Promise(r => { skip = r; });
  s.addEventListener('pointerdown', skip, {once: true});
  addEventListener('keydown', skip, {once: true});
  await Promise.race([wait(reduced.matches ? 400 : SPLASH.ms), skipped]);
  removeEventListener('keydown', skip);
  s.classList.add('out'); await wait(reduced.matches ? 0 : 350); s.hidden = true;
}

// ---- 起動 ---------------------------------------------------------------
document.documentElement.style.setProperty('--fade', BRANCH.fadeMs + 'ms');
document.documentElement.style.setProperty('--enter', BRANCH.enterMs + 'ms');
document.documentElement.style.setProperty('--scale', BRANCH.scale);
addEventListener('hashchange', route);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { signal.awake(cfg.awake && screen === 'set'); tick(); } });

await store.open();
cfg = normalizeSettings(await store.getMeta('settings') ?? DEFAULTS);
await store.putMany('exercises', SEEDS);     // 足りない種目だけ入る（直した種目は新しいので残る）
if (!store.storageOK) status('端末内保存を確認できません。一時保存のみです', true);
setInterval(() => { tick(); if (screen === 'home' && !$('now').hidden && Date.now() % 30e3 < 1000) renderHome(); }, 1000);
if ('serviceWorker' in navigator && location.protocol !== 'file:' && !window.claude) navigator.serviceWorker.register('sw.js').catch(() => {});
await Promise.all([splash(), route()]);
