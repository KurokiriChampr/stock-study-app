/* ルーターと主要画面（ホーム・レッスン・章末クイズ・総合テスト・学習の記録） */
(function () {
  'use strict';
  var D = window.SSA_DATA;
  var SSA = window.SSA;
  var esc = SSA.esc;
  var rich = SSA.rich;
  var main = document.getElementById('main');

  SSA.views = SSA.views || {};

  /* ---------- 共通部品 ---------- */
  function crumbs(items) {
    return '<nav class="crumbs" aria-label="現在地">' + items.map(function (it, i) {
      return it.href && i < items.length - 1 ? '<a href="' + it.href + '">' + esc(it.label) + '</a>' : '<span>' + esc(it.label) + '</span>';
    }).join(' › ') + '</nav>';
  }
  SSA.crumbs = crumbs;

  function storageNotice() {
    return SSA.storageOk ? '' :
      '<p class="notice notice--warn small"><strong>記録が保存できない状態です。</strong>ブラウザの設定（プライベートモードなど）により、進み具合はこのページを閉じると消えます。</p>';
  }
  SSA.storageNotice = storageNotice;

  function quizStatus(p, ch) {
    if (!ch.quiz || !ch.quiz.length) return '';
    var q = p.quizzes[ch.id];
    if (!q) return '<span class="badge">クイズ未挑戦</span>';
    var cls = q.best === q.total ? 'badge badge--done' : 'badge badge--accent';
    return '<span class="' + cls + '">クイズ最高 ' + q.best + '/' + q.total + '</span>';
  }

  function routeLabel(route) {
    var m;
    if ((m = /^#\/chapter\/([\w-]+)/.exec(route))) { var c = SSA.chapterById(m[1]); return c ? c.label + '「' + SSA.plain(c.title) + '」' : null; }
    if ((m = /^#\/quiz\/([\w-]+)/.exec(route))) { var q = SSA.chapterById(m[1]); return q ? q.label + 'の章末クイズ' : null; }
    if (/^#\/sim/.test(route)) return '売買シミュレーション';
    if (/^#\/final/.test(route)) return '総合テスト';
    if (/^#\/glossary/.test(route)) return '用語集';
    if (/^#\/progress/.test(route)) return '学習の記録';
    return null;
  }

  function meter(label, value, pct) {
    return '<div class="meter"><p class="meter__label">' + esc(label) + '</p><p class="meter__value">' + esc(value) + '</p>' +
      '<div class="meter__bar" aria-hidden="true"><span style="width:' + pct + '%"></span></div></div>';
  }

  /* ---------- ホーム ---------- */
  function viewHome() {
    var p = SSA.progress.get();
    var chs = D.chapters;
    var quizChs = chs.filter(function (c) { return c.quiz && c.quiz.length; });
    var read = chs.filter(function (c) { return p.lessons[c.id] && p.lessons[c.id].done; }).length;
    var quizDone = quizChs.filter(function (c) { return p.quizzes[c.id]; }).length;
    var next = chs.filter(function (c) { return !(p.lessons[c.id] && p.lessons[c.id].done); })[0];
    var resumeLabel = p.lastRoute ? routeLabel(p.lastRoute) : null;

    var actions = '';
    if (resumeLabel) {
      actions += '<a class="btn btn--primary" href="' + esc(p.lastRoute) + '">続きから：' + esc(resumeLabel) + '</a>';
    }
    if (chs.length) {
      var first = next || chs[0];
      actions += '<a class="btn' + (resumeLabel ? '' : ' btn--primary') + '" href="#/chapter/' + first.id + '">' +
        (read === 0 ? 'はじめから学ぶ' : (next ? '次の章：' + esc(first.label) : 'もう一度はじめから')) + '</a>';
    }

    var list = chs.map(function (c) {
      var done = p.lessons[c.id] && p.lessons[c.id].done;
      return '<li><a href="#/chapter/' + c.id + '">' +
        '<span class="ch-no">' + esc(c.label) + '</span>' +
        '<span class="ch-title">' + rich(c.title) + '</span>' +
        '<span class="ch-lead">' + SSA.esc(SSA.plain(c.lead)) + '</span>' +
        '<span class="ch-status">' + (done ? '<span class="badge badge--done">読了</span>' : '<span class="badge">目安 ' + c.minutes + '分</span>') +
        quizStatus(p, c) + '</span></a></li>';
    }).join('');

    var fsets = finalSets();
    var frecs = fsets.map(function (x) { return x.getRecord(); });
    var tried = frecs.filter(Boolean);
    var finalLine = tried.length ? fsets.map(function (x, i) { return (i + 1) + ': ' + (frecs[i] ? frecs[i].best + '/' + frecs[i].total : '—'); }).join('・') : '未挑戦';
    var finalPct = tried.length ? Math.round(tried.reduce(function (a, r) { return a + r.best / r.total; }, 0) / fsets.length * 100) : 0;
    var pct = function (a, b) { return b ? Math.round(a / b * 100) : 0; };

    main.innerHTML =
      '<section class="hero">' +
        '<p class="eyebrow">中学生から大人まで・投資の入門</p>' +
        '<h1><small>ゼロからわかる</small>株の学校</h1>' +
        '<p class="lead">株ってなに？ どうして値段が動くの？ 損をしないために何を知っておけばいい？ ' +
        'お小遣いや文化祭の模擬店のたとえを使いながら、株と投資のしくみを一歩ずつ学びます。</p>' +
        '<div class="notice notice--warn"><p><strong>このアプリは学習用です。</strong>特定の銘柄や金融商品をすすめるものではありません。' +
        '実際の投資判断はご自身の責任で行ってください。投資では、値下がりによって最初に出したお金が減ることがあります。</p></div>' +
        storageNotice() +
        '<div class="btn-row">' + actions + '</div>' +
      '</section>' +
      '<section aria-label="学習の進み具合"><div class="progress-meter">' +
        meter('読み終えた章', read + ' / ' + chs.length, pct(read, chs.length)) +
        meter('挑戦した章末クイズ', quizDone + ' / ' + quizChs.length, pct(quizDone, quizChs.length)) +
        meter('総合テスト（最高）', finalLine, finalPct) +
      '</div></section>' +
      '<section><h2>コース</h2>' +
        (chs.length ? '<ol class="chapter-list">' + list + '</ol>' : '<p class="muted">レッスンは準備中です。</p>') +
      '</section>' +
      '<section><h2>学んだことを使ってみる</h2><div class="feature-grid">' +
        '<a class="feature" href="#/sim"><strong>売買シミュレーション</strong><span>架空の会社5社・12か月。仮想の100万円で、値動きとの向き合い方を体験します。</span></a>' +
        '<a class="feature" href="#/glossary"><strong>用語集</strong><span>' + D.glossary.length + '語を、一言説明と身近な例えで。検索・カテゴリ絞り込みつき。</span></a>' +
        '<a class="feature" href="#/final"><strong>総合テスト</strong><span>20問のセットが2つ（第1セット：導入〜第8章、第2セット：全章）。正答率に応じて修了の称号が表示されます。</span></a>' +
      '</div></section>' +
      '<p class="small"><a href="#/progress">学習の記録・文字の大きさの設定</a></p>';
  }

  /* ---------- レッスン ---------- */
  function viewChapter(id) {
    var ch = SSA.chapterById(id);
    if (!ch) return viewNotFound();
    var idx = D.chapters.indexOf(ch);
    var prev = D.chapters[idx - 1];
    var next = D.chapters[idx + 1];
    var p = SSA.progress.get();
    var done = p.lessons[ch.id] && p.lessons[ch.id].done;

    var toc = '<nav class="toc" aria-label="この章の目次"><p>この章の内容</p><ol>' +
      ch.sections.map(function (s, i) { return '<li><button type="button" data-scroll="sec-' + (i + 1) + '">' + rich(s.heading) + '</button></li>'; }).join('') +
      '<li><button type="button" data-scroll="sec-summary">大事なポイントのまとめ</button></li></ol></nav>';

    var sections = ch.sections.map(function (s0, i) {
      var s = SSA.rubyize(s0, new Set());
      return '<section class="lesson-section" id="sec-' + (i + 1) + '"><h2><span class="num">' + (i + 1) + '.</span>' + rich(s.heading) + '</h2>' +
        s.blocks.map(SSA.renderBlock).join('') + '</section>';
    }).join('');

    var hasQuiz = ch.quiz && ch.quiz.length;

    main.innerHTML =
      crumbs([{ label: 'ホーム', href: '#/' }, { label: ch.label }]) +
      '<header class="chapter-head"><p class="eyebrow">' + esc(ch.label) + '</p><h1>' + rich(ch.title) + '</h1>' +
        '<p class="lead">' + rich(ch.lead) + '</p><p class="meta">目安 ' + ch.minutes + '分' + (done ? '　<span class="badge badge--done">読了</span>' : '') + '</p></header>' +
      '<p class="fiction-banner">この章に出てくる会社名・金額・株価などの数字は、すべて説明のための架空の例です。</p>' +
      toc + sections +
      '<section class="summary" id="sec-summary"><h2>大事なポイントのまとめ</h2><ul>' +
        SSA.rubyize(ch.points, new Set()).map(function (pt) { return '<li>' + rich(pt) + '</li>'; }).join('') + '</ul></section>' +
      '<div class="btn-row btn-row--stretch">' +
        '<button type="button" class="btn" data-action="mark-read"' + (done ? ' disabled' : '') + '>' + (done ? '読了済み' : '読み終えた（記録する）') + '</button>' +
        (hasQuiz ? '<a class="btn btn--primary" href="#/quiz/' + ch.id + '">章末クイズに挑戦（' + ch.quiz.length + '問）</a>' : '') +
      '</div>' +
      '<nav class="pager" aria-label="前後の章">' +
        (prev ? '<a class="prev" href="#/chapter/' + prev.id + '"><small>← 前の章</small>' + esc(prev.label) + ' ' + rich(prev.title) + '</a>' : '<span></span>') +
        (next ? '<a class="next" href="#/chapter/' + next.id + '"><small>次の章 →</small>' + esc(next.label) + ' ' + rich(next.title) + '</a>' : '') +
      '</nav>';

    main.querySelectorAll('[data-scroll]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var target = document.getElementById(btn.getAttribute('data-scroll'));
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });
    var mark = main.querySelector('[data-action="mark-read"]');
    mark.addEventListener('click', function () {
      markRead(ch.id);
      mark.disabled = true;
      mark.textContent = '読了済み';
    });
  }

  function markRead(id) {
    SSA.progress.update(function (p) {
      if (!(p.lessons[id] && p.lessons[id].done)) p.lessons[id] = { done: true, at: SSA.nowIso() };
    });
  }
  SSA.markRead = markRead;

  /* ---------- 章末クイズ ---------- */
  function viewQuiz(id) {
    var ch = SSA.chapterById(id);
    if (!ch || !ch.quiz || !ch.quiz.length) return viewNotFound();
    var idx = D.chapters.indexOf(ch);
    var next = D.chapters[idx + 1];
    main.innerHTML = crumbs([{ label: 'ホーム', href: '#/' }, { label: ch.label, href: '#/chapter/' + ch.id }, { label: '章末クイズ' }]) +
      '<div id="quiz-root"></div>';
    if (!SSA.Quiz) { main.querySelector('#quiz-root').innerHTML = '<p class="muted">クイズは準備中です。</p>'; return; }
    SSA.Quiz.mount(document.getElementById('quiz-root'), {
      draftKey: ch.id,
      eyebrow: ch.label + ' 章末クイズ',
      title: ch.title,
      questions: ch.quiz.map(function (q) { return SSA.rubyize(q, new Set()); }),
      onFinish: function (score, total) {
        SSA.progress.update(function (p) {
          var prev = p.quizzes[ch.id];
          p.quizzes[ch.id] = {
            best: prev ? Math.max(prev.best, score) : score,
            last: score, total: total,
            attempts: (prev ? prev.attempts : 0) + 1,
            at: SSA.nowIso()
          };
          if (!(p.lessons[ch.id] && p.lessons[ch.id].done)) p.lessons[ch.id] = { done: true, at: SSA.nowIso() };
        });
      },
      resultHtml: function (score, total) {
        var msg = score === total ? '全問正解です。この章の内容はしっかり身についています。' :
          score >= Math.ceil(total * 0.6) ? 'よくできました。まちがえた問題の解説だけ、もう一度読んでおきましょう。' :
          'まちがえた問題の解説を読んでから、レッスンをもう一度見直してみましょう。';
        return '<p>' + msg + '</p><div class="btn-row">' +
          '<a class="btn" href="#/chapter/' + ch.id + '">レッスンに戻る</a>' +
          (next ? '<a class="btn btn--primary" href="#/chapter/' + next.id + '">次の章へ：' + esc(next.label) + '</a>' :
            '<a class="btn btn--primary" href="#/final">総合テストへ</a>') + '</div>';
      }
    });
  }

  /* ---------- 総合テスト ---------- */
  function titleFor(score, total) {
    var pct = total ? score / total * 100 : 0;
    var titles = D.finalTest.titles;
    for (var i = 0; i < titles.length; i++) if (pct >= titles[i].min) return titles[i];
    return titles[titles.length - 1];
  }
  SSA.titleFor = titleFor;

  /* 総合テストのセット。第1セットの成績は従来どおり progress.final、
     第2セットの成績は別キー stockStudy.v1.final2 に同じ形で保存する（既存の保存形式は変えない）。
     回答途中の状態は、どちらも progress.quizDraft[draftKey] に保存する。 */
  function finalSets() {
    var sets = [];
    if (D.finalTest && D.finalTest.questions && D.finalTest.questions.length) {
      sets.push({ id: 'set1', name: '第1セット', scope: '導入〜第8章', data: D.finalTest, draftKey: 'final',
        getRecord: function () { return SSA.progress.get().final; },
        setRecord: function (fn) { SSA.progress.update(function (pr) { pr.final = fn(pr.final); }); } });
    }
    if (D.finalTest2 && D.finalTest2.questions && D.finalTest2.questions.length) {
      sets.push({ id: 'set2', name: '第2セット', scope: '導入〜第10章（全章）', data: D.finalTest2, draftKey: 'final2',
        getRecord: function () { return SSA.store.load(SSA.KEYS.final2, null); },
        setRecord: function (fn) { SSA.store.save(SSA.KEYS.final2, fn(SSA.store.load(SSA.KEYS.final2, null))); } });
    }
    return sets;
  }
  SSA.finalSets = finalSets;

  function recordLine(r) {
    return r ? '最高 ' + r.best + '/' + r.total + '問（' + esc(titleFor(r.best, r.total).name) + '）・' + r.attempts + '回挑戦' : '未挑戦';
  }

  function viewFinal(setId) {
    var sets = finalSets();
    var head = crumbs([{ label: 'ホーム', href: '#/' }, { label: '総合テスト', href: setId ? '#/final' : null }].concat(setId ? [{ label: setId === 'set2' ? '第2セット' : '第1セット' }] : []));
    if (!sets.length || !SSA.Quiz || !D.finalTest || !D.finalTest.titles) {
      main.innerHTML = head + '<h1>総合テスト</h1><p class="muted">準備中です。</p>';
      return;
    }
    var set = setId ? sets.filter(function (x) { return x.id === setId; })[0] : null;
    if (setId && !set) return viewNotFound();
    if (set) return runFinal(set, head);

    var p = SSA.progress.get();
    var cards = sets.map(function (x) {
      var r = x.getRecord();
      var draft = p.quizDraft && p.quizDraft[x.draftKey];
      return '<div class="card final-set" data-set="' + x.id + '"><p class="eyebrow">' + esc(x.name) + '</p>' +
        '<h2>' + esc(x.scope) + 'から' + x.data.questions.length + '問</h2>' +
        '<p class="small">これまでの記録：' + recordLine(r) + '</p>' +
        '<div class="btn-row"><a class="btn btn--primary" href="#/final/' + x.id + '">' + (draft ? '続きから（' + (draft.idx + 1) + '問目）' : 'このセットを始める') + '</a></div></div>';
    }).join('');
    main.innerHTML = head +
      '<p class="eyebrow">総合テスト</p><h1>学んだことを確かめよう</h1>' +
      '<p class="lead">2つのセットから選べます。どちらも1問ごとに解説が表示され、最後に正答率に応じた修了の称号が表示されます。第2セットは、第9章・第10章も含めた全章からの出題です。</p>' +
      '<div class="stack">' + cards + '</div>' +
      '<div class="table-wrap"><table><caption>称号の目安（両セット共通）</caption><thead><tr><th scope="col">正答率</th><th scope="col">称号</th></tr></thead><tbody>' +
        D.finalTest.titles.map(function (t) { return '<tr><th scope="row">' + t.min + '%以上</th><td>' + esc(t.name) + '</td></tr>'; }).join('') +
      '</tbody></table></div>' +
      '<div class="btn-row"><a class="btn" href="#/">ホームへ</a></div>';
  }

  function runFinal(set, head) {
    var ft = set.data;
    main.innerHTML = head + '<div id="quiz-root"></div>';
    SSA.Quiz.mount(document.getElementById('quiz-root'), {
      draftKey: set.draftKey,
      eyebrow: '総合テスト ' + set.name,
      title: set.scope + 'から' + ft.questions.length + '問',
      questions: ft.questions.map(function (q) { return SSA.rubyize(q, new Set()); }),
      showChapter: true,
      onFinish: function (score, total) {
        set.setRecord(function (prev) {
          return { best: prev ? Math.max(prev.best, score) : score, last: score, total: total, attempts: (prev ? prev.attempts : 0) + 1, at: SSA.nowIso() };
        });
      },
      resultHtml: function (score, total) {
        var t = titleFor(score, total);
        var other = finalSets().filter(function (x) { return x.id !== set.id; })[0];
        return '<div class="certificate"><p class="cert-label">修 了</p>' +
          '<p class="muted small">ゼロからわかる株の学校 総合テスト ' + esc(set.name) + '</p>' +
          '<p class="cert-title">' + esc(t.name) + '</p>' +
          '<p>正答率 ' + Math.round(score / total * 100) + '%（' + score + ' / ' + total + '問）</p>' +
          '<p class="small">' + esc(t.message) + '</p></div>' +
          '<p class="small muted">称号は学習の到達度の目安です。投資の成績や、投資をしてよいかどうかを示すものではありません。</p>' +
          '<div class="btn-row"><a class="btn" href="#/">ホームへ</a><a class="btn" href="#/glossary">用語集で復習</a>' +
          (other ? '<a class="btn btn--primary" href="#/final/' + other.id + '">' + esc(other.name) + 'にも挑戦</a>' : '<a class="btn btn--primary" href="#/sim">シミュレーションを体験</a>') + '</div>';
      }
    });
  }

  /* ---------- 学習の記録 ---------- */
  function viewProgress() {
    var p = SSA.progress.get();
    var simState = SSA.store.load(SSA.KEYS.sim, null);
    var rows = D.chapters.map(function (c) {
      var l = p.lessons[c.id], q = p.quizzes[c.id];
      return '<tr><th scope="row"><a href="#/chapter/' + c.id + '">' + esc(c.label) + '</a></th>' +
        '<td>' + (l && l.done ? '読了（' + SSA.formatDate(l.at) + '）' : '—') + '</td>' +
        '<td>' + (q ? '最高 ' + q.best + '/' + q.total + '・前回 ' + q.last + '/' + q.total + '・' + q.attempts + '回' : '—') + '</td></tr>';
    }).join('');
    var simLine = '未開始';
    if (simState && simState.v === 1) simLine = simState.finished ? '終了済み（振り返りを表示できます）' : (simState.month + 1) + 'か月目まで進行中';

    main.innerHTML = crumbs([{ label: 'ホーム', href: '#/' }, { label: '学習の記録' }]) +
      '<h1>学習の記録</h1>' + storageNotice() +
      '<section aria-labelledby="set-font"><h2 id="set-font">表示の設定</h2>' +
        '<p class="small">本文の文字の大きさ</p>' +
        '<div class="seg" role="group" aria-label="文字の大きさ">' +
          '<button type="button" data-font="normal" aria-pressed="' + (SSA.settings.get().fontSize === 'normal') + '">標準</button>' +
          '<button type="button" data-font="large" aria-pressed="' + (SSA.settings.get().fontSize === 'large') + '">大きめ</button>' +
        '</div><p class="small muted">この設定は学習の記録とは別に保存され、記録を消しても残ります。</p></section>' +
      '<h2>記録</h2>' +
      '<p class="small muted">記録はこの端末のブラウザの中（localStorage）にだけ保存され、どこにも送信されません。</p>' +
      '<div class="table-wrap"><table class="record-table"><caption>章ごとの記録</caption><thead><tr><th scope="col">章</th><th scope="col">レッスン</th><th scope="col">章末クイズ</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      finalSets().map(function (x) { return '<p>総合テスト' + esc(x.name) + '：' + recordLine(x.getRecord()) + '</p>'; }).join('') +
      '<p>売買シミュレーション：' + esc(simLine) + '</p>' +
      '<h2>リセット</h2>' +
      '<div class="btn-row">' +
        '<button type="button" class="btn btn--danger" data-reset="progress">学習の記録を消す</button>' +
        '<button type="button" class="btn btn--danger" data-reset="sim">シミュレーションを最初からにする</button>' +
      '</div><p class="small muted">消した記録は元に戻せません。</p>';

    main.querySelectorAll('.seg [data-font]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        SSA.settings.setFontSize(btn.getAttribute('data-font'));
        main.querySelectorAll('.seg [data-font]').forEach(function (b) { b.setAttribute('aria-pressed', String(b === btn)); });
      });
    });
    main.querySelectorAll('[data-reset]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var kind = btn.getAttribute('data-reset');
        var label = kind === 'sim' ? 'シミュレーションの状態' : '学習の記録（読了・クイズ・総合テスト）';
        if (!window.confirm(label + 'を消します。元に戻せません。よろしいですか？')) return;
        if (kind === 'sim') SSA.store.remove(SSA.KEYS.sim); else SSA.progress.reset();
        viewProgress();
      });
    });
  }

  function viewNotFound() {
    main.innerHTML = '<h1>ページが見つかりません</h1><p><a href="#/">ホームへ戻る</a></p>';
  }

  function placeholder(title) {
    return function () {
      main.innerHTML = crumbs([{ label: 'ホーム', href: '#/' }, { label: title }]) + '<h1>' + esc(title) + '</h1><p class="muted">準備中です。</p>';
    };
  }

  /* ---------- ルーター ---------- */
  var routes = [
    { re: /^#?\/?$/, nav: 'home', view: viewHome },
    { re: /^#\/chapter\/([\w-]+)$/, nav: 'home', view: viewChapter, resume: true },
    { re: /^#\/quiz\/([\w-]+)$/, nav: 'home', view: viewQuiz, resume: true },
    { re: /^#\/glossary(?:\/([\w-]+))?$/, nav: 'glossary', view: function (id) { (SSA.views.glossary || placeholder('用語集'))(main, id); } },
    { re: /^#\/sim$/, nav: 'sim', view: function () { (SSA.views.sim || placeholder('売買シミュレーション'))(main); }, resume: true },
    { re: /^#\/final(?:\/(set[12]))?$/, nav: 'final', view: viewFinal },
    { re: /^#\/progress$/, nav: 'home', view: viewProgress }
  ];

  var lastHash = null;
  function render() {
    var hash = window.location.hash || '#/';
    var route = null, m = null;
    for (var i = 0; i < routes.length; i++) {
      m = routes[i].re.exec(hash);
      if (m) { route = routes[i]; break; }
    }
    document.querySelectorAll('[data-nav]').forEach(function (a) {
      var on = route && a.getAttribute('data-nav') === route.nav && (route.nav !== 'home' || hash === '#/' || hash === '#');
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    var withinGlossary = route && route.nav === 'glossary' && lastHash && /^#\/glossary/.test(lastHash);
    if (!route) viewNotFound();
    else route.view(m[1]);
    if (route && route.resume) SSA.progress.update(function (p) { p.lastRoute = hash; });
    if (!withinGlossary && !(route && route.nav === 'glossary' && m[1])) {
      window.scrollTo(0, 0);
      main.focus({ preventScroll: true });
    }
    lastHash = hash;
    var label = routeLabel(hash);
    document.title = label ? label + '｜ゼロからわかる株の学校' : 'ゼロからわかる株の学校';
  }
  SSA.rerender = render;

  document.querySelector('[data-skip]').addEventListener('click', function (e) {
    e.preventDefault();
    main.focus();
  });

  window.addEventListener('hashchange', render);
  render();
})();
