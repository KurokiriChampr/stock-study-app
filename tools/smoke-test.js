#!/usr/bin/env node
/* ヘッドレスブラウザでの表示確認（Playwright が使える環境のみ）
   使い方：リポジトリのルートで  node tools/smoke-test.js [スクリーンショットの保存先]
   環境変数 PW に playwright / playwright-core のパス、CHROME に Chromium の実行ファイルを指定できる。
   index.html を file:// で直接開き（オフライン相当、外部への通信はすべて遮断）、主要な画面と操作を確かめる。 */
'use strict';
const path = require('path');
let pw;
try { pw = require(process.env.PW || 'playwright'); } catch (e) {
  try { pw = require('playwright-core'); } catch (e2) { console.log('Playwright が見つからないため、表示確認は実行できません（未検証）。'); process.exit(2); }
}
const ROOT = path.resolve(__dirname, '..');
const OUT = process.argv[2];
const BASE = 'file://' + path.join(ROOT, 'index.html');

(async () => {
  const browser = await pw.chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const results = [];
  const ok = (name, cond, detail) => results.push({ name, pass: !!cond, detail: detail || '' });

  async function newPage(opts) {
    const ctx = await browser.newContext(opts);
    const page = await ctx.newPage();
    page.errors = [];
    page.external = [];
    page.on('pageerror', (e) => page.errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') page.errors.push(m.text()); });
    await ctx.route('**/*', (route) => {
      const u = route.request().url();
      if (u.startsWith('file:') || u.startsWith('data:')) return route.continue();
      page.external.push(u);
      return route.abort();
    });
    page.on('dialog', (d) => d.accept());
    return page;
  }
  const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

  /* --- スマホ幅（360px）で全画面を巡回 --- */
  const page = await newPage({ viewport: { width: 360, height: 740 } });
  await page.goto(BASE + '#/');
  const D = await page.evaluate(() => ({
    chapters: SSA_DATA.chapters.map((c) => ({ id: c.id, sections: c.sections.length })),
    terms: SSA_DATA.glossary.map((t) => t.id)
  }));
  const routes = ['#/', '#/glossary', '#/sim', '#/final', '#/progress'].concat(D.chapters.flatMap((c) => ['#/chapter/' + c.id, '#/quiz/' + c.id]));
  for (const r of routes) {
    await page.goto(BASE + r);
    await page.waitForTimeout(80);
    const len = await page.evaluate(() => document.querySelector('main').innerText.trim().length);
    const ov = await overflow(page);
    ok(`表示 ${r}`, len > 50 && ov <= 1, `本文${len}文字・横はみ出し${ov}px`);
    if (OUT && ['#/', '#/chapter/ch4', '#/glossary', '#/sim'].includes(r)) await page.screenshot({ path: path.join(OUT, 'mobile' + r.replace(/[#/]/g, '_') + '.png'), fullPage: true });
  }
  for (const c of D.chapters) {
    await page.goto(BASE + '#/chapter/' + c.id);
    const n = await page.$$eval('.lesson-section', (els) => els.length);
    ok(`章 ${c.id} の節がすべて表示される`, n === c.sections, `${n}/${c.sections}`);
    const rubies = await page.$$eval('ruby', (els) => els.length);
    ok(`章 ${c.id} にふりがな（ruby）がある`, rubies > 0, `${rubies}個`);
  }

  /* --- 本文中の用語リンクがすべて用語カードに届く --- */
  const hrefs = new Set();
  for (const c of D.chapters) {
    await page.goto(BASE + '#/chapter/' + c.id);
    (await page.$$eval('a.term', (as) => as.map((a) => a.getAttribute('href')))).forEach((h) => hrefs.add(h));
  }
  let broken = [];
  for (const h of hrefs) {
    await page.goto(BASE + h);
    await page.waitForTimeout(30);
    const id = h.split('/').pop();
    if (!(await page.$('#term-' + id + '.is-target'))) broken.push(h);
  }
  ok('本文の用語リンク → 用語集の該当カード', !broken.length, `${hrefs.size}種類のリンク中 届かないもの ${broken.length}` + (broken.length ? `: ${broken.join(', ')}` : ''));

  /* --- 用語集の検索と絞り込み --- */
  await page.goto(BASE + '#/glossary');
  await page.fill('#g-search', 'はいとう');
  const hit = await page.$$eval('.term-card', (els) => els.map((e) => e.id));
  ok('用語集の検索（ひらがな）', hit.includes('term-haito'), hit.join(','));
  await page.fill('#g-search', '');
  await page.click('[data-cat="chart"]');
  const chartCount = await page.$$eval('.term-card', (els) => els.length);
  ok('用語集のカテゴリ絞り込み', chartCount > 0 && chartCount < D.terms.length, `チャート ${chartCount}語`);

  /* --- 章末クイズ：途中で再読み込みしても再開でき、結果が保存される --- */
  await page.goto(BASE + '#/quiz/ch1');
  const answers = await page.evaluate(() => SSA_DATA.chapters.find((c) => c.id === 'ch1').quiz.map((q) => q.answer));
  await page.click(`[data-choice="${answers[0]}"]`);
  await page.click('[data-action="next"]');
  await page.reload();
  const head = await page.textContent('.quiz-head');
  ok('章末クイズの途中再開', /2 \/ 5問目/.test(head), head.replace(/\s+/g, ' ').trim());
  for (let i = 1; i < 5; i++) { await page.click(`[data-choice="${answers[i]}"]`); await page.click('[data-action="next"]'); }
  const score = await page.textContent('.result-score');
  ok('章末クイズ全問正解で 5/5', /5\s*\/ 5/.test(score), score.trim());
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('stockStudy.v1.progress')).quizzes.ch1);
  ok('クイズ成績の保存（localStorage）', saved && saved.best === 5, JSON.stringify(saved));

  /* --- 総合テスト → 修了画面 --- */
  /* 第3弾：総合テストは第1セット・第2セットから選ぶ */
  await page.goto(BASE + '#/final');
  const setCards = await page.$$eval('.final-set', (els) => els.map((e) => e.getAttribute('data-set')));
  ok('総合テストで第1セット・第2セットを選べる', setCards.join(',') === 'set1,set2', setCards.join(','));
  await page.click('.final-set[data-set="set1"] a');
  const fa = await page.evaluate(() => SSA_DATA.finalTest.questions.map((q) => q.answer));
  for (let i = 0; i < fa.length; i++) { await page.click(`[data-choice="${fa[i]}"]`); await page.click('[data-action="next"]'); }
  const cert = await page.textContent('.certificate');
  ok('総合テスト第1セット全問正解で修了画面と称号', /100%/.test(cert) && /第1セット/.test(cert), cert.replace(/\s+/g, ' ').trim());
  const fb = await page.evaluate(() => SSA_DATA.finalTest2.questions.map((q) => q.answer));
  await page.goto(BASE + '#/final/set2');
  await page.click(`[data-choice="${fb[0]}"]`);
  await page.click('[data-action="next"]');
  await page.reload();
  ok('総合テスト第2セットの途中再開', /2 \/ 20問目/.test(await page.textContent('.quiz-head')));
  for (let i = 1; i < fb.length; i++) { await page.click(`[data-choice="${i % 5 === 0 ? (fb[i] + 1) % 4 : fb[i]}"]`); await page.click('[data-action="next"]'); }
  const cert2 = await page.textContent('.certificate');
  ok('総合テスト第2セットの修了画面（3問まちがえて17/20問・85%）', /85%/.test(cert2) && /第2セット/.test(cert2), cert2.replace(/\s+/g, ' ').trim());
  const rec = await page.evaluate(() => ({ s1: JSON.parse(localStorage.getItem('stockStudy.v1.progress')).final, s2: JSON.parse(localStorage.getItem('stockStudy.v1.final2')) }));
  ok('総合テストの成績の保存（第1セットは従来の形式、第2セットは別キー）', rec.s1 && rec.s1.best === 20 && rec.s2 && rec.s2.best === 17, JSON.stringify(rec));

  /* --- シミュレーション：開始 → 売買 → 12か月 → 振り返り、再読み込みで継続 --- */
  await page.goto(BASE + '#/sim');
  await page.click('[data-action="start"]');
  await page.fill('#qty-snack', '100');
  await page.click('[data-buy="snack"]');
  const msg = await page.textContent('#co-snack .trade-msg');
  ok('シミュレーションで買える', /買いました/.test(msg), msg);
  /* 第2弾P4：値動きの小さなグラフの最新月の点が、引き伸ばされず丸く表示される */
  const dot = await page.evaluate(() => { const d = document.querySelector('.spark-dot'); if (!d) return null; const r = d.getBoundingClientRect(); return { w: r.width, h: r.height }; });
  ok('値動きの小さなグラフの最新月の点が丸い', !!dot && Math.abs(dot.w - dot.h) < 0.5, dot ? `${dot.w}×${dot.h}px` : '点が見つからない');
  await page.fill('#qty-robot', '999999');
  await page.click('[data-buy="robot"]');
  ok('現金を超える買いは断られる', /足りません/.test(await page.textContent('#co-robot .trade-msg')));
  await page.click('[data-action="next"]');
  await page.reload();
  ok('シミュレーションの状態が再読み込み後も続く', /2か月目/.test(await page.textContent('h1')));
  for (let i = 1; i < 12; i++) await page.click('[data-action="next"]');
  const refl = await page.$$eval('.reflection li', (els) => els.length);
  ok('12か月後に振り返りコメントが出る', refl >= 2, `${refl}件`);
  ok('資産推移グラフ（SVG）がある', !!(await page.$('.chart-box svg polyline')));
  if (OUT) await page.screenshot({ path: path.join(OUT, 'mobile_sim_result.png'), fullPage: true });

  /* --- 第3弾：文字サイズの切り替え（学習の記録画面）。設定は別キーに保存され、再読み込み後も続く --- */
  await page.goto(BASE + '#/progress');
  const fsBefore = await page.evaluate(() => parseFloat(getComputedStyle(document.body).fontSize));
  await page.click('.seg [data-font="large"]');
  const fsLarge = await page.evaluate(() => ({ attr: document.documentElement.getAttribute('data-font'), size: parseFloat(getComputedStyle(document.body).fontSize) }));
  ok('文字サイズ「大きめ」に切り替わる', fsBefore === 16 && fsLarge.attr === 'large' && fsLarge.size === 18, `標準${fsBefore}px → 大きめ${fsLarge.size}px`);
  await page.goto(BASE + '#/chapter/ch9');
  await page.reload();
  const kept = await page.evaluate(() => ({ attr: document.documentElement.getAttribute('data-font'), st: localStorage.getItem('stockStudy.v1.settings'), prog: JSON.parse(localStorage.getItem('stockStudy.v1.progress')).v }));
  ok('文字サイズの設定が保存され、再読み込み後も続く（既存の進捗データはそのまま）', kept.attr === 'large' && /"fontSize":"large"/.test(kept.st) && kept.prog === 1, JSON.stringify(kept));
  for (const r of ['#/chapter/ch9', '#/chapter/ch10', '#/sim', '#/final', '#/glossary']) {
    await page.goto(BASE + r);
    await page.waitForTimeout(60);
    ok(`大きめの文字でも横にはみ出さない ${r}`, (await overflow(page)) <= 1);
  }
  if (OUT) { await page.goto(BASE + '#/chapter/ch9'); await page.screenshot({ path: path.join(OUT, 'mobile_large_ch9.png') }); }
  await page.goto(BASE + '#/progress');
  await page.click('.seg [data-font="normal"]');
  ok('文字サイズを「標準」に戻せる', await page.evaluate(() => document.documentElement.getAttribute('data-font') === 'normal' && parseFloat(getComputedStyle(document.body).fontSize) === 16));

  /* --- ホームの「続きから」 --- */
  await page.goto(BASE + '#/');
  ok('ホームに「続きから」が出る', /続きから/.test(await page.textContent('.hero')));

  ok('JavaScript のエラーがない', !page.errors.length, page.errors.join(' | '));
  ok('外部への通信がない', !page.external.length, page.external.join(' | '));

  /* --- PC幅・ダークモード --- */
  const pc = await newPage({ viewport: { width: 1280, height: 900 }, colorScheme: 'dark' });
  for (const r of ['#/', '#/chapter/ch4', '#/sim', '#/glossary']) {
    await pc.goto(BASE + r);
    await pc.waitForTimeout(80);
    ok(`PC幅・ダーク ${r}`, (await overflow(pc)) <= 1);
    if (OUT && r === '#/chapter/ch4') await pc.screenshot({ path: path.join(OUT, 'pc_dark_ch4.png') });
  }
  ok('PC幅でも JavaScript のエラーがない', !pc.errors.length, pc.errors.join(' | '));

  /* --- localStorage が使えない環境 --- */
  const nols = await newPage({ viewport: { width: 360, height: 740 } });
  await nols.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } });
  });
  await nols.goto(BASE + '#/');
  ok('localStorage が使えないときは保存できない旨を表示して動く', /記録が保存できない/.test(await nols.textContent('main')) && !nols.errors.length, nols.errors.join(' | '));

  await browser.close();
  const failed = results.filter((r) => !r.pass);
  console.log('=== 表示確認（ヘッドレス Chromium） ===');
  results.forEach((r) => console.log(`${r.pass ? '○' : '×'} ${r.name}${r.detail ? '（' + r.detail + '）' : ''}`));
  console.log(`\n${results.length}項目中 ${results.length - failed.length}項目OK、${failed.length}項目NG`);
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
