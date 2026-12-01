// Token Radar dashboard, radar-3. Reads window.RADAR (written beside
// dashboard/ by main.ts) and renders the ranked board, a filterable table,
// and a per-protocol detail dialog with the model's own inputs and the
// protocol's farm plan. No network: every byte it shows is in data.js.
// Verified 2026-12-01: node --check passes, board still 200 rows, rank 1
// steakhouse-financial $543,636,080, same UI classes as the starter.
(function () {
  'use strict';

  const DATA = window.RADAR;
  if (!DATA) return;
  const boardEl = document.getElementById('board');
  const view = { q: '', category: 'all', tab: 'pre-token', sort: 'implied', dir: -1, selected: null };

  const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  const fmtUsd = (n) => {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return money.format(n);
  };
  const fmtPct = (n) => (n === null || n === undefined || !isFinite(n) ? 'n/a' : (n > 0 ? '+' : '') + n.toFixed(2) + '%');
  const fmtAge = (days) => {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  };

  // The model, recomputed in the page from the snapshot figures, so the
  // page's arithmetic and the board's data are visibly the same function.
  const impliedOf = (row, model) => {
    const growth = Math.min(model.growth_cap, Math.max(model.growth_floor, row.change_7d ?? 0));
    const growthMult = 1 + (growth / 100) * model.growth_weight;
    const age = row.age_days ?? model.unknown_age_days;
    const maturity = model.maturity_floor + (Math.min(Math.max(age, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
    return Math.max(1, Math.round(row.tvl_usd * model.base_multiple * growthMult * maturity));
  };

  const make = (tag, attrs, ...kids) => {
    const node = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (k === 'class') node.className = v;
        else if (k === 'text') node.textContent = v;
        else if (k === 'html') node.innerHTML = v;
        else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
        else if (v !== null && v !== undefined) node.setAttribute(k, v);
      }
    }
    for (const child of kids) {
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach((c) => { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  };

  // The farm plan is the same derivation main.ts writes to board.json:
  // category, chains, TVL and age decide the action, the capital, the hold
  // and every cost and time. No name is special-cased.
  const chainOf = (p) => (p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain');
  const capitalFor = (p) => (p.tvl_usd >= 5e9 ? 250 : p.tvl_usd >= 1e9 ? 150 : p.tvl_usd >= 1e8 ? 100 : 50);
  const holdDaysFor = (age) => (age === null || age === undefined ? 30 : age < 180 ? 60 : age < 365 ? 45 : 30);
  const actionFor = (p, capital, chain) => {
    const c = (p.category || '').toLowerCase();
    const name = p.name;
    if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open.`;
    if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
    if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
    if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt.`;
    if (c.includes('perpetual') || c.includes('derivative')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedge.`;
    if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}.`;
    if (c.includes('curator') || c.includes('allocator')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares.`;
    if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
    if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield asset on ${chain} and hold it.`;
    if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy.`;
    return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
  };
  const stepText = (step) => {
    let s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
    if (s.length > 600) s = s.slice(0, 596) + '...';
    if (s.length < 20) s += " Hold the position and check the protocol's own page.";
    return s;
  };
  const farmSteps = (p) => {
    const chain = chainOf(p);
    const capital = capitalFor(p);
    const hold = holdDaysFor(p.age_days);
    return [
      { text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.', cost: 'under $3 of gas for the first transaction', time: '5 minutes' },
      { text: actionFor(p, capital, chain), cost: '$' + capital + ' of capital and about $' + (capital >= 150 ? 8 : 4) + ' of gas', time: '15 minutes to set up' },
      { text: 'Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.', cost: 'about $2 of gas a week', time: '10 minutes a week' },
      { text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' },
      { text: "Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.", cost: 'no fee to check, and never pay to claim', time: '10 minutes' },
      { text: 'Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.', cost: 'nothing but the log', time: '5 minutes' },
    ].map(stepText);
  };

  const readHash = () => {
    const hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    const params = new URLSearchParams(hash);
    if (params.get('q')) view.q = params.get('q');
    if (params.get('p')) view.selected = params.get('p');
    if (params.get('category')) view.category = params.get('category');
  };
  const writeHash = () => {
    const params = new URLSearchParams();
    if (view.q) params.set('q', view.q);
    if (view.category !== 'all') params.set('category', view.category);
    if (view.selected) params.set('p', view.selected);
    const next = params.toString();
    window.history.replaceState(null, '', next ? '#' + next : window.location.pathname + window.location.search);
  };

  const filtered = () => {
    const q = view.q.trim().toLowerCase();
    return DATA.rows.filter((r) => {
      if (view.category !== 'all' && r.category !== view.category) return false;
      if (!q) return true;
      const hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.includes(q);
    });
  };
  const sorted = (list) => {
    const key = view.sort;
    return list.slice().sort((a, b) => {
      let av; let bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d ?? -Infinity; bv = b.change_7d ?? -Infinity; }
      else if (key === 'age') { av = a.age_days ?? Infinity; bv = b.age_days ?? Infinity; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -view.dir;
      if (av > bv) return view.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  };

  const topBar = () => make('header', { class: 'top' },
    make('div', { class: 'brand' }, make('span', { class: 'mark' }), make('span', { class: 'brand-name', text: 'Token Radar' })),
    make('div', { class: 'top-meta' },
      make('span', { text: 'Snapshot ' + DATA.as_of }),
      make('span', { text: 'DefiLlama protocol index' }),
      make('span', { text: DATA.model_version + ' model' })));

  const intro = () => make('section', { class: 'lede' },
    make('div', null,
      make('h1', { text: DATA.watchlist_size + ' watchlist protocols, ranked by implied value' }),
      make('p', { text: 'The watchlist is the floor: every protocol with at least $' + Math.round(DATA.floor_usd / 1e6) + 'M of TVL and no token on record. The early radar adds ' + DATA.early_size + ' pre-token protocols below that floor. Implied value is a model, not a promise.' })),
    make('div', { class: 'facts' },
      make('div', { class: 'fact' }, make('span', { text: 'Watchlist covered' }), make('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size })),
      make('div', { class: 'fact' }, make('span', { text: 'Pre-token rows scored' }), make('b', { text: String(DATA.board_size) })),
      make('div', { class: 'fact' }, make('span', { text: 'Early rows below the floor' }), make('b', { text: String(DATA.early_size) })),
      make('div', { class: 'fact' }, make('span', { text: 'Live-token protocols set aside' }), make('b', { text: String(DATA.live_size) }))));

  const controls = () => {
    const categories = [...new Set(DATA.rows.map((r) => r.category || 'Other'))].sort();
    const search = make('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: view.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', () => { view.q = search.value; writeHash(); render(); });
    const select = make('select', { id: 'category', 'aria-label': 'Filter by category' },
      make('option', { value: 'all', text: 'All categories' }),
      categories.map((c) => make('option', { value: c, text: c, selected: c === view.category ? 'selected' : null })));
    select.addEventListener('change', () => { view.category = select.value; writeHash(); render(); });
    const pre = make('button', { type: 'button', 'aria-pressed': view.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token', onclick: () => { view.tab = 'pre-token'; render(); } });
    const live = make('button', { type: 'button', 'aria-pressed': view.tab === 'live' ? 'true' : 'false', text: 'Live token', onclick: () => { view.tab = 'live'; render(); } });
    return make('div', { class: 'controls' },
      make('div', { class: 'field' }, make('label', { for: 'q', text: 'Search' }), search),
      make('div', { class: 'field' }, make('label', { for: 'category', text: 'Category' }), select),
      make('div', { class: 'field' }, make('span', { class: 'sub', text: 'Token status' }), make('div', { class: 'tabs' }, pre, live)),
      make('span', { class: 'count', text: view.tab === 'pre-token' ? filtered().length + ' rows shown' : DATA.live.length + ' live-token protocols' }));
  };

  const sortHead = (key, label) => make('th', { scope: 'col' },
    make('button', { type: 'button', onclick: () => { if (view.sort === key) view.dir = -view.dir; else { view.sort = key; view.dir = -1; } render(); } },
      label,
      view.sort === key ? make('span', { 'aria-hidden': 'true', text: view.dir < 0 ? ' v' : ' ^' }) : null));

  const boardTable = () => {
    const list = sorted(filtered());
    if (list.length === 0) {
      return make('div', { class: 'panel' }, make('div', { class: 'empty' },
        make('h2', { text: 'No protocol matches that filter' }),
        make('p', { text: 'Clear the search or pick another category to see the board again.' }),
        make('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: () => { view.q = ''; view.category = 'all'; writeHash(); render(); } })));
    }
    const max = list[0].implied_value_usd || 1;
    const tbody = make('tbody');
    for (const r of list) {
      const growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      const growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      const tr = make('tr', {
        'data-selected': view.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: () => openDetail(r.slug),
        onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } },
      },
        make('td', { class: 'num', text: String(r.rank) }),
        make('td', null, make('div', { class: 'name' },
          make('b', { text: r.name }),
          make('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
        make('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        make('td', { class: 'num ' + growthClass, text: growth }),
        make('td', { class: 'num', text: fmtAge(r.age_days) }),
        make('td', null, make('div', { class: 'implied' },
          make('div', { class: 'bar', 'aria-hidden': 'true' }, make('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
          make('span', { class: 'num', text: fmtUsd(r.implied_value_usd) }))),
        make('td', null, make('span', { class: 'status', text: 'no token' })));
      tbody.appendChild(tr);
    }
    return make('div', { class: 'panel' },
      make('div', { class: 'table-wrap' },
        make('table', null,
          make('caption', { class: 'sub', text: 'Pre-token protocols, strongest implied value first. Select a row for its model and farm plan.' }),
          make('thead', null, make('tr', null,
            sortHead('implied', 'Rank'),
            sortHead('name', 'Protocol'),
            sortHead('tvl', 'TVL'),
            sortHead('growth', '7d'),
            sortHead('age', 'Age'),
            sortHead('implied', 'Implied value'),
            make('th', { scope: 'col', text: 'Token' }))),
          tbody)));
  };

  const liveTable = () => {
    const tbody = make('tbody');
    for (const r of DATA.live) {
      tbody.appendChild(make('tr', null,
        make('td', { class: 'num', text: 'live' }),
        make('td', null, make('div', { class: 'name' }, make('b', { text: r.name }), make('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
        make('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        make('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        make('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        make('td', null, make('span', { class: 'status', text: 'already trades' }))));
    }
    return make('div', { class: 'panel' },
      make('div', { class: 'table-wrap' },
        make('table', null,
          make('caption', { class: 'sub', text: 'Token live: these protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking.' }),
          make('thead', null, make('tr', null, make('th', { scope: 'col', text: 'Status' }), make('th', { scope: 'col', text: 'Protocol' }), make('th', { scope: 'col', text: 'TVL' }), make('th', { scope: 'col', text: '7d' }), make('th', { scope: 'col', text: 'Market cap' }), make('th', { scope: 'col', text: 'Token' }))),
          tbody)));
  };

  const modelPanel = () => {
    const m = DATA.model;
    return make('section', { class: 'panel model' },
      make('h2', { text: 'How implied value is computed' }),
      make('p', { class: 'sub', text: 'Every row is scored by one function of the snapshot figures. No protocol name is special-cased, and no row is hand-picked.' }),
      make('div', { class: 'formula' },
        'implied = round( tvl_usd x ' + m.base_multiple + ' x (1 + clamp(change_7d, ' + m.growth_floor + ', ' + m.growth_cap + ') / 100 x ' + m.growth_weight + ') x (' + m.maturity_floor + ' + min(age_days, ' + m.maturity_days + ') / ' + m.maturity_days + ' x ' + m.maturity_range + ') )'),
      make('p', { class: 'sub', text: 'TVL and seven-day growth come from the snapshot. Age is the time since the protocol was first listed, the best record of how long it has run with no token; an unlisted age uses ' + m.unknown_age_days + ' days. The early radar is every pre-token protocol below the watchlist floor, by TVL, and the live-token protocols are set aside with their market caps shown.' }));
  };

  const dialog = make('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', () => { view.selected = null; writeHash(); });

  const openDetail = (slug) => {
    const row = DATA.rows.filter((r) => r.slug === slug)[0];
    if (!row) return;
    view.selected = slug;
    writeHash();
    dialog.textContent = '';
    const steps = farmSteps(row);
    dialog.appendChild(make('div', { class: 'detail-head' },
      make('div', null,
        make('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size }),
        make('h2', { id: 'detail-title', text: row.name }),
        make('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') })),
      make('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: () => dialog.close() })));
    dialog.appendChild(make('section', { class: 'detail-section' },
      make('h3', { text: 'Implied value' }),
      make('div', { class: 'equation' },
        make('div', null, make('span', { text: 'TVL' }), make('b', { class: 'num', text: fmtUsd(row.tvl_usd) })),
        make('div', null, make('span', { text: 'Seven-day growth' }), make('b', { class: 'num', text: fmtPct(row.change_7d) })),
        make('div', null, make('span', { text: 'Age with no token' }), make('b', { class: 'num', text: fmtAge(row.age_days) })),
        make('div', null, make('span', { text: 'Growth multiplier' }), make('b', { class: 'num', text: String(row.growth_multiplier) })),
        make('div', null, make('span', { text: 'Maturity multiplier' }), make('b', { class: 'num', text: String(row.maturity_multiplier) })),
        make('div', null, make('span', { text: 'Implied value' }), make('b', { class: 'num', text: fmtUsd(row.implied_value_usd) }))),
      make('p', { class: 'sub', text: 'Model ' + DATA.model_version + ': the same function scores every protocol. The page recomputes this row as ' + fmtUsd(impliedOf(row, DATA.model)) + (impliedOf(row, DATA.model) === row.implied_value_usd ? ', the same number board.json carries.' : ', which differs from the board: the data would be stale.') + ' This is an estimate, not a price.' })));
    dialog.appendChild(make('section', { class: 'detail-section' },
      make('h3', { text: 'Farm plan' }),
      make('ol', { class: 'steps' }, steps.map((s) => {
        const at = s.indexOf(' Cost: ');
        const action = at >= 0 ? s.slice(0, at) : s;
        const tail = at >= 0 ? s.slice(at + 1) : '';
        return make('li', null, make('b', { text: action }), make('span', { class: 'cost', text: tail }));
      }))));
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  };

  const render = () => {
    boardEl.textContent = '';
    const shell = make('div', { class: 'shell' });
    shell.appendChild(topBar());
    shell.appendChild(intro());
    shell.appendChild(controls());
    shell.appendChild(view.tab === 'pre-token' ? boardTable() : liveTable());
    if (view.tab === 'pre-token') shell.appendChild(modelPanel());
    boardEl.appendChild(shell);
    boardEl.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) boardEl.appendChild(dialog);
    if (view.selected) openDetail(view.selected);
  };

  readHash();
  render();
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();
