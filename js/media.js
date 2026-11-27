import { sanitizeViegaUrl } from './data.js';

const ALLOWED_IMAGE_HOSTS = new Set([
  'viega.de',
  'www.viega.de',
  'web-assets.viega.com',
  'web-catalog.viega.com',
  'viega.scene7.com',
  'assets.viega.com',
  'media.viega.com'
]);

const LOCAL_IMAGE_PATTERN = /^assets\/images\/(?:[^/]+\/)*[^/.][^/]*\.(?:webp|png|jpe?g|svg|avif)$/i;

const ARTICLE_ICON_MAP = {
  Rohr: 'horizontal_rule',
  'Bogen 90°': 'turn_right',
  'Bogen 45°': 'north_east',
  'T-Stück': 'call_split',
  Muffe: 'join_inner',
  Übergang: 'sync_alt',
  Reduzierung: 'compress',
  'Bogen 90° IG': 'turn_right',
  'Bogen 90° AG': 'turn_right',
  'Bogen 90° I/A': 'turn_right',
  'Bogen 45° I/A': 'north_east',
  Überbogen: 'u_turn_right',
  'T-Stück reduziert': 'alt_route',
  'T-Stück IG': 'call_split',
  'T-Stück AG': 'call_split',
  'Verschraubung flachdichtend': 'settings_input_component',
  Schiebemuffe: 'swap_horiz',
  'Verschraubung flachdichtend IG': 'settings_input_component',
  'Verschraubung flachdichtend AG': 'settings_input_component',
  Wandscheibe: 'wall_art',
  Verschlusskappe: 'stop_circle',
  Stopfen: 'radio_button_checked'
};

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

/**
 * Validiert Bild-URLs strikt: lokale relative Pfade unter `assets/images/` oder `https:`-URLs auf Viega-Hosts.
 * @param {unknown} raw
 * @returns {string|null}
 */
export function sanitizeImageUrl(raw) {
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  if (!value) return null;

  if (!value.includes('://') && !value.startsWith('//')) {
    if (value.includes('..') || value.includes('\\') || /[?#\s]/.test(value)) return null;
    return LOCAL_IMAGE_PATTERN.test(value) ? value : null;
  }

  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return null;
    if (!ALLOWED_IMAGE_HOSTS.has(parsed.hostname.toLowerCase())) return null;
    return parsed.href;
  } catch {
    return null;
  }
}

/**
 * Mappt einen Fitting-Typ auf ein passendes Material-Symbol-Icon.
 * @param {string} typ
 * @returns {string}
 */
export function getArticleFallbackIcon(typ) {
  return ARTICLE_ICON_MAP[typ] || 'plumbing';
}

/**
 * Erzeugt ein Produkt-Thumbnail mit sicherem Lazy-Image und automatischem Icon-Fallback bei Ladefehlern.
 * @param {{src?: string|null, alt?: string, fallbackIcon?: string, variant?: string, onOpen?: Function}} options
 * @returns {HTMLElement}
 */
export function createProductThumb({ src, alt = '', fallbackIcon = 'plumbing', variant = 'article', onOpen } = {}) {
  const isInteractive = typeof onOpen === 'function';
  const wrapper = el(isInteractive ? 'button' : 'div', `product-thumb product-thumb--${variant}`);
  if (isInteractive) {
    wrapper.type = 'button';
    wrapper.disabled = true;
    wrapper.addEventListener('click', () => {
      if (wrapper.classList.contains('has-image')) onOpen();
    });
  }

  wrapper.append(iconEl(fallbackIcon || 'plumbing', 'product-thumb-fallback'));

  const safeSrc = sanitizeImageUrl(src);
  if (!safeSrc) return wrapper;

  const img = el('img', 'product-thumb-img');
  img.loading = 'lazy';
  img.decoding = 'async';
  img.alt = alt || '';
  img.referrerPolicy = 'no-referrer';

  const handleLoad = () => {
    if (img.naturalWidth > 0) {
      wrapper.classList.add('has-image');
      if (isInteractive) {
        wrapper.disabled = false;
        wrapper.setAttribute('aria-label', alt ? `${alt} vergrößern` : 'Produktbild vergrößern');
      }
      return;
    }
    handleError();
  };

  const handleError = () => {
    img.remove();
    wrapper.classList.remove('has-image');
    if (isInteractive) {
      wrapper.disabled = true;
      wrapper.removeAttribute('aria-label');
    }
  };

  img.addEventListener('load', handleLoad);
  img.addEventListener('error', handleError);
  img.src = safeSrc;
  wrapper.append(img);

  if (img.complete) {
    if (img.naturalWidth > 0) handleLoad();
    else handleError();
  }

  return wrapper;
}

/**
 * Rendert die Produktbild-Lightbox in den übergebenen Dialog-Container.
 * @param {HTMLElement} container
 * @param {{src?: string|null, title?: string, dimension?: string, artikelnummer?: string, katalog_url?: string|null, fallbackIcon?: string}} payload
 * @param {Function} onClose
 */
export function renderLightbox(container, payload = {}, onClose) {
  const titleText = payload.title || 'Produktansicht';
  const dialog = el('div', 'lightbox-dialog');

  const header = el('div', 'lightbox-header');
  const title = el('h2', 'lightbox-title', titleText);
  title.id = 'lightbox-title';
  const closeBtn = el('button', 'icon-btn');
  closeBtn.type = 'button';
  closeBtn.setAttribute('aria-label', 'Großansicht schließen');
  closeBtn.append(iconEl('close'));
  closeBtn.addEventListener('click', () => onClose?.());
  header.append(title, closeBtn);

  const stage = el('div', 'lightbox-stage');
  const fallback = iconEl(payload.fallbackIcon || 'plumbing', 'product-thumb-fallback');
  const safeSrc = sanitizeImageUrl(payload.src);
  if (safeSrc) {
    const img = el('img');
    img.decoding = 'async';
    img.alt = titleText;
    img.referrerPolicy = 'no-referrer';
    const showFallback = () => {
      img.remove();
      if (!fallback.isConnected) stage.append(fallback);
    };
    img.addEventListener('error', showFallback);
    img.addEventListener('load', () => { if (img.naturalWidth === 0) showFallback(); });
    img.src = safeSrc;
    stage.append(img);
    if (img.complete && img.naturalWidth === 0) showFallback();
  } else {
    stage.append(fallback);
  }

  const caption = el('div', 'lightbox-caption');
  const meta = el('div', 'lightbox-meta');
  if (payload.dimension && payload.dimension !== '–') meta.append(el('span', null, `Dimension: ${payload.dimension}`));
  if (payload.artikelnummer) meta.append(el('code', 'artnr-code', `Viega Art.-Nr. ${payload.artikelnummer}`));
  if (meta.childElementCount > 0) caption.append(meta);

  const safeCatalogUrl = sanitizeViegaUrl(payload.katalog_url);
  if (safeCatalogUrl) {
    const link = el('a', 'btn-secondary btn-compact');
    link.href = safeCatalogUrl;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.append(iconEl('open_in_new'), el('span', null, 'Auf viega.de öffnen'));
    caption.append(link);
  }

  dialog.append(header, stage);
  if (caption.childElementCount > 0) dialog.append(caption);
  container.replaceChildren(dialog);
}
