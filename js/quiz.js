/* クイズエンジン（章末クイズ・総合テスト共通）
   1問ずつ回答 → 正誤と解説 → 次へ。回答途中の状態は進捗データの quizDraft に保存し、再読み込みしても続きから再開できる。 */
(function () {
  'use strict';
  var SSA = window.SSA;
  var esc = SSA.esc;
  var rich = SSA.rich;
  var LETTERS = ['ア', 'イ', 'ウ', 'エ', 'オ'];

  function loadDraft(key, n) {
    var p = SSA.progress.get();
    var d = p.quizDraft && p.quizDraft[key];
    if (!d || !Array.isArray(d.picks) || d.picks.length !== n) return { idx: 0, picks: new Array(n).fill(null) };
    var idx = Math.min(Math.max(0, d.idx | 0), n - 1);
    return { idx: idx, picks: d.picks };
  }
  function saveDraft(key, state) {
    SSA.progress.update(function (p) { p.quizDraft[key] = { idx: state.idx, picks: state.picks }; });
  }
  function clearDraft(key) {
    SSA.progress.update(function (p) { delete p.quizDraft[key]; });
  }

  function mount(root, opts) {
    var qs = opts.questions;
    var n = qs.length;
    var state = loadDraft(opts.draftKey, n);

    function chapterTag(q) {
      if (!opts.showChapter || !q.chapter) return '';
      var ch = SSA.chapterById(q.chapter);
      return ch ? '<span class="badge">' + esc(ch.label) + 'から</span> ' : '';
    }

    function renderQuestion() {
      var q = qs[state.idx];
      var pick = state.picks[state.idx];
      var answered = pick !== null && pick !== undefined;
      var correct = answered && pick === q.answer;
      var answeredCount = state.picks.filter(function (x) { return x !== null && x !== undefined; }).length;

      var choices = q.choices.map(function (c, i) {
        var cls = 'choice';
        if (answered && i === q.answer) cls += ' is-correct';
        else if (answered && i === pick) cls += ' is-wrong';
        return '<li><button type="button" class="' + cls + '" data-choice="' + i + '"' + (answered ? ' disabled' : '') + '>' +
          '<span class="mark" aria-hidden="true">' + LETTERS[i] + '</span>' + rich(c) +
          (answered && i === q.answer ? '<span class="sr-only">（正解）</span>' : '') + '</button></li>';
      }).join('');

      var feedback = '';
      if (answered) {
        feedback = '<div class="feedback ' + (correct ? 'feedback--ok' : 'feedback--ng') + '" role="status">' +
          '<p class="feedback__result">' + (correct ? '正解！' : '残念、正解は「' + LETTERS[q.answer] + '」です') + '</p>' +
          '<p>' + rich(q.explain) + '</p></div>' +
          '<div class="btn-row"><button type="button" class="btn btn--primary" data-action="next">' +
          (state.idx === n - 1 ? '結果を見る' : '次の問題へ') + '</button></div>';
      }

      root.innerHTML =
        '<div class="quiz-head"><p class="eyebrow">' + esc(opts.eyebrow) + '</p><p class="meta">' + (state.idx + 1) + ' / ' + n + '問目</p></div>' +
        '<h1>' + rich(opts.title) + '</h1>' +
        '<div class="quiz-progress" aria-hidden="true"><span style="width:' + Math.round(answeredCount / n * 100) + '%"></span></div>' +
        '<p class="quiz-q">' + chapterTag(q) + rich(q.q) + '</p>' +
        '<ol class="choices" aria-label="選択肢">' + choices + '</ol>' + feedback +
        '<p class="small muted">回答の途中でも、この画面を閉じれば次に開いたとき続きから再開できます。</p>';

      root.querySelectorAll('[data-choice]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          if (state.picks[state.idx] !== null && state.picks[state.idx] !== undefined) return;
          state.picks[state.idx] = Number(btn.getAttribute('data-choice'));
          saveDraft(opts.draftKey, state);
          renderQuestion();
          var fb = root.querySelector('.feedback');
          if (fb && fb.scrollIntoView) fb.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        });
      });
      var next = root.querySelector('[data-action="next"]');
      if (next) {
        next.focus({ preventScroll: true });
        next.addEventListener('click', function () {
          if (state.idx < n - 1) {
            state.idx += 1;
            saveDraft(opts.draftKey, state);
            renderQuestion();
            window.scrollTo(0, 0);
          } else {
            finish();
          }
        });
      }
    }

    function finish() {
      var picks = state.picks.slice();
      var score = picks.filter(function (p, i) { return p === qs[i].answer; }).length;
      clearDraft(opts.draftKey);
      if (opts.onFinish) opts.onFinish(score, n);
      renderResult(score, picks);
      window.scrollTo(0, 0);
    }

    function renderResult(score, picks) {
      var review = qs.map(function (q, i) {
        var ok = picks[i] === q.answer;
        return '<li><p class="review-q">' + (i + 1) + '. ' + chapterTag(q) + rich(q.q) + '</p>' +
          '<p><span class="' + (ok ? 'ok' : 'ng') + '">' + (ok ? '○ 正解' : '× 不正解') + '</span>　' +
          'あなたの答え：' + (picks[i] != null ? LETTERS[picks[i]] + '「' + rich(q.choices[picks[i]]) + '」' : '—') +
          (ok ? '' : '　正解：' + LETTERS[q.answer] + '「' + rich(q.choices[q.answer]) + '」') + '</p>' +
          '<p class="small">' + rich(q.explain) + '</p></li>';
      }).join('');

      root.innerHTML =
        '<p class="eyebrow">' + esc(opts.eyebrow) + '　結果</p><h1>' + rich(opts.title) + '</h1>' +
        '<p class="result-score">' + score + '<small> / ' + n + '問正解</small></p>' +
        (opts.resultHtml ? opts.resultHtml(score, n) : '') +
        '<h2>ふりかえり</h2><ol class="review">' + review + '</ol>' +
        '<div class="btn-row"><button type="button" class="btn" data-action="retry">もう一度挑戦する</button></div>';
      root.querySelector('[data-action="retry"]').addEventListener('click', function () {
        state = { idx: 0, picks: new Array(n).fill(null) };
        saveDraft(opts.draftKey, state);
        renderQuestion();
        window.scrollTo(0, 0);
      });
    }

    renderQuestion();
  }

  SSA.Quiz = { mount: mount };
})();
