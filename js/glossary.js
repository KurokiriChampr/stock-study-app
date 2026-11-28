/* 用語集画面：検索・カテゴリ絞り込み・用語カード（一言説明＋例え＋登場章リンク） */
(function () {
  'use strict';
  var D = window.SSA_DATA;
  var SSA = window.SSA;
  var esc = SSA.esc;

  /* 入力中の検索語とカテゴリは、画面を移動しても保てるようメモリに置く（保存はしない） */
  var ui = { q: '', cat: 'all' };

  function catName(id) {
    for (var i = 0; i < D.glossaryCategories.length; i++) if (D.glossaryCategories[i].id === id) return D.glossaryCategories[i].name;
    return id;
  }

  /* ひらがな・カタカナ・全角英数・大文字小文字の違いを吸収して比べる */
  function norm(s) {
    return String(s || '')
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[ァ-ヶ]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0x60); })
      .replace(/[\s・（）()「」、。]/g, '');
  }

  var index = D.glossary.map(function (t) {
    return { t: t, hay: norm([t.name, t.reading, SSA.plain(t.short), SSA.plain(t.analogy), t.id].join(' ')) };
  });

  function filtered() {
    var q = norm(ui.q);
    return index.filter(function (x) {
      if (ui.cat !== 'all' && x.t.category !== ui.cat) return false;
      return !q || x.hay.indexOf(q) !== -1;
    }).map(function (x) { return x.t; });
  }

  function card(t, target) {
    var chs = SSA.chaptersForTerm(t);
    var links = chs.length ? chs.map(function (c) { return '<a href="#/chapter/' + c.id + '">' + esc(c.label) + '「' + SSA.rich(c.title) + '」</a>'; }).join('') : '<span>—</span>';
    return '<li class="term-card' + (target ? ' is-target' : '') + '" id="term-' + t.id + '">' +
      '<h2>' + esc(t.name) + ' <span class="reading">' + esc(t.reading) + '</span> <span class="badge">' + esc(catName(t.category)) + '</span></h2>' +
      '<p>' + SSA.rich(t.short) + '</p>' +
      '<p class="analogy"><strong>たとえば：</strong>' + SSA.rich(t.analogy) + '</p>' +
      '<p class="chapters"><span>登場する章：</span>' + links + '</p></li>';
  }

  function renderList(listEl, countEl, targetId) {
    var items = filtered();
    countEl.textContent = items.length + '語' + (items.length !== D.glossary.length ? '（全' + D.glossary.length + '語中）' : '');
    listEl.innerHTML = items.length ? items.map(function (t) { return card(t, t.id === targetId); }).join('') :
      '<li class="muted">見つかりませんでした。ことばを短くするか、ひらがなで検索してみてください。</li>';
  }

  SSA.views = SSA.views || {};
  SSA.views.glossary = function (main, targetId) {
    var target = targetId && SSA.termMap[targetId] ? targetId : null;
    if (target) {
      /* 指定された用語が絞り込みで隠れないようにする */
      var t = SSA.termMap[target];
      if (ui.cat !== 'all' && ui.cat !== t.category) ui.cat = 'all';
      if (ui.q && norm([t.name, t.reading, t.short, t.analogy, t.id].join(' ')).indexOf(norm(ui.q)) === -1) ui.q = '';
    }

    var chips = [{ id: 'all', name: 'すべて' }].concat(D.glossaryCategories).map(function (c) {
      return '<button type="button" class="chip" data-cat="' + c.id + '" aria-pressed="' + (ui.cat === c.id) + '">' + esc(c.name) + '</button>';
    }).join('');

    main.innerHTML = SSA.crumbs([{ label: 'ホーム', href: '#/' }, { label: '用語集' }]) +
      '<p class="eyebrow">用語集</p><h1>ことばを調べる</h1>' +
      '<p class="lead">一言説明と、身近な例えで説明しています。「登場する章」から、そのことばが出てくるレッスンに戻れます。</p>' +
      (targetId && !target ? '<p class="notice small">指定された用語は見つかりませんでした。</p>' : '') +
      '<div class="search"><label class="sr-only" for="g-search">用語を検索</label>' +
        '<input id="g-search" type="search" placeholder="例：はいとう、PER、分散" autocomplete="off" value="' + esc(ui.q) + '"></div>' +
      '<div class="chips" role="group" aria-label="カテゴリで絞り込む">' + chips + '</div>' +
      '<p class="meta" aria-live="polite" id="g-count"></p>' +
      '<ul class="term-list" id="g-list"></ul>';

    var listEl = main.querySelector('#g-list');
    var countEl = main.querySelector('#g-count');
    renderList(listEl, countEl, target);

    main.querySelector('#g-search').addEventListener('input', function (e) {
      ui.q = e.target.value;
      renderList(listEl, countEl, null);
    });
    main.querySelectorAll('[data-cat]').forEach(function (b) {
      b.addEventListener('click', function () {
        ui.cat = b.getAttribute('data-cat');
        main.querySelectorAll('[data-cat]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
        renderList(listEl, countEl, null);
      });
    });

    if (target) {
      var el = document.getElementById('term-' + target);
      if (el) {
        /* 描画直後はレイアウトが確定していないことがあるので次のフレームでスクロール */
        window.requestAnimationFrame(function () { el.scrollIntoView({ block: 'start' }); });
      }
    }
  };
})();
