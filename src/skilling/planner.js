import sheets from './sheets.json';
import market from './market.js';
import { isAlternativeIncome, readAmount } from './amounts.js';
import { catalog, evaluateMethod, levelFromXp, maxXp, methodAccess } from './training.js';
import { alternativeIncome, loadPreferences, savePreferences, skillPreferences } from './preferences.js';
import { attachMethodEditor, editorMarkup } from './method-editor.js';
import { attachFossils, fossilMarkup } from './fossils.js';
import { attachPraygility, praygilityMarkup } from './praygility-controls.js';
import { defaultTrade } from './trade.js';
import { protectionModes, treeGroups } from './trees.js';
import { parseSnapshot } from './quote-snapshot.js';
import itemNames from './market-item-names.json';

export function mountSkilling(root, api, pricesUrl) {
  const events = new AbortController();
  const { signal } = events;
  const on = (element, event, handler) => element.addEventListener(event, handler, { signal });
  const preferences = loadPreferences();
  const trade = preferences.trade = {
    buy: preferences.trade?.buy === 'slow' ? 'slow' : defaultTrade.buy,
    sell: preferences.trade?.sell === 'slow' ? 'slow' : defaultTrade.sell,
  };

  let marketQuotes = null;
  let quoteTime = null;
  let priceStatus = 'idle';
  let nextPriceCheck = 0;
  let renderMarketView = () => {};
  let disconnectTableScroll = () => {};
  let playerName = '';
  let playerProfile = null;
  let playerStatus = 'idle';
  const languageKey = 'skilling-methods-language';
  let language = 'en';
  try {
    if (localStorage.getItem(languageKey) === 'pt-BR') language = 'pt-BR';
  } catch {
    // The file preview can deny access to browser storage.
  }
  const t = (en, pt) => language === 'pt-BR' ? pt : en;
  const sections = {
    cons: { name: ['Construction', 'Construction'], icon: '⚒', color: '#e8b882', description: ['Compare furniture, Mahogany Homes, repair kits, and hull parts.', 'Compare móveis, Mahogany Homes, kits de reparo e peças de casco.'] },
    craft: { name: ['Crafting', 'Crafting'], icon: '◇', color: '#efbf9b', description: ['Compare dragonhide bodies, battlestaves, and gem cutting.', 'Compare armaduras de couro de dragão, cajados de batalha e corte de gemas.'] },
    farming: { name: ['Trees', 'Árvores'], icon: '♣', color: '#abd586', description: ['Compare regular, fruit, hardwood, and special trees with your choice of protection.', 'Compare árvores comuns, frutíferas, de madeira dura e especiais com a proteção que escolher.'] },
    herblore: { name: ['Herblore', 'Herblore'], icon: '⚗', color: '#9dd4b5', description: ['Compare potion costs, returns, and XP rates.', 'Compare o custo, o retorno e o XP das poções da planilha.'] },
    prayer: { name: ['Prayer', 'Prayer'], icon: '✦', color: '#f0d793', description: ['Compare regular Prayer training and assess the fossils you own.', 'Compare o treino de Oração e avalie os fósseis que você tem.'] },
    rc: { name: ['Runecraft', 'Runecraft'], icon: '◈', color: '#d0b6ed', description: ['Compare solo routes, runners, and Guardians of the Rift.', 'Compare runs solo, runners e Guardians of the Rift.'] },
    flipping: { name: ['Flipping', 'Flipping'], icon: '◉', color: '#e7bf77', description: ['Check prices and margins for 3-dose and 4-dose potions.', 'Consulte preços e margens de poções de 3 e 4 doses.'] },
    xp: { name: ['XP Table', 'Tabela de XP'], icon: '▤', color: '#a6c9e9', description: ['Look up total XP and calculate the XP between two levels.', 'Consulte o XP acumulado e calcule o XP entre dois níveis.'] },
  };
  const training = ['cons', 'craft', 'farming', 'herblore', 'prayer', 'rc'];
  const reference = ['flipping', 'xp'];
  const prefsFor = Object.fromEntries([...training, ...reference].map((id) => [id, skillPreferences(preferences, id)]));
  const constructionGroups = {
    sheet: ['Spreadsheet methods', 'Métodos da planilha'],
    kits: ['Repair kits', 'Kits de reparo'],
    hull: ['Hull parts', 'Peças de casco'],
  };

  // Level, batch size, XP per action, and XP per hour.
  const constructionInputs = {
    kits: [
      ['Repair kit', 1, 2, 43.5, 52200],
      ['Oak repair kit', 19, 2, 90, 108000],
      ['Teak repair kit', 30, 2, 135, 162000],
      ['Mahogany repair kit', 47, 2, 210, 252000],
      ['Camphor repair kit', 66, 2, 255, 306000],
      ['Ironwood repair kit', 80, 3, 300, 360000],
      ['Rosewood repair kit', 92, 3, 330, 396000],
    ],
    hull: [
      ['Wooden hull parts', 1, null, 72.5, 72500],
      ['Oak hull parts', 8, null, 150, 150000],
      ['Teak hull parts', 23, null, 225, 225000],
      ['Mahogany hull parts', 41, null, 350, 350000],
      ['Camphor hull parts', 53, null, 400, 400000],
      ['Ironwood hull parts', 75, null, 437.5, 437500],
      ['Rosewood hull parts', 84, null, 475, 475000],
    ],
  };
  const constructionMethods = Object.entries(constructionInputs).flatMap(([group, rows]) =>
    rows.map(([name, level, quantity, xp, rate], tier) => ({ group, tier, name, level, quantity, xp, rate })));
  const main = root.querySelector('#skilling-content');
  const searchDialog = root.querySelector('#search-dialog');
  const searchInput = root.querySelector('#site-search');
  const searchResults = root.querySelector('#search-results');
  let integer;
  let decimal;
  let oneDecimal;
  let precise;
  let editableNumber;

  const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
  const normalize = (value) => String(value).normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
  const valueText = (value, format, unit = '') => value === null ? '—' : `${format.format(value || 0)}${unit}`;
  const money = (amount) => amount === null ? '—' : `${amount > 0 ? '+' : ''}${decimal.format(amount || 0)} M`;
  const xpRate = (rate) => rate === null ? '—' : Number.isFinite(rate) ? `${oneDecimal.format(rate / 1000)}k` : integer.format(rate);

  const plannerAmount = (value, index) => readAmount(value, language, index === 2 ? 'income' : 'xp');

  function renderPrices() {
    const button = root.querySelector('#refresh-prices');
    const status = root.querySelector('#market-status');
    button.disabled = priceStatus === 'loading';
    button.textContent = button.disabled ? t('Checking prices…', 'Consultando preços…') : t('Update Wiki prices', 'Atualizar preços da Wiki');
    button.title = t('Loads the shared snapshot, published about every 30 minutes.', 'Carrega os preços compartilhados, publicados a cada 30 minutos aproximadamente.');
    const time = quoteTime ? new Intl.DateTimeFormat(language, { dateStyle: 'short', timeStyle: 'short' }).format(new Date(quoteTime)) : '';
    const snapshot = Date.now() - Date.parse(quoteTime) > 60 * 60 * 1000
      ? t(`Using older Wiki prices from ${time}`, `Usando preços antigos da Wiki de ${time}`)
      : t(`Wiki price snapshot from ${time}`, `Preços da Wiki de ${time}`);
    status.textContent = priceStatus === 'loading' ? t('Checking the shared price snapshot', 'Consultando os preços compartilhados')
      : priceStatus === 'error' ? time ? snapshot : t('Prices unavailable. Using source estimates.', 'Preços indisponíveis. Usando estimativas originais.')
        : time ? snapshot : t('Using source prices', 'Usando preços das fontes originais');
    for (const group of root.querySelectorAll('[data-trade-group]')) {
      const buy = group.dataset.tradeGroup === 'buy';
      group.setAttribute('aria-label', buy ? t('Buy speed', 'Velocidade de compra') : t('Sell speed', 'Velocidade de venda'));
      group.querySelector('span').textContent = buy ? t('Buy', 'Comprar') : t('Sell', 'Vender');
    }
    for (const option of root.querySelectorAll('[data-trade]')) {
      const { trade: side, speed } = option.dataset;
      option.setAttribute('aria-pressed', String(trade[side] === speed));
      option.textContent = speed === 'instant' ? t('Instant', 'Imediata') : t('Slow', 'Lenta');
    }
    root.querySelector('#trade-tax').textContent = t('2% GE seller tax where applicable', 'Imposto de venda de 2% no Mercado Geral quando aplicável');
  }
  const routeFor = (id, query = '') => `#${id}${query ? `?${new URLSearchParams({ busca: query })}` : ''}`;

  function currentRoute() {
    const [id, parameters] = location.hash.slice(1).split('?');
    return [Object.hasOwn(sections, id) ? id : 'inicio', new URLSearchParams(parameters).get('busca') ?? ''];
  }

  function icon(section) {
    return `<span class="card-icon" aria-hidden="true" style="--accent:${section.color}">${section.icon}</span>`;
  }

  function methodCount(id) {
    const prefs = prefsFor[id];
    return [...catalog(id, constructionMethods), ...prefs.custom].filter((method) => !prefs.overrides[method.id]?.hidden).length;
  }

  function renderNavigation(active) {
    const link = (id, section) => `<a class="nav-link" href="${routeFor(id)}" ${active === id ? 'aria-current="page"' : ''}>
      <span class="nav-icon" style="--accent:${section.color}" aria-hidden="true">${section.icon}</span>${t(...section.name)}</a>`;
    const group = (label, ids) => `<div class="nav-group"><p class="nav-label">${label}</p>${ids.map((id) => link(id, sections[id])).join('')}</div>`;
    const overview = ['Overview', 'Visão geral'];
    root.querySelector('#navigation').innerHTML = link('inicio', { name: overview, icon: '▦', color: '#edbe70' })
      + group(t('Training', 'Treino'), training) + group(t('References', 'Referências'), reference);
    root.querySelector('#breadcrumb').textContent = t(...(sections[active]?.name ?? overview));
  }

  function overview() {
    const card = (id) => {
      const section = sections[id];
      const count = training.includes(id) ? methodCount(id) : sheets[id].rows.filter(([key]) => !prefsFor[id].overrides[key]?.hidden).length;
      const label = { xp: t('levels', 'níveis'), flipping: t('potions', 'poções') }[id] ?? t('methods', 'métodos');
      return `<a class="skill-card" style="--accent:${section.color}" href="${routeFor(id)}">
        <div class="card-top">${icon(section)}<h3>${t(...section.name)}</h3></div>
        <p>${t(...section.description)}</p><span class="card-meta">${count} ${label}</span></a>`;
    };
    const total = training.reduce((count, id) => count + methodCount(id), 0);
    main.innerHTML = `<section class="hero">
      <div class="hero-copy"><h1>Skilling Methods</h1><p>${t('Compare Old School RuneScape training methods and estimate the time and GP needed for your goal.', 'Compare métodos de treino de Old School RuneScape e veja quanto tempo e GP faltam para sua meta.')}</p></div>
      <div class="hero-art" aria-hidden="true"><span>✷</span></div>
    </section>
    <section class="overview-section" aria-labelledby="training-title">
      <div class="section-head"><h2 id="training-title">${t('Training methods', 'Métodos de treino')}</h2><span>${total} ${t('options', 'opções')}</span></div>
      <div class="card-grid">${training.map(card).join('')}</div>
    </section>
    <section class="overview-section" aria-labelledby="reference-title">
      <div class="section-head"><h2 id="reference-title">${t('References', 'Referências')}</h2></div>
      <div class="card-grid reference-grid">${reference.map(card).join('')}</div>
    </section>`;
  }

  function heading(id) {
    const section = sections[id];
    return `<header class="page-heading">${icon(section)}<div><h1>${t(...section.name)}</h1><p>${t(...section.description)}</p></div></header>`;
  }

  function tradeCells(method, skill) {
    const prices = method.prices;
    if (!prices) {
      if (skill !== 'rc' || method.custom) return ['—', '—'];
      const hourly = decimal.format(Math.abs(method.netPerXp * method.rate));
      if (method.recipeName === '4 runners') return [t('4 runners at 7 million GP/h each', '4 corredores a 7 milhões de GP/h cada'), '—'];
      const estimate = t(`${hourly} GP/h net estimate`, `Estimativa líquida de ${hourly} GP/h`);
      return method.netPerXp < 0 ? [estimate, '—'] : ['—', estimate];
    }
    const priceLine = ({ id, quantity, unitGp }) => `<div class="price-line"><span>${quantity !== 1 ? `${precise.format(quantity)} × ` : ''}${escapeHtml(itemNames[id] ?? `Item ${id}`)}</span>
      <span>${valueText(unitGp, decimal, ' GP')}</span></div>`;
    const fee = (label, gp) => `<div class="price-line price-fee"><span>${label}</span><span>${decimal.format(gp)} GP</span></div>`;
    const feeLabel = skill === 'rc' ? t('Other costs/h', 'Outros custos/h')
      : skill === 'farming' ? t('Tree removal', 'Remoção da árvore') : t('Servant fee', 'Taxa do servo');
    const showBuyTotal = prices.materials !== null && (prices.buy.length > 1 || prices.buy.some(({ quantity }) => quantity !== 1)
      || (prices.buy.length && prices.fee > 0));
    const buy = prices.buy.map(priceLine).join('') + (prices.fee > 0 ? fee(feeLabel, prices.fee) : '')
      + (showBuyTotal ? fee(t('Total cost', 'Custo total'), prices.materials) : '');
    const sell = prices.sell.map(priceLine).join('') + (prices.fee < 0 ? fee(t('Other net revenue/h', 'Outra receita líquida/h'), -prices.fee) : '');
    return [buy || '—', sell || '—'];
  }

  function tableFrame(title, placeholder, extra = '') {
    return `<section class="box" aria-label="${title}">
      <div class="table-head"><h2>${title}</h2><div class="table-tools">
        ${extra}<input id="filter" type="search" placeholder="${placeholder}" aria-label="${placeholder}" autocomplete="off">
      </div></div>
      <details class="table-hidden-rows" id="hidden-rows" hidden><summary></summary><ul></ul></details>
      <label class="table-pan" hidden>${t('Scroll table sideways', 'Rolar tabela para os lados')}
        <input type="range" min="0" value="0" aria-controls="comparison-scroll">
      </label>
      <div class="table-scroll" id="comparison-scroll" role="region" tabindex="0" aria-label="${title}"><table><thead id="columns"></thead><tbody id="rows"></tbody></table></div>
      <p class="table-note" id="table-note" aria-live="polite"></p>
    </section>`;
  }

  function connectTableScroll(offset) {
    const scroll = root.querySelector('#comparison-scroll');
    const control = root.querySelector('.table-pan');
    const slider = control.querySelector('input');
    const syncPosition = () => { slider.value = Math.round(scroll.scrollLeft); };
    function syncWidth() {
      const overflow = scroll.scrollWidth - scroll.clientWidth;
      control.hidden = overflow <= 1;
      slider.max = Math.max(0, overflow);
      syncPosition();
    }
    slider.addEventListener('input', () => { scroll.scrollLeft = slider.valueAsNumber; });
    scroll.addEventListener('scroll', syncPosition, { passive: true });
    const observer = new ResizeObserver(syncWidth);
    observer.observe(scroll);
    observer.observe(scroll.querySelector('table'));
    disconnectTableScroll = () => observer.disconnect();
    scroll.scrollLeft = offset ?? 0;
    syncWidth();
  }

  function rowVisibility(prefs, rows, onChange) {
    const details = root.querySelector('#hidden-rows');
    const summary = details.querySelector('summary');
    const list = details.querySelector('ul');
    const body = root.querySelector('#rows');
    const filter = root.querySelector('#filter');
    const isHidden = (id) => prefs.overrides[id]?.hidden === true;

    function refresh() {
      const hidden = rows().filter(({ id }) => isHidden(id));
      details.hidden = !hidden.length;
      summary.textContent = t(`Hidden rows (${hidden.length})`, `Linhas ocultas (${hidden.length})`);
      list.innerHTML = hidden.map(({ id, name }) => `<li><span>${escapeHtml(name)}</span><button type="button" class="ghost row-visibility"
        data-restore-row="${escapeHtml(id)}" aria-label="${escapeHtml(t(`Restore ${name}`, `Restaurar ${name}`))}">${t('Restore', 'Restaurar')}</button></li>`).join('');
    }

    function setHidden(id, hidden) {
      prefs.overrides[id] = { ...prefs.overrides[id], hidden };
      savePreferences(preferences);
      refresh();
      onChange(id);
    }

    body.addEventListener('click', (event) => {
      const button = event.target.closest('[data-hide-row]');
      if (!button) return;
      const index = Array.from(body.querySelectorAll('[data-hide-row]')).indexOf(button);
      setHidden(button.dataset.hideRow, true);
      const next = body.querySelectorAll('[data-hide-row]');
      (next[index] ?? next[index - 1] ?? summary).focus();
    });
    list.addEventListener('click', (event) => {
      const button = event.target.closest('[data-restore-row]');
      if (!button) return;
      const id = button.dataset.restoreRow;
      setHidden(id, false);
      const restored = Array.from(body.querySelectorAll('[data-hide-row]')).find((control) => control.dataset.hideRow === id);
      (restored ?? list.querySelector('button') ?? filter).focus();
    });

    refresh();
    return { refresh, isHidden };
  }

  function makeTable(labels, filter, initialSort, defaultDirection, savedSort) {
    const head = root.querySelector('#columns');
    const body = root.querySelector('#rows');
    const note = root.querySelector('#table-note');
    let column = savedSort?.column ?? initialSort;
    let direction = savedSort?.direction ?? defaultDirection[column] ?? 1;
    let rows = [];
    let message = '';

    function renderRows() {
      const visible = rows.filter(filter);
      if (column !== null) visible.sort((a, b) => {
        const x = a.values[column];
        const y = b.values[column];
        if (x === null || y === null) return Number(x === null) - Number(y === null);
        return direction * (typeof x === 'number' ? x - y : x.localeCompare(y, language));
      });
      body.innerHTML = visible.length
        ? visible.map(({ id, name, values, cells, access }) => {
          const label = name ?? values[0];
          return `<tr${access && access !== 'unlocked' ? ' class="method-locked"' : ''}><th scope="row"><div class="method-row-title">${cells[0]}
            <button type="button" class="ghost row-visibility" data-hide-row="${escapeHtml(id)}"
              aria-label="${escapeHtml(t(`Hide ${label}`, `Ocultar ${label}`))}">${t('Hide', 'Ocultar')}</button></div></th>
            ${cells.slice(1).map((cell) => `<td>${cell}</td>`).join('')}</tr>`;
        }).join('')
        : `<tr><td colspan="${labels.length}" class="notice">${t('No results match this filter.', 'Nenhum resultado para esse filtro.')}</td></tr>`;
      const total = `${visible.length} ${t('of', 'de')} ${rows.length} ${t('results', 'resultados')}`;
      note.textContent = message ? `${total} · ${message}` : total;
    }

    head.innerHTML = `<tr>${labels.map((label, index) => `<th class="sortable" scope="col"><button type="button" data-sort="${index}">${label}<span class="sort-mark" aria-hidden="true"></span></button></th>`).join('')}</tr>`;
    function renderSort() {
      head.querySelectorAll('button').forEach((button, index) => {
        const header = button.parentElement;
        if (index === column) header.setAttribute('aria-sort', direction === 1 ? 'ascending' : 'descending');
        else header.removeAttribute('aria-sort');
        button.querySelector('span').textContent = index === column ? (direction === 1 ? '▴' : '▾') : '';
      });
    }
    head.addEventListener('click', (event) => {
      const button = event.target.closest('button[data-sort]');
      if (!button) return;
      const next = Number(button.dataset.sort);
      direction = column === next ? -direction : (defaultDirection[next] ?? 1);
      column = next;
      renderSort();
      renderRows();
    });
    renderSort();
    return (next, text = '') => {
      rows = next;
      message = text;
      renderRows();
    };
  }

  function hiscoresForm(id) {
    const xp = playerProfile?.xp[id];
    const label = {
      loading: t('Looking up the player…', 'Consultando o personagem…'),
      invalid: t('Enter a valid Old School RuneScape display name.', 'Digite um nome de personagem válido do Old School RuneScape.'),
      missing: t('Player not found on the main Old School Hiscores.', 'Personagem não encontrado no Hiscores principal do Old School.'),
      error: t('Hiscores is unavailable. Try again or enter your XP manually.', 'O Hiscores está indisponível. Tente de novo ou digite seu XP manualmente.'),
      found: xp === undefined ? t('Hiscores has no XP for this skill.', 'O Hiscores não tem XP para esta habilidade.')
        : t(`${playerProfile?.player} · ${integer.format(xp)} XP in Hiscores`, `${playerProfile?.player} · ${integer.format(xp)} XP no Hiscores`),
    }[playerStatus] ?? '';
    const error = playerStatus === 'invalid' || playerStatus === 'missing' || playerStatus === 'error';
    return `<form class="hiscores box" id="hiscores" novalidate>
      <label>${t('OSRS player name', 'Nome do personagem no OSRS')}<input name="player" placeholder="${t('Display name', 'Nome de exibição')}" value="${escapeHtml(playerName)}" maxlength="12" autocomplete="off" spellcheck="false"></label>
      <button class="ghost" type="submit" ${playerStatus === 'loading' ? 'disabled' : ''}>${t('Load XP from Hiscores', 'Buscar XP no Hiscores')}</button>
      <p${label ? '' : ' hidden'} class="plan-status${error ? ' error' : ''}" role="status">${escapeHtml(label)}</p>
    </form>`;
  }

  function planView(id, query, view) {
    const { settings } = sheets[id];
    const fieldValues = [settings[0], settings[1], alternativeIncome(preferences)];
    const prefs = prefsFor[id];
    const isCrafting = id === 'craft';
    const gearOptions = { amulet: ["Alchemist's amulet", 'Amuleto do alquimista'], goggles: ['Prescription goggles', 'Óculos de grau'] };
    const builtIn = catalog(id, constructionMethods, prefs.protection);
    const praygility = builtIn.find((method) => method.magic);
    const allMethods = () => [...builtIn, ...prefs.custom];
    const persist = () => savePreferences(preferences);
    const rateOverride = (method) => {
      const rate = prefs.overrides[method.id]?.rate;
      return Number.isFinite(rate) && rate > 0 ? rate : undefined;
    };
    const fields = [t('Current XP', 'XP atual'), t('XP goal', 'Meta de XP'), t('Alternative income (M GP/h)', 'Renda alternativa (M GP/h)')];
    const groups = { cons: constructionGroups, farming: treeGroups, craft: {
      gems: ['Gem cutting', 'Corte de gemas'], 1: ['Bodies and battlestaves', 'Armaduras e cajados'],
    } }[id];
    const groupOptions = Object.entries(groups ?? {}).map(([key, labels]) => [key, t(...labels)]);
    const segment = groupOptions.length ? `<select id="segment" aria-label="${t('Method group', 'Grupo de métodos')}">
      <option value="all">${t('All groups', 'Todos os grupos')}</option>
      ${groupOptions.map(([key, label]) => `<option value="${key}">${label}</option>`).join('')}</select>` : '';
    const protection = id === 'farming' ? `<section class="box planner">
      <div class="planner-head"><h2>${t('Tree protection', 'Proteção das árvores')}</h2></div>
      <div class="protection-options" id="tree-protection" role="group" aria-label="${t('Tree protection method', 'Método de proteção das árvores')}">
        ${Object.entries(protectionModes).map(([key, mode]) => `<button type="button" class="ghost" data-protection="${key}" aria-pressed="${prefs.protection === key}">${t(...mode.name)}</button>`).join('')}
        <label class="inline-check"><input id="bottomless-bucket" type="checkbox" aria-describedby="bucket-hint" ${prefs.bottomlessBucket ? 'checked' : ''}>
          ${t('Bottomless compost bucket', 'Balde de composto sem fundo')}</label>
      </div>
      <p class="amount-hint" id="bucket-hint">${t('Assumes you own the bucket. Each supercompost or ultracompost gives two uses.',
        'A estimativa presume que você já tem o balde. Cada supercomposto ou ultracomposto rende dois usos.')}</p>
      <p class="amount-hint">${t('XP rates count active run time and exclude harvesting. Where survival is unknown, rates assume no losses. Untradeable supplies are excluded from GP costs.',
        'As taxas de XP contam o tempo ativo das rotas e excluem a colheita. Quando a sobrevivência é desconhecida, a estimativa desconsidera perdas. Materiais não negociáveis ficam fora dos custos.')}</p>
    </section>` : '';
    const herbloreEquipment = id === 'herblore' ? `<section class="box planner">
      <div class="planner-head"><h2 id="herblore-gear-title">${t('Herblore equipment', 'Equipamento de Herbologia')}</h2></div>
      <div class="protection-options" id="herblore-gear" role="group" aria-labelledby="herblore-gear-title">
        ${Object.entries(gearOptions).map(([key, label]) => `<button type="button" class="ghost" data-herblore-gear="${key}" aria-pressed="${prefs.herbloreGear[key]}">${t(...label)}</button>`).join('')}
      </div>
      <p class="amount-hint">${t('The charged amulet gives a 15% chance of an extra dose and uses a charge when it triggers. Goggles save eligible secondary ingredients 10% of the time. Upgrades that start with a four-dose potion already produce four doses.',
        'O amuleto carregado dá 15% de chance de uma dose extra e gasta uma carga quando ativado. Os óculos poupam ingredientes secundários compatíveis em 10% das misturas. Melhorias que partem de uma poção de quatro doses já produzem quatro doses.')}</p>
    </section>` : '';
    const topControls = `<div class="top-control"><button class="ghost" id="top-methods" type="button" aria-pressed="${prefs.top}">${t('Show top', 'Ver melhores')}</button>
      <input id="top-count" type="number" min="1" max="999" step="1" value="${prefs.topCount}" aria-label="${t('Number of top methods', 'Número de melhores métodos')}"></div>`;
    main.innerHTML = `${heading(id)}${hiscoresForm(id)}<form class="planner box" id="planner" novalidate>
      <div class="planner-head"><h2>${t('XP planner', 'Planejador de XP')}</h2><button class="ghost" type="reset">${t('Reset XP', 'Restaurar XP')}</button></div>
      <div class="fields">${fields.map((label, index) => `<label>${label}<input type="text" data-amount required autocomplete="off" value="${editableNumber.format(fieldValues[index])}"></label>`).join('')}</div>
      <p class="amount-hint">${t('Alternative income is shared across skills. Use k or m, e.g. 2.5m XP or 750k GP/h.',
        'A renda alternativa é compartilhada entre habilidades. Use k ou m, por exemplo 2,5m de XP ou 750k GP/h.')}</p>
      <p class="plan-status" id="plan-status" aria-live="polite"></p>
    </form>${praygility ? praygilityMarkup(t, prefs.agility, editableNumber.format) : ''}${protection}${herbloreEquipment}
    ${editorMarkup(t)}<div class="method-summary" id="metrics"></div>
    ${tableFrame(t('Method comparison', 'Comparação de métodos'), t('Filter methods', 'Filtrar métodos'), segment + topControls)}
    ${isCrafting ? `<p class="amount-hint">${t('Gem cutting assumes 2,700 attempts per hour with a regular chisel and accounts for crushing at your level.',
      'O corte de gemas usa 2.700 tentativas por hora com um cinzel comum e considera a chance de quebrar gemas no seu nível.')}</p>` : ''}
    ${id === 'rc' ? `<p class="amount-hint">${t('Runecraft quantities and other costs or revenue are per hour. Guardians of the Rift and solo lava runes use net estimates from the sheet, which provided no item-level prices for those methods.',
      'As quantidades e outros custos ou receitas de Criação de Runas são por hora. Guardians of the Rift e runas de lava solo usam estimativas líquidas da planilha, que não detalha os preços por item desses métodos.')}</p>` : ''}
    ${id === 'herblore' ? `<p class="amount-hint">${t('Super combat earns 150 XP and returns two empty vials per mix. Prescription goggles can save the Torstol.',
      'Cada mistura de Super combat concede 150 XP e devolve dois frascos vazios. Os óculos de grau podem poupar o Torstol.')}</p>` : ''}
    ${id === 'prayer' ? fossilMarkup(t, prefs, integer) : ''}`;

    const form = root.querySelector('#planner');
    const inputs = Array.from(form.querySelectorAll('input'));
    const status = root.querySelector('#plan-status');
    const metrics = root.querySelector('#metrics');
    const filter = root.querySelector('#filter');
    const channel = root.querySelector('#segment');
    const topButton = root.querySelector('#top-methods');
    const topCount = root.querySelector('#top-count');
    const playerForm = root.querySelector('#hiscores');
    playerForm.elements.player.addEventListener('input', (event) => { playerName = event.target.value; });
    playerForm.addEventListener('submit', loadPlayer);
    filter.value = view.filter ?? query;
    if (view.inputs) inputs.forEach((input, index) => { input.value = view.inputs[index]; });
    const xpFromHiscores = playerProfile?.xp[id];
    if (xpFromHiscores !== undefined && (!view.inputs || view.applyPlayer)) inputs[0].value = editableNumber.format(xpFromHiscores);
    if (channel && view.channel) channel.value = view.channel;
    const inChannel = (group) => !channel || channel.value === 'all' || channel.value === String(group);
    const labels = [t('Method', 'Método'), 'GP/XP', 'XP/h', t('Adjusted (h)', 'Ajustado (h)'),
      t('Buy (GP each)', 'Comprar (GP por item)'), t('Sell (GP each)', 'Vender (GP por item)'),
      t('Training (h)', 'Treino (h)'), t('GP time (h)', 'Tempo de GP (h)'), t('Net GP', 'Saldo (GP)'), t('Level req.', 'Nível exigido')];
    if (id === 'farming') labels.push(t('Growth (h)', 'Crescimento (h)'), t('Protection (GP)', 'Proteção (GP)'), t('Survival', 'Sobrevivência'));
    const groupLabel = (group) => id === 'farming' && treeGroups[group] ? t(...treeGroups[group]) : '';
    let visibleIds = new Set();
    const table = makeTable(labels, (row) => visibleIds.has(row.id), 3, { 1: -1, 2: -1, 5: -1, 8: -1 }, view.sort);
    const visibility = rowVisibility(prefs, allMethods, (methodId) => { refreshEditor(methodId); update(); });
    const save = () => { persist(); visibility.refresh(); update(); };
    const updatePraygility = praygility ? attachPraygility({ section: root.querySelector('#praygility-controls'),
      agility: prefs.agility, language, t, format: editableNumber.format, formatRate: xpRate, onChange: save }) : null;
    const refreshEditor = attachMethodEditor({ form: root.querySelector('#edit-method'), methods: allMethods, prefs, t, language,
      format: (value) => editableNumber.format(value), escape: escapeHtml, groupLabel, onSave: save, selected: view.editor, skill: id });
    const updateFossils = id === 'prayer' ? attachFossils({ section: root.querySelector('#fossils'), prefs, t,
      integer, decimal: oneDecimal, escape: escapeHtml, onSave: persist, onChange: update }) : null;

    function update() {
      const [current, goal, gp] = inputs.map((input, index) => plannerAmount(input.value, index));
      const isXp = (xp) => Number.isInteger(xp) && xp >= 0 && xp <= maxXp;
      const validFields = [isXp(current), isXp(goal), isAlternativeIncome(gp)];
      const valid = validFields.every(Boolean);
      inputs.forEach((input, index) => input.setAttribute('aria-invalid', String(!validFields[index])));
      const remaining = Math.max(0, goal - current);
      const skillLevel = validFields[0] ? levelFromXp(current) : null;
      const plan = { remaining, gp, valid, agility: prefs.agility, trade, protection: prefs.protection,
        bottomlessBucket: prefs.bottomlessBucket, skillLevel, herbloreGear: prefs.herbloreGear };
      const matches = allMethods().filter((method) => !visibility.isHidden(method.id))
        .map((method) => ({ ...evaluateMethod(method, id, settings, marketQuotes, plan, rateOverride(method), prefs.overrides[method.id]?.salePrice),
          access: methodAccess(method, skillLevel, prefs.agility?.magicLevel) }));
      const query = normalize(filter.value);
      const ranked = matches.filter((method) => inChannel(method.group)
        && (normalize(method.name).includes(query) || (method.recipeName && normalize(method.recipeName).includes(query))))
        .sort((a, b) => (a.combined ?? Infinity) - (b.combined ?? Infinity) || b.rate - a.rate);
      const unlocked = ranked.filter((method) => method.access === 'unlocked');
      const options = prefs.top ? unlocked.slice(0, prefs.topCount) : ranked;
      visibleIds = new Set(options.map(({ id }) => id));
      const considered = prefs.top ? options : unlocked;
      const quickest = considered.find((method) => method.combined !== null);
      const topRate = considered.reduce((best, method) => !best || method.rate > best.rate ? method : best, null);
      const bestBalance = considered.filter((method) => method.balance !== null)
        .reduce((best, method) => !best || method.balance > best.balance ? method : best, null);
      status.classList.toggle('error', !valid);
      status.innerHTML = !valid ? t('Enter whole XP values from 0 to 200 million and a positive income rate.', 'Informe XP inteiro entre 0 e 200 milhões e uma renda positiva.')
        : remaining === 0 ? `<strong>${t('XP goal reached.', 'Meta de XP atingida.')}</strong>`
        : `${t('XP remaining', 'XP restante')} <strong>${integer.format(remaining)}</strong> · ${t('Current level', 'Nível atual')} <strong>${skillLevel}</strong>`;

      const metric = (label, option, value) => `<div class="metric box"><span>${label}</span><strong>${option ? escapeHtml(option.name) : '—'}</strong>${option ? `<small>${value}</small>` : ''}</div>`;
      metrics.innerHTML = metric(t('Shortest adjusted time', 'Menor tempo ajustado'), valid && remaining ? quickest : null, valueText(quickest?.combined ?? null, oneDecimal, ' h'))
        + metric(t('Highest XP rate', 'Maior taxa de XP'), topRate, `${xpRate(topRate?.rate ?? null)} XP/h`)
        + metric(t('Best net GP', 'Melhor saldo'), valid && remaining ? bestBalance : null, money(bestBalance?.balance ?? null));
      table(matches.map((method) => {
        const badge = valid && remaining && method === quickest ? ` <span class="tag">${t('Shortest time', 'Menor tempo')}</span>` : '';
        const values = [method.name, method.netPerXp, method.rate, method.combined,
          method.prices?.materials ?? null, method.prices?.grossSale ?? null, method.practice, method.gpHours, method.balance, method.level];
        const priceFallback = marketQuotes && method.prices && !method.wikiPriced ? `<sup class="quote-source" title="${t('Uses a saved quote', 'Usa cotação salva')}">*</sup>` : '';
        const cells = [`<span class="row-name">${escapeHtml(method.name)}${badge}</span>`,
          `${valueText(method.netPerXp, decimal)}${priceFallback}`, xpRate(method.rate), valueText(method.combined, oneDecimal),
          ...tradeCells(method, id), valueText(method.practice, oneDecimal), valueText(method.gpHours, oneDecimal),
          `<span class="${method.balance > 0 ? 'good' : method.balance < 0 ? 'warn' : ''}">${money(method.balance)}</span>`];
        const lock = method.access === 'locked' ? t('Locked', 'Bloqueado')
          : method.access === 'unknown' ? t('Level unknown', 'Nível desconhecido') : '';
        cells.push(`${integer.format(method.level)}${method.magic ? ` ${t('Magic', 'Magia')}` : ''}${lock ? ` <small>${lock}</small>` : ''}`);
        if (id === 'farming') {
          const growth = method.tree ? method.tree.growthMinutes / 60 : null;
          const expected = method.treeEstimate;
          values.push(growth, expected?.protectionCost ?? null, expected?.survival ?? null);
          cells.push(valueText(growth, oneDecimal), valueText(expected?.protectionCost ?? null, decimal),
            valueText(expected?.survival == null ? null : 100 * expected.survival, oneDecimal, '%'));
        }
        return { id: method.id, values, cells, access: method.access };
      }), t('Prices are per item at the selected buy and sell speeds. Quantities can be averages. GP/XP uses net proceeds after applicable GE tax.',
        'Os preços são por item, nas velocidades de compra e venda selecionadas. As quantidades podem ser médias. O GP/XP desconta o imposto aplicável do Mercado Geral.')
        + (marketQuotes ? t(' * Uses a saved quote.', ' * Usa cotação salva.') : '')
        + (prefs.top ? t(' Showing the shortest adjusted times among unlocked methods.', ' Exibindo os menores tempos ajustados entre os métodos desbloqueados.') : ''));
      updateFossils?.({ remaining, gp, valid, quotes: marketQuotes, methods: matches, trade });
      if (updatePraygility) updatePraygility(rateOverride(praygility) ?? praygility.rate);
    }
    form.addEventListener('submit', (event) => event.preventDefault());
    form.addEventListener('input', (event) => {
      if (event.target === inputs[2]) {
        const gp = plannerAmount(inputs[2].value, 2);
        if (isAlternativeIncome(gp) && gp !== alternativeIncome(preferences)) {
          preferences.alternativeIncome = gp;
          persist();
        }
      }
      for (const input of inputs.slice(0, 2)) {
        if (plannerAmount(input.value, 0) === maxXp) input.value = editableNumber.format(maxXp);
      }
      update();
    });
    inputs.forEach((input, index) => input.addEventListener('blur', () => {
      if (input.getAttribute('aria-invalid') === 'false') input.value = editableNumber.format(plannerAmount(input.value, index));
    }));
    form.addEventListener('reset', (event) => {
      event.preventDefault();
      inputs.slice(0, 2).forEach((input) => { input.value = input.defaultValue; });
      update();
    });
    filter.addEventListener('input', update);
    channel?.addEventListener('change', update);
    topButton.addEventListener('click', () => {
      prefs.top = !prefs.top;
      topButton.setAttribute('aria-pressed', String(prefs.top));
      save();
    });
    topCount.addEventListener('input', () => {
      if (!topCount.validity.valid || !topCount.value) return;
      prefs.topCount = topCount.valueAsNumber;
      save();
    });
    topCount.addEventListener('blur', () => { topCount.value = prefs.topCount; });
    root.querySelector('#herblore-gear')?.addEventListener('click', (event) => {
      const button = event.target.closest('[data-herblore-gear]');
      if (!button) return;
      const key = button.dataset.herbloreGear;
      prefs.herbloreGear[key] = !prefs.herbloreGear[key];
      button.setAttribute('aria-pressed', String(prefs.herbloreGear[key]));
      persist();
      update();
    });
    root.querySelector('#tree-protection')?.addEventListener('click', (event) => {
      const key = event.target.closest('[data-protection]')?.dataset.protection;
      if (!Object.hasOwn(protectionModes, key) || prefs.protection === key) return;
      prefs.protection = key;
      persist();
      render(false, readView());
      root.querySelector(`[data-protection="${key}"]`).focus();
    });
    root.querySelector('#bottomless-bucket')?.addEventListener('change', (event) => {
      prefs.bottomlessBucket = event.currentTarget.checked;
      persist();
      update();
    });
    renderMarketView = update;
    update();
  }

  function referenceView(id, query, view) {
    const { rows } = sheets[id];
    const isXP = id === 'xp';
    const calculator = isXP ? `<form class="planner box" id="level-calculator" novalidate>
      <div class="planner-head"><h2>${t('XP between levels', 'XP entre níveis')}</h2></div>
      <div class="fields two"><label>${t('Current level', 'Nível atual')}<input type="number" min="1" max="99" required value="1"></label>
      <label>${t('Target level', 'Nível desejado')}<input type="number" min="1" max="99" required value="99"></label></div>
      <p class="plan-status" id="level-status" aria-live="polite"></p>
    </form>` : '';
    main.innerHTML = heading(id) + calculator + tableFrame(isXP ? t('Levels 1 to 99', 'Níveis 1 a 99') : t('Exported margins', 'Margens da exportação'),
      isXP ? t('Filter by level', 'Filtrar por nível') : t('Filter potions', 'Filtrar poções'));
    if (!isXP) renderMarketView = () => render(false, readView());
    const filter = root.querySelector('#filter');
    filter.value = view.filter ?? query;
    const usePrices = !isXP && marketQuotes !== null;
    const labels = isXP ? [t('Level', 'Nível'), t('Total XP', 'XP total'), t('XP for level', 'XP do nível'), t('Multiplier', 'Multiplicador')]
      : usePrices ? [t('Potion', 'Poção'), t('3-dose buy', 'Compra 3 doses'), t('3-dose sell', 'Venda 3 doses'),
        t('4-dose buy', 'Compra 4 doses'), t('4-dose sell', 'Venda 4 doses'), t('Net per batch (GP)', 'Saldo por lote (GP)')]
      : [t('Potion', 'Poção'), '3 doses · 1', '3 doses · 2', '4 doses · 1', '4 doses · 2', t('Profit (k GP)', 'Lucro (mil GP)')];
    if (!isXP) labels.push(t('Level req.', 'Nível exigido'));
    const table = makeTable(labels, ({ values }) => normalize(values[0]).includes(normalize(filter.value)), isXP ? 0 : 5, { 5: -1 }, view.sort);
    const displayRows = rows.map((row) => {
      const values = usePrices ? [row[0], ...(market.flip(marketQuotes, row[0], trade) ?? Array(5).fill(null))] : [...row];
      const cells = values.map((value, index) => typeof value === 'string'
        ? `<span class="row-name">${escapeHtml(value)}</span>` : valueText(value, isXP && index === 3 ? precise : decimal));
      if (!isXP) {
        values.push(null);
        cells.push(t('None', 'Nenhum'));
      }
      return { id: String(row[0]), name: isXP ? t(`Level ${row[0]}`, `Nível ${row[0]}`) : row[0], values, cells };
    });
    const note = isXP ? '' : usePrices
      ? t('One batch buys four 3-dose potions and sells three 4-dose potions after Grand Exchange tax.', 'Um lote compra quatro poções de 3 doses e vende três poções de 4 doses, descontando o imposto do Mercado Geral.')
      : t('The two quotes for each potion size follow the original sheet order.', 'As duas cotações de cada tamanho de poção seguem a ordem da exportação.');
    const visibility = rowVisibility(prefsFor[id], () => displayRows, updateRows);
    function updateRows() { table(displayRows.filter(({ id }) => !visibility.isHidden(id)), note); }
    filter.addEventListener('input', updateRows);
    updateRows();

    if (isXP) {
      const form = root.querySelector('#level-calculator');
      const [start, end] = form.querySelectorAll('input');
      if (view.inputs) [start.value, end.value] = view.inputs;
      const status = root.querySelector('#level-status');
      const xpByLevel = new Map(rows.map(([level, xp]) => [level, xp]));
      function update() {
        const valid = start.validity.valid && end.validity.valid && end.valueAsNumber >= start.valueAsNumber;
        status.classList.toggle('error', !valid);
        status.innerHTML = valid
          ? `${t('XP needed', 'XP necessário')} <strong>${integer.format(xpByLevel.get(end.valueAsNumber) - xpByLevel.get(start.valueAsNumber))}</strong>`
          : t('Choose levels from 1 to 99, with the target at or above the current level.', 'Use níveis de 1 a 99 com a meta igual ou acima do nível atual.');
      }
      form.addEventListener('submit', (event) => event.preventDefault());
      form.addEventListener('input', update);
      update();
    }
  }

  function renderChrome() {
    root.lang = language;
    integer = new Intl.NumberFormat(language, { maximumFractionDigits: 0 });
    decimal = new Intl.NumberFormat(language, { maximumFractionDigits: 2 });
    oneDecimal = new Intl.NumberFormat(language, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    precise = new Intl.NumberFormat(language, { maximumFractionDigits: 3 });
    editableNumber = new Intl.NumberFormat(language, { maximumFractionDigits: 20 });
    const text = (selector, en, pt) => { root.querySelector(selector).textContent = t(en, pt); };
    const label = (selector, en, pt) => { root.querySelector(selector).setAttribute('aria-label', t(en, pt)); };
    label('#navigation', 'Skilling sections', 'Seções de treino');
    label('#language-toggle', 'Language', 'Idioma');
    label('.dialog-head button', 'Close search', 'Fechar busca');
    label('#site-search', 'Method, sheet, or level', 'Método, aba ou nível');
    text('.skip', 'Skip to content', 'Ir para o conteúdo');
    if (marketQuotes) text('#footer-source', 'Source exports and OSRS Wiki quotes', 'Fontes originais e cotações da OSRS Wiki');
    else text('#footer-source', 'Values from the source exports', 'Valores das fontes originais');
    text('#search-title', 'Search site', 'Buscar no site');
    text('#search-label', 'Search site', 'Buscar no site');
    searchInput.placeholder = t('e.g. repair kit, herblore, level 99', 'Ex. repair kit, herblore, nível 99');
    root.querySelectorAll('[data-language]').forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.language === language));
    });
    renderPrices();
  }

  function render(focus = false, view = {}) {
    const [id, query] = currentRoute();
    renderMarketView = () => {};
    disconnectTableScroll();
    disconnectTableScroll = () => {};
    renderChrome();
    renderNavigation(id);
    document.title = id === 'inicio' ? 'Skilling Methods · OSRS Optimized' : `${t(...sections[id].name)} · OSRS Optimized`;
    if (id === 'inicio') overview();
    else {
      if (training.includes(id)) planView(id, query, view);
      else referenceView(id, query, view);
      connectTableScroll(view.scrollLeft);
    }
    if (priceStatus === 'idle' && (training.includes(id) || id === 'flipping')) updatePrices();
    for (const id of view.openDetails ?? []) {
      const details = document.getElementById(id);
      if (root.contains(details)) details.open = true;
    }
    if (focus) {
      window.scrollTo(0, 0);
      main.focus({ preventScroll: true });
      root.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }

  function searchSite() {
    const query = normalize(searchInput.value);
    const level = query.match(/^(?:(?:level|nivel)\s+)?(\d+)$/)?.[1];
    const results = Object.entries(sections).flatMap(([id, section]) => {
      const sectionName = t(...section.name);
      const entries = section.name.some((name) => normalize(name).includes(query))
        ? [{ id, name: sectionName, context: t('Sheet', 'Aba') }] : [];
      if (query && id !== 'xp') {
        const prefs = prefsFor[id];
        const names = training.includes(id) ? [...catalog(id, constructionMethods), ...prefs.custom]
          .filter((method) => !prefs.overrides[method.id]?.hidden).map(({ name }) => name)
          : sheets[id].rows.filter(([name]) => !prefs.overrides[name]?.hidden).map(([name]) => name);
        const matches = new Set(names);
        for (const name of matches) if (normalize(name).includes(query)) entries.push({ id, name, context: sectionName, query: name });
      }
      if (id === 'xp' && level >= 1 && level <= 99 && !prefsFor.xp.overrides[Number(level)]?.hidden) entries.push({ id, name: `${t('Level', 'Nível')} ${Number(level)}`, context: sectionName, query: String(Number(level)) });
      return entries;
    });
    searchResults.innerHTML = results.length ? results.slice(0, 12).map((result) => `<button type="button" data-route="${escapeHtml(routeFor(result.id, result.query))}">
      <span>${escapeHtml(result.name)}</span><small>${result.context}</small></button>`).join('') : `<p class="notice">${t('No results found.', 'Nenhum resultado encontrado.')}</p>`;
  }

  function openSearch() {
    if (!searchDialog.open) searchDialog.showModal();
    searchInput.value = '';
    searchSite();
    searchInput.focus();
  }

  function readView() {
    const sorted = main.querySelector('#columns th[aria-sort]');
    const inputs = Array.from(main.querySelectorAll('#planner input, #level-calculator input'), (input) => input.value);
    return {
      inputs: inputs.length ? inputs : undefined,
      scrollLeft: main.querySelector('#comparison-scroll')?.scrollLeft,
      editor: main.querySelector('#edit-method select')?.value,
      filter: main.querySelector('#filter')?.value,
      channel: main.querySelector('#segment')?.value,
      openDetails: Array.from(main.querySelectorAll('details[open]'), (details) => details.id),
      sort: sorted ? { column: Number(sorted.querySelector('button').dataset.sort),
        direction: sorted.getAttribute('aria-sort') === 'ascending' ? 1 : -1 } : undefined,
    };
  }

  async function loadPlayer(event) {
    event.preventDefault();
    if (playerStatus === 'loading') return;
    const name = event.currentTarget.elements.player.value.replaceAll('_', ' ').trim();
    if (!/^[a-z\d -]{1,12}$/i.test(name) || !/[a-z\d]/i.test(name)) {
      playerStatus = 'invalid';
      render(false, readView());
      root.querySelector('#hiscores input').focus();
      return;
    }
    playerName = name;
    if (playerProfile?.player.toLowerCase() !== name.toLowerCase()) playerProfile = null;
    playerStatus = 'loading';
    render(false, readView());
    try {
      const response = await fetch(`${api}hiscores?${new URLSearchParams({ player: name })}`, { signal, credentials: 'omit' });
      if (response.status === 404) playerStatus = 'missing';
      else if (response.ok) {
        playerProfile = await response.json();
        const magic = playerProfile.xp?.magic;
        prefsFor.prayer.agility.magicLevel = Number.isFinite(magic) ? levelFromXp(magic) : null;
        savePreferences(preferences);
        playerStatus = 'found';
      } else playerStatus = 'error';
    } catch {
      playerStatus = 'error';
    }
    if (!signal.aborted) render(false, { ...readView(), applyPlayer: playerStatus === 'found' });
  }

  async function updatePrices() {
    if (priceStatus === 'loading' || Date.now() < nextPriceCheck) return;
    priceStatus = 'loading';
    renderPrices();
    try {
      const response = await fetch(pricesUrl, { signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]), credentials: 'omit' });
      if (!response.ok) throw new Error('Price request failed');
      const snapshot = parseSnapshot(await response.json());
      if (!snapshot) throw new Error('Invalid price snapshot');
      if (signal.aborted) return;
      const updated = quoteTime !== snapshot.fetchedAt;
      marketQuotes = snapshot.data;
      quoteTime = snapshot.fetchedAt;
      priceStatus = 'ready';
      nextPriceCheck = Date.now() + 60000;
      if (updated) {
        renderMarketView();
        renderChrome();
      } else renderPrices();
    } catch {
      if (signal.aborted) return;
      priceStatus = 'error';
      nextPriceCheck = Date.now() + 15000;
      renderPrices();
    }
  }
  on(root.querySelector('#refresh-prices'), 'click', updatePrices);
  on(root.querySelector('#trade-options'), 'click', (event) => {
    const option = event.target.closest('[data-trade]');
    if (!option) return;
    const { trade: side, speed } = option.dataset;
    if (trade[side] === speed) return;
    trade[side] = speed;
    savePreferences(preferences);
    renderPrices();
    renderMarketView();
  });
  on(root.querySelector('#open-search'), 'click', openSearch);
  on(root.querySelector('#language-toggle'), 'click', (event) => {
    const next = event.target.closest('[data-language]')?.dataset.language;
    if (!next || next === language) return;

    const view = readView();
    if (main.querySelector('#planner')) {
      const nextFormat = new Intl.NumberFormat(next, { maximumFractionDigits: 20 });
      view.inputs = view.inputs.map((value, index) => {
        const amount = plannerAmount(value, index);
        return Number.isFinite(amount) ? nextFormat.format(amount) : value;
      });
    }
    language = next;
    try {
      localStorage.setItem(languageKey, next);
    } catch {
      // Language still applies in this tab when browser storage is unavailable.
    }
    render(false, view);
  });
  on(searchInput, 'input', searchSite);
  on(searchInput, 'keydown', (event) => {
    if (event.key === 'Enter') searchResults.querySelector('button')?.click();
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      searchResults.querySelector('button')?.focus();
    }
  });
  on(searchResults, 'click', (event) => {
    const route = event.target.closest('[data-route]')?.dataset.route;
    if (!route) return;
    searchDialog.close();
    if (location.hash === route) render(true);
    else location.hash = route;
  });
  on(document, 'keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      openSearch();
    }
  });
  on(root.querySelector('.skip'), 'click', (event) => {
    event.preventDefault();
    main.focus();
  });
  on(window, 'hashchange', () => render(true));
  render();
  return () => { disconnectTableScroll(); events.abort(); };
}
