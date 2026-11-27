import { sanitizeViegaUrl } from './data.js';
import { getArticleMeasures } from './catalog.js';
import { createProductThumb, getArticleFallbackIcon } from './media.js';

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
};

const iconEl = (name, extra) => {
  const icon = el('span', extra ? `material-symbols-rounded ${extra}` : 'material-symbols-rounded', name);
  icon.setAttribute('aria-hidden', 'true');
  return icon;
};

function makeBtn(className, iconName, label, onClick, ariaLabel) {
  const btn = el('button', className);
  btn.type = 'button';
  if (ariaLabel) btn.setAttribute('aria-label', ariaLabel);
  if (iconName) btn.append(iconEl(iconName));
  if (label) btn.append(el('span', null, label));
  btn.addEventListener('click', onClick);
  return btn;
}

function buildArticleActions(article, callbacks) {
  const actions = el('div', 'article-actions');
  const qty = typeof callbacks.getQty === 'function' ? callbacks.getQty(article.artikelnummer) : 0;

  actions.append(makeBtn('btn-secondary btn-compact', 'content_copy', 'Kopieren', () => callbacks.onCopy?.(article)));
  actions.append(
    makeBtn(
      'btn-primary btn-compact',
      qty > 0 ? 'playlist_add' : 'add_shopping_cart',
      qty > 0 ? `In Liste (${qty})` : '+ Merkliste',
      () => callbacks.onAdd?.(article)
    )
  );

  const safeUrl = sanitizeViegaUrl(article.katalog_url);
  if (safeUrl) {
    const link = el('a', 'btn-secondary btn-compact');
    link.href = safeUrl;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.setAttribute('aria-label', `${article.bezeichnung} auf viega.de öffnen`);
    link.append(iconEl('open_in_new'), el('span', null, 'Viega'));
    actions.append(link);
  }
  return actions;
}

function buildArticleThumb(article, callbacks) {
  const fallbackIcon = getArticleFallbackIcon(article.typ);
  return createProductThumb({
    src: article.bild,
    alt: article.bezeichnung,
    fallbackIcon,
    variant: 'article',
    onOpen: () => callbacks.onOpenImage?.({
      src: article.bild,
      title: article.bezeichnung,
      dimension: article.dimension,
      artikelnummer: article.artikelnummer,
      katalog_url: article.katalog_url,
      fallbackIcon
    })
  });
}

function buildArticleTable(articles, callbacks) {
  const wrap = el('div', 'article-table-wrap');
  const table = el('table', 'article-table');
  const thead = el('thead');
  const headRow = el('tr');
  ['System & Typ', 'Bezeichnung', 'Dimension', 'Werkstoff & Dichtelement', 'Art.-Nr.', 'Aktionen'].forEach((title) => {
    const th = el('th', null, title);
    th.scope = 'col';
    headRow.append(th);
  });
  thead.append(headRow);

  const tbody = el('tbody');
  articles.forEach((article) => {
    const tr = el('tr');
    const sysCell = el('td');
    sysCell.append(el('div', 'article-cell-primary', article.system), el('div', 'article-cell-secondary', article.typ));

    const descCell = el('td');
    const descWrap = el('div', 'article-desc-cell');
    const descText = el('div');
    descText.append(
      el('div', 'article-cell-primary', article.bezeichnung),
      el('div', 'article-cell-secondary', `Modell ${article.modell} · VE ${article.ve}`)
    );
    const measures = getArticleMeasures(article);
    if (measures.length > 0) {
      descText.append(el('div', 'article-cell-secondary', measures.map((m) => `${m.label} ${m.value}`).join(' · ')));
    }
    descWrap.append(buildArticleThumb(article, callbacks), descText);
    descCell.append(descWrap);

    const artNrCell = el('td');
    artNrCell.append(el('code', 'artnr-code', article.artikelnummer));

    const actionCell = el('td');
    actionCell.append(buildArticleActions(article, callbacks));

    tr.append(sysCell, descCell, el('td', null, article.dimension), el('td', null, article.werkstoff_dichtelement), artNrCell, actionCell);
    tbody.append(tr);
  });

  table.append(thead, tbody);
  wrap.append(table);
  return wrap;
}

function buildArticleCards(articles, callbacks) {
  const list = el('div', 'article-card-list');
  articles.forEach((article) => {
    const card = el('article', 'article-card');
    const top = el('div', 'article-card-top');
    top.append(el('span', 'article-card-meta', `${article.system} · ${article.typ}`), el('code', 'artnr-code', article.artikelnummer));
    const head = el('div', 'article-card-head');
    head.append(buildArticleThumb(article, callbacks), el('h3', 'article-card-title', article.bezeichnung));
    const measures = getArticleMeasures(article);
    card.append(
      top,
      head,
      el('p', 'article-card-meta', `Dimension: ${article.dimension} · Modell ${article.modell} · VE ${article.ve}`),
      el('p', 'article-card-meta', article.werkstoff_dichtelement),
      ...(measures.length > 0 ? [el('p', 'article-card-meta', measures.map((m) => `${m.label}: ${m.value}`).join(' · '))] : []),
      buildArticleActions(article, callbacks)
    );
    list.append(card);
  });
  return list;
}

export function buildFilterGroup(label, items, activeValue, onSelect) {
  const group = el('div', 'filter-group');
  group.append(el('span', 'filter-label', label));
  const row = el('div', 'filter-chips-row');
  row.setAttribute('role', 'group');
  row.setAttribute('aria-label', label);

  [{ id: '', label: 'Alle' }, ...items].forEach((entry) => {
    const isActive = (activeValue || '') === entry.id;
    const chip = el('button', isActive ? 'filter-chip is-active' : 'filter-chip', entry.label);
    chip.type = 'button';
    chip.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    chip.addEventListener('click', () => onSelect(entry.id));
    row.append(chip);
  });
  group.append(row);
  return group;
}

/**
 * Rendert Trefferliste (Desktop-Tabelle + Mobile-Karten) für Viega-Artikel.
 */
export function renderArticleHits(container, articles, callbacks = {}) {
  const fragment = document.createDocumentFragment();
  fragment.append(el('p', 'catalog-meta', `${articles.length} Artikel`));
  fragment.append(buildArticleTable(articles, callbacks), buildArticleCards(articles, callbacks));
  container.replaceChildren(fragment);
}

/**
 * Rendert die Katalog-Sektion mit Filter-Chips, Trefferzähler und Artikelansicht.
 */
export function renderCatalogSection(container, articles, options = {}) {
  if (options.error) {
    const err = el('div', 'error-state');
    err.append(el('p', null, 'Artikelkatalog konnte nicht geladen werden'), el('p', null, 'Die Systemdaten bleiben weiterhin nutzbar.'));
    if (options.onRetry) err.append(makeBtn('btn-secondary', null, 'Erneut laden', options.onRetry));
    container.replaceChildren(err);
    return;
  }

  const fragment = document.createDocumentFragment();
  const { lockedSystemId = null, filters = {}, filterOptions = { systems: [], types: [], dimensions: [] }, onFilterChange } = options;
  const toolbar = el('div', 'catalog-toolbar');

  if (!lockedSystemId && filterOptions.systems.length > 0) {
    toolbar.append(buildFilterGroup('System', filterOptions.systems, filters.systemId, (val) => onFilterChange?.({ ...filters, systemId: val })));
  }
  if (filterOptions.types.length > 0) {
    toolbar.append(buildFilterGroup('Typ', filterOptions.types.map((t) => ({ id: t, label: t })), filters.typ, (val) => onFilterChange?.({ ...filters, typ: val })));
  }
  if (filterOptions.dimensions.length > 0) {
    toolbar.append(buildFilterGroup('Dimension', filterOptions.dimensions.map((d) => ({ id: d, label: d })), filters.dimension, (val) => onFilterChange?.({ ...filters, dimension: val })));
  }
  fragment.append(toolbar, el('p', 'catalog-meta', `${articles.length} Artikel`));

  if (articles.length === 0) {
    const empty = el('div', 'empty-state');
    empty.append(
      el('p', null, 'Keine passenden Artikel gefunden'),
      el('p', null, 'Passe die aktiven Filter-Chips an oder setze alle Filter zurück.'),
      makeBtn('btn-secondary', null, 'Filter zurücksetzen', () => onFilterChange?.({ systemId: lockedSystemId || '', typ: '', dimension: '' }))
    );
    fragment.append(empty);
  } else {
    fragment.append(buildArticleTable(articles, options), buildArticleCards(articles, options));
  }
  container.replaceChildren(fragment);
}

/**
 * Rendert das Bestelllisten-Panel inklusive Mengen-Stepper und 2-Klick-Löschbestätigung.
 */
export function renderOrderPanel(panelEl, callbacks = {}) {
  const items = Array.isArray(callbacks.items) ? callbacks.items : [];
  const header = el('div', 'order-panel-header');
  const title = el('h2', 'order-panel-title', 'Bestellliste');
  title.id = 'order-panel-title';
  header.append(title, makeBtn('icon-btn', 'close', null, () => callbacks.onClose?.(), 'Bestellliste schließen'));

  const body = el('div', 'order-panel-body');
  if (items.length === 0) {
    const empty = el('div', 'empty-state');
    empty.append(el('p', null, 'Deine Bestellliste ist noch leer.'), el('p', null, 'Füge Artikel über „+ Merkliste“ hinzu, um sie hier zu sammeln.'));
    body.append(empty);
  } else {
    items.forEach((item) => {
      const row = el('article', 'order-item');
      const info = el('div', 'order-item-info');
      info.append(
        el('div', 'article-card-title', item.bezeichnung),
        el('div', 'article-card-meta', item.dimension),
        el('code', 'artnr-code', `Art.-Nr. ${item.artikelnummer}`)
      );
      const controls = el('div', 'order-item-controls');
      const stepper = el('div', 'qty-stepper');
      stepper.append(
        makeBtn('icon-btn', 'remove', null, () => callbacks.onQtyChange?.(item.artikelnummer, item.qty - 1), 'Menge verringern'),
        el('span', 'qty-stepper-value', String(item.qty)),
        makeBtn('icon-btn', 'add', null, () => callbacks.onQtyChange?.(item.artikelnummer, item.qty + 1), 'Menge erhöhen')
      );
      controls.append(stepper, makeBtn('icon-btn', 'delete', null, () => callbacks.onRemove?.(item.artikelnummer), 'Artikel entfernen'));
      row.append(info, controls);
      body.append(row);
    });
  }

  const footer = el('div', 'order-panel-footer');
  const copyBtn = makeBtn('btn-primary', 'content_copy', 'Als Textliste kopieren', () => callbacks.onCopyAll?.());
  copyBtn.disabled = items.length === 0;

  let confirmingClear = false;
  const clearBtn = el('button', 'btn-secondary', 'Liste leeren');
  clearBtn.type = 'button';
  clearBtn.disabled = items.length === 0;
  clearBtn.addEventListener('click', () => {
    if (!confirmingClear) {
      confirmingClear = true;
      clearBtn.textContent = 'Wirklich leeren?';
      clearBtn.className = 'btn-secondary btn-danger-soft';
      return;
    }
    callbacks.onClear?.();
  });

  footer.append(copyBtn, clearBtn);
  panelEl.replaceChildren(header, body, footer);
}
