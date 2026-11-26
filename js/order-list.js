const ORDER_STORAGE_KEY = 'bg-order-list';
const ARTNR_PATTERN = /^\d{6}$/;
const MIN_QTY = 1;
const MAX_QTY = 999;

const isRecord = (v) => Boolean(v && typeof v === 'object' && !Array.isArray(v));
const clampQty = (value) => Math.min(MAX_QTY, Math.max(MIN_QTY, Math.trunc(value)));

function normalizeOrderEntry(raw) {
  if (!isRecord(raw)) return null;
  const artNr = typeof raw.artikelnummer === 'string' ? raw.artikelnummer.trim() : '';
  const bezeichnung = typeof raw.bezeichnung === 'string' ? raw.bezeichnung.trim() : '';
  const dimension = typeof raw.dimension === 'string' ? raw.dimension.trim() : '';
  const qty = Number(raw.qty);

  if (!ARTNR_PATTERN.test(artNr) || !bezeichnung || !dimension) return null;
  if (!Number.isInteger(qty) || qty < MIN_QTY || qty > MAX_QTY) return null;

  return {
    artikelnummer: artNr,
    bezeichnung,
    dimension,
    system: typeof raw.system === 'string' ? raw.system.trim() : '',
    qty
  };
}

function readOrderStorage() {
  try {
    const raw = window.localStorage.getItem(ORDER_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set();
    const items = [];
    for (const entry of parsed) {
      const normalized = normalizeOrderEntry(entry);
      if (normalized && !seen.has(normalized.artikelnummer)) {
        seen.add(normalized.artikelnummer);
        items.push(normalized);
      }
    }
    return items;
  } catch {
    return [];
  }
}

function writeOrderStorage(items) {
  try {
    window.localStorage.setItem(ORDER_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Storage im privaten Modus oder restriktiven Kontext nicht verfügbar
  }
}

let cachedItems = null;

function ensureLoaded() {
  if (cachedItems === null) cachedItems = readOrderStorage();
  return cachedItems;
}

/**
 * Gibt eine Kopie aller gespeicherten Bestelllisten-Einträge zurück.
 * @returns {Array}
 */
export function getOrderItems() {
  return ensureLoaded().map((item) => ({ ...item }));
}

/**
 * Liefert die Gesamtstückzahl über alle Einträge der Bestellliste.
 * @returns {number}
 */
export function getOrderTotalCount() {
  return ensureLoaded().reduce((sum, item) => sum + item.qty, 0);
}

/**
 * Fügt einen Artikel zur Bestellliste hinzu oder erhöht dessen Menge.
 * @param {object} article
 * @param {number} delta
 * @returns {Array}
 */
export function addOrderItem(article, delta = 1) {
  if (!isRecord(article)) return getOrderItems();
  const artNr = typeof article.artikelnummer === 'string' ? article.artikelnummer.trim() : '';
  const bezeichnung = typeof article.bezeichnung === 'string' ? article.bezeichnung.trim() : '';
  const dimension = typeof article.dimension === 'string' ? article.dimension.trim() : '';
  const step = Number.isFinite(Number(delta)) ? Math.trunc(Number(delta)) : 1;

  if (!ARTNR_PATTERN.test(artNr) || !bezeichnung || !dimension) return getOrderItems();

  const items = ensureLoaded();
  const existing = items.find((entry) => entry.artikelnummer === artNr);
  if (existing) {
    const nextQty = existing.qty + step;
    if (nextQty <= 0) return removeOrderItem(artNr);
    existing.qty = clampQty(nextQty);
  } else if (step > 0) {
    items.push({
      artikelnummer: artNr,
      bezeichnung,
      dimension,
      system: typeof article.system === 'string' ? article.system.trim() : '',
      qty: clampQty(step)
    });
  }

  writeOrderStorage(items);
  return getOrderItems();
}

/**
 * Setzt die Menge eines Artikels (1..999) oder entfernt ihn bei <= 0.
 * @param {string} artikelnummer
 * @param {number} qty
 * @returns {Array}
 */
export function setOrderQty(artikelnummer, qty) {
  const artNr = String(artikelnummer || '').trim();
  const parsed = Number(qty);
  if (!ARTNR_PATTERN.test(artNr) || !Number.isFinite(parsed)) return getOrderItems();

  const nextQty = Math.trunc(parsed);
  if (nextQty <= 0) return removeOrderItem(artNr);

  const items = ensureLoaded();
  const existing = items.find((entry) => entry.artikelnummer === artNr);
  if (!existing) return getOrderItems();

  existing.qty = clampQty(nextQty);
  writeOrderStorage(items);
  return getOrderItems();
}

/**
 * Entfernt einen Artikel anhand der 6-stelligen Artikelnummer.
 * @param {string} artikelnummer
 * @returns {Array}
 */
export function removeOrderItem(artikelnummer) {
  const artNr = String(artikelnummer || '').trim();
  const items = ensureLoaded().filter((entry) => entry.artikelnummer !== artNr);
  cachedItems = items;
  writeOrderStorage(items);
  return getOrderItems();
}

/**
 * Leert die gesamte Bestellliste.
 * @returns {Array}
 */
export function clearOrderList() {
  cachedItems = [];
  writeOrderStorage(cachedItems);
  return [];
}

/**
 * Formatiert die gesamte Bestellliste als kopierbare Textliste.
 * @returns {string}
 */
export function formatOrderListText() {
  const items = ensureLoaded();
  const lines = ['Baustellen-Grundsteine – Viega Bestellliste', ''];
  items.forEach((item) => {
    lines.push(`${item.qty}x | ${item.bezeichnung} | ${item.dimension} | Viega Art.-Nr. ${item.artikelnummer}`);
  });
  return lines.join('\n');
}

function fallbackCopyText(text) {
  try {
    const area = document.createElement('textarea');
    area.value = String(text);
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.left = '-9999px';
    area.style.top = '0';
    area.style.opacity = '0';
    document.body.append(area);
    area.focus();
    area.select();
    area.setSelectionRange(0, area.value.length);
    const copied = document.execCommand('copy');
    area.remove();
    return Boolean(copied);
  } catch {
    return false;
  }
}

/**
 * Kopiert Text defensiv über Clipboard-API oder Textarea-Fallback in die Zwischenablage.
 * @param {string} text
 * @returns {Promise<boolean>}
 */
export async function copyToClipboard(text) {
  const value = String(text ?? '');
  if (!value) return false;
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // Fallback über versteckte Textarea versuchen
  }
  return fallbackCopyText(value);
}
