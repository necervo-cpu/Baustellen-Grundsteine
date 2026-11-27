import { buildFilterGroup } from './catalog-views.js';
import { filterLeitungen, getLeitungFilterOptions, formatQuerschnitt, formatAdern, getVerlegeartLabel } from './leitungen.js';

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
};
const iconEl = (name) => {
  const icon = el('span', 'material-symbols-rounded', name);
  icon.setAttribute('aria-hidden', 'true');
  return icon;
};

function copyBtn(variante, onCopy) {
  const btn = el('button', 'btn-secondary btn-compact');
  btn.type = 'button';
  btn.setAttribute('aria-label', `${variante.bezeichnung} kopieren`);
  btn.append(iconEl('content_copy'), el('span', null, 'Kopieren'));
  btn.addEventListener('click', () => onCopy?.(variante));
  return btn;
}

const durchmesserText = (v) => (v.aussendurchmesser_mm ? `ca. ${v.aussendurchmesser_mm} mm` : '–');

function buildVariantTable(list, onCopy) {
  const wrap = el('div', 'article-table-wrap');
  const table = el('table', 'article-table');
  const headRow = el('tr');
  ['Bezeichnung', 'Typ', 'Adern', 'Querschnitt', 'Außen-Ø', 'Aktion'].forEach((t) => { const th = el('th', null, t); th.scope = 'col'; headRow.append(th); });
  const thead = el('thead'); thead.append(headRow);
  const tbody = el('tbody');
  list.forEach((v) => {
    const tr = el('tr');
    const name = el('td'); name.append(el('div', 'article-cell-primary', v.bezeichnung));
    const act = el('td'); act.append(copyBtn(v, onCopy));
    tr.append(name, el('td', null, v.typName), el('td', null, `${formatAdern(v)} (${v.adern}-adrig)`), el('td', null, formatQuerschnitt(v.querschnitt_mm2)), el('td', null, durchmesserText(v)), act);
    tbody.append(tr);
  });
  table.append(thead, tbody);
  wrap.append(table);
  return wrap;
}

function buildVariantCards(list, onCopy) {
  const box = el('div', 'article-card-list');
  list.forEach((v) => {
    const card = el('article', 'article-card');
    const top = el('div', 'article-card-top');
    top.append(el('span', 'article-card-meta', v.typName));
    card.append(
      top,
      el('h3', 'article-card-title', v.bezeichnung),
      el('p', 'article-card-meta', `${v.adern}-adrig${v.schutzleiter ? ' mit Schutzleiter' : ' ohne Schutzleiter'} · ${formatQuerschnitt(v.querschnitt_mm2)} · Außen-Ø ${durchmesserText(v)}`),
      copyBtn(v, onCopy)
    );
    box.append(card);
  });
  return box;
}

/** Rendert die Trefferliste (Tabelle + Karten) für Leitungsvarianten. */
export function renderLeitungHits(container, list, onCopy) {
  const fragment = document.createDocumentFragment();
  fragment.append(el('p', 'catalog-meta', `${list.length} Leitungen`), buildVariantTable(list, onCopy), buildVariantCards(list, onCopy));
  container.replaceChildren(fragment);
}

function buildTypInfo(typ) {
  const card = el('article', 'detail-card detail-card--full');
  const header = el('div', 'detail-card-header');
  header.append(iconEl('cable'), el('h2', 'detail-card-title', `${typ.name} – ${typ.gruppe}`));
  card.append(header, el('p', 'entry-card-summary', typ.kurzbeschreibung));
  const rows = [
    ['Einsatz', typ.einsatz],
    ['Verlegearten', typ.verlegearten.map(getVerlegeartLabel).join(' · ') || '–'],
    ['Aufbau', typ.aufbau],
    ['Aderkennzeichnung', typ.aderkennzeichnung],
    ['Nennspannung', typ.nennspannung],
    ['Temperatur', typ.temperatur.join(' · ') || '–'],
    ['Biegeradius', typ.biegeradius],
    ['Brandverhalten', typ.brandverhalten],
    ['Normen', typ.normen.join(', ') || '–']
  ];
  const dl = el('dl', 'spec-list');
  rows.forEach(([label, value]) => { const r = el('div', 'spec-row'); r.append(el('dt', 'spec-label', label), el('dd', 'spec-value', value)); dl.append(r); });
  card.append(dl);
  if (typ.quelle.url) {
    const link = el('a', 'btn-secondary btn-compact');
    link.href = typ.quelle.url; link.target = '_blank'; link.rel = 'noopener noreferrer';
    link.append(iconEl('open_in_new'), el('span', null, `Quelle: ${typ.quelle.label}${typ.quelle.stand ? ` (${typ.quelle.stand})` : ''}`));
    card.append(link);
  } else {
    card.append(el('p', 'catalog-meta', `Quelle: ${typ.quelle.label}`));
  }
  return card;
}

function buildTypOverview(data, onSelect) {
  const grid = el('div', 'card-grid');
  data.typen.forEach((typ) => {
    const card = el('button', 'entry-card');
    card.type = 'button';
    const count = data.varianten.filter((v) => v.typId === typ.id).length;
    card.append(el('h3', 'entry-card-title', typ.name), el('p', 'entry-card-summary', typ.kurzbeschreibung), el('p', 'catalog-meta', `${typ.gruppe} · ${count} Varianten`));
    card.addEventListener('click', () => onSelect(typ.id));
    grid.append(card);
  });
  return grid;
}

/**
 * Rendert den Leitungs-Reiter: Filter-Chips, Typkarten bzw. Typ-Hinweise und Variantenliste.
 * @param {HTMLElement} container
 * @param {{data: object|null, error: boolean, filters: object, onFilterChange: Function, onCopy: Function, onRetry: Function}} ctx
 */
export function renderLeitungenSection(container, ctx) {
  if (ctx.error || !ctx.data) {
    const err = el('div', 'error-state');
    err.append(el('p', null, 'Leitungsdaten konnten nicht geladen werden'), el('p', null, 'Die übrigen Inhalte bleiben nutzbar.'));
    if (ctx.onRetry) { const b = el('button', 'btn-secondary', 'Erneut laden'); b.type = 'button'; b.addEventListener('click', ctx.onRetry); err.append(b); }
    container.replaceChildren(err);
    return;
  }
  const { data, filters, onFilterChange } = ctx;
  const options = getLeitungFilterOptions(data, filters);
  const valid = (list, v) => (list.includes(v) ? v : '');
  const f = { typId: filters.typId, adern: valid(options.adern, filters.adern), querschnitt: valid(options.querschnitte, filters.querschnitt) };
  const change = (next) => onFilterChange?.(next);

  const fragment = document.createDocumentFragment();
  const toolbar = el('div', 'catalog-toolbar');
  toolbar.append(buildFilterGroup('Leitungstyp', options.typen, f.typId, (id) => change({ typId: id, adern: '', querschnitt: '' })));
  toolbar.append(buildFilterGroup('Adern', options.adern.map((a) => ({ id: a, label: a })), f.adern, (id) => change({ ...f, adern: id })));
  toolbar.append(buildFilterGroup('Querschnitt', options.querschnitte.map((q) => ({ id: q, label: q })), f.querschnitt, (id) => change({ ...f, querschnitt: id })));
  fragment.append(toolbar);

  const hasFilter = Boolean(f.typId || f.adern || f.querschnitt);
  const selectedTyp = data.typen.find((t) => t.id === f.typId);
  if (selectedTyp) fragment.append(buildTypInfo(selectedTyp));
  if (!hasFilter) {
    fragment.append(el('p', 'catalog-meta', `${data.typen.length} Leitungstypen · ${data.varianten.length} Varianten – Typ wählen oder Adern/Querschnitt filtern`), buildTypOverview(data, (id) => change({ typId: id, adern: '', querschnitt: '' })));
    if (data.hinweis) fragment.append(el('p', 'catalog-meta', data.hinweis));
  } else {
    const list = filterLeitungen(data.varianten, f);
    if (list.length === 0) {
      const empty = el('div', 'empty-state');
      empty.append(el('p', null, 'Keine passenden Leitungen gefunden'), el('p', null, 'Passe die Filter an oder setze sie zurück.'));
      fragment.append(empty);
    } else {
      const host = el('div');
      renderLeitungHits(host, list, ctx.onCopy);
      fragment.append(host);
    }
  }
  container.replaceChildren(fragment);
}
