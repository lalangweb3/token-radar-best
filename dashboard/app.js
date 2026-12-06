// Token Launch Radar dashboard. Reads window.RADAR (written by main.ts from
// the same board.json) and recomputes each row's implied value from the model
// constants, so the page and the board visibly run the same arithmetic.
(function () {
  var D = window.RADAR;
  if (!D) { document.body.textContent = 'No radar data.'; return; }
  var rows = D.rows, model = D.model;
  var $ = function (id) { return document.getElementById(id); };

  function fmtUsd(v) {
    if (v >= 1e9) return '$' + (v / 1e9).toFixed(2) + 'B';
    if (v >= 1e6) return '$' + (v / 1e6).toFixed(1) + 'M';
    if (v >= 1e3) return '$' + (v / 1e3).toFixed(0) + 'K';
    return '$' + v;
  }
  function fmtPct(p) { return (p >= 0 ? '+' : '') + p.toFixed(1) + '%'; }
  function fmtAge(d) {
    if (d === null || d === undefined) return 'unknown';
    if (d >= 365) return (d / 365).toFixed(1) + 'y';
    return d + 'd';
  }
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  function impliedOf(row) {
    var g = row.change_7d === null || row.change_7d === undefined ? 0
      : Math.max(-0.5, Math.min(2, row.change_7d / 100));
    var contrib = Math.max(-model.growthWinsorDex,
      Math.min(model.growthWinsorDex, model.growthCoef * g));
    var logV = model.intercept + model.tvlSlope * Math.log10(Math.max(1, row.tvl_usd))
      + contrib + model.catOffsets[row.model.cat_group];
    return Math.max(1, Math.round(Math.pow(10, logV)));
  }
  function baseOf(row) {
    var logV = model.intercept + model.tvlSlope * Math.log10(Math.max(1, row.tvl_usd));
    return Math.max(1, Math.round(Math.pow(10, logV)));
  }

  // ---- header stats ----
  var top = rows[0];
  var preCount = rows.filter(function (r) { return r.token_status === 'pre-token'; }).length;
  $('stats').innerHTML =
    '<div class="stat"><b>' + rows.length + '</b><span>protocols ranked</span></div>' +
    '<div class="stat"><b>' + preCount + '</b><span>pre-token, no ticker</span></div>' +
    '<div class="stat"><b>' + D.watchlist_size + '</b><span>watchlist covered</span></div>' +
    '<div class="stat"><b>' + fmtUsd(top.implied_value_usd) + '</b><span>top implied value</span></div>';

  // ---- chain filter options (top chains by rows) ----
  var chainCount = {};
  rows.forEach(function (r) { (r.chains || []).forEach(function (c) { chainCount[c] = (chainCount[c] || 0) + 1; }); });
  Object.keys(chainCount).sort(function (a, b) { return chainCount[b] - chainCount[a]; })
    .slice(0, 12).forEach(function (c) {
      var o = document.createElement('option'); o.value = c; o.textContent = c + ' (' + chainCount[c] + ')';
      $('chain').appendChild(o);
    });

  // ---- state from the hash so screenshots can open board / detail / filtered views ----
  function readHash() {
    var h = {};
    location.hash.slice(1).split('&').forEach(function (kv) {
      var p = kv.split('='); if (p[0]) h[p[0]] = decodeURIComponent(p[1] || '');
    });
    return h;
  }
  var hash = readHash();
  var state = {
    q: hash.q || '', group: hash.g || '', chain: hash.c || '',
    sort: hash.s || 'value', detail: hash.d || '', status: hash.t || ''
  };
  $('q').value = state.q; $('group').value = state.group;
  $('chain').value = state.chain; $('sort').value = state.sort;
  $('status').value = state.status;

  function writeHash() {
    var parts = [];
    if (state.q) parts.push('q=' + encodeURIComponent(state.q));
    if (state.group) parts.push('g=' + encodeURIComponent(state.group));
    if (state.chain) parts.push('c=' + encodeURIComponent(state.chain));
    if (state.status) parts.push('t=' + encodeURIComponent(state.status));
    if (state.sort !== 'value') parts.push('s=' + encodeURIComponent(state.sort));
    if (state.detail) parts.push('d=' + encodeURIComponent(state.detail));
    history.replaceState(null, '', parts.length ? '#' + parts.join('&') : '#');
  }

  var GROUP_LABEL = { dex: 'DEX', lend: 'Lending', yield: 'Yield', bridge: 'Bridge', rwa: 'RWA', basis: 'Basis', cex: 'CEX', other: 'Other' };

  function filtered() {
    var q = state.q.trim().toLowerCase();
    var list = rows.filter(function (r) {
      if (state.group && r.model.cat_group !== state.group) return false;
      if (state.status && r.token_status !== state.status) return false;
      if (state.chain && (r.chains || []).indexOf(state.chain) < 0) return false;
      if (q && (r.name + ' ' + r.slug).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    var by = {
      value: function (a, b) { return b.implied_value_usd - a.implied_value_usd; },
      tvl: function (a, b) { return b.tvl_usd - a.tvl_usd; },
      growth: function (a, b) { return (b.change_7d || 0) - (a.change_7d || 0); },
      age: function (a, b) { return (b.age_days || -1) - (a.age_days || -1); },
      name: function (a, b) { return a.name.localeCompare(b.name); }
    }[state.sort] || function (a, b) { return a.rank - b.rank; };
    return list.slice().sort(by);
  }

  function renderRows() {
    var list = filtered();
    $('count').textContent = list.length + ' of ' + rows.length + ' protocols shown';
    $('rows').innerHTML = list.map(function (r) {
      var g = r.change_7d === null ? '—' : fmtPct(r.change_7d);
      var gCls = r.change_7d === null ? '' : (r.change_7d >= 0 ? 'pos' : 'neg');
      return '<tr data-slug="' + esc(r.slug) + '"' + (state.detail === r.slug ? ' class="sel"' : '') + '>' +
        '<td><span class="rank">' + r.rank + '</span></td>' +
        '<td><b>' + esc(r.name) + '</b><br><span class="pill">' + esc(r.slug) + '</span></td>' +
        '<td><span class="pill">' + (GROUP_LABEL[r.model.cat_group] || r.model.cat_group) + '</span></td>' +
        '<td><span class="pill' + (r.token_status === 'pre-token' ? '' : ' warn') + '">' +
        (r.token_status === 'pre-token' ? 'Pre-token' : 'Ticker recorded') + '</span></td>' +
        '<td class="num">' + fmtUsd(r.tvl_usd) + '</td>' +
        '<td class="num ' + gCls + '">' + g + '</td>' +
        '<td class="num">' + fmtAge(r.age_days) + '</td>' +
        '<td class="num val">' + fmtUsd(r.implied_value_usd) + '</td>' +
        '<td class="num">' + r.farm_steps.length + ' steps</td></tr>';
    }).join('');
  }

  function renderDetail() {
    var box = $('detail');
    var row = rows.find(function (r) { return r.slug === state.detail; });
    if (!row) { box.hidden = true; box.innerHTML = ''; return; }
    var recomputed = impliedOf(row);
    var base = baseOf(row);
    var barW = function (mult) { return Math.max(4, Math.min(100, mult * 50)); };
    var chains = row.chains || [];
    var chainText = chains.slice(0, 5).join(', ') + (chains.length > 5 ? ' + ' + (chains.length - 5) + ' more' : '');
    box.hidden = false;
    box.innerHTML =
      '<h2>#' + row.rank + ' — ' + esc(row.name) + '</h2>' +
      '<p class="sub">' + esc(row.category) + ' · ' + esc(chainText) +
      ' · ' + fmtAge(row.age_days) + ' without a token · ' + row.farm_steps.length + ' farm steps</p>' +
      '<p class="sub">Token status: <b>' + (row.token_status === 'pre-token' ? 'pre-token — no ticker recorded in the snapshot' : 'ticker recorded (' + esc(row.symbol || '') + ') — no traded cap in the snapshot; verify the token is not already trading before farming') + '</b></p>' +
      '<div class="grid">' +
      '<div class="cell"><b>' + fmtUsd(row.implied_value_usd) + '</b><span>implied value</span></div>' +
      '<div class="cell"><b>' + fmtUsd(row.tvl_usd) + '</b><span>TVL</span></div>' +
      '<div class="cell"><b>' + (row.change_7d === null ? '—' : fmtPct(row.change_7d)) + '</b><span>TVL change, 7 days</span></div>' +
      '<div class="cell"><b>' + fmtUsd(base) + '</b><span>TVL base term</span></div>' +
      '</div>' +
      '<h3>Model breakdown — how the value is built</h3>' +
      '<div class="break">' +
      '<div><span>TVL base — ' + fmtUsd(base) + '</span><div class="bar"><i style="width:' + barW(1) + '%"></i></div></div>' +
      '<div><span>Growth tilt ×' + row.model.growth_mult.toFixed(2) + ' (' + fmtPct(row.model.growth_pct) + ' in 7d)</span><div class="bar"><i style="width:' + barW(row.model.growth_mult) + '%"></i></div></div>' +
      '<div><span>Category ' + esc(row.model.cat_group) + ' ×' + row.model.cat_mult.toFixed(2) + '</span><div class="bar"><i style="width:' + barW(row.model.cat_mult) + '%"></i></div></div>' +
      '</div>' +
      '<p class="check">Model check: this page recomputes ' + fmtUsd(recomputed) +
      (recomputed === row.implied_value_usd ? ' — the same number board.json carries.' : ' — differs from the board; the data would be stale.') +
      ' This is an estimate, not a price.</p>' +
      '<h3>Farm plan — ' + row.farm_steps.length + ' steps</h3>' +
      '<ol>' + row.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>';
    box.scrollIntoView({ block: 'nearest' });
  }

  function renderLive() {
    $('liveRows').innerHTML = D.live.map(function (r) {
      var ratio = r.mcap_over_implied;
      var cls = ratio >= 0.7 && ratio <= 1.4 ? 'pos' : 'neg';
      return '<tr><td><b>' + esc(r.name) + '</b><br><span class="pill">' + esc(r.slug) + '</span></td>' +
        '<td class="num">' + fmtUsd(r.tvl_usd) + '</td>' +
        '<td class="num">' + fmtUsd(r.implied_value_usd) + '</td>' +
        '<td class="num">' + fmtUsd(r.mcap_usd) + '</td>' +
        '<td class="num ' + cls + '">' + ratio.toFixed(2) + '×</td></tr>';
    }).join('');
  }

  function renderAll() { renderRows(); renderDetail(); }
  renderLive();
  renderAll();

  $('q').addEventListener('input', function () { state.q = $('q').value; writeHash(); renderRows(); });
  $('group').addEventListener('change', function () { state.group = $('group').value; writeHash(); renderRows(); });
  $('status').addEventListener('change', function () { state.status = $('status').value; writeHash(); renderRows(); });
  $('chain').addEventListener('change', function () { state.chain = $('chain').value; writeHash(); renderRows(); });
  $('sort').addEventListener('change', function () { state.sort = $('sort').value; writeHash(); renderRows(); });
  $('rows').addEventListener('click', function (e) {
    var tr = e.target.closest('tr'); if (!tr) return;
    state.detail = tr.getAttribute('data-slug'); writeHash(); renderAll();
  });
  document.querySelectorAll('#board thead th[data-k]').forEach(function (th) {
    th.addEventListener('click', function () {
      var map = { rank: 'value', name: 'name', group: 'value', tvl: 'tvl', growth: 'growth', age: 'age', value: 'value' };
      state.sort = map[th.getAttribute('data-k')] || 'value';
      $('sort').value = state.sort; writeHash(); renderRows();
    });
  });
})();
