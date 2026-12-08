import { mountLiquidList, mountLiquidHover } from './motion.js';

function highlightText(container, text, query) {
  const source = text || '';
  const needle = (query || '').trim().toLowerCase();
  if (!needle) {
    container.textContent = source;
    return;
  }
  const lower = source.toLowerCase();
  let cursor = 0;
  let match = lower.indexOf(needle, cursor);
  if (match < 0) {
    container.textContent = source;
    return;
  }
  while (match >= 0) {
    if (match > cursor) container.append(document.createTextNode(source.slice(cursor, match)));
    const mark = document.createElement('mark');
    mark.className = 'search-hit';
    mark.textContent = source.slice(match, match + needle.length);
    container.append(mark);
    cursor = match + needle.length;
    match = lower.indexOf(needle, cursor);
  }
  if (cursor < source.length) container.append(document.createTextNode(source.slice(cursor)));
}

function createSkeleton() {
  const frag = document.createDocumentFragment();
  for (let i = 0; i < 5; i++) {
    const row = document.createElement('div');
    row.className = 'project-skeleton';
    row.setAttribute('aria-hidden', 'true');
    row.innerHTML = '<span class="sk-num"></span><span class="sk-body"><span class="sk-line sk-title"></span><span class="sk-line sk-sub"></span><span class="sk-pills"><span class="sk-pill"></span><span class="sk-pill"></span></span></span>';
    frag.append(row);
  }
  return frag;
}

export function mountResults(element, { onSelect, onHover = () => {}, onResetFilters, t }) {
  const select = event => {
    const resetBtn = event.target.closest('[data-reset-empty]');
    if (resetBtn) { onResetFilters?.(); return; }
    const button = event.target.closest('[data-record]');
    if (button) onSelect(button.dataset.record);
  };
  element.addEventListener('click', select);
  const hover = event => onHover(event.target.closest('[data-record]')?.dataset.record ?? null);
  const leave = event => { if (!element.contains(event.relatedTarget)) onHover(null); };
  element.addEventListener('pointerover', hover);
  element.addEventListener('pointerleave', leave);
  element.addEventListener('focusin', hover);
  element.addEventListener('focusout', leave);

  const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const liquidList = mountLiquidList(element);
  const liquidHover = mountLiquidHover(element, '.project-row');
  let lastRecords, lastSelected, lastEmpty, lastQuery, lastLoading, lastMode, lastNotes;

  function scrollSelectedIntoView(selectedId) {
    if (!selectedId || element.hidden) return;
    const active = element.querySelector(`[data-record="${CSS.escape(selectedId)}"]`);
    if (active) active.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'nearest' });
  }

  return {
    update(records, selectedId, { query = '', loading = false, hasActiveFilters = false, mode = 'client', notesByRecord = null } = {}) {
      const normalizedQuery = query.trim();
      const emptyLabel = t('noResults');
      if (
        records === lastRecords &&
        selectedId === lastSelected &&
        lastEmpty === emptyLabel &&
        lastQuery === normalizedQuery &&
        lastLoading === loading &&
        lastMode === mode &&
        lastNotes === notesByRecord
      ) return;

      if (
        records === lastRecords &&
        lastEmpty === emptyLabel &&
        lastQuery === normalizedQuery &&
        lastLoading === loading &&
        lastMode === mode &&
        lastNotes === notesByRecord
      ) {
        lastSelected = selectedId;
        for (const button of element.querySelectorAll('[data-record]')) {
          button.setAttribute('aria-pressed', String(button.dataset.record === selectedId));
        }
        liquidList.sync(true);
        scrollSelectedIntoView(selectedId);
        return;
      }

      lastRecords = records;
      lastSelected = selectedId;
      lastEmpty = emptyLabel;
      lastQuery = normalizedQuery;
      lastLoading = loading;
      lastMode = mode;
      lastNotes = notesByRecord;
      element.replaceChildren();

      if (loading && !records.length) {
        element.append(createSkeleton());
        return;
      }

      if (!records.length) {
        const box = document.createElement('div');
        box.className = 'empty-results';
        const p = document.createElement('p');
        p.textContent = emptyLabel;
        box.append(p);
        if (hasActiveFilters && onResetFilters) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'empty-reset-btn';
          btn.dataset.resetEmpty = 'true';
          btn.textContent = t('resetFilters');
          box.append(btn);
        }
        element.append(box);
        return;
      }

      const frag = document.createDocumentFragment();
      for (const record of records) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'project-row';
        button.dataset.record = record.id;
        button.setAttribute('aria-pressed', String(record.id === selectedId));

        const number = document.createElement('span');
        number.className = 'row-number';
        number.textContent = record.id.replace('row-', '').padStart(3, '0');

        const copy = document.createElement('span');
        copy.className = 'row-copy';

        const name = document.createElement('strong');
        highlightText(name, record.customerName || t('unknown'), normalizedQuery);
        button.title = record.customerName;

        const location = document.createElement('small');
        location.className = 'row-location';
        highlightText(location, record.city || record.address || t('unknown'), normalizedQuery);

        const badges = document.createElement('span');
        badges.className = 'row-badges';

        if (record.deliveryPeriod.raw) {
          const year = document.createElement('span');
          year.className = 'row-tag';
          year.textContent = record.deliveryPeriod.raw;
          badges.append(year);
        }

        for (const [id, count] of Object.entries(record.products)) {
          if (count <= 0) continue;
          const pill = document.createElement('span');
          pill.className = `product-pill ${id}`;
          const dot = document.createElement('i');
          dot.className = `dot ${id}`;
          pill.append(dot, document.createTextNode(`${id === 'nb' ? 'NB' : 'ND'} × ${count}`));
          badges.append(pill);
        }

        if (record.photo) {
          const photoTag = document.createElement('span');
          photoTag.className = 'row-tag row-tag--photo';
          photoTag.title = t('hasPhoto');
          photoTag.setAttribute('aria-label', t('hasPhoto'));
          const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
          svg.setAttribute('viewBox', '0 0 24 24');
          svg.setAttribute('fill', 'none');
          svg.setAttribute('stroke', 'currentColor');
          svg.setAttribute('stroke-width', '1.8');
          svg.setAttribute('aria-hidden', 'true');
          svg.classList.add('icon-xs');
          const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
          rect.setAttribute('x', '3'); rect.setAttribute('y', '5'); rect.setAttribute('width', '18'); rect.setAttribute('height', '14'); rect.setAttribute('rx', '2');
          const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
          circle.setAttribute('cx', '9'); circle.setAttribute('cy', '10'); circle.setAttribute('r', '1.5');
          const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
          path.setAttribute('d', 'm21 15-5-5-8 8');
          svg.append(rect, circle, path);
          photoTag.append(svg);
          badges.append(photoTag);
        }

        if (mode === 'manager' && notesByRecord?.[record.id]?.length) {
          const noteTag = document.createElement('span');
          noteTag.className = 'row-tag row-tag--note';
          noteTag.title = t('notesCount', { count: notesByRecord[record.id].length });
          const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
          svg.setAttribute('viewBox', '0 0 24 24');
          svg.setAttribute('fill', 'none');
          svg.setAttribute('stroke', 'currentColor');
          svg.setAttribute('stroke-width', '1.8');
          svg.setAttribute('aria-hidden', 'true');
          svg.classList.add('icon-xs');
          const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
          path.setAttribute('d', 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z');
          const fold = document.createElementNS('http://www.w3.org/2000/svg', 'path');
          fold.setAttribute('d', 'M14 2v6h6M8 13h8M8 17h5');
          svg.append(path, fold);
          noteTag.append(svg, document.createTextNode(String(notesByRecord[record.id].length)));
          badges.append(noteTag);
        }

        if (!record.coordinates) {
          const unmapped = document.createElement('span');
          unmapped.className = 'row-tag row-tag--warn';
          unmapped.textContent = t('noCoordinates');
          badges.append(unmapped);
        }

        copy.append(name, location, badges);
        button.append(number, copy);
        frag.append(button);
      }
      element.append(frag);
      liquidHover.ensure();
      liquidList.sync(false);
      if (!reducedMotion() && !element.hidden) {
        const rows = element.querySelectorAll('.project-row');
        for (let i = 0; i < Math.min(rows.length, 10); i++) {
          rows[i].animate(
            [{ opacity: 0, translate: '0 10px' }, { opacity: 1, translate: '0 0' }],
            { duration: 300, delay: i * 22, easing: 'cubic-bezier(.16, 1, .3, 1)', fill: 'backwards' },
          );
        }
      }
      scrollSelectedIntoView(selectedId);
    },
    destroy() {
      liquidHover.destroy();
      liquidList.destroy();
      element.removeEventListener('pointerover', hover);
      element.removeEventListener('pointerleave', leave);
      element.removeEventListener('focusin', hover);
      element.removeEventListener('focusout', leave);
      element.removeEventListener('click', select);
    },
  };
}
