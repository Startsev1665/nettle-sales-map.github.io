import { t } from '../i18n/index.js';
import { buildRecordFromForm, parseCoordinatesInput } from '../data/sales-store.js';

export function mountEditor(dialog, { onSave, onRequestPick }) {
  const form = dialog.querySelector('#point_editor_form');
  const title = dialog.querySelector('#editor_title');
  const errorBox = dialog.querySelector('#editor_error');
  const segmentsList = dialog.querySelector('#segment_suggestions');
  const controller = new AbortController();
  const listen = (target, type, fn) => target?.addEventListener(type, fn, { signal: controller.signal });

  let editingId = null;

  function showError(message) {
    errorBox.textContent = message;
    errorBox.hidden = !message;
  }

  function setSegments(segments) {
    if (!segmentsList) return;
    segmentsList.replaceChildren(...segments.filter(Boolean).map(seg => {
      const opt = document.createElement('option');
      opt.value = seg;
      return opt;
    }));
  }

  function populate(record, coordsOverride = null) {
    showError('');
    editingId = record?.id ?? null;
    title.textContent = t(editingId ? 'editorTitleEdit' : 'editorTitleAdd');

    const coords = coordsOverride
      ? `${coordsOverride[0].toFixed(6)}, ${coordsOverride[1].toFixed(6)}`
      : record?.coordinates
        ? `${record.coordinates[0]}, ${record.coordinates[1]}`
        : '';

    form.elements.customerName.value = record?.customerName ?? '';
    form.elements.city.value = record?.city ?? '';
    form.elements.region.value = record?.region ?? '';
    form.elements.address.value = record?.address ?? '';
    form.elements.coordinates.value = coords;
    form.elements.nb.value = String(record?.products?.nb ?? 0);
    form.elements.nd.value = String(record?.products?.nd ?? 0);
    form.elements.segment.value = record?.segment ?? '';
    form.elements.deliveryPeriod.value = record?.deliveryPeriod?.raw ?? String(new Date().getFullYear());
    form.elements.partner.value = record?.partner ?? '';
    form.elements.usage.value = record?.usage ?? 'active';
    form.elements.description.value = record?.description ?? '';
    form.elements.content.value = record?.content ?? '';
    form.elements.clientLinks.value = (record?.clientLinks || []).join(' ');
    const photosList = Array.isArray(record?.photos) && record.photos.length
      ? record.photos
      : (record?.photo ? [record.photo] : []);
    form.elements.photos.value = photosList.join('\n');
    form.elements.links.value = (record?.links || []).join(' ');
  }

  function open(record = null, { coords = null, segments = [] } = {}) {
    setSegments(segments);
    populate(record, coords);
    if (!dialog.open) dialog.showModal();
    form.elements.customerName.focus();
  }

  function openWithPickedCoords(coords) {
    if (coords) {
      form.elements.coordinates.value = `${coords[0].toFixed(6)}, ${coords[1].toFixed(6)}`;
    }
    if (!dialog.open) dialog.showModal();
    form.elements.customerName.focus();
  }

  function close() {
    if (dialog.open) dialog.close();
  }

  listen(dialog.querySelector('#close_editor'), 'click', close);
  listen(dialog.querySelector('#cancel_editor'), 'click', close);
  listen(dialog, 'click', event => { if (event.target === dialog) close(); });

  listen(dialog.querySelector('#pick_coords_btn'), 'click', () => {
    close();
    onRequestPick?.();
  });

  listen(form, 'submit', event => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(form).entries());
    if (!String(data.customerName || '').trim()) {
      showError(t('validationCustomer'));
      form.elements.customerName.focus();
      return;
    }
    if (String(data.coordinates || '').trim() && !parseCoordinatesInput(data.coordinates)) {
      showError(t('validationCoords'));
      form.elements.coordinates.focus();
      return;
    }
    const isNew = !editingId;
    const record = buildRecordFromForm(data, editingId);
    close();
    onSave?.(record, isNew);
  });

  return {
    open,
    openWithPickedCoords,
    close,
    isOpen: () => dialog.open,
    destroy() {
      close();
      controller.abort();
    },
  };
}
