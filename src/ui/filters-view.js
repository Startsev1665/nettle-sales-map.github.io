import { t } from '../i18n/index.js';
import { products } from '../config.js';
import { mountLiquidHover, mountLiquidSegmented } from './motion.js';

export function mountFilters(element, options, onChange) {
  const controller = new AbortController();
  const listen = (target, type, fn) => target.addEventListener(type, fn, { signal: controller.signal });
  const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  let current;
  const groups = {};
  const closingAnimations = new WeakMap();

  function group(menuId, key, values, { all = true, grid = false } = {}) {
    const menu = element.querySelector(`#${menuId}`);
    menu.replaceChildren();
    const container = grid ? document.createElement('div') : menu;
    if (grid) {
      container.className = 'years-grid';
      menu.append(container);
    }
    groups[key] = values.map(([value, label], index) => {
      const row = document.createElement('label');
      row.className = grid ? 'year-pill' : 'checkbox-item';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.id = `${key}_${index}`;
      const text = document.createElement('span');
      text.textContent = label;
      row.append(input, text);
      container.append(row);
      listen(input, 'change', () => onChange({
        [key]: input.checked ? [...current[key], value] : current[key].filter(item => item !== value),
      }));
      return { input, value };
    });
    if (all) {
      const footer = grid ? document.createElement('div') : menu;
      if (grid) {
        footer.className = 'dropdown-footer';
        menu.append(footer);
      }
      const row = document.createElement('label');
      row.className = 'checkbox-item';
      const input = document.createElement('input');
      input.type = 'checkbox';
      row.append(input, document.createTextNode(t('all')));
      footer.append(row);
      groups[key].all = input;
      listen(input, 'change', () => onChange({ [key]: input.checked ? values.map(([value]) => value) : [] }));
      return grid ? footer : menu;
    }
    return menu;
  }

  const yearsFooter = group('years_filter', 'years', options.years.map(year => [year, String(year)]), { grid: true });
  const unknown = document.createElement('input');
  unknown.type = 'checkbox';
  const unknownRow = document.createElement('label');
  unknownRow.className = 'checkbox-item';
  unknownRow.append(unknown, document.createTextNode(t('unknownPeriod')));
  yearsFooter.append(unknownRow);
  listen(unknown, 'change', () => onChange({ unknownPeriod: unknown.checked }));

  group('segments_filter', 'segments', options.segments.map(segment => [segment, segment || t('unknownSegment')]));
  group('products_filter', 'products', [...products.map(p => [p.id, p.label]), ['content', t('content')]]);
  group('usage_filter', 'usage', [['active', t('active')], ['neutral', t('neutral')], ['negative', t('negative')], ['unknown', t('unknown')]]);

  const liquidTrackers = [
    mountLiquidHover(element.querySelector('#filter_groups'), '.filters_menu_item'),
    mountLiquidHover(element.querySelector('#years_filter .years-grid'), '.year-pill'),
    mountLiquidHover(element.querySelector('#segments_filter'), '.checkbox-item'),
    mountLiquidHover(element.querySelector('#products_filter'), '.checkbox-item'),
    mountLiquidHover(element.querySelector('#usage_filter'), '.checkbox-item'),
  ];
  const supplyLiquid = mountLiquidSegmented(element.querySelector('.supply-segmented'));

  const supplies = [['self_supply_toggle', 'direct'], ['partner_supply_toggle', 'partner'], ['any_supply_toggle', 'all']];
  for (const [id, value] of supplies) listen(element.querySelector(`#${id}`), 'change', () => onChange({ supply: value }));

  const search = element.querySelector('#point_search');
  const clear = element.querySelector('#clear_search');
  listen(clear, 'click', () => { onChange({ query: '' }); search.focus(); });
  search.placeholder = t('searchHint');
  listen(search, 'input', () => onChange({ query: search.value }));

  function hideMenu(menu, immediate = false) {
    if (menu.classList.contains('hidden')) return;
    closingAnimations.get(menu)?.cancel();
    if (immediate || reducedMotion()) {
      menu.classList.add('hidden');
      return;
    }
    const anim = menu.animate(
      [{ opacity: 1, translate: '0 0', scale: 1 }, { opacity: 0, translate: '0 -4px', scale: .98 }],
      { duration: 130, easing: 'ease-in', fill: 'forwards' },
    );
    closingAnimations.set(menu, anim);
    anim.finished.then(() => {
      if (closingAnimations.get(menu) === anim) {
        menu.classList.add('hidden');
        anim.cancel();
        closingAnimations.delete(menu);
      }
    }, () => {});
  }

  function closeDropdowns(immediate = false) {
    for (const button of element.querySelectorAll('[data-menu]')) {
      const menu = element.querySelector(`#${button.dataset.menu}`);
      button.setAttribute('aria-expanded', 'false');
      hideMenu(menu, immediate);
    }
  }

  for (const button of element.querySelectorAll('[data-menu]')) {
    listen(button, 'click', () => {
      const wasOpen = button.getAttribute('aria-expanded') === 'true';
      closeDropdowns(true);
      if (!wasOpen) {
        const menu = element.querySelector(`#${button.dataset.menu}`);
        closingAnimations.get(menu)?.cancel();
        closingAnimations.delete(menu);
        menu.classList.remove('hidden');
        button.setAttribute('aria-expanded', 'true');
        if (button.dataset.menu === 'misc_filters') requestAnimationFrame(() => supplyLiquid.sync(false));
        if (!reducedMotion()) {
          const items = menu.querySelectorAll('.year-pill, .checkbox-item');
          for (let i = 0; i < Math.min(items.length, 15); i++) {
            items[i].animate(
              [{ opacity: 0, translate: '0 6px', scale: 0.96 }, { opacity: 1, translate: '0 0', scale: 1 }],
              { duration: 220, delay: i * 16, easing: 'cubic-bezier(.16, 1, .3, 1)', fill: 'backwards' },
            );
          }
        }
        menu.querySelector('input')?.focus();
      }
    });
  }

  listen(document, 'click', event => { if (!event.target.closest('.dropdown')) closeDropdowns(); });
  listen(document, 'keydown', event => {
    if (event.key === 'Escape') {
      const active = element.querySelector('[data-menu][aria-expanded="true"]');
      if (active) {
        event.preventDefault();
        closeDropdowns();
        active.focus();
      }
    }
  });

  return {
    closeDropdowns,
    update(filters) {
      current = filters;
      for (const [key, entries] of Object.entries(groups)) {
        for (const { input, value } of entries) input.checked = filters[key].includes(value);
        if (entries.all) {
          entries.all.checked = entries.every(({ input }) => input.checked);
          entries.all.indeterminate = !entries.all.checked && entries.some(({ input }) => input.checked);
        }
      }
      for (const [key, menu] of [['years', 'years_filter'], ['products', 'products_filter'], ['segments', 'segments_filter'], ['usage', 'usage_filter']]) {
        element.querySelector(`[data-menu="${menu}"]`).classList.toggle('is-filtered', filters[key].length !== groups[key].length || (key === 'years' && !filters.unknownPeriod));
      }
      element.querySelector('[data-menu="misc_filters"]').classList.toggle('is-filtered', filters.supply !== 'all');
      unknown.checked = filters.unknownPeriod;
      for (const [id, value] of supplies) element.querySelector(`#${id}`).checked = filters.supply === value;
      supplyLiquid.sync(true);
      search.value = filters.query;
      clear.hidden = !filters.query;
    },
    destroy() {
      for (const tracker of liquidTrackers) tracker.destroy();
      supplyLiquid.destroy();
      controller.abort();
    },
  };
}
