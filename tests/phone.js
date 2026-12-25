// 狭い画面の表示試験: node tests/phone.js （要 Playwright + Chromium）。実機ではない
const {serve, launch, ok, finish, watch, noSplash} = require('./helpers.js');
const SCREENS = ['', '#menu', '#lift/BP', '#set/bp-comp', '#set/x1', '#edit/s1', '#session/A', '#log', '#review', '#export', '#exercise/x1', '#config'];
(async () => {
  const {server, url} = await serve(), b = await launch(), errs = [];
  const ctx = await b.newContext({viewport: {width: 375, height: 553}, isMobile: true, hasTouch: true}); await noSplash(ctx);
  const p = await ctx.newPage(); watch(p, url.replace(/\/$/, ''), errs);
  const go = async h => { await p.evaluate(h => { location.hash = h; }, h); await p.waitForFunction(h => document.body.dataset.route === h, h); };
  await p.goto(url); await p.waitForFunction(() => document.body.dataset.route === '');
  await go('#set/bp-comp');
  for (const [w, h] of [[375, 553], [390, 664], [320, 553]]) { await p.setViewportSize({width: w, height: h});
    ok(await p.evaluate(() => ['#done', '#kgUp', '#repUp'].every(s => { const r = document.querySelector(s).getBoundingClientRect(); return r.top > 0 && r.bottom <= innerHeight; })), 'セット完了・重量・回数がスクロールなしで届く（' + w + '×' + h + '）'); }
  await p.evaluate(async () => {
    const s = await import('./js/store.js'), n = Date.now(), long = 'とても長い種目名'.repeat(6) + 'a'.repeat(60), iso = d => new Date(n - d).toISOString();
    await s.put('exercises', {id: 'x1', name: long, lifts: ['BP', 'DL'], master: long, variation: long, load: '追加重量', plan: {reps: 10, sets: 20}, step: 2.5, rest: 120, coef: Array(11).fill(1), order: 1, hidden: false});
    await s.put('sessions', {id: 'A', started: iso(36e5), ended: '', note: long}); await s.setMeta('active', 'A');
    const base = {sessionId: 'A', block: 'b', at: iso(6e4), master: 'm', variation: '', kind: 'warm', rpe: 9.5, reps: 100, plan: {reps: 10, sets: 20}, note: long};
    await s.put('sets', {...base, id: 's1', exId: 'x1', name: long, load: '追加重量', kg: 999.75});
    await s.put('sets', {...base, id: 's2', exId: 'bp-comp', name: 'コンペティション', load: 'バーベル', kg: 122.5, reps: 3, kind: 'top'});
  });
  for (const w of [320, 375, 390, 430, 768]) { await p.setViewportSize({width: w, height: 700}); for (const h of SCREENS) {
    await go(h); const o = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); ok(o <= 0, w + 'px ' + (h || 'home') + '：横にはみ出さない' + (o > 0 ? '（' + o + 'px）' : ''));
  } }
  await p.setViewportSize({width: 320, height: 553});
  for (const h of SCREENS) {
    await go(h); await p.waitForTimeout(450);
    const bad = await p.evaluate(() => [...[...document.querySelectorAll('input:not([type=checkbox]):not([type=file]),select,textarea')].filter(e => e.offsetParent && parseFloat(getComputedStyle(e).fontSize) < 16), ...[...document.querySelectorAll('button,.gear,.back,.btn,.exs a,.setlist a,.day,.chk')].filter(e => e.offsetParent && e.getBoundingClientRect().height < 43.9)].map(e => e.id || e.className || e.textContent.slice(0, 12)));
    ok(!bad.length, (h || 'home') + '：入力欄16px以上・ボタン44px以上' + (bad.length ? '：' + bad.join(',') : ''));
  }
  ok(!errs.length, 'エラーなし' + errs.join(' / '));
  await b.close(); server.close(); finish();
})().catch(e => { console.log('FAIL ' + e.message); process.exit(1); });
