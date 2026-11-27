import { countCategoryEntries, sanitizeViegaUrl } from './data.js';
import { renderCatalogSection, renderArticleHits, buildFilterGroup } from './catalog-views.js';
import { renderLeitungenSection, renderLeitungHits } from './leitungen-views.js';
import { createProductThumb } from './media.js';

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
const safeHashHref = (...segments) => `#${segments.map((s) => encodeURIComponent(s)).join('/')}`;
function createSpecList(rows) {
  const dl = el('dl', 'spec-list');
  rows.forEach(({ label, value }) => { const r = el('div', 'spec-row'); r.append(el('dt', 'spec-label', label), el('dd', 'spec-value', value)); dl.append(r); });
  return dl;
}
function createList(listClass, itemClass, items) {
  const ul = el('ul', listClass);
  items.forEach((entry) => ul.append(el('li', itemClass, entry)));
  return ul;
}

function createDetailCard(iconName, title, fullWidth = false, extraClass = '') {
  const card = el('article', ['detail-card', fullWidth ? 'detail-card--full' : '', extraClass].filter(Boolean).join(' '));
  const header = el('div', 'detail-card-header');
  header.append(iconEl(iconName, 'card-icon'), el('h2', 'detail-card-title', title));
  card.append(header);
  return card;
}

function createSourceLink(href, label, iconName, isSecondary = false) {
  const safeHref = sanitizeViegaUrl(href);
  if (!safeHref) return null;
  const link = el('a', isSecondary ? 'source-link-btn source-link-btn--secondary' : 'source-link-btn');
  link.href = safeHref;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.append(iconEl(iconName), el('span', null, label));
  return link;
}

function createSegmentedControl(tabs, activeId, onChange) {
  const bar = el('div', 'segmented-control');
  bar.setAttribute('role', 'tablist');
  tabs.forEach(({ id, label }) => {
    const active = id === activeId;
    const btn = el('button', active ? 'segmented-btn is-active' : 'segmented-btn', label);
    btn.type = 'button';
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
    btn.addEventListener('click', () => onChange?.(id));
    bar.append(btn);
  });
  return bar;
}

/** Rendert eine Fehler- oder Leerzustands-Karte in den Zielcontainer. */
export function renderStateCard(container, className, titleText, bodyText, btnLabel, onClick) {
  const box = el('div', className);
  box.append(el('p', null, titleText), el('p', null, bodyText));
  if (btnLabel && onClick) {
    const btn = el('button', 'btn-secondary', btnLabel);
    btn.type = 'button';
    btn.addEventListener('click', onClick);
    box.append(btn);
  }
  container.replaceChildren(box);
}

/** Rendert die Startseite mit allen Kategoriekarten und dynamischem Zähler. */
export function renderStartView(container, categories) {
  const fragment = document.createDocumentFragment();
  fragment.append(el('p', 'section-label', 'Kategorien'));
  const grid = el('div', 'card-grid');
  categories.forEach((cat) => {
    const card = el('a', 'category-card');
    card.href = safeHashHref(cat.id);
    const { count, unit } = countCategoryEntries(cat);
    const top = el('div', 'category-card-top');
    top.append(iconEl(cat.icon, 'card-icon'), el('span', 'card-count', `${count} ${unit}`), iconEl('arrow_forward', 'card-chevron'));
    card.append(top, el('h2', 'category-card-title', cat.title), el('p', 'category-card-subtitle', cat.subtitle));
    grid.append(card);
  });
  fragment.append(grid);
  container.replaceChildren(fragment);
}

function renderEntryCard(item, category, showCategoryLink) {
  const card = el('article', 'entry-card');
  const header = el('div', 'entry-card-header');
  header.append(iconEl(item.icon, 'card-icon'), el('h2', 'entry-card-title', item.title));
  if (showCategoryLink) {
    const link = el('a', 'entry-category-link', category.title);
    link.href = safeHashHref(category.id);
    header.append(link);
  }
  card.append(header);
  if (item.summary) card.append(el('p', 'entry-card-summary', item.summary));
  if (item.specs.length > 0) card.append(createSpecList(item.specs));
  if (item.tags.length > 0) card.append(createList('tag-list', 'tag-chip', item.tags));
  const footer = el('div', 'entry-card-footer');
  footer.append(el('span', null, item.status));
  card.append(footer);
  return card;
}

function renderSystemCard(system, category, subcategory, showContext) {
  const card = el('a', 'system-card');
  card.href = safeHashHref(category.id, system.id);
  const top = el('div', 'system-card-top');
  const pillClass = system.potableWaterAllowed ? 'status-pill status-pill--ok' : 'status-pill status-pill--danger';
  top.append(iconEl(system.icon, 'card-icon'), el('span', pillClass, system.potableWaterBadge), iconEl('arrow_forward', 'card-chevron'));
  card.append(top, createProductThumb({ src: system.bild, alt: system.name, fallbackIcon: system.icon, variant: 'system' }), el('h3', 'system-card-title', system.name));
  if (showContext) card.append(el('span', 'entry-category-link', `${subcategory.title} · ${category.title}`));
  if (system.shortDescription) card.append(el('p', 'system-card-desc', system.shortDescription));
  const miniSpecs = el('div', 'system-mini-specs');
  miniSpecs.append(createSpecList([
    { label: 'Werkstoff Rohr', value: system.materials.pipe },
    { label: 'Dimensionen', value: system.dimensions },
    { label: 'Max. Druck / Temp.', value: `${system.operatingConditions.maxPressure} · ${system.operatingConditions.maxTemperature}` }
  ]));
  card.append(miniSpecs);
  return card;
}

/** Rendert eine Kategorie-Ansicht inkl. Katalog-Tab bei `rohrsysteme`. */
export function renderCategoryView(container, category, catalogCtx = null) {
  const fragment = document.createDocumentFragment();
  if (category.description) fragment.append(el('p', 'category-description', category.description));
  if (category.id === 'rohrsysteme' && catalogCtx) {
    fragment.append(createSegmentedControl([{ id: 'overview', label: 'Systemübersicht' }, { id: 'catalog', label: 'Artikel & Bestellung' }], catalogCtx.activeTab, catalogCtx.onTabChange));
    if (catalogCtx.activeTab === 'catalog') {
      const host = el('div');
      renderCatalogSection(host, catalogCtx.articles, catalogCtx.options);
      fragment.append(host);
      container.replaceChildren(fragment);
      return;
    }
  }
  if (category.id === 'elektro' && catalogCtx?.leitungen) {
    const tab = catalogCtx.activeTab === 'leitungen' ? 'leitungen' : 'overview';
    fragment.append(createSegmentedControl([{ id: 'overview', label: 'Infos' }, { id: 'leitungen', label: 'Leitungen' }], tab, catalogCtx.onTabChange));
    if (tab === 'leitungen') {
      const host = el('div');
      renderLeitungenSection(host, catalogCtx.leitungen);
      fragment.append(host);
      container.replaceChildren(fragment);
      return;
    }
  }
  if (category.items.length > 0) {
    const grid = el('div', 'card-grid');
    category.items.forEach((item) => grid.append(renderEntryCard(item, category, false)));
    fragment.append(grid);
  }
  category.subcategories.forEach((sub) => {
    const section = el('section', 'subcategory-section');
    const header = el('div', 'subcategory-header');
    const titleRow = el('div', 'subcategory-title-row');
    titleRow.append(iconEl(sub.icon, 'card-icon'), el('h2', 'subcategory-title', sub.title), el('span', 'subcategory-count', `${sub.systems.length} ${sub.systems.length === 1 ? 'System' : 'Systeme'}`));
    header.append(titleRow);
    if (sub.subtitle) header.append(el('p', 'subcategory-subtitle', sub.subtitle));
    const grid = el('div', 'card-grid');
    sub.systems.forEach((sys) => grid.append(renderSystemCard(sys, category, sub, false)));
    section.append(header, grid);
    fragment.append(section);
  });
  container.replaceChildren(fragment);
}

function appendSystemSourceCard(grid, source) {
  const card = createDetailCard('link', 'Offizielle Herstellerquelle (Viega)', true, 'source-card');
  const actions = el('div', 'source-actions');
  [createSourceLink(source.url, source.label || 'Viega-Produktseite öffnen', 'open_in_new', false), createSourceLink(source.datasheetUrl, 'Technisches Datenblatt', 'description', true)].filter(Boolean).forEach((link) => actions.append(link));
  card.append(actions.childElementCount > 0 ? actions : el('p', 'entry-card-summary', 'Keine freigegebene Viega-URL hinterlegt.'));
  const safeMain = sanitizeViegaUrl(source.url);
  const safeSheet = sanitizeViegaUrl(source.datasheetUrl);
  if (safeMain) card.append(el('p', 'source-url-text', `Produktseite: ${safeMain}`));
  if (safeSheet) card.append(el('p', 'source-url-text', `Datenblatt: ${safeSheet}`));
  grid.append(card);
}

/** Rendert die System-Detailansicht mit Segmented Control für Technische Daten & Artikelkatalog. */
export function renderSystemDetailView(container, category, subcategory, system, catalogCtx = null) {
  const fragment = document.createDocumentFragment();
  const switcher = el('nav', 'system-switcher');
  switcher.setAttribute('aria-label', `Systeme in ${subcategory.title}`);
  subcategory.systems.forEach((sys) => {
    const active = sys.id === system.id;
    const pill = el('a', active ? 'switcher-pill is-active' : 'switcher-pill', sys.name);
    pill.href = safeHashHref(category.id, sys.id);
    if (active) pill.setAttribute('aria-current', 'page');
    switcher.append(pill);
  });
  fragment.append(switcher);
  if (catalogCtx) {
    fragment.append(createSegmentedControl([{ id: 'specs', label: 'Technische Daten' }, { id: 'catalog', label: 'Artikel & Bestellung' }], catalogCtx.activeTab, catalogCtx.onTabChange));
    if (catalogCtx.activeTab === 'catalog') {
      const host = el('div');
      renderCatalogSection(host, catalogCtx.articles, catalogCtx.options);
      fragment.append(host);
      container.replaceChildren(fragment);
      return;
    }
  }
  if (!system.potableWaterAllowed) {
    const banner = el('div', 'exclusion-banner');
    banner.setAttribute('role', 'note');
    const textWrap = el('div', 'exclusion-banner-text');
    textWrap.append(el('strong', null, system.potableWaterBadge), el('p', null, system.applications.excluded[0] || 'Dieses System ist nicht für Trinkwasserinstallationen zugelassen.'));
    banner.append(iconEl('warning'), textWrap);
    fragment.append(banner);
  }
  const hero = el('div', 'system-detail-hero');
  hero.append(
    createProductThumb({ src: system.bild, alt: system.name, fallbackIcon: system.icon, variant: 'hero', onOpen: () => catalogCtx?.options?.onOpenImage?.({ src: system.bild, title: system.name, dimension: system.dimensions, katalog_url: system.source?.url, fallbackIcon: system.icon }) }),
    el('p', null, system.shortDescription || `${system.name} – ${system.potableWaterBadge}`)
  );
  fragment.append(hero);
  const grid = el('div', 'detail-grid');
  [
    ['layers', 'Werkstoffe', [{ label: 'Rohr', value: system.materials.pipe }, { label: 'Pressverbinder', value: system.materials.fitting }]],
    ['speed', 'Dimensionen & Betriebsbedingungen', [{ label: 'Dimensionen', value: system.dimensions }, { label: 'Max. Betriebsdruck', value: system.operatingConditions.maxPressure }, { label: 'Max. Betriebstemperatur', value: system.operatingConditions.maxTemperature }]],
    ['verified', 'Dichtelement & Kennzeichnung', [{ label: 'Dichtelement', value: system.sealingAndMarking.sealingElement }, { label: 'Kennzeichnung am Fitting', value: system.sealingAndMarking.marking }, { label: 'SC-Contur', value: system.sealingAndMarking.scContur }]]
  ].forEach(([icon, title, rows]) => {
    const c = createDetailCard(icon, title);
    c.append(createSpecList(rows));
    grid.append(c);
  });
  const appCard = createDetailCard('checklist', 'Zulässige Einsatzbereiche & Ausschlüsse');
  if (system.applications.allowed.length > 0) appCard.append(el('p', 'section-label', 'Zulässig für'), createList('bullet-list', null, system.applications.allowed));
  if (system.applications.excluded.length > 0) appCard.append(el('p', 'section-label', 'Ausdrücklich ausgeschlossen'), createList('bullet-list bullet-list--danger', null, system.applications.excluded));
  const notesCard = createDetailCard('construction', 'Baustellen- & Verarbeitungshinweise', true);
  if (system.siteNotes.length > 0) notesCard.append(createList('bullet-list', null, system.siteNotes));
  if (system.tags.length > 0) notesCard.append(createList('tag-list', 'tag-chip', system.tags));
  grid.append(appCard, notesCard);
  appendSystemSourceCard(grid, system.source);
  fragment.append(grid);
  container.replaceChildren(fragment);
}

/** Rendert gemischte Suchergebnisse (Systeme/Fachinfos + Viega-Artikel). */
function buildSearchFilterBar(cfg) {
  const { filters, filterOptions, counts, open, onChange, onToggle } = cfg;
  const active = ['scope', 'systemId', 'typ', 'dimension'].filter((k) => filters[k]).length;
  const bar = el('div', 'search-filter-bar');
  const toggle = el('button', 'btn-secondary btn-compact search-filter-toggle');
  toggle.type = 'button';
  toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
  toggle.append(iconEl('tune'), el('span', null, active > 0 ? `Filter (${active})` : 'Filter'));
  toggle.addEventListener('click', () => onToggle?.());
  bar.append(toggle);
  if (!open) return bar;

  const body = el('div', 'search-filter-body');
  const set = (key) => (val) => onChange?.(key === 'scope' ? { scope: val, systemId: '', typ: '', dimension: '' } : { ...filters, [key]: val });
  const scopes = [
    { id: 'systems', label: `Systeme & Fachinfos (${counts.systems})`, n: counts.systems },
    { id: 'articles', label: `Viega-Artikel (${counts.articles})`, n: counts.articles },
    { id: 'leitungen', label: `Leitungen (${counts.leitungen || 0})`, n: counts.leitungen || 0 }
  ].filter((entry) => entry.n > 0);
  if (scopes.length > 1) body.append(buildFilterGroup('Bereich', scopes, filters.scope, set('scope')));
  if ((!filters.scope || filters.scope === 'articles') && counts.articles > 0) {
    if (filterOptions.systems.length > 1) body.append(buildFilterGroup('System', filterOptions.systems, filters.systemId, set('systemId')));
    if (filterOptions.types.length > 1) body.append(buildFilterGroup('Typ', filterOptions.types.map((t) => ({ id: t, label: t })), filters.typ, set('typ')));
    if (filterOptions.dimensions.length > 1) body.append(buildFilterGroup('Dimension', filterOptions.dimensions.map((d) => ({ id: d, label: d })), filters.dimension, set('dimension')));
  }
  if (active > 0) {
    const reset = el('button', 'btn-secondary btn-compact', 'Filter zurücksetzen');
    reset.type = 'button';
    reset.addEventListener('click', () => onChange?.({ scope: '', systemId: '', typ: '', dimension: '' }));
    body.append(reset);
  }
  bar.append(body);
  return bar;
}

export function renderSearchView(container, matches, articleMatches, query, callbacks = {}) {
  const leitungMatches = callbacks.leitungMatches || [];
  const filterBar = callbacks.searchFilter && (callbacks.searchFilter.counts.all > 0) ? buildSearchFilterBar(callbacks.searchFilter) : null;
  if (matches.length === 0 && articleMatches.length === 0 && leitungMatches.length === 0) {
    if (!filterBar) return renderStateCard(container, 'empty-state', 'Keine Treffer gefunden', `Für „${query}“ wurden keine passenden Einträge gefunden.`, 'Suche zurücksetzen', callbacks.onReset);
    const empty = el('div');
    renderStateCard(empty, 'empty-state', 'Keine Treffer gefunden', `Für „${query}“ gibt es mit diesen Filtern keine Einträge.`, 'Suche zurücksetzen', callbacks.onReset);
    container.replaceChildren(filterBar, ...empty.childNodes);
    return;
  }
  const fragment = document.createDocumentFragment();
  if (filterBar) fragment.append(filterBar);
  const buildMatchesSection = () => {
    if (matches.length === 0) return null;
    const sec = el('section', 'search-group');
    if (articleMatches.length > 0) sec.append(el('p', 'section-label', 'Systeme & Fachinfos'));
    const grid = el('div', 'card-grid');
    matches.forEach((m) => grid.append(m.type === 'system' ? renderSystemCard(m.system, m.category, m.subcategory, true) : renderEntryCard(m.item, m.category, true)));
    sec.append(grid);
    return sec;
  };
  const buildArticlesSection = () => {
    if (articleMatches.length === 0) return null;
    const sec = el('section', 'search-group');
    sec.append(el('p', 'section-label', 'Viega-Artikel'));
    const host = el('div');
    renderArticleHits(host, articleMatches, callbacks);
    sec.append(host);
    return sec;
  };
  const buildLeitungenSection = () => {
    if (leitungMatches.length === 0) return null;
    const sec = el('section', 'search-group');
    sec.append(el('p', 'section-label', 'Leitungen'));
    const host = el('div');
    renderLeitungHits(host, leitungMatches, callbacks.onCopyLeitung);
    sec.append(host);
    return sec;
  };
  const ordered = /^\d/.test(String(query || '').trim()) ? [buildArticlesSection(), buildLeitungenSection(), buildMatchesSection()] : [buildMatchesSection(), buildLeitungenSection(), buildArticlesSection()];
  ordered.filter(Boolean).forEach((sec) => fragment.append(sec));
  container.replaceChildren(fragment);
}
