const LEITUNGEN_URL = 'data/leitungen.json';
const ALLOWED_SOURCE_HOSTS = new Set(['products.lappgroup.com', 'assets-cdn.helukabel.com', 'www.sentinel-holding.eu']);
const VERLEGEARTEN = {
  innen: 'Innen', aussen: 'Außen', erdreich: 'Erdreich', feucht: 'Feuchte Räume', fest: 'Fest verlegt', beweglich: 'Beweglich'
};

const isRecord = (v) => Boolean(v && typeof v === 'object' && !Array.isArray(v));
const asText = (v, fallback = '') => (typeof v === 'string' && v.trim() ? v.trim() : fallback);
const asTextList = (v) => (Array.isArray(v) ? v.map((x) => asText(x)).filter(Boolean) : []);
const deNumber = (n) => String(n).replace('.', ',');

function sanitizeSourceUrl(raw) {
  try {
    const parsed = new URL(asText(raw));
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return null;
    return ALLOWED_SOURCE_HOSTS.has(parsed.hostname.toLowerCase()) ? parsed.href : null;
  } catch {
    return null;
  }
}

/** Formatiert einen Querschnitt (Zahl) deutsch, z. B. 2.5 -> "2,5 mm²". */
export const formatQuerschnitt = (q) => `${deNumber(q)} mm²`;
/** Formatiert die Aderzahl, z. B. (5, true) -> "5G", (2, false) -> "2x". */
export const formatAdern = (v) => `${v.adern}${v.schutzleiter ? 'G' : 'x'}`;

/** Durchmesser-/Mengenformat für Querschnitt und Aderzahl als Filterwert. */
export const aderFilterValue = (v) => formatAdern(v);
export const querschnittFilterValue = (v) => formatQuerschnitt(v.querschnitt_mm2);

function normalizeTyp(raw) {
  if (!isRecord(raw)) return null;
  const id = asText(raw.id).replace(/[#/]/g, '');
  if (!id) return null;
  const quelle = isRecord(raw.quelle) ? raw.quelle : {};
  return {
    id,
    name: asText(raw.name, id),
    gruppe: asText(raw.gruppe),
    kurzbeschreibung: asText(raw.kurzbeschreibung),
    normen: asTextList(raw.normen),
    einsatz: asText(raw.einsatz, '–'),
    verlegearten: asTextList(raw.verlegearten).filter((k) => VERLEGEARTEN[k]),
    aufbau: asText(raw.aufbau, '–'),
    aderkennzeichnung: asText(raw.aderkennzeichnung, '–'),
    nennspannung: asText(raw.nennspannung, '–'),
    temperatur: asTextList(raw.temperatur),
    biegeradius: asText(raw.biegeradius, '–'),
    brandverhalten: asText(raw.brandverhalten, '–'),
    quelle: { label: asText(quelle.label, 'Herstellerdatenblatt'), url: sanitizeSourceUrl(quelle.url), stand: asText(quelle.stand) }
  };
}

const searchKey = (text) => String(text || '').toLowerCase().replace(/,/g, '.').replace(/\s+/g, ' ').trim();

function normalizeVariante(raw, typById) {
  if (!isRecord(raw)) return null;
  const typ = typById.get(asText(raw.typId));
  const adern = Number(raw.adern);
  const q = Number(raw.querschnitt_mm2);
  if (!typ || !Number.isInteger(adern) || adern < 1 || !Number.isFinite(q) || q <= 0) return null;
  const v = {
    id: asText(raw.id),
    typId: typ.id,
    typName: typ.name,
    bezeichnung: asText(raw.bezeichnung, `${typ.name} ${adern}x${deNumber(q)}`),
    adern,
    schutzleiter: raw.schutzleiter === true,
    querschnitt_mm2: q,
    aussendurchmesser_mm: asText(raw.aussendurchmesser_mm) || null
  };
  const code = formatAdern(v);
  const qs = deNumber(q);
  v._searchText = searchKey([v.bezeichnung, typ.name, typ.gruppe, `${adern}x${qs}`, `${adern}g${qs}`, `${adern} x ${qs}`, `${adern}-adrig`, `${qs} mm²`, code].join(' '));
  return v;
}

/**
 * Lädt `data/leitungen.json` ohne Cache und normalisiert Typen und Varianten defensiv.
 * @returns {Promise<{typen: Array, varianten: Array}>}
 */
export async function loadLeitungenData() {
  const response = await fetch(LEITUNGEN_URL, { cache: 'no-cache' });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const raw = await response.json();
  if (!isRecord(raw) || !Array.isArray(raw.typen) || !Array.isArray(raw.varianten)) throw new Error('Ungültiges Leitungsformat');
  const typen = raw.typen.map(normalizeTyp).filter(Boolean);
  const typById = new Map(typen.map((t) => [t.id, t]));
  const varianten = raw.varianten.map((v) => normalizeVariante(v, typById)).filter(Boolean);
  return { typen, varianten, hinweis: asText(raw.hinweis) };
}

/** Multi-Token-AND-Suche; "5x2,5", "5g2.5" und "nym 5g 2,5" werden gleich behandelt. */
export function searchLeitungen(varianten, rawQuery) {
  const tokens = searchKey(rawQuery).replace(/(\d)\s*([gx])\s*(?=\d)/g, '$1$2').split(' ').filter(Boolean);
  if (tokens.length === 0 || !Array.isArray(varianten)) return [];
  return varianten.filter((v) => {
    const padded = ` ${v._searchText} `;
    return tokens.every((t) => (/^\d+[gx]\d/.test(t) ? padded.includes(` ${t} `) : v._searchText.includes(t)));
  });
}

/** Filtert exakt nach Typ-ID, Aderzahl-Code (z. B. "5G") und Querschnitt-Label (z. B. "2,5 mm²"). */
export function filterLeitungen(varianten, filters = {}) {
  const { typId = '', adern = '', querschnitt = '' } = filters || {};
  return (Array.isArray(varianten) ? varianten : []).filter((v) => (
    (!typId || v.typId === typId) && (!adern || aderFilterValue(v) === adern) && (!querschnitt || querschnittFilterValue(v) === querschnitt)
  ));
}

/** Liefert Filteroptionen; Aderzahl und Querschnitt sind auf den gewählten Typ begrenzt. */
export function getLeitungFilterOptions(data, filters = {}) {
  const scoped = filters.typId ? data.varianten.filter((v) => v.typId === filters.typId) : data.varianten;
  const aderSet = new Map();
  const qSet = new Map();
  scoped.forEach((v) => { aderSet.set(aderFilterValue(v), v.adern); qSet.set(querschnittFilterValue(v), v.querschnitt_mm2); });
  return {
    typen: data.typen.map((t) => ({ id: t.id, label: t.name })),
    adern: [...aderSet].sort((a, b) => a[1] - b[1]).map(([id]) => id),
    querschnitte: [...qSet].sort((a, b) => a[1] - b[1]).map(([id]) => id)
  };
}

export const getVerlegeartLabel = (key) => VERLEGEARTEN[key] || key;

/** Kopierzeile: "NYM-J 5G2,5 | 5-adrig, 2,5 mm² | Ø ca. 11,5 mm". */
export function formatLeitungCopy(v) {
  const d = v.aussendurchmesser_mm ? ` | Ø ca. ${v.aussendurchmesser_mm} mm` : '';
  return `${v.bezeichnung} | ${v.adern}-adrig, ${formatQuerschnitt(v.querschnitt_mm2)}${d}`;
}
