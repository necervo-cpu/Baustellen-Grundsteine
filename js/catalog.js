import { sanitizeViegaUrl } from './data.js';
import { sanitizeImageUrl } from './media.js';

const CATALOG_URL = 'data/viega-artikel.json';
const ARTNR_PATTERN = /^\d{6}$/;
const TYPE_ORDER = ['Rohr', 'Bogen 90°', 'Bogen 45°', 'T-Stück', 'Muffe', 'Übergang', 'Reduzierung'];

const isRecord = (v) => Boolean(v && typeof v === 'object' && !Array.isArray(v));
const asText = (v, fallback = '') => (typeof v === 'string' && v.trim() ? v.trim() : fallback);

function buildSearchHaystack(article) {
  return [
    article.artikelnummer,
    article.modell,
    article.system,
    article.systemId,
    article.typ,
    article.bezeichnung,
    article.dimension,
    article.werkstoff_dichtelement,
    article.ve
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

function normalizeArticle(raw) {
  if (!isRecord(raw)) return null;
  const artNr = typeof raw.artikelnummer === 'string'
    ? raw.artikelnummer.trim()
    : (typeof raw.artikelnummer === 'number' ? String(raw.artikelnummer) : '');
  if (!ARTNR_PATTERN.test(artNr)) return null;

  const ve = typeof raw.ve === 'number' && Number.isFinite(raw.ve)
    ? String(raw.ve)
    : asText(raw.ve, '–');

  const article = {
    system: asText(raw.system, 'Viega'),
    systemId: asText(raw.systemId).replace(/[#/]/g, ''),
    typ: asText(raw.typ, 'Sonstiges'),
    bezeichnung: asText(raw.bezeichnung, 'Viega Artikel'),
    modell: asText(raw.modell, '–'),
    artikelnummer: artNr,
    dimension: asText(raw.dimension, '–'),
    werkstoff_dichtelement: asText(raw.werkstoff_dichtelement, '–'),
    ve,
    bild: sanitizeImageUrl(raw.bild),
    katalog_url: sanitizeViegaUrl(raw.katalog_url)
  };
  article._searchText = buildSearchHaystack(article);
  return article;
}

function extractArticleList(raw) {
  if (Array.isArray(raw)) return raw;
  if (isRecord(raw)) {
    if (Array.isArray(raw.articles)) return raw.articles;
    if (Array.isArray(raw.artikel)) return raw.artikel;
    if (Array.isArray(raw.items)) return raw.items;
  }
  throw new Error('Ungültiges Katalogformat in viega-artikel.json');
}

/**
 * Lädt `data/viega-artikel.json` ohne Cache und normalisiert alle Artikel defensiv.
 * @returns {Promise<Array>}
 */
export async function loadCatalogData() {
  const response = await fetch(CATALOG_URL, { cache: 'no-cache' });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const list = extractArticleList(await response.json());
  return list.map(normalizeArticle).filter(Boolean);
}

/**
 * Multi-Token-AND-Suche über alle relevanten Artikelfelder (case-insensitive).
 * @param {Array} articles
 * @param {string} rawQuery
 * @returns {Array}
 */
export function searchArticles(articles, rawQuery) {
  const tokens = String(rawQuery || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0 || !Array.isArray(articles)) return [];

  return articles.filter((article) => {
    const haystack = article._searchText || buildSearchHaystack(article);
    return tokens.every((token) => haystack.includes(token));
  });
}

/**
 * Filtert Artikel exakt nach gesetzten Filter-Chips (`systemId`, `typ`, `dimension`).
 * @param {Array} articles
 * @param {{systemId?: string, typ?: string, dimension?: string}} filters
 * @returns {Array}
 */
export function filterArticles(articles, filters = {}) {
  if (!Array.isArray(articles)) return [];
  const { systemId = '', typ = '', dimension = '' } = filters || {};

  return articles.filter((article) => {
    if (systemId && article.systemId !== systemId) return false;
    if (typ && article.typ !== typ) return false;
    if (dimension && article.dimension !== dimension) return false;
    return true;
  });
}

function parseLeadingNumber(value) {
  const match = String(value || '').match(/\d+(?:[.,]\d+)?/);
  if (!match) return Number.POSITIVE_INFINITY;
  const num = Number.parseFloat(match[0].replace(',', '.'));
  return Number.isFinite(num) ? num : Number.POSITIVE_INFINITY;
}

function compareTypes(a, b) {
  const idxA = TYPE_ORDER.indexOf(a);
  const idxB = TYPE_ORDER.indexOf(b);
  if (idxA !== -1 && idxB !== -1) return idxA - idxB;
  if (idxA !== -1) return -1;
  if (idxB !== -1) return 1;
  return a.localeCompare(b, 'de');
}

function compareDimensions(a, b) {
  const numA = parseLeadingNumber(a);
  const numB = parseLeadingNumber(b);
  if (numA !== numB) return numA - numB;
  return a.localeCompare(b, 'de');
}

/**
 * Liefert verfügbare Filteroptionen (`systems`, `types`, `dimensions`), optional auf ein System begrenzt.
 * @param {Array} articles
 * @param {string|null} lockedSystemId
 * @returns {{systems: Array<{id: string, label: string}>, types: string[], dimensions: string[]}}
 */
export function getFilterOptions(articles, lockedSystemId = null) {
  const list = Array.isArray(articles) ? articles : [];
  const scoped = lockedSystemId ? list.filter((a) => a.systemId === lockedSystemId) : list;

  const systemMap = new Map();
  const typeSet = new Set();
  const dimSet = new Set();

  for (const article of scoped) {
    if (article.systemId && !systemMap.has(article.systemId)) {
      systemMap.set(article.systemId, article.system || article.systemId);
    }
    if (article.typ) typeSet.add(article.typ);
    if (article.dimension && article.dimension !== '–') dimSet.add(article.dimension);
  }

  return {
    systems: Array.from(systemMap, ([id, label]) => ({ id, label })),
    types: Array.from(typeSet).sort(compareTypes),
    dimensions: Array.from(dimSet).sort(compareDimensions)
  };
}

/**
 * Formatiert einen einzelnen Artikel als kopierfähige Textzeile.
 * @param {object} article
 * @returns {string}
 */
export function formatSingleArticleCopy(article) {
  return `${article.bezeichnung} | ${article.dimension} | Viega Art.-Nr. ${article.artikelnummer}`;
}
