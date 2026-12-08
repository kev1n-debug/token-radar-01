// Token Radar's dashboard. It reads window.RADAR (written beside dashboard/ by main.ts) and
// renders the ranked board, a filterable and sortable table, a per-protocol detail view with
// the model's own arithmetic and the protocol's farm plan, a live-token view, and a model tab
// with a what-if sandbox. No network: every byte it shows is in data.js.
(function () {
  'use strict';

  /* ==== MODEL (mirrors lib/model.ts; constants fitted by main.ts arrive in data.js) ==== */
  var DATA0 = window.RADAR || {};
  var MODEL = DATA0.model || {};
  var MODEL_VERSION = DATA0.model_version || 'radar-3';

  // Implied value recomputed in the page from the fitted size curve: ratio falls with TVL,
  // sqrt(maturity) rewards survival, a growth spike dilutes the ratio peers record.
  function impliedOf(row, model) {
    var m = model || MODEL;
    var ratio = Math.pow(10, m.intercept + m.slope * (Math.log10(Math.max(row.tvl_usd, 1)) - 8));
    var age = row.age_days === null || row.age_days === undefined ? m.unknown_age_days : row.age_days;
    var maturity = m.maturity_floor + (Math.min(Math.max(age, 0), m.maturity_days) / m.maturity_days) * m.maturity_range;
    var g = Math.min(m.growth_clamp, Math.max(-m.growth_clamp, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d));
    var growth = 1 + m.growth_weight * (g / 100);
    return Math.max(1, Math.round(row.tvl_usd * ratio * Math.pow(maturity, m.maturity_exponent) * growth));
  }

  function gasUsdFor(chain) {
    var c = String(chain).toLowerCase();
    if (c === 'ethereum') return 8;
    if (c === 'solana') return 0.1;
    if (c === 'bitcoin') return 3;
    if (['base', 'arbitrum', 'optimism', 'polygon', 'bsc', 'binance', 'blast', 'mode', 'scroll', 'linea', 'zksync', 'mantle', 'sei', 'sui', 'aptos'].indexOf(c) >= 0) return 0.8;
    return 2;
  }

  // Farm verdict priced in the page, same assumptions as lib/model.ts: a launch distributes
  // 3% of implied value pro-rata to qualifying capital totalling 1% of TVL.
  function economicsOf(row) {
    var capital = capitalFor(row);
    var weeks = Math.ceil(holdDaysFor(row.age_days) / 7);
    var gas = Math.round(gasUsdFor(row.chains.length ? row.chains[0] : '') * (weeks + 2) * 100) / 100;
    var hours = Math.round((0.5 + weeks / 6) * 100) / 100;
    var payout = Math.round(capital * 3 * (row.implied_value_usd / Math.max(row.tvl_usd, 1)) * 100) / 100;
    var ev = Math.round((row.token_odds * payout - gas) * 100) / 100;
    var net = Math.round((ev / hours) * 100) / 100;
    return { capital: capital, gas: gas, hours: hours, payout: payout, ev: ev, net: net,
      verdict: net >= 5 ? 'FARM' : net >= 1 ? 'MARGINAL' : 'SKIP' };
  }

  function gasFor(chain) {
    var c = String(chain).toLowerCase();
    if (c === 'ethereum') return 'about $8 of gas';
    if (c === 'solana') return 'under $0.10 of fees';
    if (c === 'bitcoin') return 'about $3 of fees';
    if (['base', 'arbitrum', 'optimism', 'polygon', 'bsc', 'binance', 'blast', 'mode', 'scroll', 'linea', 'zksync', 'mantle', 'sei', 'sui', 'aptos'].indexOf(c) >= 0) return 'under $1 of gas';
    return 'about $2 of gas';
  }

  function capitalFor(row) {
    if (row.tvl_usd >= 5000000000) return 250;
    if (row.tvl_usd >= 1000000000) return 150;
    if (row.tvl_usd >= 100000000) return 100;
    return 50;
  }

  function holdDaysFor(age) {
    if (age === null || age === undefined) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }

  function actionFor(row, capital, chain) {
    var c = String(row.category || '').toLowerCase();
    var name = row.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) {
      return 'Lend $' + capital + ' of USDC on ' + name + ' (' + chain + ') and leave the loan open so the position stays active.';
    }
    if (c.indexOf('dex') >= 0 || c.indexOf('leveraged farm') >= 0) {
      return 'Add $' + capital + ' of liquidity to ' + name + '\'s deepest pool on ' + chain + ' and keep the LP position open.';
    }
    if (c.indexOf('yield aggregator') >= 0 || c.indexOf('yield') >= 0) {
      return 'Deposit $' + capital + ' of USDC into ' + name + '\'s vault on ' + chain + ' and hold the vault shares.';
    }
    if (c.indexOf('bridge') >= 0) {
      return 'Bridge $' + capital + ' of USDC into ' + chain + ' through ' + name + ', then use the bridged funds inside its app.';
    }
    if (c.indexOf('liquid staking') >= 0 || c.indexOf('restak') >= 0) {
      return 'Stake $' + capital + ' of the chain\'s staking asset through ' + name + ' on ' + chain + ' and keep the receipt token.';
    }
    if (c.indexOf('derivative') >= 0 || c.indexOf('perpetual') >= 0 || c.indexOf('options') >= 0) {
      return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' (' + chain + ') and open one small hedged trade.';
    }
    if (c.indexOf('prediction') >= 0) {
      return 'Fund your ' + name + ' account with $' + capital + ' on ' + chain + ' and take one small market position.';
    }
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('onchain capital') >= 0) {
      return 'Allocate $' + capital + ' into a ' + name + ' vault on ' + chain + ' and hold the shares until the epoch ends.';
    }
    if (c.indexOf('stable') >= 0) {
      return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + ' and hold it.';
    }
    if (c.indexOf('rwa') >= 0) {
      return 'Mint $' + capital + ' of ' + name + '\'s yield-bearing asset on ' + chain + ' and hold it in your wallet.';
    }
    if (c.indexOf('insurance') >= 0) {
      return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy active.';
    }
    if (c.indexOf('staking') >= 0) {
      return 'Stake $' + capital + ' through ' + name + ' on ' + chain + ' and keep the position staked.';
    }
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
  }

  function weeklyActionsFor(row) {
    var c = String(row.category || '').toLowerCase();
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'a deposit, a borrow or a repayment';
    if (c.indexOf('dex') >= 0 || c.indexOf('leveraged farm') >= 0) return 'a swap, adding liquidity or removing liquidity';
    if (c.indexOf('yield aggregator') >= 0 || c.indexOf('yield') >= 0) return 'a deposit or a withdrawal from the vault';
    if (c.indexOf('bridge') >= 0) return 'a bridge transfer in either direction';
    if (c.indexOf('liquid staking') >= 0 || c.indexOf('restak') >= 0) return 'a stake or an unstake';
    if (c.indexOf('derivative') >= 0 || c.indexOf('perpetual') >= 0 || c.indexOf('options') >= 0) return 'a trade, a margin top-up or a position close';
    if (c.indexOf('prediction') >= 0) return 'taking or settling a market position';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('onchain capital') >= 0) return 'an allocation or a reallocation between vaults';
    if (c.indexOf('stable') >= 0) return 'a mint, a deposit or a redemption';
    if (c.indexOf('rwa') >= 0) return 'a mint or a transfer of the asset';
    if (c.indexOf('insurance') >= 0) return 'a cover purchase or a policy renewal';
    if (c.indexOf('staking') >= 0) return 'a stake, a delegation change or an unstake';
    return 'a deposit, a swap, a borrow or a vote';
  }

  function holdTextFor(row, hold) {
    var c = String(row.category || '').toLowerCase();
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Keep the loan open for at least ' + hold + ' days';
    if (c.indexOf('dex') >= 0 || c.indexOf('leveraged farm') >= 0) return 'Keep the LP position open for at least ' + hold + ' days';
    if (c.indexOf('yield aggregator') >= 0 || c.indexOf('yield') >= 0) return 'Hold the vault shares for at least ' + hold + ' days';
    if (c.indexOf('bridge') >= 0) return 'Keep the bridged funds in the app for at least ' + hold + ' days';
    if (c.indexOf('liquid staking') >= 0 || c.indexOf('restak') >= 0) return 'Keep the staked position open for at least ' + hold + ' days';
    if (c.indexOf('derivative') >= 0 || c.indexOf('perpetual') >= 0 || c.indexOf('options') >= 0) return 'Keep the margin position open for at least ' + hold + ' days';
    if (c.indexOf('prediction') >= 0) return 'Keep the market position open for at least ' + hold + ' days';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('onchain capital') >= 0) return 'Keep the allocation in the vault for at least ' + hold + ' days';
    if (c.indexOf('stable') >= 0) return 'Hold the stable asset for at least ' + hold + ' days';
    if (c.indexOf('rwa') >= 0) return 'Hold the yield-bearing asset for at least ' + hold + ' days';
    if (c.indexOf('insurance') >= 0) return 'Keep the policy active for at least ' + hold + ' days';
    if (c.indexOf('staking') >= 0) return 'Keep the staked position open for at least ' + hold + ' days';
    return 'Keep the position open for at least ' + hold + ' days';
  }

  function claimTextFor(row) {
    var c = String(row.category || '').toLowerCase();
    var core = 'use only the claim link the protocol itself publishes on its own site or official account, and never pay anyone to claim for you.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('onchain capital') >= 0) {
      return 'When the epoch ends and a claim opens, ' + core;
    }
    if (c.indexOf('prediction') >= 0) {
      return 'When the market settles and a claim opens, ' + core;
    }
    return 'When a claim opens, ' + core;
  }

  function logItemFor(row) {
    var c = String(row.category || '').toLowerCase();
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'the market';
    if (c.indexOf('dex') >= 0 || c.indexOf('leveraged farm') >= 0) return 'the pool';
    if (c.indexOf('yield aggregator') >= 0 || c.indexOf('yield') >= 0) return 'the vault';
    if (c.indexOf('bridge') >= 0) return 'the route';
    if (c.indexOf('liquid staking') >= 0 || c.indexOf('restak') >= 0) return 'the stake';
    if (c.indexOf('derivative') >= 0 || c.indexOf('perpetual') >= 0 || c.indexOf('options') >= 0) return 'the market';
    if (c.indexOf('prediction') >= 0) return 'the market';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('onchain capital') >= 0) return 'the vault';
    if (c.indexOf('stable') >= 0) return 'the asset';
    if (c.indexOf('rwa') >= 0) return 'the asset';
    if (c.indexOf('insurance') >= 0) return 'the policy';
    if (c.indexOf('staking') >= 0) return 'the stake';
    return 'the position';
  }

  function farmSteps(row) {
    var chain = row.chains.length > 0 ? row.chains[0] : 'its main chain';
    var capital = capitalFor(row);
    var hold = holdDaysFor(row.age_days);
    var gas = gasFor(chain);
    var action = actionFor(row, capital, chain);
    var walletText = row.chains.length > 0
      ? 'Set up a fresh wallet on ' + chain + ' that holds only the funds you plan to farm, and store its seed phrase offline on paper.'
      : 'Set up a fresh wallet that holds only the funds you plan to farm, and store its seed phrase offline on paper.';
    var econ = economicsOf(row);
    var steps = [
      { text: 'Verdict ' + econ.verdict + ': $' + econ.capital + ' of capital for about ' + econ.hours + ' hours of work has an expected value of $' + econ.ev + ' ($' + econ.net + ' net per hour), assuming a launch pays a pro-rata share of 3% of implied value and the token odds beside this row.', cost: 'about $' + econ.gas + ' of gas in all, capital assumed returned', time: econ.hours + ' hours spread over the hold' },
      { text: walletText, cost: 'nothing to set up, and gas for the first deposit is covered in step 2', time: '5 minutes' },
      { text: action, cost: '$' + capital + ' of capital plus ' + gas + ' for the transaction', time: '15 minutes to set up' },
      { text: 'Do one qualifying action each week on ' + row.name + ', such as ' + weeklyActionsFor(row) + '.', cost: gas + ' a week', time: '10 minutes a week' },
      { text: holdTextFor(row, hold) + ' so your activity spans more than one snapshot.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' },
      { text: claimTextFor(row), cost: 'checking costs nothing, and a real claim never asks for a fee', time: '10 minutes' },
      { text: 'Log the wallet, ' + logItemFor(row) + ', the dates and every transaction hash, so you can repeat the position or unwind it cleanly.', cost: 'nothing but the log', time: '5 minutes' }
    ];
    return steps.map(function (step) {
      var s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
      if (s.length > 600) s = s.slice(0, 596) + '...';
      if (s.length < 20) s = s + ' Hold the position and re-check the protocol\'s own page.';
      return s;
    });
  }
  /* ==== /MODEL ==== */

  // The model, exposed so the page's arithmetic can be checked from outside.
  window.RADAR_MODEL = { MODEL: MODEL, MODEL_VERSION: MODEL_VERSION, impliedOf: impliedOf, farmSteps: farmSteps, gasFor: gasFor };

  var DATA = window.RADAR;
  var app = document.getElementById('board');
  if (!DATA || !app) return;

  var state = { q: '', category: 'all', chain: 'all', verdict: 'all', watchlistOnly: false, tab: 'board', sort: 'rank', dir: 1, selected: null };
  // The watchlist is the snapshot's own list, carried in data.js: a badge must mark exactly
  // those slugs, never the board's first rows, which are ranked by value.
  var watchlistSlugs = {};
  (DATA.watchlist || []).forEach(function (s) { watchlistSlugs[s] = true; });

  var usdFull = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usdFull.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function el(tag, attrs, text) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else node.setAttribute(k, attrs[k]);
      });
    }
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function categories() {
    var seen = {};
    DATA.rows.forEach(function (r) { if (r.category) seen[r.category] = true; });
    return Object.keys(seen).sort();
  }
  function chains() {
    var seen = {};
    DATA.rows.forEach(function (r) { r.chains.forEach(function (c) { seen[c] = true; }); });
    return Object.keys(seen).sort();
  }

  function filteredRows() {
    var q = state.q.trim().toLowerCase();
    var rows = DATA.rows.filter(function (r) {
      if (state.watchlistOnly && !watchlistSlugs[r.slug]) return false;
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && r.chains.indexOf(state.chain) < 0) return false;
      if (state.verdict !== 'all' && r.verdict !== state.verdict) return false;
      if (q && (r.name.toLowerCase().indexOf(q) < 0 && r.slug.toLowerCase().indexOf(q) < 0)) return false;
      return true;
    });
    var dir = state.dir;
    rows.sort(function (a, b) {
      if (state.sort === 'rank') return (a.rank - b.rank) * dir;
      if (state.sort === 'implied') return (b.implied_value_usd - a.implied_value_usd) * dir;
      if (state.sort === 'tvl') return (b.tvl_usd - a.tvl_usd) * dir;
      if (state.sort === 'growth') return ((b.change_7d || 0) - (a.change_7d || 0)) * dir;
      if (state.sort === 'odds') return (b.token_odds - a.token_odds) * dir;
      if (state.sort === 'age') return ((b.age_days === null ? -1 : b.age_days) - (a.age_days === null ? -1 : a.age_days)) * dir;
      return 0;
    });
    return rows;
  }

  function verifyRows() {
    var ok = 0;
    DATA.rows.forEach(function (r) {
      if (impliedOf(r, MODEL) === r.implied_value_usd && economicsOf(r).verdict === r.verdict) ok++;
    });
    return { ok: ok, total: DATA.rows.length };
  }

  function fmtOdds(n) { return Math.round(n * 100) + '%'; }
  function verdictChip(v) { return el('span', { class: 'chip v-' + v.toLowerCase() }, v); }

  function renderDetail(row) {
    var wrap = el('section', { class: 'detail', 'aria-label': 'Protocol detail' });
    var head = el('div', { class: 'detail-head' });
    var left = el('div');
    var h = el('h2', null, '#' + row.rank + ' ' + row.name);
    if (watchlistSlugs[row.slug]) {
      var b = el('span', { class: 'badge' }, 'Watchlist');
      h.appendChild(b);
    }
    left.appendChild(h);
    var sub = el('p', { class: 'sub' });
    sub.appendChild(document.createTextNode((row.category || 'Uncategorised') + ' · ' + (row.chains.join(', ') || 'no chain listed') + ' · TVL '));
    var tvl = el('b', null, fmtUsd(row.tvl_usd));
    sub.appendChild(tvl);
    sub.appendChild(document.createTextNode(' · 7d ' + fmtPct(row.change_7d) + ' · tracked ' + fmtAge(row.age_days)));
    left.appendChild(sub);
    head.appendChild(left);
    var close = el('button', { class: 'close', type: 'button' }, 'Close detail');
    close.addEventListener('click', function () { state.selected = null; render(); });
    head.appendChild(close);
    wrap.appendChild(head);

    var grid = el('div', { class: 'model-grid' });
    var cells = [
      ['Size ratio · fitted curve', '×' + row.size_ratio.toFixed(4)],
      ['Growth dilution · ' + fmtPct(row.change_7d), '×' + row.growth_factor.toFixed(4)],
      ['Maturity · ' + fmtAge(row.age_days), '×' + row.maturity_multiplier.toFixed(4)],
      ['Implied value', fmtUsd(row.implied_value_usd)],
      ['Token odds · peer model', fmtOdds(row.token_odds)],
      ['Rank range · bootstrap', '#' + row.rank_lo + '–#' + row.rank_hi]
    ];
    cells.forEach(function (c, i) {
      var cell = el('div', { class: 'model-cell' + (i === 3 ? ' result' : '') });
      cell.appendChild(el('span', null, c[0]));
      cell.appendChild(el('b', null, c[1]));
      grid.appendChild(cell);
    });
    wrap.appendChild(grid);

    var econ = economicsOf(row);
    var econBox = el('div', { class: 'econ' });
    var econHead = el('p', { class: 'econ-head' });
    econHead.appendChild(verdictChip(econ.verdict));
    econHead.appendChild(document.createTextNode(' Farm economics — capital $' + econ.capital + ' · gas $' + econ.gas + ' · ' + econ.hours + ' hours · allocation if it launches ' + fmtUsd(Math.round(econ.payout)) + ' · EV $' + econ.ev + ' · net $' + econ.net + '/hour'));
    econBox.appendChild(econHead);
    econBox.appendChild(el('p', { class: 'note' }, 'Assumptions, same for every row: a launch distributes 3% of implied value pro-rata to qualifying capital totalling 1% of TVL; capital is a deposit, assumed returned; EV = token odds × allocation − gas. FARM at $5+/hour net, MARGINAL at $1+, SKIP below.'));
    wrap.appendChild(econBox);

    wrap.appendChild(el('h3', null, 'How to farm it'));
    var ol = el('ol', { class: 'steps' });
    farmSteps(row).forEach(function (s) { ol.appendChild(el('li', null, s)); });
    wrap.appendChild(ol);
    var note = el('p', { class: 'note' });
    note.appendChild(document.createTextNode('This protocol records no token in the snapshot: no market cap, no CoinGecko id, no symbol. That is the record, not a promise — a token may exist that the record does not carry, and no value here predicts whether or when one is issued.'));
    wrap.appendChild(note);
    return wrap;
  }

  function renderBoard() {
    var frag = document.createDocumentFragment();
    var toolbar = el('div', { class: 'toolbar' });
    var search = el('input', { type: 'search', placeholder: 'Search name or slug…', value: state.q, 'aria-label': 'Search protocols' });
    search.addEventListener('input', function () { state.q = search.value; render(); });
    toolbar.appendChild(search);
    var cat = el('select', { 'aria-label': 'Filter by category' });
    cat.appendChild(el('option', { value: 'all' }, 'All categories'));
    categories().forEach(function (c) { cat.appendChild(el('option', { value: c }, c + ' (' + DATA.rows.filter(function (r) { return r.category === c; }).length + ')')); });
    cat.value = state.category;
    cat.addEventListener('change', function () { state.category = cat.value; render(); });
    toolbar.appendChild(cat);
    var ch = el('select', { 'aria-label': 'Filter by chain' });
    ch.appendChild(el('option', { value: 'all' }, 'All chains'));
    chains().forEach(function (c) { ch.appendChild(el('option', { value: c }, c)); });
    ch.value = state.chain;
    ch.addEventListener('change', function () { state.chain = ch.value; render(); });
    toolbar.appendChild(ch);
    var vd = el('select', { 'aria-label': 'Filter by farm verdict' });
    vd.appendChild(el('option', { value: 'all' }, 'All verdicts'));
    ['FARM', 'MARGINAL', 'SKIP'].forEach(function (v) {
      vd.appendChild(el('option', { value: v }, v + ' (' + DATA.rows.filter(function (r) { return r.verdict === v; }).length + ')'));
    });
    vd.value = state.verdict;
    vd.addEventListener('change', function () { state.verdict = vd.value; render(); });
    toolbar.appendChild(vd);
    var wl = el('label');
    var cb = el('input', { type: 'checkbox' });
    cb.checked = state.watchlistOnly;
    cb.addEventListener('change', function () { state.watchlistOnly = cb.checked; render(); });
    wl.appendChild(cb);
    wl.appendChild(document.createTextNode('Watchlist only (' + DATA.watchlist_size + ')'));
    toolbar.appendChild(wl);
    var sort = el('select', { 'aria-label': 'Sort by' });
    [['rank', 'Sort: rank'], ['implied', 'Sort: implied value'], ['odds', 'Sort: token odds'], ['tvl', 'Sort: TVL'], ['growth', 'Sort: 7-day growth'], ['age', 'Sort: age']].forEach(function (o) {
      sort.appendChild(el('option', { value: o[0] }, o[1]));
    });
    sort.value = state.sort;
    sort.addEventListener('change', function () { state.sort = sort.value; state.dir = state.sort === 'rank' ? 1 : -1; render(); });
    toolbar.appendChild(sort);
    frag.appendChild(toolbar);

    var rows = filteredRows();
    var totalImplied = rows.reduce(function (s, r) { return s + r.implied_value_usd; }, 0);
    var showing = el('p', { class: 'showing' });
    showing.appendChild(document.createTextNode('Showing '));
    showing.appendChild(el('b', null, String(rows.length)));
    showing.appendChild(document.createTextNode(' of ' + DATA.rows.length + ' pre-token protocols · combined implied value '));
    showing.appendChild(el('b', null, fmtUsd(totalImplied)));
    frag.appendChild(showing);

    if (state.selected) {
      var sel = null;
      DATA.rows.forEach(function (r) { if (r.slug === state.selected) sel = r; });
      if (sel) frag.appendChild(renderDetail(sel));
    }

    var panel = el('div', { class: 'panel' });
    var table = el('table');
    var thead = el('thead');
    var hr = el('tr');
    [['Rank · range', 'rank', 'num'], ['Protocol', null, null], ['Category', null, null], ['TVL', 'tvl', 'num'], ['7d', 'growth', 'num'], ['Age', 'age', 'num'], ['Odds', 'odds', 'num'], ['Verdict', null, 'num'], ['Implied value', 'implied', 'num']].forEach(function (h) {
      var th = el('th', { class: (h[2] || '') + (h[1] ? ' sortable' : '') }, h[0] + (state.sort === h[1] ? (state.dir === 1 ? ' ↑' : ' ↓') : ''));
      if (h[1]) {
        th.addEventListener('click', function () {
          if (state.sort === h[1]) state.dir = -state.dir;
          else { state.sort = h[1]; state.dir = h[1] === 'rank' ? 1 : -1; }
          render();
        });
      }
      hr.appendChild(th);
    });
    thead.appendChild(hr);
    table.appendChild(thead);
    var tbody = el('tbody');
    if (rows.length === 0) {
      var er = el('tr');
      er.appendChild(el('td', { colspan: '9', class: 'empty' }, 'No protocols match this filter. Clear the search or pick another category.'));
      tbody.appendChild(er);
    }
    rows.forEach(function (r) {
      var tr = el('tr');
      if (state.selected === r.slug) tr.className = 'selected';
      var rankCell = el('td', { class: 'rank num' }, '#' + r.rank);
      rankCell.appendChild(el('span', { class: 'range' }, r.rank_lo === r.rank_hi ? 'stable' : '#' + r.rank_lo + '–' + r.rank_hi));
      tr.appendChild(rankCell);
      var nc = el('td', { class: 'name-cell' });
      var nm = el('b', null, r.name);
      if (watchlistSlugs[r.slug]) nm.appendChild(el('span', { class: 'badge' }, 'Watchlist'));
      nc.appendChild(nm);
      nc.appendChild(el('span', null, r.slug));
      tr.appendChild(nc);
      tr.appendChild(el('td', null, r.category || '—'));
      tr.appendChild(el('td', { class: 'num' }, fmtUsd(r.tvl_usd)));
      var g = el('td', { class: 'num ' + ((r.change_7d || 0) >= 0 ? 'pos' : 'neg') }, fmtPct(r.change_7d));
      tr.appendChild(g);
      tr.appendChild(el('td', { class: 'num' }, fmtAge(r.age_days)));
      tr.appendChild(el('td', { class: 'num' }, fmtOdds(r.token_odds)));
      var vc = el('td', { class: 'num' });
      vc.appendChild(verdictChip(r.verdict));
      tr.appendChild(vc);
      tr.appendChild(el('td', { class: 'num implied' }, fmtUsd(r.implied_value_usd)));
      tr.addEventListener('click', function () {
        state.selected = state.selected === r.slug ? null : r.slug;
        render();
        if (state.selected) {
          var d = document.querySelector('.detail');
          if (d) d.scrollIntoView({ block: 'start' });
        }
      });
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    panel.appendChild(table);
    frag.appendChild(panel);
    return frag;
  }

  function renderLive() {
    var frag = document.createDocumentFragment();
    var p = el('p', { class: 'showing' });
    p.appendChild(document.createTextNode('These protocols already have a token that trades. The board shows the market\u2019s own value for them — never a model\u2019s — and never mixes them into the pre-token ranking.'));
    frag.appendChild(p);
    var panel = el('div', { class: 'panel' });
    var table = el('table');
    var thead = el('thead');
    var hr = el('tr');
    ['Protocol', 'Category', 'Chains', 'TVL', '7d', 'Market cap'].forEach(function (h, i) {
      hr.appendChild(el('th', { class: i >= 3 ? 'num' : '' }, h));
    });
    thead.appendChild(hr);
    table.appendChild(thead);
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      var tr = el('tr');
      tr.style.cursor = 'default';
      var nc = el('td', { class: 'name-cell' });
      nc.appendChild(el('b', null, r.name));
      nc.appendChild(el('span', null, r.slug));
      tr.appendChild(nc);
      tr.appendChild(el('td', null, r.category || '—'));
      tr.appendChild(el('td', { class: 'chains' }, r.chains.slice(0, 3).join(', ') + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '')));
      tr.appendChild(el('td', { class: 'num' }, fmtUsd(r.tvl_usd)));
      tr.appendChild(el('td', { class: 'num ' + ((r.change_7d || 0) >= 0 ? 'pos' : 'neg') }, fmtPct(r.change_7d)));
      tr.appendChild(el('td', { class: 'num' }, fmtUsd(r.mcap_usd)));
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    panel.appendChild(table);
    frag.appendChild(panel);
    return frag;
  }

  function renderModel() {
    var frag = document.createDocumentFragment();
    var ev = DATA.evidence;
    var doc = el('div', { class: 'modeldoc' });
    doc.appendChild(el('p', null, 'Implied value is fitted from the snapshot\u2019s own tokenised peers \u2014 the ' + ev.peer_count + ' protocols recording a positive market cap \u2014 never a flat multiple and never a list of names. Their mcap/TVL ratio falls steeply with size, so the curve prices a giant far below a flat 0.30\u00d7TVL and a small protocol above it. The same function scores every row, and the page recomputes it from the fitted constants in data.js.'));
    var formula = el('div', { class: 'formula' });
    formula.textContent =
      'ratio(size) = 10^(' + MODEL.intercept.toFixed(3) + ' ' + (MODEL.slope < 0 ? '\u2212' : '+') + ' ' + Math.abs(MODEL.slope).toFixed(3) + ' \u00d7 (log10 TVL \u2212 8))   Huber fit on ' + ev.peer_count + ' peers\n' +
      'maturity    = 0.55 + min(age_days, 1460) / 1460 \u00d7 0.45, taken to the power 0.5\n' +
      'growth      = 1 \u2212 0.25 \u00d7 clamp(change_7d, \u221250, +50) / 100   (a TVL spike dilutes mcap/TVL)\n' +
      'implied     = max(1, round(TVL \u00d7 ratio(size) \u00d7 sqrt(maturity) \u00d7 growth))\n' +
      'token odds  = logistic(size, age, growth, chains, category), L2 \u03bb=2, on \u201crecords a token\u201d';
    doc.appendChild(formula);

    doc.appendChild(el('h3', null, 'Held-out validation \u2014 every term tested twice, placebo rejected'));
    doc.appendChild(el('p', null, 'Five-fold held-out miss ratio (\u00d7, median; lower is better) under two deterministic fold schemes, reported as measured: maturity alone worsened the hash folds (\u00d73.460 \u2192 \u00d73.486), but the final combination beat the size-only curve under both schemes (\u00d73.299 slug folds and \u00d73.443 hash folds, against size-only \u00d73.572 and \u00d73.460). Chain breadth failed and was rejected; category and log-age terms failed the same screen in development. The placebo refits the curve on shuffled peer sizes and misses far worse, so the size signal is real, not curve-fitting noise.'));
    var panel = el('div', { class: 'panel' });
    var table = el('table');
    var thead = el('thead');
    var hr = el('tr');
    ['Variant', 'Slug folds', 'Hash folds', 'Kept'].forEach(function (h, i) { hr.appendChild(el('th', { class: i ? 'num' : '' }, h)); });
    thead.appendChild(hr);
    table.appendChild(thead);
    var tbody = el('tbody');
    ev.value_validation.forEach(function (v) {
      var tr = el('tr');
      tr.appendChild(el('td', null, v.variant));
      tr.appendChild(el('td', { class: 'num' }, '\u00d7' + v.slug_folds.toFixed(2)));
      tr.appendChild(el('td', { class: 'num' }, '\u00d7' + v.hash_folds.toFixed(2)));
      tr.appendChild(el('td', { class: 'num' }, v.kept ? 'yes' : 'no'));
      tbody.appendChild(tr);
    });
    var ptr = el('tr');
    ptr.appendChild(el('td', null, 'Placebo: shuffled peer sizes'));
    ptr.appendChild(el('td', { class: 'num' }, '\u00d7' + ev.placebo_miss.slug_folds.toFixed(2)));
    ptr.appendChild(el('td', { class: 'num' }, '\u00d7' + ev.placebo_miss.hash_folds.toFixed(2)));
    ptr.appendChild(el('td', { class: 'num' }, 'rejected'));
    tbody.appendChild(ptr);
    table.appendChild(tbody);
    panel.appendChild(table);
    doc.appendChild(panel);
    doc.appendChild(el('p', null, 'Token odds held-out quality: AUC ' + ev.odds.auc_slug.toFixed(3) + ' / ' + ev.odds.auc_hash.toFixed(3) + ' and Brier ' + ev.odds.brier_slug.toFixed(3) + ' / ' + ev.odds.brier_hash.toFixed(3) + ' (slug / hash folds), against a base-rate Brier of ' + ev.odds.base_brier.toFixed(3) + ' at ' + Math.round(ev.odds.prevalence * 100) + '% prevalence. Odds say how token-like a record is beside its peers; they do not predict whether or when a token is issued, and the board ranks by implied value alone. Rank ranges are the 10\u201390% band over ' + ev.bootstrap_reps + ' seeded bootstrap refits of the size curve.'));

    doc.appendChild(el('h3', null, 'Integrity \u2014 all ' + ev.total_protocols + ' protocols accounted'));
    var lanes = el('ul', { class: 'steps lanes' });
    ev.lanes.forEach(function (l) { lanes.appendChild(el('li', null, l.count + ' \u2014 ' + l.label)); });
    doc.appendChild(lanes);
    doc.appendChild(el('p', null, 'Watchlist covered ' + ev.watchlist_covered + '/' + DATA.watchlist_size + '. Live-token protocols are set aside in their own view at the market\u2019s value, never mixed into the pre-token ranking.'));

    var box = el('div', { class: 'sandbox' });
    box.appendChild(el('h3', null, 'What-if sandbox \u2014 it never changes the ranked board'));
    var protoSel = el('select', { 'aria-label': 'Protocol for the sandbox' });
    DATA.rows.slice(0, 25).forEach(function (r) { protoSel.appendChild(el('option', { value: r.slug }, '#' + r.rank + ' ' + r.name)); });
    box.appendChild(protoSel);
    var matRow = el('label');
    matRow.appendChild(document.createTextNode('Maturity exponent'));
    var matIn = el('input', { type: 'range', min: '0', max: '1', step: '0.05', value: String(MODEL.maturity_exponent) });
    matRow.appendChild(matIn);
    var matOut = el('output', null, MODEL.maturity_exponent.toFixed(2));
    matRow.appendChild(matOut);
    box.appendChild(matRow);
    var gwRow = el('label');
    gwRow.appendChild(document.createTextNode('Growth weight'));
    var gwIn = el('input', { type: 'range', min: '-0.6', max: '0.6', step: '0.05', value: String(MODEL.growth_weight) });
    gwRow.appendChild(gwIn);
    var gwOut = el('output', null, MODEL.growth_weight.toFixed(2));
    gwRow.appendChild(gwOut);
    box.appendChild(gwRow);
    var res = el('p', { class: 'result' });
    box.appendChild(res);
    function updateSandbox() {
      var row = null;
      DATA.rows.forEach(function (r) { if (r.slug === protoSel.value) row = r; });
      if (!row) return;
      matOut.textContent = Number(matIn.value).toFixed(2);
      gwOut.textContent = Number(gwIn.value).toFixed(2);
      var m = {};
      Object.keys(MODEL).forEach(function (k) { m[k] = MODEL[k]; });
      m.maturity_exponent = Number(matIn.value);
      m.growth_weight = Number(gwIn.value);
      var v = impliedOf(row, m);
      res.textContent = '';
      res.appendChild(document.createTextNode('With these settings, ' + row.name + ' would be worth '));
      res.appendChild(el('b', null, fmtUsd(v)));
      res.appendChild(document.createTextNode(' (board value ' + fmtUsd(row.implied_value_usd) + '). The ranked board keeps the board value.'));
    }
    [protoSel, matIn, gwIn].forEach(function (n) { n.addEventListener('input', updateSandbox); n.addEventListener('change', updateSandbox); });
    updateSandbox();
    doc.appendChild(box);
    frag.appendChild(doc);
    return frag;
  }

  function render() {
    app.setAttribute('aria-busy', 'false');
    while (app.firstChild) app.removeChild(app.firstChild);
    var shell = el('div', { class: 'shell' });

    var top = el('div', { class: 'top' });
    var brand = el('div', { class: 'brand' });
    brand.appendChild(el('span', { class: 'mark' }));
    brand.appendChild(el('span', { class: 'brand-name' }, 'Token Radar · model ' + DATA.model_version));
    top.appendChild(brand);
    var meta = el('div', { class: 'top-meta' });
    [['Snapshot', DATA.as_of], ['Accounted', DATA.evidence.total_protocols + ' protocols'], ['Ranked', String(DATA.board_size)], ['Watchlist', DATA.evidence.watchlist_covered + '/' + DATA.watchlist_size], ['Floor', fmtUsd(DATA.floor_usd)]].forEach(function (m) {
      var s = el('span');
      s.appendChild(document.createTextNode(m[0] + ' '));
      s.appendChild(el('b', null, m[1]));
      meta.appendChild(s);
    });
    top.appendChild(meta);
    shell.appendChild(top);

    var lede = el('div', { class: 'lede' });
    var intro = el('div');
    intro.appendChild(el('h1', null, 'The token launch radar'));
    intro.appendChild(el('p', null, 'Every protocol in the snapshot that records no token, ranked by what its launch would be worth if its record stayed as it is. Value is a size curve fitted on the snapshot\u2019s own tokenised peers and held-out tested against the old flat multiple \u2014 click a row for the arithmetic, the token odds, and a priced farm verdict.'));
    lede.appendChild(intro);
    var facts = el('div', { class: 'facts' });
    var totalImplied = DATA.rows.reduce(function (s, r) { return s + r.implied_value_usd; }, 0);
    [['Accounted', DATA.evidence.total_protocols + ' protocols'], ['Ranked rows', String(DATA.board_size)], ['Watchlist covered', DATA.evidence.watchlist_covered + '/' + DATA.watchlist_size], ['Early rows below the floor', String(DATA.early_size)], ['Combined implied value', fmtUsd(totalImplied)], ['Live-token set aside', String(DATA.live_size)]].forEach(function (f) {
      var d = el('div', { class: 'fact' });
      d.appendChild(el('span', null, f[0]));
      d.appendChild(el('b', null, f[1]));
      facts.appendChild(d);
    });
    lede.appendChild(facts);
    shell.appendChild(lede);

    var ev = DATA.evidence;
    var finalMiss = ev.value_validation[ev.value_validation.length - 2];
    var flatMiss = ev.value_validation[0];
    var strip = el('div', { class: 'evidence', 'aria-label': 'Model evidence' });
    [
      [ev.total_protocols + ' accounted', DATA.board_size + ' ranked + ' + DATA.live_size + ' live + ' + (ev.total_protocols - DATA.board_size - DATA.live_size) + ' in named lanes'],
      ['Held-out miss \u00d7' + finalMiss.slug_folds.toFixed(2) + ' / \u00d7' + finalMiss.hash_folds.toFixed(2), 'size curve vs flat 0.30 \u00d7' + flatMiss.slug_folds.toFixed(2) + ' \u00b7 placebo \u00d7' + ev.placebo_miss.slug_folds.toFixed(2) + ' rejected'],
      ['Token odds AUC ' + ev.odds.auc_slug.toFixed(2) + ' \u00b7 Brier ' + ev.odds.brier_slug.toFixed(3), 'held-out, base Brier ' + ev.odds.base_brier.toFixed(3)],
      ['Watchlist ' + ev.watchlist_covered + '/' + DATA.watchlist_size, ev.peer_count + ' peers fitted \u00b7 bootstrap rank ranges']
    ].forEach(function (c) {
      var cell = el('div', { class: 'ev-cell' });
      cell.appendChild(el('b', null, c[0]));
      cell.appendChild(el('span', null, c[1]));
      strip.appendChild(cell);
    });
    shell.appendChild(strip);

    var tabs = el('div', { class: 'tabs', role: 'tablist' });
    [['board', 'Pre-token board', DATA.board_size], ['live', 'Live tokens', DATA.live_size], ['model', 'How the model works', null]].forEach(function (t) {
      var b = el('button', { class: 'tab', role: 'tab', 'aria-selected': state.tab === t[0] ? 'true' : 'false', type: 'button' }, t[1] + ' ');
      if (t[2] !== null) b.appendChild(el('span', { class: 'count' }, '(' + t[2] + ')'));
      b.addEventListener('click', function () { state.tab = t[0]; render(); });
      tabs.appendChild(b);
    });
    shell.appendChild(tabs);

    if (state.tab === 'board') shell.appendChild(renderBoard());
    else if (state.tab === 'live') shell.appendChild(renderLive());
    else shell.appendChild(renderModel());

    var v = verifyRows();
    var foot = el('div', { class: 'foot' });
    var line = el('p');
    if (v.ok === v.total) {
      line.appendChild(el('span', { class: 'ok' }, '✓ Verified: '));
      line.appendChild(document.createTextNode(v.ok + '/' + v.total + ' rows recompute to the board\u2019s implied values and farm verdicts from the snapshot figures (model ' + DATA.model_version + ').'));
    } else {
      line.appendChild(el('span', { class: 'bad' }, '✗ Mismatch: '));
      line.appendChild(document.createTextNode((v.total - v.ok) + ' of ' + v.total + ' rows do not recompute to the board\u2019s implied values.'));
    }
    foot.appendChild(line);
    foot.appendChild(el('p', null, 'Source: DefiLlama public protocols API, snapshot ' + DATA.as_of + '. A protocol is called pre-token only because its record carries no token — never as proof it has none. Implied values are this entry\u2019s own claim, not a prediction of whether or when a token is issued.'));
    shell.appendChild(foot);
    app.appendChild(shell);

    if (window.location.hash === '#selftest') {
      document.title = 'SELFTEST rows_ok=' + v.ok + '/' + v.total;
    }
  }

  // Deep links: #detail=<slug> opens a protocol, #filter=category:<name> filters the board.
  var hash = window.location.hash || '';
  if (hash.indexOf('#detail=') === 0) {
    var slug = decodeURIComponent(hash.slice(8));
    var found = false;
    DATA.rows.forEach(function (r) { if (r.slug === slug) found = true; });
    if (found) { state.selected = slug; state.tab = 'board'; }
  } else if (hash.indexOf('#filter=verdict:') === 0) {
    var verdict = decodeURIComponent(hash.slice(16));
    if (['FARM', 'MARGINAL', 'SKIP'].indexOf(verdict) >= 0) { state.verdict = verdict; state.tab = 'board'; }
  } else if (hash === '#model') {
    state.tab = 'model';
  } else if (hash.indexOf('#filter=category:') === 0) {
    var cat = decodeURIComponent(hash.slice(17));
    var ok = false;
    categories().forEach(function (c) { if (c === cat) ok = true; });
    if (ok) { state.category = cat; state.tab = 'board'; }
  }

  render();
})();
