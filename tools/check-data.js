#!/usr/bin/env node
/* データ整合性チェック
   使い方：リポジトリのルートで  node tools/check-data.js
   index.html に書かれた順にデータファイルを読み込み、内容の整合性を確かめる。
   エラーが1件でもあれば終了コード1。警告は表示のみ。 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const errors = [];
const warnings = [];
const info = [];
const err = (m) => errors.push(m);
const warn = (m) => warnings.push(m);

/* ---------- 1. index.html とスクリプトの読み込み ---------- */
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const srcs = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map((m) => m[1]);
srcs.forEach((s) => { if (!fs.existsSync(path.join(ROOT, s))) err(`index.html が読み込むファイルがありません: ${s}`); });
const chapterFiles = fs.readdirSync(path.join(ROOT, 'js/data/chapters')).filter((f) => f.endsWith('.js'));
chapterFiles.forEach((f) => { if (!srcs.includes('js/data/chapters/' + f)) err(`章ファイルが index.html から読み込まれていません: ${f}`); });
if (/https?:\/\//.test(html.replace(/xmlns='http:\/\/www\.w3\.org\/2000\/svg'/g, ''))) err('index.html に外部URLへの参照があります（オフライン動作の条件に反する）');
if (!html.includes('このアプリは学習用です')) err('フッターに「このアプリは学習用です」の注意書きがありません');
if (!/金融庁・国税庁などの公式情報を確認/.test(html)) err('フッターに公式情報の確認を促す注記がありません');

const ctx = { window: {}, console };
ctx.SSA_DATA = undefined;
vm.createContext(ctx);
srcs.filter((s) => s.startsWith('js/data/')).forEach((s) => {
  const code = fs.readFileSync(path.join(ROOT, s), 'utf8');
  try {
    vm.runInContext(code, ctx, { filename: s });
    if (!ctx.SSA_DATA && ctx.window.SSA_DATA) ctx.SSA_DATA = ctx.window.SSA_DATA;
  } catch (e) { err(`${s} の読み込みでエラー: ${e.message}`); }
});
const D = ctx.window.SSA_DATA;
if (!D) { console.error('SSA_DATA が読み込めませんでした'); process.exit(1); }

/* ---------- 記法の検査用 ---------- */
const RE_RUBY = /\{([^{}|]+)\|([^{}|]+)\}/g;
const RE_TERM = /\[\[([a-z0-9-]+)(?:\|([^\]]+))?\]\]/g;
const termIds = new Set(D.glossary.map((t) => t.id));
function strings(v, out = []) {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => strings(x, out));
  else if (v && typeof v === 'object') Object.values(v).forEach((x) => strings(x, out));
  return out;
}
function checkMarkup(where, s) {
  let m;
  const re = new RegExp(RE_TERM.source, 'g');
  while ((m = re.exec(s))) if (!termIds.has(m[1])) err(`${where}: 用語リンク切れ [[${m[1]}]]`);
  const rest = s.replace(RE_TERM, '$2').replace(RE_RUBY, '$1');
  if (/[{}]|\[\[|\]\]/.test(rest)) err(`${where}: 記法の閉じ忘れ・書き誤りの可能性: ${s.slice(0, 60)}…`);
  if ((s.match(/\*\*/g) || []).length % 2) err(`${where}: 強調記法 ** の数が奇数です`);
}

/* ---------- 禁止表現（「」の中で否定・引用として使う場合は許可） ---------- */
const BANNED = [
  /必ず(儲|もう)か/, /絶対(に)?(儲|もう|上が|損(を)?し(ない|ません))/, /元本保証/, /確実に(儲|もう|上が|増え)/,
  /(おすすめ|オススメ|推奨)(の)?(銘柄|株|商品)/, /今が買い/, /買い時/, /値上がり確実/, /損をしない方法/
];
const REAL_COMPANY_HINTS = ['トヨタ', 'ソニー', '任天堂', 'ソフトバンク', '日立', 'パナソニック', 'セブン', 'ローソン', 'ファミリーマート', 'カルビー', '明治', 'ユニクロ', 'ファーストリテイリング', 'Apple', 'Google', 'Amazon', 'テスラ', 'Tesla', 'NVIDIA',
  /* 第2弾P2：実在の同業・類似名が見つかったため改名した旧社名と、その確認で見つかった実在の名前 */
  'あおぞら', 'こむぎ堂', 'からくり', 'カラクリ', 'サクポリ', 'ポコパン', 'てくてくロビ'];
function insideQuote(s, idx) {
  const open = s.lastIndexOf('「', idx), close = s.lastIndexOf('」', idx);
  return open > close && s.indexOf('」', idx) !== -1;
}
/* 直後で打ち消している（「〜わけではない」等）場合は、誤解を正す説明として許可 */
const NEGATION = /^.{0,12}?(わけでは|とは限|とは言え|ではありません|ではない|を同時に約束|ことが約束されて)/;
function checkExpressions(where, s, distractor) {
  if (distractor) return; /* クイズの不正解の選択肢は「誤った考え」として意図的に置いている */
  BANNED.forEach((re) => {
    const g = new RegExp(re.source, 'g');
    let m;
    while ((m = g.exec(s))) {
      if (insideQuote(s, m.index) || NEGATION.test(s.slice(m.index + m[0].length))) continue;
      err(`${where}: 禁止表現「${m[0]}」が、引用（「」）や打ち消しの形でなく使われています`);
    }
  });
  REAL_COMPANY_HINTS.forEach((n) => { if (s.includes(n)) err(`${where}: 実在企業を連想させる名前「${n}」が含まれています`); });
}

/* ---------- 2. 章 ---------- */
const chapterIds = new Set();
const orders = new Set();
const answerPos = [0, 0, 0, 0, 0];
function checkQuestion(where, q) {
  if (!q.q || !q.q.trim()) err(`${where}: 問題文が空です`);
  if (!Array.isArray(q.choices) || q.choices.length < 2 || q.choices.length > 5) err(`${where}: 選択肢の数が不正です`);
  else {
    if (new Set(q.choices).size !== q.choices.length) err(`${where}: 同じ選択肢が重複しています`);
    q.choices.forEach((c, i) => { if (!c || !String(c).trim()) err(`${where}: 選択肢${i + 1}が空です`); });
    if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer >= q.choices.length) err(`${where}: 正解の参照（answer=${q.answer}）が選択肢の範囲外です`);
    else answerPos[q.answer]++;
  }
  if (!q.explain || q.explain.trim().length < 10) err(`${where}: 解説がない、または短すぎます`);
}

D.chapters.forEach((ch) => {
  const w = `章 ${ch.id}`;
  if (chapterIds.has(ch.id)) err(`${w}: id が重複しています`);
  chapterIds.add(ch.id);
  if (orders.has(ch.order)) err(`${w}: order が重複しています`);
  orders.add(ch.order);
  ['label', 'title', 'lead'].forEach((k) => { if (!ch[k]) err(`${w}: ${k} がありません`); });
  if (!(ch.minutes > 0)) err(`${w}: minutes がありません`);
  if (!Array.isArray(ch.sections) || ch.sections.length < 2) err(`${w}: 節が2つ未満です`);
  (ch.sections || []).forEach((s, si) => {
    if (!s.heading) err(`${w} 節${si + 1}: 見出しがありません`);
    if (!s.blocks || !s.blocks.length) err(`${w} 節${si + 1}: 本文ブロックがありません`);
    (s.blocks || []).forEach((b, bi) => {
      const bw = `${w} 節${si + 1} ブロック${bi + 1}(${b.type})`;
      const known = ['p', 'list', 'table', 'flow', 'example', 'risk', 'note', 'tip', 'link', 'candles', 'anatomy'];
      if (!known.includes(b.type)) err(`${bw}: 未知のブロック種別です`);
      if (b.type === 'table') {
        if (!b.head || !b.rows || !b.rows.length) err(`${bw}: 表の見出しか行がありません`);
        (b.rows || []).forEach((r, ri) => { if (r.length !== b.head.length) err(`${bw}: ${ri + 1}行目の列数が見出しと一致しません`); });
        const hasDigit = (b.rows || []).some((r) => r.some((c) => /\d/.test(c)));
        if (hasDigit && !b.fictional && !b.factual) err(`${bw}: 数字を含む表に fictional（架空の例）/ factual（一般的事実）の指定がありません`);
      }
      if (b.type === 'link' && !/^#\/[\w/-]*$/.test(b.href)) err(`${bw}: アプリ内リンク（#/〜）以外が指定されています`);
      if (b.type === 'link' && b.href.startsWith('#/chapter/') && !D.chapters.some((c) => '#/chapter/' + c.id === b.href)) err(`${bw}: リンク先の章がありません`);
      if (b.type === 'candles') {
        (b.data || []).forEach((d, di) => {
          const [o, h, l, c] = d;
          if (!(h >= Math.max(o, c) && l <= Math.min(o, c))) err(`${bw}: ${di + 1}本目の高値・安値が始値・終値と矛盾しています`);
        });
      }
    });
  });
  if (!(ch.sections || []).some((s) => s.blocks.some((b) => b.type === 'risk'))) err(`${w}: 「リスクの話」ブロックがありません（元本が減る前提を各章で扱う）`);
  if (!Array.isArray(ch.points) || ch.points.length < 3) err(`${w}: まとめのポイントが3つ未満です`);
  if (!Array.isArray(ch.quiz) || ch.quiz.length !== 5) err(`${w}: 章末クイズが5問ではありません（${(ch.quiz || []).length}問）`);
  (ch.quiz || []).forEach((q, qi) => checkQuestion(`${w} クイズ${qi + 1}`, q));
  strings([ch.title, ch.lead, ch.sections, ch.points]).forEach((s) => { checkMarkup(w, s); checkExpressions(w, s); });
  (ch.quiz || []).forEach((q) => {
    strings([q.q, q.explain, q.choices[q.answer]]).forEach((s) => { checkMarkup(w, s); checkExpressions(w, s); });
    q.choices.forEach((c, i) => { checkMarkup(w, c); checkExpressions(w, c, i !== q.answer); });
  });
});
info.push(`章：${D.chapters.length}（${D.chapters.map((c) => c.id).join(', ')}）／ 章末クイズ合計 ${D.chapters.reduce((a, c) => a + (c.quiz || []).length, 0)}問`);
['ch0', 'ch1', 'ch2', 'ch3', 'ch4', 'ch5', 'ch6', 'ch7', 'ch8', 'ch9', 'ch10'].forEach((id) => { if (!chapterIds.has(id)) err(`指示書のカリキュラムにある章 ${id} がありません`); });
const ch7 = D.chapters.find((c) => c.id === 'ch7');
if (ch7 && !ch7.sections.some((s) => s.blocks.some((b) => b.type === 'note'))) err('第7章に制度の注記（note）がありません');

/* ---------- 2b. ふりがな辞書と自動付与の結果 ---------- */
(D.ruby || []).forEach(([w, r], i) => {
  if (!/^[\u4e00-\u9fff々ぁ-ん]+$/.test(w) || !/[\u4e00-\u9fff]/.test(w)) err(`ふりがな辞書${i + 1}: 語「${w}」が漢字を含む語ではありません`);
  if (!/^[ぁ-んー]+$/.test(r)) err(`ふりがな辞書${i + 1}: 読み「${r}」がひらがなではありません`);
});
try {
  const cctx = { window: { SSA_DATA: D }, Set };
  vm.createContext(cctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8'), cctx, { filename: 'js/core.js' });
  const S = cctx.window.SSA;
  let added = 0;
  D.chapters.forEach((ch) => {
    const out = strings([ch.sections.map((s) => S.rubyize(s, new Set())), S.rubyize(ch.points, new Set()), ch.quiz.map((q) => S.rubyize(q, new Set()))]);
    out.forEach((s) => { checkMarkup(`章 ${ch.id}（ふりがな自動付与後）`, s); added += (s.match(RE_RUBY) || []).length; });
  });
  info.push(`ふりがな：辞書 ${(D.ruby || []).length}語／自動付与後のレッスン・クイズ内のふりがな ${added}か所`);
} catch (e) { err(`ふりがな自動付与の確認でエラー: ${e.message}`); }

/* ---------- 3. 用語集 ---------- */
const catIds = new Set(D.glossaryCategories.map((c) => c.id));
const seen = new Set();
const derived = {};
D.chapters.forEach((ch) => strings([ch.lead, ch.sections, ch.points]).forEach((s) => {
  for (const m of s.matchAll(new RegExp(RE_TERM.source, 'g'))) (derived[m[1]] = derived[m[1]] || new Set()).add(ch.id);
}));
if (D.glossary.length < 100) err(`用語集が100語未満です（${D.glossary.length}語）`);  /* 第3弾で60語→100語以上に引き上げ */
D.glossary.forEach((t) => {
  const w = `用語 ${t.id}`;
  if (seen.has(t.id)) err(`${w}: id が重複しています`);
  seen.add(t.id);
  if (!/^[a-z0-9-]+$/.test(t.id)) err(`${w}: id に使えない文字があります`);
  ['name', 'reading', 'short', 'analogy'].forEach((k) => { if (!t[k] || !String(t[k]).trim()) err(`${w}: ${k} がありません`); });
  if (!catIds.has(t.category)) err(`${w}: カテゴリ ${t.category} が定義されていません`);
  (t.chapters || []).forEach((c) => {
    if (!chapterIds.has(c)) err(`${w}: 登場章 ${c} が存在しません`);
    else if (!(derived[t.id] && derived[t.id].has(c))) warn(`${w}: 登場章に ${c} と書かれていますが、その章の本文から [[${t.id}]] へのリンクがありません`);
  });
  const all = new Set([...(t.chapters || []), ...(derived[t.id] || [])]);
  if (!all.size) err(`${w}: 登場する章が1つもありません`);
  strings([t.short, t.analogy]).forEach((s) => { checkMarkup(w, s); checkExpressions(w, s); });
});
const names = D.glossary.map((t) => t.name);
names.forEach((n, i) => { if (names.indexOf(n) !== i) err(`用語名が重複しています: ${n}`); });
info.push(`用語集：${D.glossary.length}語／カテゴリ ${D.glossaryCategories.map((c) => `${c.name}${D.glossary.filter((t) => t.category === c.id).length}`).join('・')}`);
const unlinked = D.glossary.filter((t) => !derived[t.id]).map((t) => t.id);
if (unlinked.length) warn(`本文からリンクされていない用語（用語集からは参照可能）: ${unlinked.join(', ')}`);

/* ---------- 4. 総合テスト（第1セット：導入〜第8章、第2セット：全章。第3弾で第2セットを追加） ---------- */
const chapterQuizTexts = new Set(D.chapters.flatMap((c) => c.quiz.map((q) => q.q)));
const finalTexts = new Map();
function checkFinalSet(label, ft, requireScope) {
  if (!ft) { err(`${label}のデータがありません`); return; }
  if (ft.questions.length !== 20) err(`${label}が20問ではありません（${ft.questions.length}問）`);
  const per = {};
  const pos = [0, 0, 0, 0];
  ft.questions.forEach((q, i) => {
    const w = `${label}${i + 1}`;
    if (!chapterIds.has(q.chapter)) err(`${w}: 出題元の章 ${q.chapter} が存在しません`);
    per[q.chapter] = (per[q.chapter] || 0) + 1;
    checkQuestion(w, q);
    if (Number.isInteger(q.answer) && q.answer < 4) pos[q.answer]++;
    strings([q.q, q.explain]).forEach((s) => { checkMarkup(w, s); checkExpressions(w, s); });
    q.choices.forEach((c, ci) => { checkMarkup(w, c); checkExpressions(w, c, ci !== q.answer); });
    if (chapterQuizTexts.has(q.q)) warn(`${w} は章末クイズと同じ問題文です`);
    if (finalTexts.has(q.q)) err(`${w} は ${finalTexts.get(q.q)} と同じ問題文です`);
    finalTexts.set(q.q, w);
  });
  (requireScope || D.chapters.map((c) => c.id)).forEach((id) => { if (!per[id]) err(`${label}に ${id} からの出題がありません`); });
  if (Math.max(...pos) > 8) warn(`${label}の正解位置が偏っています（ア/イ/ウ/エ：${pos.join('/')}）`);
  info.push(`${label}：${ft.questions.length}問（章別 ${Object.entries(per).map(([k, v]) => `${k}:${v}`).join(' ')}／正解位置 ア/イ/ウ/エ ${pos.join('/')}）`);
}
checkFinalSet('総合テスト第1セット', D.finalTest, D.finalTest && D.finalTest.scope);
checkFinalSet('総合テスト第2セット', D.finalTest2, null);
if (D.finalTest) {
  const ft = D.finalTest;
  const mins = ft.titles.map((t) => t.min);
  if (mins.some((m, i) => i && m >= mins[i - 1])) err('称号の min が大きい順に並んでいません');
  if (mins[mins.length - 1] !== 0) err('称号の最後の min が0ではありません（どの正答率にも称号がつくようにする）');
  info.push(`称号：${ft.titles.length}段階（両セット共通）`);
}
info.push(`正解位置の分布（ア/イ/ウ/エ）：${answerPos.slice(0, 4).join(' / ')}`);
/* 第2弾P4：正解位置の偏りの再発防止（全問の4割を超える位置があれば警告） */
{
  const totalQ = answerPos.reduce((a, b) => a + b, 0);
  answerPos.forEach((n, i) => { if (totalQ && n / totalQ > 0.4) warn(`正解位置が「${'アイウエオ'[i]}」に偏っています（${n}/${totalQ}問）`); });
}

/* ---------- 5. シミュレーション ---------- */
const sim = D.sim;
if (!sim) err('シミュレーションのデータがありません');
else {
  if (sim.startCash !== 1000000) err(`仮想資金が100万円ではありません（${sim.startCash}）`);
  if (sim.months !== 12) err(`期間が12か月ではありません（${sim.months}）`);
  if (!Array.isArray(sim.market) || sim.market.length !== sim.months) err('市場全体のニュースが月数と一致しません');
  if (sim.companies.length !== 5) err(`架空の会社が5社ではありません（${sim.companies.length}社）`);
  const ids = new Set();
  sim.companies.forEach((c) => {
    const w = `シミュレーション ${c.id}`;
    if (ids.has(c.id)) err(`${w}: id が重複しています`);
    ids.add(c.id);
    ['name', 'sector', 'desc'].forEach((k) => { if (!c[k]) err(`${w}: ${k} がありません`); });
    if (c.prices.length !== sim.months) err(`${w}: 株価系列が${sim.months}か月分ではありません（${c.prices.length}）`);
    c.prices.forEach((p, i) => {
      if (!Number.isInteger(p) || p < 100 || p > 100000) err(`${w}: ${i + 1}か月目の株価 ${p} が範囲（100〜100,000円の整数）外です`);
      if (i) { const r = (p - c.prices[i - 1]) / c.prices[i - 1]; if (Math.abs(r) > 0.5) err(`${w}: ${i + 1}か月目の変化率 ${(r * 100).toFixed(1)}% が±50%を超えています`); }
    });
    if (c.news.length !== sim.months) err(`${w}: ニュースカードが${sim.months}件ではありません（${c.news.length}）`);
    c.news.forEach((n, i) => { if (!n || n.trim().length < 8) err(`${w}: ${i + 1}か月目のニュースカードが空か短すぎます`); });
    /* ニュースの「上がり／下がり」と実際の値動きの向きの食い違いを検出（教材としての整合性） */
    c.news.forEach((n, i) => {
      if (!i) return;
      const d = c.prices[i] - c.prices[i - 1];
      if (/下がりました|売られ/.test(n) && !/上がりました|持ち直|反発|取り戻/.test(n) && d > 0) warn(`${w}: ${i + 1}か月目は値上がりなのに、ニュースが下落を説明しています`);
      if (/上がりました|持ち直|取り戻/.test(n) && !/下がりました|売られ/.test(n) && d < 0) warn(`${w}: ${i + 1}か月目は値下がりなのに、ニュースが上昇を説明しています`);
    });
    strings([c.name, c.desc, c.news]).forEach((s) => { checkMarkup(w, s); checkExpressions(w, s); });
    const lo = Math.min(...c.prices), hi = Math.max(...c.prices);
    info.push(`  ${c.name}（${c.sector}）：${c.prices[0]}円 → ${c.prices[11]}円（期間中 ${lo}〜${hi}円）`);
  });
  strings(sim.market).forEach((s) => checkExpressions('シミュレーション 市場ニュース', s));
}

/* ---------- 6. 乱数・外部通信を使っていないか ---------- */
function walk(dir) { return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]); }
walk(path.join(ROOT, 'js')).filter((f) => f.endsWith('.js')).forEach((f) => {
  const code = fs.readFileSync(f, 'utf8');
  const rel = path.relative(ROOT, f);
  if (/Math\.random/.test(code)) err(`${rel}: Math.random を使っています（結果が決定的でなくなる）`);
  if (/\bfetch\(|XMLHttpRequest|WebSocket|navigator\.sendBeacon/.test(code)) err(`${rel}: サーバ通信のコードがあります`);
  if (/https?:\/\//.test(code)) err(`${rel}: 外部URLが含まれています`);
});
const css = fs.readFileSync(path.join(ROOT, 'css/style.css'), 'utf8');
if (/@import|url\(\s*['"]?https?:/.test(css)) err('css/style.css に外部リソースの読み込みがあります');

/* ---------- 7. シミュレーションのロジックを1回通す ---------- */
try {
  const sctx = { window: { SSA_DATA: D, SSA: { esc: (s) => String(s), yen: (n) => Math.round(n) + '円', num: (n) => String(Math.round(n)), views: {} } } };
  vm.createContext(sctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/sim.js'), 'utf8'), sctx, { filename: 'js/sim.js' });
  const L = sctx.window.SSA.SimLogic;
  const s = L.newState(sim);
  if (L.buy(sim, s, 'game', 1e9).ok) err('シミュレーション：現金を超える買いが通ってしまいます');
  if (L.sell(sim, s, 'game', 1).ok) err('シミュレーション：持っていない株の売りが通ってしまいます');
  if (L.buy(sim, s, 'game', 0).ok || L.buy(sim, s, 'game', -5).ok || L.buy(sim, s, 'game', 'abc').ok) err('シミュレーション：0以下や数字でない株数の買いが通ってしまいます');
  sim.companies.forEach((c) => L.buy(sim, s, c.id, 50));
  if (Math.abs(L.total(sim, s) - sim.startCash) > 1e-6) err('シミュレーション：買った直後の合計資産が元の金額と一致しません');
  for (let i = 0; i < 12; i++) L.advance(sim, s);
  if (!s.finished || s.values.length !== 12) err('シミュレーション：12か月で終了しない、または資産の記録が12件ではありません');
  const expected = s.cash + sim.companies.reduce((a, c) => a + 50 * c.prices[11], 0);
  if (s.values[11] !== expected) err('シミュレーション：最終月の資産の計算が一致しません');
  if (!L.reflect(sim, s).length) err('シミュレーション：振り返りコメントが出ません');
  info.push(`シミュレーションのロジック確認：各社50株を1か月目に買って12か月持つと最終資産 ${s.values[11].toLocaleString('ja-JP')}円（同一入力なら毎回同じ）`);
} catch (e) { err(`シミュレーションのロジック確認でエラー: ${e.message}`); }

/* ---------- 結果 ---------- */
console.log('=== データ整合性チェック ===');
info.forEach((m) => console.log('・' + m));
console.log(`\n警告 ${warnings.length}件`);
warnings.forEach((m) => console.log('  ⚠ ' + m));
console.log(`エラー ${errors.length}件`);
errors.forEach((m) => console.log('  ✗ ' + m));
console.log(errors.length ? '\n結果：NG' : '\n結果：OK');
process.exit(errors.length ? 1 : 0);
