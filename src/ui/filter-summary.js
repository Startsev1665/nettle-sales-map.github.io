import { initialFilters } from '../domain/filters.js';

export function mountFilterSummary(element, { badge, t, onResetGroup }) {
  const click = event => {
    const button = event.target.closest('[data-group]');
    if (button) onResetGroup(button.dataset.group);
  };
  element.addEventListener('click', click);

  let lastSignature = '';

  return {
    update(filters, options) {
      if (!filters) {
        element.replaceChildren();
        if (badge) badge.hidden = true;
        lastSignature = '';
        return 0;
      }
      const defaults = initialFilters(options);
      const chips = [];
      for (const [key, label] of [['years', 'years'], ['products', 'products'], ['segments', 'segments'], ['usage', 'usage'], ['supply', 'more']]) {
        const changed = Array.isArray(defaults[key]) ? filters[key].length !== defaults[key].length : filters[key] !== defaults[key];
        if (!changed && !(key === 'years' && !filters.unknownPeriod)) continue;
        chips.push({
          key,
          text: `${t(label)}${Array.isArray(filters[key]) ? ' · ' + filters[key].length : ''}`,
          ariaLabel: t('resetGroup', { group: t(label) }),
        });
      }

      if (badge) {
        badge.textContent = String(chips.length);
        badge.hidden = chips.length === 0;
      }

      const signature = chips.map(c => `${c.key}:${c.text}:${c.ariaLabel}`).join('|');
      if (signature === lastSignature) return chips.length;
      lastSignature = signature;

      element.replaceChildren(...chips.map(chip => {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.group = chip.key;
        button.className = 'filter-chip';
        button.setAttribute('aria-label', chip.ariaLabel);
        button.append(document.createTextNode(chip.text));
        const x = document.createElement('span');
        x.className = 'chip-close';
        x.setAttribute('aria-hidden', 'true');
        x.textContent = '×';
        button.append(x);
        return button;
      }));
      return chips.length;
    },
    destroy() {
      element.removeEventListener('click', click);
    },
  };
}
