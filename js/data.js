import { sanitizeImageUrl } from './media.js';

const DATA_URL = 'data/content.json';
const DEFAULT_TITLE = 'Baustellen-Grundsteine';
const DEFAULT_SUBTITLE = 'Schnellreferenz für die Baustelle';
const ALLOWED_VIEGA_HOSTS = new Set(['viega.de', 'www.viega.de']);

const isRecord = (v) => Boolean(v && typeof v === 'object' && !Array.isArray(v));
const asText = (v, fallback = '') => (typeof v === 'string' && v.trim() ? v.trim() : fallback);
const asStringArray = (v) => (Array.isArray(v) ? v.map((entry) => asText(entry)).filter(Boolean) : []);

/**
 * Validiert externe Viega-Quellen-URLs strikt (nur https und viega.de / www.viega.de).
 * @param {unknown} raw
 * @returns {string|null}
 */
export function sanitizeViegaUrl(raw) {
  const value = asText(raw);
  if (!value) return null;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return null;
    if (!ALLOWED_VIEGA_HOSTS.has(parsed.hostname.toLowerCase())) return null;
    return parsed.href;
  } catch {
    return null;
  }
}

function normalizeItem(raw) {
  if (!isRecord(raw)) return null;
  const specs = Array.isArray(raw.specs)
    ? raw.specs.filter(isRecord).map((s) => ({ label: asText(s.label, 'Angabe'), value: asText(s.value, '–') }))
    : [];
  return {
    id: asText(raw.id, 'eintrag'),
    title: asText(raw.title, 'Ohne Titel'),
    subtitle: asText(raw.subtitle),
    summary: asText(raw.summary),
    icon: asText(raw.icon, 'article'),
    status: asText(raw.status, 'Vorlage – Detaildaten folgen'),
    tags: asStringArray(raw.tags),
    specs
  };
}

function normalizeSystem(raw) {
  if (!isRecord(raw)) return null;
  const id = asText(raw.id).replace(/[#/]/g, '');
  if (!id) return null;
  const materials = isRecord(raw.materials) ? raw.materials : {};
  const applications = isRecord(raw.applications) ? raw.applications : {};
  const sealing = isRecord(raw.sealingAndMarking) ? raw.sealingAndMarking : {};
  const operating = isRecord(raw.operatingConditions) ? raw.operatingConditions : {};
  const source = isRecord(raw.source) ? raw.source : {};
  const potableWaterAllowed = raw.potableWaterAllowed === true;

  return {
    id,
    name: asText(raw.name, asText(raw.title, id)),
    shortDescription: asText(raw.shortDescription, asText(raw.summary)),
    icon: asText(raw.icon, 'plumbing'),
    bild: sanitizeImageUrl(raw.bild),
    potableWaterAllowed,
    potableWaterBadge: asText(
      raw.potableWaterBadge,
      potableWaterAllowed ? 'Trinkwasser geeignet' : 'Nicht für Trinkwasser'
    ),
    materials: { pipe: asText(materials.pipe, '–'), fitting: asText(materials.fitting, '–') },
    applications: { allowed: asStringArray(applications.allowed), excluded: asStringArray(applications.excluded) },
    dimensions: asText(raw.dimensions, '–'),
    sealingAndMarking: {
      sealingElement: asText(sealing.sealingElement, '–'),
      marking: asText(sealing.marking, '–'),
      scContur: asText(sealing.scContur, '–')
    },
    operatingConditions: {
      maxPressure: asText(operating.maxPressure, '–'),
      maxTemperature: asText(operating.maxTemperature, '–')
    },
    siteNotes: asStringArray(raw.siteNotes),
    tags: asStringArray(raw.tags),
    source: {
      label: asText(source.label, 'Viega-Produktseite öffnen'),
      url: sanitizeViegaUrl(source.url),
      datasheetUrl: sanitizeViegaUrl(source.datasheetUrl)
    }
  };
}

function normalizeSubcategory(raw) {
  if (!isRecord(raw)) return null;
  const id = asText(raw.id).replace(/[#/]/g, '');
  if (!id) return null;
  return {
    id,
    title: asText(raw.title, id),
    subtitle: asText(raw.subtitle),
    icon: asText(raw.icon, 'category'),
    systems: Array.isArray(raw.systems) ? raw.systems.map(normalizeSystem).filter(Boolean) : []
  };
}

function normalizeCategory(raw) {
  if (!isRecord(raw)) return null;
  const id = asText(raw.id).replace(/[#/]/g, '');
  if (!id) return null;
  return {
    id,
    title: asText(raw.title, id),
    subtitle: asText(raw.subtitle),
    description: asText(raw.description),
    icon: asText(raw.icon, 'folder'),
    items: Array.isArray(raw.items) ? raw.items.map(normalizeItem).filter(Boolean) : [],
    subcategories: Array.isArray(raw.subcategories) ? raw.subcategories.map(normalizeSubcategory).filter(Boolean) : []
  };
}

function validateContent(raw) {
  if (!isRecord(raw) || !Array.isArray(raw.categories)) {
    throw new Error('Ungültiges Datenformat in content.json');
  }
  return {
    appTitle: asText(raw.appTitle, DEFAULT_TITLE),
    appSubtitle: asText(raw.appSubtitle, DEFAULT_SUBTITLE),
    categories: raw.categories.map(normalizeCategory).filter(Boolean)
  };
}

/**
 * Lädt `data/content.json` ohne Cache und normalisiert alle Inhalte defensiv.
 * @returns {Promise<{appTitle: string, appSubtitle: string, categories: Array}>}
 */
export async function loadContentData() {
  const response = await fetch(DATA_URL, { cache: 'no-cache' });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return validateContent(await response.json());
}

function decodeSegment(segment) {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/**
 * Sucht ein System anhand von Kategorie-ID und System-ID innerhalb von `subcategories`.
 * @param {Array} categories
 * @param {string} catId
 * @param {string} systemId
 * @returns {{category: object, subcategory: object, system: object}|null}
 */
export function findSystemByRoute(categories, catId, systemId) {
  if (!Array.isArray(categories) || !catId || !systemId) return null;
  const category = categories.find((cat) => cat.id === catId);
  if (!category) return null;
  for (const subcategory of category.subcategories) {
    const system = subcategory.systems.find((sys) => sys.id === systemId);
    if (system) return { category, subcategory, system };
  }
  return null;
}

/**
 * Löst den URL-Hash auf `#start`, `#<catId>` oder `#<catId>/<systemId>` auf.
 * @param {string} hash
 * @param {Array} categories
 * @returns {{type: 'start'|'category'|'system', catId: string, systemId: string|null}}
 */
export function resolveRoute(hash, categories) {
  const clean = String(hash || '').replace(/^#/, '').trim();
  if (!clean || clean === 'start') return { type: 'start', catId: 'start', systemId: null };

  const [catId, systemId = null] = clean.split('/').filter(Boolean).map(decodeSegment);
  const category = Array.isArray(categories) ? categories.find((cat) => cat.id === catId) : null;
  if (!category) return { type: 'start', catId: 'start', systemId: null };

  if (systemId && findSystemByRoute(categories, category.id, systemId)) {
    return { type: 'system', catId: category.id, systemId };
  }
  return { type: 'category', catId: category.id, systemId: null };
}

/**
 * Zählt die Einträge bzw. Systeme einer Kategorie samt passender Einheit.
 * @param {object} cat
 * @returns {{count: number, unit: string}}
 */
export function countCategoryEntries(cat) {
  const subcategories = Array.isArray(cat?.subcategories) ? cat.subcategories : [];
  const items = Array.isArray(cat?.items) ? cat.items : [];
  if (subcategories.length > 0 && items.length === 0) {
    const count = subcategories.reduce((sum, sub) => sum + sub.systems.length, 0);
    return { count, unit: count === 1 ? 'System' : 'Systeme' };
  }
  const count = items.length;
  return { count, unit: count === 1 ? 'Eintrag' : 'Einträge' };
}

function collectSystemSearchFields(cat, sub, sys) {
  const { materials, applications, sealingAndMarking: seal, operatingConditions: op } = sys;
  return [
    cat.title, cat.subtitle, sub.title, sub.subtitle,
    sys.name, sys.shortDescription, sys.potableWaterBadge,
    materials.pipe, materials.fitting,
    ...applications.allowed, ...applications.excluded,
    sys.dimensions, seal.sealingElement, seal.marking, seal.scContur,
    op.maxPressure, op.maxTemperature, ...sys.siteNotes, ...sys.tags
  ];
}

/**
 * Durchsucht alle Items und Systeme per Multi-Token-AND-Suche über alle relevanten Fachfelder.
 * @param {Array} categories
 * @param {string} rawQuery
 * @returns {Array}
 */
export function collectMatches(categories, rawQuery) {
  const tokens = String(rawQuery || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0 || !Array.isArray(categories)) return [];
  const results = [];

  for (const cat of categories) {
    for (const item of cat.items || []) {
      const fields = [cat.title, cat.subtitle, item.title, item.subtitle, item.summary, ...(item.tags || [])];
      (item.specs || []).forEach((s) => fields.push(s.label, s.value));
      const text = fields.join(' ').toLowerCase();
      if (tokens.every((token) => text.includes(token))) {
        results.push({ type: 'item', category: cat, item });
      }
    }
    for (const sub of cat.subcategories || []) {
      for (const sys of sub.systems || []) {
        const text = collectSystemSearchFields(cat, sub, sys).join(' ').toLowerCase();
        if (tokens.every((token) => text.includes(token))) {
          results.push({ type: 'system', category: cat, subcategory: sub, system: sys });
        }
      }
    }
  }
  return results;
}
