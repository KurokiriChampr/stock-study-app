/* 売買シミュレーション（架空の5社・12か月・仮想資金100万円）
   ロジック（SSA.SimLogic）と画面（SSA.views.sim）を分けている。状態は localStorage の stockStudy.v1.sim に保存。 */
(function () {
  'use strict';
  var D = window.SSA_DATA;
  var SSA = window.SSA;
  var esc = SSA.esc;
  var yen = SSA.yen;

  /* ================= ロジック ================= */
  var L = {};

  L.newState = function (sim) {
    var s = { v: 1, month: 0, cash: sim.startCash, holdings: {}, cost: {}, history: [], values: [], peakConcentration: 0, maxCompanies: 0, finished: false };
    sim.companies.forEach(function (c) { s.holdings[c.id] = 0; s.cost[c.id] = 0; });
    return s;
  };

  L.price = function (sim, coId, month) {
    for (var i = 0; i < sim.companies.length; i++) if (sim.companies[i].id === coId) return sim.companies[i].prices[month];
    return 0;
  };

  L.stockValue = function (sim, s, month) {
    var m = month == null ? s.month : month;
    return sim.companies.reduce(function (sum, c) { return sum + (s.holdings[c.id] || 0) * c.prices[m]; }, 0);
  };

  L.total = function (sim, s, month) { return s.cash + L.stockValue(sim, s, month); };

  function track(sim, s) {
    var total = L.total(sim, s);
    var held = 0, maxOne = 0;
    sim.companies.forEach(function (c) {
      var v = (s.holdings[c.id] || 0) * c.prices[s.month];
      if (v > 0) held++;
      if (v > maxOne) maxOne = v;
    });
    if (total > 0) s.peakConcentration = Math.max(s.peakConcentration, maxOne / total);
    s.maxCompanies = Math.max(s.maxCompanies, held);
  }

  /** 戻り値：{ ok: boolean, msg: string } */
  L.buy = function (sim, s, coId, shares) {
    shares = Math.floor(Number(shares));
    if (s.finished) return { ok: false, msg: 'シミュレーションは終了しています。' };
    if (!(shares >= 1)) return { ok: false, msg: '1以上の株数を入力してください。' };
    var price = L.price(sim, coId, s.month);
    var cost = price * shares;
    if (cost > s.cash) return { ok: false, msg: '現金が足りません（' + yen(cost) + '必要、現金は' + yen(s.cash) + '）。' };
    s.cash -= cost;
    s.holdings[coId] = (s.holdings[coId] || 0) + shares;
    s.cost[coId] = (s.cost[coId] || 0) + cost;
    s.history.push({ month: s.month, coId: coId, side: 'buy', shares: shares, price: price });
    track(sim, s);
    return { ok: true, msg: SSA.num(shares) + '株を' + yen(cost) + 'で買いました。' };
  };

  L.sell = function (sim, s, coId, shares) {
    shares = Math.floor(Number(shares));
    if (s.finished) return { ok: false, msg: 'シミュレーションは終了しています。' };
    if (!(shares >= 1)) return { ok: false, msg: '1以上の株数を入力してください。' };
    var held = s.holdings[coId] || 0;
    if (shares > held) return { ok: false, msg: '持っている株数（' + SSA.num(held) + '株）より多くは売れません。' };
    var price = L.price(sim, coId, s.month);
    var avg = held ? s.cost[coId] / held : 0;
    s.cost[coId] = held === shares ? 0 : s.cost[coId] - avg * shares;
    s.holdings[coId] = held - shares;
    s.cash += price * shares;
    s.history.push({ month: s.month, coId: coId, side: 'sell', shares: shares, price: price });
    track(sim, s);
    return { ok: true, msg: SSA.num(shares) + '株を' + yen(price * shares) + 'で売りました。' };
  };

  /** 次の月へ。最後の月なら終了する。 */
  L.advance = function (sim, s) {
    if (s.finished) return;
    s.values[s.month] = L.total(sim, s);
    if (s.month >= sim.months - 1) { s.finished = true; return; }
    s.month += 1;
    track(sim, s);
  };

  /** 期間中の資産の最大下落率（ピークからの下落） */
  L.maxDrawdown = function (values) {
    var peak = -Infinity, dd = 0;
    values.forEach(function (v) { if (v == null) return; peak = Math.max(peak, v); if (peak > 0) dd = Math.max(dd, (peak - v) / peak); });
    return dd;
  };

  /** 振り返りコメント。利益額の優劣ではなく、分散・集中・値動きとの向き合い方に焦点を当てる。 */
  L.reflect = function (sim, s) {
    var out = [];
    var buys = s.history.filter(function (h) { return h.side === 'buy'; });
    var sells = s.history.filter(function (h) { return h.side === 'sell'; });
    function chg(h) {
      if (h.month === 0) return 0;
      var p0 = L.price(sim, h.coId, h.month - 1), p1 = L.price(sim, h.coId, h.month);
      return (p1 - p0) / p0;
    }
    var panic = sells.filter(function (h) { return chg(h) <= -0.1; });
    var chase = buys.filter(function (h) { return chg(h) >= 0.1; });

    if (!buys.length) {
      out.push({ t: '一度も株を買いませんでした', d: '現金のままなら、値下がりで減ることはありません。その一方で、会社の成長の分け前を受け取る機会もありません。「よくわからないものにはお金を出さない」のも大切な判断です。もし次に挑戦するなら、少しの金額で1社だけ持ってみて、値動きを体験してみるのも一つの方法です。' });
    } else {
      if (s.maxCompanies >= 3) {
        out.push({ t: '分散：同時に' + s.maxCompanies + '社の株を持っていました', d: '複数の会社に分けていたので、1社の大きな値下がりが資産全体に与える影響は小さくなっていたはずです。業種がちがう会社を組み合わせると、値動きの「打ち消し合い」も起きやすくなります（第6章）。' });
      } else if (s.maxCompanies === 2) {
        out.push({ t: '分散：同時に持っていたのは最大2社でした', d: '2社でも1社よりはブレが小さくなります。業種や値動きの性格がちがう会社をもう少し組み合わせると、どう変わるかを試してみる価値があります（第6章）。' });
      } else {
        out.push({ t: '分散：同時に持っていたのは1社だけでした', d: '1社だけだと、その会社のニュースひとつで資産全体が大きく動きます。結果がどうであれ、「その会社に何かあったら」を考えておくことが大切です（第6章「卵を一つのかごに盛らない」）。' });
      }
      if (s.peakConcentration >= 0.6) {
        out.push({ t: '集中：資産の' + Math.round(s.peakConcentration * 100) + '%が1社の株だった時期がありました', d: '資産の大部分が1社に集まると、その会社の値動きがそのまま資産全体の値動きになります。たとえば値動きの大きい会社に集中すると、短い期間で資産が大きく増えも減りもします。' });
      }
      if (panic.length) {
        out.push({ t: '大きく下がった月に売ったことが' + panic.length + '回ありました', d: '下がった理由は会社の中身の変化でしたか、それとも市場全体の動きでしたか。理由と自分のルールにもとづいて売ったのなら、それは損切りという判断です。気持ちがあせって売ったのなら、次は「買う前に売る条件を決めておく」ことを試してみましょう（第6章）。' });
      }
      if (chase.length) {
        out.push({ t: '大きく上がった月に買ったことが' + chase.length + '回ありました', d: 'ニュースを知ったときには、株価はもうその分だけ動いていることが多いです。上がった後に買うのが悪いわけではありませんが、「なぜ買うのか」を言葉にできていたかをふりかえってみましょう（第3章・第8章）。' });
      }
      if (s.history.length >= 20) {
        out.push({ t: '売買の回数は' + s.history.length + '回でした', d: '短い期間に何度も売り買いすると、本物の取引では手数料や税金の負担が増え、値動きに振り回されやすくなります。このシミュレーションでは手数料を省略しています（第2章・第6章）。' });
      } else if (s.history.length <= 3 && !sells.length) {
        out.push({ t: '売買の回数は' + s.history.length + '回でした', d: '買った後はあまり動かさずに持ち続けるスタイルでした。短い値動きに振り回されにくい一方、持っている会社の状況が変わったときに見直すことも忘れないようにしましょう（第6章）。' });
      }
    }
    var dd = L.maxDrawdown(s.values);
    if (dd >= 0.05) {
      out.push({ t: '期間中、資産がいちばん高かったときから最大' + Math.round(dd * 100) + '%減った時期がありました', d: 'そのとき、どんな気持ちになりましたか。本物のお金だったら、同じように判断できたでしょうか。値下がりに耐えられる金額かどうかを考えることは、実際に投資をするときにとても大切です。' });
    }
    out.push({ t: '結果の金額について', d: '12か月という短い期間の結果は、運に大きく左右されます。値動きはあらかじめ作られた架空のもので、本物の市場で同じことが起きるわけではありません。金額の大小よりも、自分がどんな理由で判断したかをふりかえることが、このシミュレーションの目的です。' });
    return out;
  };

  SSA.SimLogic = L;

  /* ================= 画面 ================= */
  function load() {
    var s = SSA.store.load(SSA.KEYS.sim, null);
    if (!s || s.v !== 1 || typeof s.month !== 'number' || s.month < 0 || s.month >= D.sim.months) return null;
    return s;
  }
  function save(s) { SSA.store.save(SSA.KEYS.sim, s); }

  function changeHtml(c, m) {
    if (m === 0) return '<span class="chg flat">開始時の株価</span>';
    var p0 = c.prices[m - 1], p1 = c.prices[m];
    var d = p1 - p0, pct = d / p0 * 100;
    var cls = d > 0 ? 'up' : d < 0 ? 'down' : 'flat';
    var sign = d > 0 ? '+' : d < 0 ? '−' : '±';
    return '<span class="chg ' + cls + '">前月比 ' + sign + SSA.num(Math.abs(d)) + '円（' + sign + Math.abs(pct).toFixed(1) + '%）</span>';
  }

  function sparkline(c, m) {
    var pts = c.prices.slice(0, m + 1);
    // 縦軸の範囲は「これまでの値」だけで決める（未来の値動きを画面に漏らさない）
    var lo = Math.min.apply(null, pts), hi = Math.max.apply(null, pts);
    if (hi === lo) { hi += 1; lo -= 1; }
    var W = 300, H = 34, n = D.sim.months;
    var line = pts.map(function (v, i) { return (i / (n - 1) * (W - 6) + 3).toFixed(1) + ',' + (H - 4 - (v - lo) / (hi - lo) * (H - 8)).toFixed(1); }).join(' ');
    var lastPt = line.split(' ').pop().split(',');
    // 線は横に引き伸ばして描くが、最新月の点は引き伸ばしの影響を受けないよう、SVGの外に重ねて丸く描く
    var left = (lastPt[0] / W * 100).toFixed(2), top = (lastPt[1] / H * 100).toFixed(2);
    return '<span class="spark-wrap" aria-hidden="true"><svg class="spark" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none">' +
      '<polyline points="' + line + '" fill="none" stroke="var(--chart-1)" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>' +
      '<span class="spark-dot" style="left:' + left + '%;top:' + top + '%"></span></span>';
  }

  function assetChart(s) {
    var n = D.sim.months;
    var vals = s.values.slice(0, s.month);
    if (!s.finished) vals[s.month] = L.total(D.sim, s);
    else vals = s.values.slice();
    var base = D.sim.startCash;
    var lo = Math.min.apply(null, vals.concat([base])), hi = Math.max.apply(null, vals.concat([base]));
    var pad = Math.max((hi - lo) * 0.15, base * 0.02); lo -= pad; hi += pad;
    var W = 340, H = 180, L0 = 52, R = 8, T = 10, B = 24;
    function x(i) { return L0 + i / (n - 1) * (W - L0 - R); }
    function y(v) { return T + (hi - v) / (hi - lo) * (H - T - B); }
    var grid = '';
    for (var g = 0; g <= 3; g++) {
      var gv = lo + (hi - lo) * g / 3;
      grid += '<line x1="' + L0 + '" x2="' + (W - R) + '" y1="' + y(gv) + '" y2="' + y(gv) + '" stroke="var(--chart-grid)" stroke-width="1"/>' +
        '<text x="' + (L0 - 4) + '" y="' + (y(gv) + 4) + '" text-anchor="end">' + Math.round(gv / 10000) + '万</text>';
    }
    var xl = '';
    [0, 3, 6, 9, 11].forEach(function (i) { xl += '<text x="' + x(i) + '" y="' + (H - 6) + '" text-anchor="middle">' + (i + 1) + '月目</text>'; });
    var pts = vals.map(function (v, i) { return x(i).toFixed(1) + ',' + y(v).toFixed(1); }).join(' ');
    var dots = vals.map(function (v, i) { return '<circle cx="' + x(i).toFixed(1) + '" cy="' + y(v).toFixed(1) + '" r="3" fill="var(--chart-1)"/>'; }).join('');
    var desc = vals.map(function (v, i) { return (i + 1) + 'か月目 ' + yen(v); }).join('、');
    return '<div class="chart-box"><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="資産の推移：' + esc(desc) + '">' + grid + xl +
      '<line x1="' + L0 + '" x2="' + (W - R) + '" y1="' + y(base) + '" y2="' + y(base) + '" stroke="var(--text-muted)" stroke-width="1.5" stroke-dasharray="5 4"/>' +
      '<polyline points="' + pts + '" fill="none" stroke="var(--chart-1)" stroke-width="2.5" stroke-linejoin="round"/>' + dots + '</svg>' +
      '<p class="legend"><span><i></i>合計資産（現金＋株の評価額）</span><span><i class="base"></i>はじめのお金（100万円）</span></p></div>';
  }

  function holdingsTable(s) {
    var rows = D.sim.companies.filter(function (c) { return s.holdings[c.id] > 0; }).map(function (c) {
      var sh = s.holdings[c.id], price = c.prices[s.month], val = sh * price, cost = s.cost[c.id];
      var pl = val - cost;
      var cls = pl > 0 ? 'up' : pl < 0 ? 'down' : 'flat';
      return '<tr><th scope="row">' + esc(c.name) + '</th><td class="num">' + SSA.num(sh) + '株</td><td class="num">' + SSA.num(cost / sh) + '円</td>' +
        '<td class="num">' + yen(val) + '</td><td class="num"><span class="chg ' + cls + '">' + (pl > 0 ? '+' : pl < 0 ? '−' : '') + yen(Math.abs(pl)) + '</span></td></tr>';
    }).join('');
    if (!rows) return '<p class="muted small">今は株を持っていません。</p>';
    return '<div class="table-wrap"><table><caption>保有銘柄（' + (s.month + 1) + 'か月目の株価で評価）</caption><thead><tr><th scope="col">会社</th><th scope="col">株数</th><th scope="col">平均買値</th><th scope="col">評価額</th><th scope="col">評価損益</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
  }

  function historyTable(s) {
    if (!s.history.length) return '<p class="muted small">まだ売買はありません。</p>';
    var names = {};
    D.sim.companies.forEach(function (c) { names[c.id] = c.name; });
    var rows = s.history.slice().reverse().map(function (h) {
      return '<tr><th scope="row">' + (h.month + 1) + 'か月目</th><td>' + esc(names[h.coId] || h.coId) + '</td><td>' + (h.side === 'buy' ? '買い' : '売り') + '</td>' +
        '<td class="num">' + SSA.num(h.shares) + '株</td><td class="num">' + SSA.num(h.price) + '円</td><td class="num">' + yen(h.shares * h.price) + '</td></tr>';
    }).join('');
    return '<div class="table-wrap"><table><caption>売買履歴（新しい順）</caption><thead><tr><th scope="col">月</th><th scope="col">会社</th><th scope="col">売買</th><th scope="col">株数</th><th scope="col">株価</th><th scope="col">金額</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
  }

  var NOTICE = '<p class="notice notice--warn small"><strong>会社・株価・ニュースはすべて架空です。</strong>実在の会社や実際の値動きとは関係ありません。' +
    '学習のため、1株単位で売買でき、手数料と税金は省略しています（本物の日本株は多くが100株単位で、手数料や税金がかかることがあります）。</p>';

  function viewIntro(main) {
    main.innerHTML = SSA.crumbs([{ label: 'ホーム', href: '#/' }, { label: '売買シミュレーション' }]) +
      '<p class="eyebrow">第8章 実践</p><h1>売買シミュレーション</h1>' + NOTICE +
      '<p>仮想のお金<strong>100万円</strong>で、架空の会社5社の株を<strong>12か月</strong>のあいだ売り買いします。毎月、株価と「ニュースカード」を読んで、買う・売る・何もしないを選び、「次の月へ」で進めます。</p>' +
      '<p>終わったら、もうけの大きさではなく、<strong>分散のしかたや値下がりとの向き合い方</strong>をふりかえります。</p>' +
      '<div class="table-wrap"><table><caption>登場する会社（すべて架空）</caption><thead><tr><th scope="col">会社</th><th scope="col">業種</th><th scope="col">特徴</th></tr></thead><tbody>' +
      D.sim.companies.map(function (c) { return '<tr><th scope="row">' + esc(c.name) + '</th><td>' + esc(c.sector) + '</td><td>' + esc(c.desc) + '</td></tr>'; }).join('') +
      '</tbody></table></div>' + SSA.storageNotice() +
      '<div class="btn-row"><button type="button" class="btn btn--primary" data-action="start">1か月目から始める</button><a class="btn" href="#/chapter/ch8">先に第8章を読む</a></div>';
    main.querySelector('[data-action="start"]').addEventListener('click', function () {
      save(L.newState(D.sim));
      viewSim(main);
    });
  }

  function viewSim(main, flash) {
    var s = load();
    if (!s) return viewIntro(main);
    if (s.finished) return viewResult(main, s);
    var sim = D.sim, m = s.month;
    var stock = L.stockValue(sim, s), total = s.cash + stock;
    var last = m === sim.months - 1;

    var track = '';
    for (var i = 0; i < sim.months; i++) track += '<span class="' + (i < m ? 'past' : i === m ? 'now' : '') + '"></span>';

    var cos = sim.companies.map(function (c) {
      var held = s.holdings[c.id] || 0;
      var price = c.prices[m];
      var maxBuy = Math.floor(s.cash / price);
      var hold = held ? '<p class="co-hold">保有：' + SSA.num(held) + '株（平均買値 ' + SSA.num(s.cost[c.id] / held) + '円・評価額 ' + yen(held * price) + '）</p>' : '';
      var msg = flash && flash.coId === c.id ? '<p class="trade-msg ' + (flash.ok ? 'ok' : 'err') + '" role="status">' + esc(flash.msg) + '</p>' : '<p class="trade-msg" role="status"></p>';
      return '<li class="co" id="co-' + c.id + '"><div class="co-head"><div><p class="co-name">' + esc(c.name) + '</p><p class="co-sector">' + esc(c.sector) + '（架空）</p></div>' +
        '<div class="co-price"><b>' + SSA.num(price) + '円</b>' + changeHtml(c, m) + '</div></div>' +
        sparkline(c, m) +
        '<div class="news"><b>' + (m + 1) + 'か月目のニュースカード</b>' + esc(c.news[m]) + '</div>' + hold +
        '<div class="trade"><label for="qty-' + c.id + '">株数</label><input id="qty-' + c.id + '" type="number" inputmode="numeric" min="1" step="1" value="' + (flash && flash.coId === c.id && flash.qty ? flash.qty : 10) + '">' +
        '<button type="button" class="btn btn--small btn--primary" data-buy="' + c.id + '">買う</button>' +
        '<button type="button" class="btn btn--small" data-sell="' + c.id + '"' + (held ? '' : ' disabled') + '>売る</button>' +
        '<span class="small muted">最大 ' + SSA.num(maxBuy) + '株まで買えます</span>' + msg + '</div></li>';
    }).join('');

    main.innerHTML = SSA.crumbs([{ label: 'ホーム', href: '#/' }, { label: '売買シミュレーション' }]) +
      '<p class="eyebrow">売買シミュレーション</p><h1>' + (m + 1) + 'か月目 <small class="muted" style="font-size:.9rem">/ ' + sim.months + 'か月</small></h1>' +
      '<div class="month-track" aria-hidden="true">' + track + '</div>' + NOTICE +
      '<div class="sim-status">' +
        '<div class="meter"><p class="meter__label">現金</p><p class="meter__value">' + yen(s.cash) + '</p></div>' +
        '<div class="meter"><p class="meter__label">株の評価額</p><p class="meter__value">' + yen(stock) + '</p></div>' +
        '<div class="meter"><p class="meter__label">合計資産</p><p class="meter__value">' + yen(total) + '</p></div>' +
      '</div>' +
      '<div class="news"><b>' + (m + 1) + 'か月目：市場全体のようす</b>' + esc(sim.market[m]) + '</div>' +
      '<h2>会社の株価とニュース</h2><ul class="co-list">' + cos + '</ul>' +
      '<div class="btn-row btn-row--stretch"><button type="button" class="btn btn--primary" data-action="next">' + (last ? '12か月目を終えて、ふりかえる' : '次の月へ（' + (m + 2) + 'か月目）') + '</button></div>' +
      '<h2>資産の推移</h2>' + assetChart(s) +
      '<h2>保有銘柄</h2>' + holdingsTable(s) +
      '<h2>売買履歴</h2>' + historyTable(s) +
      '<div class="btn-row"><button type="button" class="btn btn--danger btn--small" data-action="reset">最初からやり直す</button></div>';

    function act(fn, coId) {
      var input = main.querySelector('#qty-' + coId);
      var qty = input ? input.value : '';
      var y = window.scrollY;
      var r = fn(sim, s, coId, qty);
      if (r.ok) save(s);
      viewSim(main, { coId: coId, ok: r.ok, msg: r.msg, qty: qty });
      window.scrollTo(0, y);
    }
    main.querySelectorAll('[data-buy]').forEach(function (b) { b.addEventListener('click', function () { act(L.buy, b.getAttribute('data-buy')); }); });
    main.querySelectorAll('[data-sell]').forEach(function (b) { b.addEventListener('click', function () { act(L.sell, b.getAttribute('data-sell')); }); });
    main.querySelector('[data-action="next"]').addEventListener('click', function () {
      if (last && !window.confirm('12か月目を終えて、シミュレーションを終了します。よろしいですか？')) return;
      L.advance(sim, s);
      save(s);
      viewSim(main);
      window.scrollTo(0, 0);
    });
    main.querySelector('[data-action="reset"]').addEventListener('click', function () {
      if (!window.confirm('シミュレーションを最初からやり直します。今の状態は消えます。よろしいですか？')) return;
      SSA.store.remove(SSA.KEYS.sim);
      viewIntro(main);
      window.scrollTo(0, 0);
    });
  }

  function viewResult(main, s) {
    var sim = D.sim;
    var finalTotal = s.values[sim.months - 1];
    var items = L.reflect(sim, s);
    main.innerHTML = SSA.crumbs([{ label: 'ホーム', href: '#/' }, { label: '売買シミュレーション' }]) +
      '<p class="eyebrow">売買シミュレーション</p><h1>12か月のふりかえり</h1>' + NOTICE +
      '<p>12か月を終えました。ここでは、もうけの大きさではなく、<strong>どんな向き合い方をしたか</strong>をふりかえります。</p>' +
      '<h2>あなたの向き合い方</h2><ul class="reflection">' +
        items.map(function (it) { return '<li><b>' + esc(it.t) + '</b>' + esc(it.d) + '</li>'; }).join('') + '</ul>' +
      '<h2>資産の推移</h2>' + assetChart(s) +
      '<p class="small muted">12か月目の終わりの合計資産：' + yen(finalTotal) + '（はじめのお金は' + yen(sim.startCash) + '）。この金額は架空の値動きによるもので、うまくいった・いかなかったを評価するものではありません。</p>' +
      '<h2>保有銘柄（12か月目の終わり）</h2>' + holdingsTable(s) +
      '<h2>売買履歴</h2>' + historyTable(s) +
      '<h2>次にやってみること</h2><ul class="list">' +
        '<li>ちがう分け方（会社の数、業種の組み合わせ、現金の残し方）でもう一度やってみる。</li>' +
        '<li>各社の12か月の値動きを見比べて、どのニュースのときに大きく動いたかを確かめる。</li>' +
        '<li>総合テストで、学んだことを確かめる。</li></ul>' +
      '<div class="btn-row"><button type="button" class="btn" data-action="restart">もう一度やってみる</button><a class="btn btn--primary" href="#/final">総合テストへ</a></div>';
    main.querySelector('[data-action="restart"]').addEventListener('click', function () {
      if (!window.confirm('今の結果を消して、最初からやり直します。よろしいですか？')) return;
      save(L.newState(sim));
      viewSim(main);
      window.scrollTo(0, 0);
    });
  }

  SSA.views = SSA.views || {};
  SSA.views.sim = function (main) { viewSim(main); };
})();
