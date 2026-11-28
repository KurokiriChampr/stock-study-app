/* 共通処理：保存（localStorage）、本文の記法変換、ブロック描画 */
(function () {
  'use strict';
  var D = window.SSA_DATA;
  var SSA = (window.SSA = window.SSA || {});

  /* ---------- 保存 ---------- */
  SSA.KEYS = {
    progress: 'stockStudy.v1.progress',
    sim: 'stockStudy.v1.sim',
    final2: 'stockStudy.v1.final2',  /* 第3弾：総合テスト第2セットの成績（第1セットは従来どおり progress.final） */
    settings: 'stockStudy.v1.settings' /* 第3弾：表示の設定（文字サイズ）。学習の記録とは別に保存し、記録のリセットでは消さない */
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
    reset: function () { SSA.store.remove(SSA.KEYS.progress); SSA.store.remove(SSA.KEYS.final2); }
  };

  /* 表示の設定（第3弾）：{ v: 1, fontSize: 'normal' | 'large' } */
  SSA.settings = {
    get: function () {
      var st = SSA.store.load(SSA.KEYS.settings, null);
      var fs = st && st.v === 1 && st.fontSize === 'large' ? 'large' : 'normal';
      return { v: 1, fontSize: fs };
    },
    setFontSize: function (size) {
      var st = this.get();
      st.fontSize = size === 'large' ? 'large' : 'normal';
      SSA.store.save(SSA.KEYS.settings, st);
      SSA.applySettings();
    }
  };
  SSA.applySettings = function () {
    if (typeof document === 'undefined') return; /* チェックスクリプト（Node.js）から読み込まれたとき */
    document.documentElement.setAttribute('data-font', SSA.settings.get().fontSize);
  };
  SSA.applySettings();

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
      var shown = label;
      if (!shown) {
        /* ラベルなしのリンクは用語名を表示。漢字だけの用語名なら読みをふりがなにする */
        shown = t ? (/^[\u4e00-\u9fff々]+$/.test(t.name) ? '<ruby>' + esc(t.name) + '<rt>' + esc(t.reading) + '</rt></ruby>' : esc(t.name)) : esc(id);
      }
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

  /* ---------- ふりがなの自動付与（js/data/ruby.js の辞書） ----------
     seen（Set）に入っている語には付けない。既存の {漢字|かな} と [[id の部分には触れない。 */
  var rubyDict = (D.ruby || []).slice().sort(function (a, b) { return b[0].length - a[0].length; });
  function rubyText(text, seen) {
    var parts = String(text).split(/(\{[^{}|]+\|[^{}|]+\}|\[\[[a-z0-9-]+)/);
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      if (i % 2 === 1) { var mm = /^\{([^{}|]+)\|/.exec(p); if (mm) seen.add(mm[1]); continue; }
      rubyDict.forEach(function (e) {
        var w = e[0];
        if (seen.has(w)) return;
        /* すでにふりがなを付けた部分（{…|…}）の中は置き換えない */
        var segs = p.split(/(\{[^{}|]+\|[^{}|]+\})/);
        for (var j = 0; j < segs.length; j += 2) {
          var k = segs[j].indexOf(w);
          if (k !== -1) {
            segs[j] = segs[j].slice(0, k) + '{' + w + '|' + e[1] + '}' + segs[j].slice(k + w.length);
            seen.add(w);
            break;
          }
        }
        p = segs.join('');
      });
      parts[i] = p;
    }
    return parts.join('');
  }
  /** オブジェクト内の文字列すべてにふりがなを付けた複製を返す（type・href・id など記号的な項目は除く） */
  SSA.rubyize = function (v, seen, key) {
    if (typeof v === 'string') return /^(type|href|id|chapter)$/.test(key || '') ? v : rubyText(v, seen);
    if (Array.isArray(v)) return v.map(function (x) { return SSA.rubyize(x, seen, key); });
    if (v && typeof v === 'object') {
      var o = {};
      Object.keys(v).forEach(function (k) { o[k] = SSA.rubyize(v[k], seen, k); });
      return o;
    }
    return v;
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

  function isNumericCell(s) { return /^約?[-+−]?[\d,.]+\s*(円|%|株|倍|年|か月|万円|億円|口)?$/.test(SSA.plain(s).trim()); }

  /* ローソク足の図解（データは [始値, 高値, 安値, 終値, 出来高] の配列。架空の例） */
  function candlesSvg(b) {
    var data = b.data, n = data.length;
    var W = 340, H = b.volume ? 220 : 170, top = 10, priceH = 140, volTop = 160, volH = 50, left = 8, right = 8;
    var lo = Infinity, hi = -Infinity, vmax = 0;
    data.forEach(function (d) { lo = Math.min(lo, d[2]); hi = Math.max(hi, d[1]); vmax = Math.max(vmax, d[4] || 0); });
    var ma = [];
    if (b.ma) {
      for (var i = 0; i < n; i++) {
        if (i + 1 < b.ma) { ma.push(null); continue; }
        var s = 0; for (var j = i - b.ma + 1; j <= i; j++) s += data[j][3];
        ma.push(s / b.ma);
      }
      ma.forEach(function (v) { if (v != null) { lo = Math.min(lo, v); hi = Math.max(hi, v); } });
    }
    var pad = (hi - lo) * 0.08 || 1; lo -= pad; hi += pad;
    var step = (W - left - right) / n, bw = Math.max(3, step * 0.55);
    function y(v) { return top + (hi - v) / (hi - lo) * priceH; }
    function x(i) { return left + step * i + step / 2; }
    var parts = [];
    data.forEach(function (d, i) {
      var up = d[3] >= d[0];
      var col = up ? 'var(--up)' : 'var(--down)';
      var yo = y(d[0]), yc = y(d[3]);
      parts.push('<line x1="' + x(i) + '" x2="' + x(i) + '" y1="' + y(d[1]) + '" y2="' + y(d[2]) + '" stroke="' + col + '" stroke-width="1.2"/>');
      parts.push('<rect x="' + (x(i) - bw / 2) + '" y="' + Math.min(yo, yc) + '" width="' + bw + '" height="' + Math.max(1.2, Math.abs(yo - yc)) +
        '" fill="' + (up ? 'var(--surface)' : col) + '" stroke="' + col + '" stroke-width="1.2"/>');
      if (b.volume && d[4]) {
        var vh = d[4] / vmax * volH;
        parts.push('<rect x="' + (x(i) - bw / 2) + '" y="' + (volTop + volH - vh) + '" width="' + bw + '" height="' + vh + '" fill="var(--text-muted)" opacity=".45"/>');
      }
    });
    if (b.ma) {
      var pts = ma.map(function (v, i) { return v == null ? null : x(i).toFixed(1) + ',' + y(v).toFixed(1); }).filter(Boolean);
      parts.push('<polyline points="' + pts.join(' ') + '" fill="none" stroke="var(--chart-2)" stroke-width="2"/>');
    }
    if (b.volume) parts.push('<text x="' + left + '" y="' + (volTop - 2) + '">出来高</text>');
    var legend = '<p class="legend"><span><i style="border-color:var(--up)"></i>陽線（値上がり）</span><span><i style="border-color:var(--down)"></i>陰線（値下がり）</span>' +
      (b.ma ? '<span><i style="border-color:var(--chart-2)"></i>' + b.ma + '日移動平均線</span>' : '') + '</p>';
    return '<figure class="chart-box"><figcaption class="box-title">' + SSA.rich(b.caption || '') + ' <span class="badge badge--fiction">架空の例</span></figcaption>' +
      '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(SSA.plain(b.alt || b.caption || 'ローソク足の図')) + '">' + parts.join('') + '</svg>' +
      legend + (b.note ? '<p class="table-note" style="margin-top:4px">' + SSA.rich(b.note) + '</p>' : '') + '</figure>';
  }

  /* ローソク足1本の読み方（陽線・陰線の各部の名前） */
  function anatomySvg(b) {
    function candle(cx, up) {
      var col = up ? 'var(--up)' : 'var(--down)';
      var bodyTop = 60, bodyBot = 130;
      var s = '<line x1="' + cx + '" x2="' + cx + '" y1="25" y2="165" stroke="' + col + '" stroke-width="2"/>' +
        '<rect x="' + (cx - 16) + '" y="' + bodyTop + '" width="32" height="' + (bodyBot - bodyTop) + '" fill="' + (up ? 'var(--surface)' : col) + '" stroke="' + col + '" stroke-width="2"/>';
      var lx = cx + 24;
      s += '<text x="' + lx + '" y="29">高値</text>';
      s += '<text x="' + lx + '" y="' + (bodyTop + 4) + '">' + (up ? '終値' : '始値') + '</text>';
      s += '<text x="' + lx + '" y="' + (bodyBot + 4) + '">' + (up ? '始値' : '終値') + '</text>';
      s += '<text x="' + lx + '" y="169">安値</text>';
      s += '<text x="' + (cx - 20) + '" y="195" style="font-weight:700">' + (up ? '陽線' : '陰線') + '</text>';
      return s;
    }
    return '<figure class="chart-box"><figcaption class="box-title">' + SSA.rich(b.caption || 'ローソク足1本の読み方') + '</figcaption>' +
      '<svg viewBox="0 0 320 205" role="img" aria-label="陽線と陰線の、高値・安値・始値・終値の位置を示した図">' +
      candle(70, true) + candle(220, false) + '</svg>' +
      '<p class="legend"><span>上下に伸びた線＝ひげ</span><span>四角い部分＝実体</span></p></figure>';
  }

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
      case 'link':
        /* アプリ内リンクのボタン（#/ で始まるものだけ許可） */
        if (!/^#\/[\w\/-]*$/.test(b.href)) return '';
        return '<div class="btn-row"><a class="btn btn--primary" href="' + esc(b.href) + '">' + SSA.rich(b.label) + '</a></div>';
      case 'candles':
        return candlesSvg(b);
      case 'anatomy':
        return anatomySvg(b);
      case 'tip':
        return '<aside class="box box--tip"><p class="box-title">' + SSA.rich(b.title || 'ひとこと') + '</p><p>' + SSA.rich(b.text) + '</p></aside>';
      default:
        return '';
    }
  };
})();
