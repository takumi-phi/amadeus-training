// 画面の試験: node tests/smoke.js （要 Playwright + Chromium）。時計は偽の時刻で進める。値はすべて架空
const fs = require('fs');
const {serve, launch, ok, finish, watch, noSplash} = require('./helpers.js');
(async () => {
  const {server, url} = await serve(), origin = url.replace(/\/$/, ''), b = await launch(), errs = [];
  const ctx = await b.newContext({viewport: {width: 1024, height: 768}, acceptDownloads: true, timezoneId: 'Asia/Tokyo'}); await noSplash(ctx);
  await ctx.clock.install({time: new Date('2026-12-01T21:00:00+09:00')});
  const p = await ctx.newPage(); p.setDefaultTimeout(8000); watch(p, origin, errs);
  const at = (h, q = p) => q.waitForFunction(h => document.body.dataset.route === h, h);
  const go = async (h, q = p) => { await q.evaluate(h => { location.hash = h; }, h); await at(h, q); };
  const text = (s, q = p) => q.textContent(s);
  const until = (s, v, q = p) => q.waitForFunction(([s, v]) => document.querySelector(s).textContent.includes(v), [s, v], {timeout: 5000}).then(() => true, () => false);
  const all = (s, q = p) => q.evaluate(async s => (await import('./js/store.js')).getAll(s), s);
  const rows = (n, q = p) => q.waitForFunction(n => document.querySelectorAll('#setList a').length === n, n, {timeout: 5000}).then(() => true, () => false);
  const done = async n => { await p.click('#done'); const r = await rows(n); await p.clock.runFor(1500); await p.waitForFunction(() => !document.querySelector('#done').disabled); return r; };
  await p.goto(url); await at('');
  ok((await p.locator('#lifts b').allTextContents()).join() === 'SQ,BP,DL', '起動するとBIG3の3つだけがSBDの順に並ぶ');
  await p.locator('.branch[data-to="lift/BP"]').click(); await p.clock.runFor(1000); await at('#lift/BP');
  await p.locator('#exs a', {hasText: 'コンペティション'}).click(); await at('#set/bp-comp');
  ok(await p.inputValue('#kg') === '20' && await text('#reps') === '3' && await text('#setNo') === 'SET 1 / 3' && await text('#setPrev') === '前回の記録なし', 'いつもの構成 3×3 で始まる');
  ok(!(await all('sets')).length && !(await all('sessions')).length, '画面を開いただけでは何も記録しない（TR01）');

  await p.fill('#kg', '１００'); await p.click('#kgUp');
  ok(await p.inputValue('#kg') === '102.5', '重量を直接入れ（全角可）、2.5kg刻みで動かせる');
  await p.click('#done', {clickCount: 2, delay: 5}); await rows(1); await p.clock.runFor(1500);
  ok((await all('sets')).length === 1, '二重タップでも1セット（TR06）');
  let s = (await all('sets'))[0];
  ok(s.kg === 102.5 && s.reps === 3 && s.rpe === null && s.plan.sets === 3 && s.load === 'バーベル' && s.master === 'ベンチプレス', '重量・回数が正しく、RPEは未記入のまま（TR02）');
  await p.click('#rpes button[data-v="8.5"]'); await until('#setList', '@8.5');
  ok((await all('sets'))[0].rpe === 8.5, '終えたあとにRPEを付けられる');
  await p.click('#rpes button[data-v="8.5"]'); await p.waitForFunction(() => !document.querySelector('#setList').textContent.includes('@'));
  ok((await all('sets'))[0].rpe === null, 'もう一度押すと未記入に戻る');
  await p.clock.runFor(60e3); ok((await text('#restInfo')).startsWith('REST 1:'), '休憩の計測が自動で始まる');
  await p.click('#repDown'); await done(2);
  s = (await all('sets')).sort((x, y) => x.at < y.at ? -1 : 1)[1];
  ok(s.reps === 2 && s.plan.reps === 3 && await text('#reps') === '3', '予定に届かなかった回数を残し、次は予定に戻る');
  await p.reload(); await at('#set/bp-comp');
  ok(await text('#setNo') === 'SET 3 / 3' && await p.inputValue('#kg') === '102.5', '再読込しても続きから（TR04）');
  await done(3); ok(await text('#setNo') === 'COMPLETE' && await text('#done') === 'もう1セット', '3セットで完了');
  await p.click('#undo'); await rows(2); ok(await text('#setNo') === 'SET 3 / 3' && (await all('sets')).length === 2, '直前のセットだけ取り消せる（TR03）');
  await done(3);

  await p.click('#presets button[data-v="1x1"]');
  ok(await text('#setNo') === 'SET 1 / 1' && await p.getAttribute('#kinds button[data-v=top]', 'aria-pressed') === 'true', '1×1 は Top set として新しい組になる');
  await p.click('#kinds button[data-v=warm]'); await done(4);
  ok((await text('#setNo')) === 'WARM UP', 'ウォームアップは組の進みに数えない');
  await p.click('#kinds button[data-v=top]'); await done(5); ok(await text('#setNo') === 'COMPLETE', 'Top set を終えた');
  await p.click('#presets button[data-v=custom]'); await p.fill('#cReps', '4'); await p.fill('#cSets', '6'); await p.click('#cGo');
  ok(await text('#setNo') === 'SET 1 / 6' && await text('#reps') === '4', '例外の構成も作れる');

  // セットを直す
  await p.locator('#setList a').first().click(); await p.waitForSelector('[data-screen=edit]:not([hidden])');
  await p.fill('#eKg', ''); await p.click('#eSave'); ok(await p.waitForSelector('#eErr:not([hidden])', {timeout: 5000}).then(() => true, () => false), 'バーベルで重量が空なら保存しない');
  await p.fill('#eKg', '97.5'); await p.fill('#eNote', '<b>止め</b>'); await p.click('#eSave'); await at('#set/bp-comp');
  ok((await text('#setList')).includes('97.5kg × 3') && (await text('#setList')).includes('<b>止め</b>') && (await all('sets')).filter(x => x.kg === 97.5).length === 1, '1セットだけ直せる。記号は文字のまま（TR03）');

  // 別の種目・自重・日をまたぐ
  await go('#set/bp-dips'); ok(await p.inputValue('#kg') === '自重' && await text('#setPrev') === '前回の記録なし', 'ディップスは自重から。ほかの種目の値を持ち込まない');
  await done(1); s = (await all('sets')).find(x => x.exId === 'bp-dips'); ok(s.kg === null && s.load === '自重' && s.reps === 10, '自重は重量なしで記録する');
  await go(''); await p.waitForSelector('#now:not([hidden])');
  ok((await text('#nowInfo')).includes('6セット'), 'ホームに進行中の回が出る');
  await p.click('#nowEnd'); await p.waitForSelector('[data-screen=session]:not([hidden])');
  ok((await text('#sSaved')).includes('6セット保存済み') && (await all('sessions')).length === 1 && (await all('sessions'))[0].ended, '終えると保存した件数を確かめて出す');
  await p.fill('#sNote', 'よい'); await p.click('#sSave'); await until('#status', 'メモを保存');

  // 次の回：前回値
  await p.clock.setFixedTime(new Date('2026-12-04T23:50:00+09:00')); await go('#set/bp-comp');
  ok((await text('#setPrev')).startsWith('前回 12/1（火）') && await p.inputValue('#kg') === '102.5' && !await p.locator('#setList a').count(), '次の回は前回の重量が入り、今回の実績は空（TR01）');
  await p.clock.resume(); await p.click('#kgUp'); await p.click('#done'); await rows(1);
  await p.clock.setFixedTime(new Date('2026-12-05T00:10:00+09:00')); await p.waitForFunction(() => !document.querySelector('#done').disabled); await p.click('#done'); await rows(2);
  ok((await all('sessions')).length === 2, '0時をまたいでも1回のまま');
  await p.clock.setFixedTime(new Date('2026-12-05T09:00:00+09:00')); await go('#log');
  const ended = (await all('sessions')).every(x => x.ended); ok(ended && (await text('#days')).includes('12/4（金）20分'), '終え忘れは最後のセットの時刻で閉じる');

  await go('#review');
  ok(await text('#wkBig') === '7セット' && await p.locator('#wkParts li').count() === 11, 'REVIEW：週のセット数と11部位');
  ok((await text('#trRead')).includes('kg') && await p.locator('#trend .pt').count() === 2 && await p.locator('#trTable tbody tr').count() === 2, '推定1RMの推移と表が出る');
  await p.focus('#trend'); await p.keyboard.press('ArrowLeft'); ok((await text('#trRead')).includes('12/1'), '左右キーで前の回を読める');

  // 種目を足す・直す
  await go('#exercise/new'); await p.click('#xSave'); ok(await p.waitForSelector('#xErr:not([hidden])', {timeout: 5000}).then(() => true, () => false), '名前がないと保存しない');
  await p.fill('#xName', 'クローズグリップ'); await p.check('#xl-BP'); await p.fill('#xc-1', '1'); await p.click('#xSave'); await at('#config');
  await go('#lift/BP'); ok((await text('#exs')).includes('クローズグリップ'), '足した種目が並ぶ');
  await go('#config');
  ok(/^(SQ,)+(BP,)+(DL,)+$/.test((await p.locator('#cfgExs span').allTextContents()).map(x => x.slice(0, 2) + ',').join('')), '設定の種目一覧もSBDの順に並び、足した種目は分類の中に入る');
  await go('#exercise/bp-larsen'); await p.check('#xHidden'); await p.click('#xSave'); await at('#config'); await p.reload(); await at('#config'); await go('#lift/BP');
  ok(!(await text('#exs')).includes('ラーセン'), '隠した種目は再読込しても出ない');

  // 書き出し→別の環境で復元
  await go('#export'); const get = async id => { const [d] = await Promise.all([p.waitForEvent('download'), p.click(id)]); return fs.readFileSync(await d.path(), 'utf8').slice(1); };
  const json = await get('#json'), rec = await get('#csvRec');
  ok(JSON.parse(json).data.sets.length === 8 && rec.startsWith('種目,日付,重量kg'), 'JSONとCSVを書き出せる');
  await get('#csvSets'); ok(!(await get('#csvLife')).includes('ベンチ'), 'Life Log のCSVに種目を入れない');
  const c2 = await b.newContext(); await noSplash(c2); const r = await c2.newPage(); watch(r, origin, errs);
  await r.goto(url + '#export'); await at('#export', r);
  await r.setInputFiles('#restoreFile', {name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(json)});
  await until('#restoreMsg', '追加 11件・更新 1件', r); await r.click('#restoreGo'); await until('#status', '復元しました', r);
  ok((await all('sets', r)).length === 8 && (await all('sessions', r)).length === 2 && (await all('exercises', r)).find(e => e.id === 'bp-larsen').hidden, '別の環境で復元できる');

  // 削除は画面内で確かめる
  await go('#log'); await p.locator('.day').last().click(); await p.waitForSelector('[data-screen=session]:not([hidden])');
  await p.click('#sDel'); await p.click('#askNo'); ok((await all('sessions')).length === 2, 'やめると消えない');
  await p.click('#sDel'); await p.click('#askYes'); await at('#log'); ok((await all('sessions')).length === 1 && (await all('sets')).length === 2, '回を消すとそのセットだけ消える');
  await go('#nothing'); ok(await p.locator('[data-screen=home]').isVisible(), '知らない画面名では最初に戻る');

  // 起動演出・オフライン・写しの一覧
  const c3 = await b.newContext(), q = await c3.newPage(); watch(q, origin, errs); await q.goto(url);
  ok(await q.waitForSelector('#splash:not([hidden])', {timeout: 3000}).then(() => true, () => false), '起動演出が出る'); await q.click('#splash'); await q.waitForSelector('#splash', {state: 'hidden'});
  await q.evaluate(() => navigator.serviceWorker.ready); await q.waitForTimeout(300);
  await c3.setOffline(true); await q.reload(); await at('', q); await go('#set/sq-high', q); await q.click('#done');
  ok(await rows(1, q), '電波がなくても開いて記録できる（TR04）'); await c3.setOffline(false);
  const sw = fs.readFileSync(__dirname + '/../sw.js', 'utf8');
  ok(fs.readdirSync(__dirname + '/../js').filter(f => f.endsWith('.js')).every(f => sw.includes("'js/" + f + "'")), 'sw.js の一覧に全てのJSがある');
  ok(errs.length === 0, 'エラー・CSP違反・外部通信なし' + (errs.length ? '：' + errs.join(' / ') : ''));
  await b.close(); server.close(); finish();
})().catch(e => { console.log('FAIL ' + e.message); process.exit(1); });
