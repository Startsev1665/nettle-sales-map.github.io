import { messages } from './messages.js';
const storageKey = 'nettle.locale';
export function resolveLocale(value) { return typeof value === 'string' && value.toLowerCase().split('-')[0] === 'en' ? 'en' : 'ru'; }
function initialLocale() {
  try { const saved = localStorage.getItem(storageKey); if (saved === 'ru' || saved === 'en') return saved; } catch {}
  return 'ru';
}
let locale = initialLocale();
const listeners = new Set();
export const getLocale = () => locale;
export function translate(language, key, params = {}) {
  const template = messages[resolveLocale(language)][key] ?? messages.ru[key] ?? key;
  return template.replace(/\{(\w+)\}/g, (match, name) => Object.hasOwn(params, name) ? String(params[name]) : match);
}
export const t = (key, params) => translate(locale, key, params);
export function setLocale(value) {
  const next = resolveLocale(value);
  if (next === locale) return;
  locale = next;
  try { localStorage.setItem(storageKey, locale); } catch {}
  for (const listener of listeners) listener(locale);
}
export function onLocaleChange(listener) { listeners.add(listener); return () => listeners.delete(listener); }
export function localizeDocument(root = document) {
  document.documentElement.lang = locale; document.title = t('title');
  for (const element of root.querySelectorAll('[data-i18n]')) element.textContent = t(element.dataset.i18n);
  for (const element of root.querySelectorAll('[data-i18n-label]')) element.setAttribute('aria-label', t(element.dataset.i18nLabel));
}
export function errorText(error, fallback) {
  if (!error) return '';
  return t(error.code ?? fallback, error.params);
}
