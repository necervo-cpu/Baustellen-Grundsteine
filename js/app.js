import { loadContentData, resolveRoute, findSystemByRoute, collectMatches } from './data.js';
import { loadCatalogData, searchArticles, filterArticles, getFilterOptions, formatSingleArticleCopy } from './catalog.js';
import { loadLeitungenData, searchLeitungen, formatLeitungCopy } from './leitungen.js';
import { getOrderItems, getOrderTotalCount, addOrderItem, setOrderQty, removeOrderItem, clearOrderList, formatOrderListText, copyToClipboard } from './order-list.js';
import { renderStateCard, renderStartView, renderCategoryView, renderSystemDetailView, renderSearchView } from './views.js';
import { renderOrderPanel } from './catalog-views.js';
import { renderLightbox } from './media.js';

const THEME_KEY = 'bg-theme';
const DEFAULT_TITLE = 'Baustellen-Grundsteine';
const DEFAULT_SUBTITLE = 'Schnellreferenz für die Baustelle';
const START_ROUTE = { type: 'start', catId: 'start', systemId: null };

const state = {
  data: null, articles: [], catalogError: false, leitungen: null, leitungenError: false,
  leitungFilters: { typId: '', adern: '', querschnitt: '' }, route: START_ROUTE,
  categoryTab: 'overview', detailTab: 'specs',
  filters: { systemId: '', typ: '', dimension: '' },
  searchFilters: { scope: '', systemId: '', typ: '', dimension: '' },
  searchFiltersOpen: null,
  orderOpen: false, lightboxOpen: false, toastTimer: null,
  lastFocused: null, lightboxLastFocused: null
};
const dom = {};

const readStoredTheme = () => { try { const v = window.localStorage.getItem(THEME_KEY); return v === 'dark' || v === 'light' ? v : null; } catch { return null; } };
const writeStoredTheme = (t) => { try { window.localStorage.setItem(THEME_KEY, t); } catch {} };
const getSystemTheme = () => (window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark');

function applyTheme(theme) {
  const active = theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = active;
  document.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
    btn.setAttribute('aria-label', active === 'dark' ? 'Zum hellen Design wechseln' : 'Zum dunklen Design wechseln');
    const icon = btn.querySelector('[data-theme-icon]');
    const label = btn.querySelector('[data-theme-label]');
    if (icon) icon.textContent = active === 'dark' ? 'light_mode' : 'dark_mode';
    if (label) label.textContent = active === 'dark' ? 'Hell' : 'Dunkel';
  });
}

function initTheme() {
  applyTheme(readStoredTheme() || getSystemTheme());
  document.querySelectorAll('[data-theme-toggle]').forEach((btn) => btn.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
    writeStoredTheme(next);
    applyTheme(next);
  }));
  window.matchMedia?.('(prefers-color-scheme: light)').addEventListener?.('change', (e) => {
    if (!readStoredTheme()) applyTheme(e.matches ? 'light' : 'dark');
  });
}

function showToast(message) {
  if (!dom.appToast) return;
  if (state.toastTimer) window.clearTimeout(state.toastTimer);
  dom.appToast.textContent = message;
  dom.appToast.hidden = false;
  state.toastTimer = window.setTimeout(() => { dom.appToast.hidden = true; state.toastTimer = null; }, 2400);
}

function syncOrderBadges() {
  const count = getOrderTotalCount();
  document.querySelectorAll('[data-order-count]').forEach((badge) => { badge.textContent = String(count); badge.hidden = count === 0; });
}

const getArticleQty = (artNr) => getOrderItems().find((i) => i.artikelnummer === artNr)?.qty || 0;

function renderOrderDrawer() {
  if (!dom.orderPanel || !state.orderOpen) return;
  const refresh = () => { syncOrderBadges(); renderOrderDrawer(); renderCurrentView(); };
  renderOrderPanel(dom.orderPanel, {
    items: getOrderItems(),
    onQtyChange: (artNr, qty) => { setOrderQty(artNr, qty); refresh(); },
    onRemove: (artNr) => { removeOrderItem(artNr); refresh(); },
    onClear: () => { clearOrderList(); refresh(); showToast('Bestellliste geleert'); },
    onCopyAll: async () => showToast((await copyToClipboard(formatOrderListText())) ? 'Bestellliste kopiert' : 'Kopieren fehlgeschlagen'),
    onClose: () => toggleOrderPanel(false)
  });
}

function setOverlayVisible(open, focusKey, backdrop, container, onShow) {
  if (backdrop) backdrop.hidden = !open;
  if (container) container.hidden = !open;
  if (open) {
    state[focusKey] = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    onShow?.();
    container?.querySelector('button')?.focus();
  } else {
    if (state[focusKey]?.isConnected) state[focusKey].focus();
    state[focusKey] = null;
  }
}

function toggleOrderPanel(forceState) {
  const next = typeof forceState === 'boolean' ? forceState : !state.orderOpen;
  if (next === state.orderOpen) return;
  state.orderOpen = next;
  setOverlayVisible(next, 'lastFocused', dom.orderBackdrop, dom.orderPanel, renderOrderDrawer);
}

function openLightbox(payload) {
  if (!dom.imageLightbox || !payload) return;
  state.lightboxOpen = true;
  setOverlayVisible(true, 'lightboxLastFocused', dom.lightboxBackdrop, dom.imageLightbox, () => renderLightbox(dom.imageLightbox, payload, closeLightbox));
}

function closeLightbox() {
  if (!state.lightboxOpen) return;
  state.lightboxOpen = false;
  setOverlayVisible(false, 'lightboxLastFocused', dom.lightboxBackdrop, dom.imageLightbox);
  dom.imageLightbox?.replaceChildren();
}

const leitungCopyHandler = async (v) => showToast((await copyToClipboard(formatLeitungCopy(v))) ? 'Leitung kopiert' : 'Kopieren fehlgeschlagen');

const articleActionCallbacks = () => ({
  getQty: getArticleQty,
  onOpenImage: (payload) => openLightbox(payload),
  onCopy: async (article) => showToast((await copyToClipboard(formatSingleArticleCopy(article))) ? 'Artikel kopiert' : 'Kopieren fehlgeschlagen'),
  onAdd: (article) => {
    addOrderItem(article, 1); syncOrderBadges();
    if (state.orderOpen) renderOrderDrawer();
    renderCurrentView(); showToast('Zur Bestellliste hinzugefügt');
  }
});

function buildCatalogCtx(lockedSystemId, activeTab, onTabChange) {
  const effectiveFilters = lockedSystemId ? { ...state.filters, systemId: lockedSystemId } : state.filters;
  return {
    activeTab,
    onTabChange,
    articles: filterArticles(state.articles, effectiveFilters),
    options: {
      lockedSystemId,
      filters: effectiveFilters,
      filterOptions: getFilterOptions(state.articles, lockedSystemId),
      error: state.catalogError,
      onRetry: () => reloadCatalog(),
      onFilterChange: (next) => { state.filters = { ...next }; renderCurrentView(); },
      ...articleActionCallbacks()
    }
  };
}

function buildLeitungenCtx() {
  return {
    data: state.leitungen, error: state.leitungenError, filters: state.leitungFilters,
    onFilterChange: (next) => { state.leitungFilters = { ...next }; renderCurrentView(); },
    onCopy: leitungCopyHandler,
    onRetry: async () => {
      try { state.leitungen = await loadLeitungenData(); state.leitungenError = false; } catch { state.leitungen = null; state.leitungenError = true; }
      renderCurrentView();
    }
  };
}

function syncHeader(route, categories) {
  const appTitle = state.data?.appTitle || DEFAULT_TITLE;
  const appSubtitle = state.data?.appSubtitle || DEFAULT_SUBTITLE;
  const applyBackAndTitles = (isStart, backHref, backLabel, title, subtitle, docTitle) => {
    if (dom.backToStart) {
      dom.backToStart.hidden = isStart;
      dom.backToStart.href = backHref;
      if (dom.backToStart.lastElementChild) dom.backToStart.lastElementChild.textContent = backLabel;
    }
    if (dom.mobileBackBtn) { dom.mobileBackBtn.hidden = isStart; dom.mobileBackBtn.href = backHref; dom.mobileBackBtn.setAttribute('aria-label', backLabel); }
    if (dom.pageTitle) dom.pageTitle.textContent = title;
    if (dom.pageSubtitle) dom.pageSubtitle.textContent = subtitle;
    if (dom.mobileTitle) dom.mobileTitle.textContent = title;
    document.title = docTitle;
  };
  if (route.type === 'system') {
    const found = findSystemByRoute(categories, route.catId, route.systemId);
    if (found) return applyBackAndTitles(false, `#${encodeURIComponent(found.category.id)}`, `Zurück zu ${found.category.title}`, found.system.name, `${found.subcategory.title} · ${found.system.potableWaterBadge}`, `${found.system.name} – ${appTitle}`);
  }
  const cat = route.type === 'category' ? categories.find((c) => c.id === route.catId) || null : null;
  applyBackAndTitles(!cat, '#start', 'Zurück zur Startseite', cat ? cat.title : appTitle, cat ? (cat.subtitle || appSubtitle) : appSubtitle, cat ? `${cat.title} – ${appTitle}` : appTitle);
}

function renderCurrentView() {
  if (!state.data || !dom.appView) return;
  const { categories } = state.data;
  syncHeader(state.route, categories);
  document.querySelectorAll('[data-route]').forEach((link) => {
    const active = link.dataset.route === state.route.catId;
    link.classList.toggle('is-active', active);
    if (active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  const query = dom.searchInput ? dom.searchInput.value : '';
  if (dom.searchClear) dom.searchClear.hidden = query.length === 0;
  if (query.trim()) {
    const trimmed = query.trim();
    const matches = collectMatches(categories, trimmed);
    const allArticleMatches = searchArticles(state.articles, trimmed);
    const filterOptions = getFilterOptions(allArticleMatches);
    const sf = state.searchFilters;
    if (sf.systemId && !filterOptions.systems.some((o) => o.id === sf.systemId)) sf.systemId = '';
    if (sf.typ && !filterOptions.types.includes(sf.typ)) sf.typ = '';
    if (sf.dimension && !filterOptions.dimensions.includes(sf.dimension)) sf.dimension = '';
    const leitungMatches = state.leitungen ? searchLeitungen(state.leitungen.varianten, trimmed) : [];
    const shownMatches = !sf.scope || sf.scope === 'systems' ? matches : [];
    const shownArticles = !sf.scope || sf.scope === 'articles' ? filterArticles(allArticleMatches, sf) : [];
    const shownLeitungen = !sf.scope || sf.scope === 'leitungen' ? leitungMatches : [];
    if (state.searchFiltersOpen === null) state.searchFiltersOpen = !window.matchMedia?.('(max-width: 767px)').matches;
    if (dom.searchStatus) { dom.searchStatus.hidden = false; dom.searchStatus.textContent = `${shownMatches.length + shownArticles.length + shownLeitungen.length} Treffer für „${trimmed}“`; }
    renderSearchView(dom.appView, shownMatches, shownArticles, trimmed, {
      onReset: () => resetSearch(true),
      leitungMatches: shownLeitungen,
      onCopyLeitung: leitungCopyHandler,
      searchFilter: {
        filters: sf, filterOptions, open: state.searchFiltersOpen,
        counts: { all: matches.length + allArticleMatches.length + leitungMatches.length, systems: matches.length, articles: allArticleMatches.length, leitungen: leitungMatches.length },
        onChange: (next) => { state.searchFilters = { ...next }; renderCurrentView(); },
        onToggle: () => { state.searchFiltersOpen = !state.searchFiltersOpen; renderCurrentView(); }
      },
      ...articleActionCallbacks()
    });
    return;
  }
  if (dom.searchStatus) { dom.searchStatus.hidden = true; dom.searchStatus.textContent = ''; }
  if (state.route.type === 'system') {
    const found = findSystemByRoute(categories, state.route.catId, state.route.systemId);
    if (found) return renderSystemDetailView(dom.appView, found.category, found.subcategory, found.system, buildCatalogCtx(found.system.id, state.detailTab, (tab) => { state.detailTab = tab; renderCurrentView(); }));
  }
  if (state.route.type === 'category') {
    const cat = categories.find((c) => c.id === state.route.catId);
    if (cat) {
      const ctx = buildCatalogCtx(null, state.categoryTab, (tab) => { state.categoryTab = tab; renderCurrentView(); });
      if (cat.id === 'elektro') ctx.leitungen = buildLeitungenCtx();
      return renderCategoryView(dom.appView, cat, ctx);
    }
  }
  renderStartView(dom.appView, categories);
}

function resetSearch(shouldFocus = false) {
  if (!dom.searchInput) return;
  dom.searchInput.value = '';
  state.searchFilters = { scope: '', systemId: '', typ: '', dimension: '' };
  renderCurrentView();
  if (shouldFocus) dom.searchInput.focus();
}

function handleRouteChange() {
  if (!state.data) return;
  state.route = resolveRoute(window.location.hash, state.data.categories);
  state.filters = { systemId: '', typ: '', dimension: '' };
  state.searchFilters = { scope: '', systemId: '', typ: '', dimension: '' };
  state.leitungFilters = { typId: '', adern: '', querschnitt: '' };
  if (dom.searchInput) dom.searchInput.value = '';
  renderCurrentView();
  window.scrollTo({ top: 0, behavior: 'auto' });
}

async function reloadCatalog() {
  try { state.articles = await loadCatalogData(); state.catalogError = false; }
  catch { state.articles = []; state.catalogError = true; }
  renderCurrentView();
}

async function initData() {
  if (!dom.appView) return;
  try {
    const [contentRes, catalogRes, leitungRes] = await Promise.allSettled([loadContentData(), loadCatalogData(), loadLeitungenData()]);
    if (contentRes.status !== 'fulfilled') throw contentRes.reason;
    state.data = contentRes.value;
    state.articles = catalogRes.status === 'fulfilled' ? catalogRes.value : [];
    state.catalogError = catalogRes.status !== 'fulfilled';
    state.leitungen = leitungRes.status === 'fulfilled' ? leitungRes.value : null;
    state.leitungenError = leitungRes.status !== 'fulfilled';
    state.route = resolveRoute(window.location.hash, state.data.categories);
    renderCurrentView();
  } catch {
    renderStateCard(dom.appView, 'error-state', 'Inhalte konnten nicht geladen werden', 'Bitte Verbindung prüfen oder über einen lokalen HTTP-Server öffnen.', 'Erneut laden', () => initData());
  }
}

function init() {
  'appView:app-view backToStart:back-to-start mobileBackBtn:mobile-back-btn pageTitle:page-title pageSubtitle:page-subtitle mobileTitle:mobile-title searchInput:global-search searchClear:search-clear searchShortcut:search-shortcut searchStatus:search-status orderPanel:order-panel orderBackdrop:order-backdrop lightboxBackdrop:lightbox-backdrop imageLightbox:image-lightbox appToast:app-toast'
    .split(' ').forEach((pair) => { const [k, id] = pair.split(':'); dom[k] = document.getElementById(id); });
  initTheme();
  syncOrderBadges();
  const isApple = /mac|iphone|ipad|ipod/i.test((navigator.userAgentData?.platform) || navigator.platform || '') || (/mac/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  if (dom.searchShortcut) dom.searchShortcut.textContent = isApple ? '⌘K' : 'Strg+K';
  dom.searchInput?.addEventListener('input', () => renderCurrentView());
  dom.searchClear?.addEventListener('click', () => resetSearch(true));
  document.querySelectorAll('[data-order-toggle]').forEach((btn) => btn.addEventListener('click', () => toggleOrderPanel()));
  dom.orderBackdrop?.addEventListener('click', () => toggleOrderPanel(false));
  dom.lightboxBackdrop?.addEventListener('click', () => closeLightbox());
  dom.imageLightbox?.addEventListener('click', (e) => { if (e.target === dom.imageLightbox) closeLightbox(); });
  document.querySelectorAll('[data-route]').forEach((link) => link.addEventListener('click', () => {
    if (link.dataset.route === state.route.catId && dom.searchInput?.value) resetSearch(false);
  }));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.lightboxOpen) { closeLightbox(); return; }
    if (e.key === 'Escape' && state.orderOpen) { toggleOrderPanel(false); return; }
    if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k' && dom.searchInput) {
      e.preventDefault(); dom.searchInput.focus(); dom.searchInput.select();
    } else if (e.key === 'Escape' && dom.searchInput && document.activeElement === dom.searchInput) {
      if (dom.searchInput.value) resetSearch(true); else dom.searchInput.blur();
    }
  });
  window.addEventListener('hashchange', handleRouteChange);
  initData();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
