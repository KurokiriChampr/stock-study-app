/* 共通処理：保存（localStorage）、本文の記法変換、ブロック描画 */
(function () {
  'use strict';
  var D = window.SSA_DATA;
  var SSA = (window.SSA = window.SSA || {});

  /* ---------- 保存 ---------- */
  SSA.KEYS = {
    progress: 'stockStudy.v1.progress',
    sim: 'stockStudy.v1.sim'
  };

  var memory = {};
  var storageOk = (function () {
    try {
      var k = 'stockStudy.v1.__test';
      window.localStorage.setItem(k, '1');
      window.localStorage.removeItem(k);
      return true;
    } catch (e) {
      return false;
    }
  })();
  SSA.storageOk = storageOk;

  function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
  SSA.clone = clone;

  SSA.store = {
    load: function (key, fallback) {
      if (!storageOk) return key in memory ? clone(memory[key]) : fallback;
      try {
        var raw = window.localStorage.getItem(key);
        if (raw == null) return key in memory ? clone(memory[key]) : fallback;
        return JSON.parse(raw);
      } catch (e) {
        return key in memory ? clone(memory[key]) : fallback;
      }
    },
    save: function (key, value) {
      memory[key] = clone(value);
      if (!storageOk) return false;
      try {
        window.localStorage.setItem(key, JSON.stringify(value));
        return true;
      } catch (e) {
        return false;
      }
    },
    remove: function (key) {
      delete memory[key];
      if (!storageOk) return;
      try { window.localStorage.removeItem(key); } catch (e) { /* noop */ }
    }
  };

  function defaultProgress() {
    return { v: 1, lessons: {}, quizzes: {}, quizDraft: {}, final: null, lastRoute: null };
  }

  SSA.progress = {
    get: function () {
      var p = SSA.store.load(SSA.KEYS.progress, null);
      if (!p || typeof p !== 'object' || p.v !== 1) return defaultProgress();
      var base = defaultProgress();
      Object.keys(base).forEach(function (k) { if (p[k] === undefined) p[k] = base[k]; });
      return p;
    },
    update: function (fn) {
      var p = this.get();
      fn(p);
      SSA.store.save(SSA.KEYS.progress, p);
      return p;
    },
    reset: function () { SSA.store.remove(SSA.KEYS.progress); }
  };

  SSA.nowIso = function () { return new Date().toISOString(); };

  SSA.formatDate = function (iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.getFullYear() + '/' + (d.getMonth() + 1) + '/' + d.getDate();
  };

  /* ---------- 文字列 ---------- */
  var ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ESC[c]; }); }
  SSA.esc = esc;

  SSA.yen = function (n) { return Math.round(n).toLocaleString('ja-JP') + '円'; };
  SSA.num = function (n) { return Math.round(n).toLocaleString('ja-JP'); };

  var termMap = {};
  D.glossary.forEach(function (t) { termMap[t.id] = t; });
  SSA.termMap = termMap;

  var RE_RUBY = /\{([^{}|]+)\|([^{}|]+)\}/g;
  var RE_TERM = /\[\[([a-z0-9-]+)(?:\|([^\]]+))?\]\]/g;
  var RE_BOLD = /\*\*([^*]+)\*\*/g;

  /** データ内の記法（ふりがな・用語リンク・強調）をHTMLにする。入力は先にエスケープする。 */
  SSA.rich = function (text) {
    var s = esc(text);
    s = s.replace(RE_RUBY, '<ruby>$1<rt>$2</rt></ruby>');
    s = s.replace(RE_TERM, function (m, id, label) {
      var t = termMap[id];
      var shown = label || (t ? esc(t.name) : esc(id));
      var title = t ? ' title="' + esc(t.short) + '"' : '';
      return '<a class="term" href="#/glossary/' + id + '"' + title + '>' + shown + '</a>';
    });
    s = s.replace(RE_BOLD, '<strong>$1</strong>');
    return s;
  };

  /** 記法を取り除いたプレーンテキスト（検索用） */
  SSA.plain = function (text) {
    return String(text == null ? '' : text)
      .replace(RE_TERM, function (m, id, label) {
        if (label) return label;
        return termMap[id] ? termMap[id].name : id;
      })
      .replace(RE_RUBY, '$1')
      .replace(RE_BOLD, '$1');
  };

  /* ---------- 用語 → 登場章の索引（本文中のリンクから自動抽出） ---------- */
  function collectStrings(v, out) {
    if (typeof v === 'string') out.push(v);
    else if (Array.isArray(v)) v.forEach(function (x) { collectStrings(x, out); });
    else if (v && typeof v === 'object') Object.keys(v).forEach(function (k) { collectStrings(v[k], out); });
    return out;
  }
  SSA.collectStrings = collectStrings;

  var termChapters = {};
  D.chapters.forEach(function (ch) {
    collectStrings([ch.lead, ch.sections, ch.points], []).forEach(function (s) {
      var re = new RegExp(RE_TERM.source, 'g');
      var m;
      while ((m = re.exec(s))) {
        (termChapters[m[1]] = termChapters[m[1]] || {})[ch.id] = true;
      }
    });
  });

  /** 用語が登場する章（手書き chapters ＋ 本文リンクからの自動抽出）を章順で返す */
  SSA.chaptersForTerm = function (term) {
    var set = {};
    (term.chapters || []).forEach(function (id) { set[id] = true; });
    Object.keys(termChapters[term.id] || {}).forEach(function (id) { set[id] = true; });
    return D.chapters.filter(function (ch) { return set[ch.id]; });
  };

  SSA.chapterById = function (id) {
    for (var i = 0; i < D.chapters.length; i++) if (D.chapters[i].id === id) return D.chapters[i];
    return null;
  };

  /* ---------- ブロック描画 ---------- */
  var OFFICIAL = '最新の正確な内容は、金融庁・国税庁などの公式情報を確認してください。';
  SSA.OFFICIAL_NOTE = OFFICIAL;

  function listHtml(items, ordered) {
    var tag = ordered ? 'ol' : 'ul';
    return '<' + tag + ' class="list">' + items.map(function (i) { return '<li>' + SSA.rich(i) + '</li>'; }).join('') + '</' + tag + '>';
  }

  function isNumericCell(s) { return /^[-+−]?[\d,.]+\s*(円|%|株|倍|年|か月|万円|億円)?$/.test(SSA.plain(s).trim()); }

  SSA.renderBlock = function (b) {
    switch (b.type) {
      case 'p':
        return '<p>' + SSA.rich(b.text) + '</p>';
      case 'list':
        return listHtml(b.items, b.ordered);
      case 'table': {
        var badge = b.fictional ? '<span class="badge badge--fiction">架空の例</span>' : '';
        var head = '<thead><tr>' + b.head.map(function (h) { return '<th scope="col">' + SSA.rich(h) + '</th>'; }).join('') + '</tr></thead>';
        var body = '<tbody>' + b.rows.map(function (r) {
          return '<tr>' + r.map(function (c, i) {
            var cls = isNumericCell(c) ? ' class="num"' : '';
            return i === 0 ? '<th scope="row">' + SSA.rich(c) + '</th>' : '<td' + cls + '>' + SSA.rich(c) + '</td>';
          }).join('') + '</tr>';
        }).join('') + '</tbody>';
        return '<div class="table-wrap"><table><caption>' + SSA.rich(b.caption || '') + badge + '</caption>' + head + body + '</table></div>' +
          (b.note ? '<p class="table-note">' + SSA.rich(b.note) + '</p>' : '');
      }
      case 'flow':
        return (b.title ? '<p class="flow-title">' + SSA.rich(b.title) + '</p>' : '') +
          '<ol class="flow">' + b.steps.map(function (s) { return '<li>' + SSA.rich(s) + '</li>'; }).join('') + '</ol>';
      case 'example':
        return '<aside class="box box--example"><p class="box-title">' + SSA.rich(b.title || 'たとえば') +
          ' <span class="badge badge--fiction">架空の例</span></p>' +
          (b.text ? '<p>' + SSA.rich(b.text) + '</p>' : '') +
          (b.items ? listHtml(b.items, b.ordered) : '') + '</aside>';
      case 'risk':
        return '<aside class="box box--risk"><p class="box-title">リスクの話</p><p>' + SSA.rich(b.text) + '</p></aside>';
      case 'note':
        return '<aside class="box box--note"><p class="box-title">' + SSA.rich(b.title || '制度についての注意') + '</p>' +
          (b.text ? '<p>' + SSA.rich(b.text) + '</p>' : '') + '<p class="official">' + OFFICIAL + '</p></aside>';
      case 'tip':
        return '<aside class="box box--tip"><p class="box-title">' + SSA.rich(b.title || 'ひとこと') + '</p><p>' + SSA.rich(b.text) + '</p></aside>';
      default:
        return '';
    }
  };
})();
