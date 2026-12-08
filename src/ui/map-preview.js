import { t, onLocaleChange } from '../i18n/index.js';
import { products } from '../config.js';

export function mountMapPreview(parent) {
  const element = document.createElement('div');
  element.className = 'map-preview';
  element.hidden = true;
  element.setAttribute('aria-hidden', 'true');
  const title = document.createElement('strong');
  const summary = document.createElement('p');
  const equipment = document.createElement('p');
  element.append(title, summary, equipment);
  parent.append(element);

  let hoverTimer, records = [], identical = false;
  function close() {
    clearTimeout(hoverTimer);
    element.hidden = true;
  }
  function render() {
    title.textContent = t(identical ? 'sameLocation' : 'clusterPreview');
    summary.textContent = t('groupedProjects', { count: records.length });
    equipment.textContent = products.map(({ id, label }) => {
      const count = records.reduce((sum, record) => sum + record.products[id], 0);
      return count ? `${label} × ${count}` : '';
    }).filter(Boolean).join(' · ');
    equipment.hidden = !equipment.textContent;
  }
  const stopLocale = onLocaleChange(() => { if (!element.hidden) render(); });
  return {
    show(items, samePoint) {
      close();
      if (!items.length) return;
      hoverTimer = setTimeout(() => {
        records = items;
        identical = samePoint;
        render();
        element.hidden = false;
      }, 400);
    },
    close,
    destroy() { close(); stopLocale(); element.remove(); },
  };
}
