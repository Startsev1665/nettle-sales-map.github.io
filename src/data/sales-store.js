import { parsePeriod } from '../domain/delivery-period.js';
import { products } from '../config.js';

export const STORAGE_KEY = 'nettle.manager.edits';
export const NOTES_STORAGE_KEY = 'nettle.manager.notes';

export function loadManagerNotes(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem?.(NOTES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function saveManagerNotes(notes, storage = globalThis.localStorage) {
  try {
    storage?.setItem?.(NOTES_STORAGE_KEY, JSON.stringify(notes));
    return true;
  } catch {
    return false;
  }
}

export function addProjectNote(notes, recordId, rawText) {
  const text = String(rawText ?? '').trim();
  if (!recordId || !text) return notes;
  const entry = {
    id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    text,
    createdAt: new Date().toISOString(),
  };
  const existing = Array.isArray(notes[recordId]) ? notes[recordId] : [];
  return { ...notes, [recordId]: [entry, ...existing] };
}

export function deleteProjectNote(notes, recordId, noteId) {
  const existing = notes[recordId];
  if (!Array.isArray(existing)) return notes;
  const filtered = existing.filter(item => item.id !== noteId);
  const next = { ...notes };
  if (filtered.length) next[recordId] = filtered;
  else delete next[recordId];
  return next;
}

export function emptyEdits() {
  return { added: [], updated: {}, deleted: [] };
}

export function loadLocalEdits(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem?.(STORAGE_KEY);
    if (!raw) return emptyEdits();
    const parsed = JSON.parse(raw);
    return {
      added: Array.isArray(parsed.added) ? parsed.added : [],
      updated: parsed.updated && typeof parsed.updated === 'object' ? parsed.updated : {},
      deleted: Array.isArray(parsed.deleted) ? parsed.deleted : [],
    };
  } catch {
    return emptyEdits();
  }
}

export function saveLocalEdits(edits, storage = globalThis.localStorage) {
  try {
    storage?.setItem?.(STORAGE_KEY, JSON.stringify(edits));
    return true;
  } catch {
    return false;
  }
}

export function countLocalChanges(edits) {
  if (!edits) return 0;
  return (edits.added?.length || 0) + Object.keys(edits.updated || {}).length + (edits.deleted?.length || 0);
}

export function applyLocalEdits(baseRecords, edits) {
  if (!edits || countLocalChanges(edits) === 0) return baseRecords;
  const deletedSet = new Set(edits.deleted || []);
  const updatedMap = edits.updated || {};
  const merged = [];

  for (const record of baseRecords) {
    if (deletedSet.has(record.id)) continue;
    merged.push(updatedMap[record.id] ? { ...record, ...updatedMap[record.id] } : record);
  }
  for (const added of edits.added || []) {
    if (!deletedSet.has(added.id)) merged.unshift(added);
  }
  return merged;
}

function safeLinks(raw) {
  const links = new Set();
  for (const token of String(raw ?? '').split(/\s+/).filter(Boolean)) {
    try {
      const url = new URL(token);
      if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password) {
        links.add(url.href);
      }
    } catch {}
  }
  return [...links];
}

export function parseCoordinatesInput(raw) {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return null;
  const parts = trimmed.split(',').map(s => s.trim());
  if (parts.length !== 2 || parts.some(p => p === '')) return null;
  const [lat, lon] = parts.map(Number);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return [Number(lat.toFixed(6)), Number(lon.toFixed(6))];
}

const USAGE_LABELS = {
  active: 'Активное',
  neutral: 'Нейтральное',
  negative: 'Негативное',
  unknown: '',
};

export function buildRecordFromForm(form, existingId = null) {
  const id = existingId || `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const usage = ['active', 'neutral', 'negative', 'unknown'].includes(form.usage) ? form.usage : 'active';
  const counts = Object.fromEntries(products.map(p => {
    const val = Math.max(0, Math.floor(Number(form[p.id]) || 0));
    return [p.id, val];
  }));

  const photos = safeLinks(form.photos ?? form.photo);
  return {
    id,
    customerName: String(form.customerName ?? '').trim(),
    segment: String(form.segment ?? '').trim(),
    address: String(form.address ?? '').trim(),
    city: String(form.city ?? '').trim(),
    region: String(form.region ?? '').trim(),
    partner: String(form.partner ?? '').trim(),
    coordinates: parseCoordinatesInput(form.coordinates),
    coordinatesAreRelative: false,
    products: counts,
    content: String(form.content ?? '').trim(),
    description: String(form.description ?? '').trim(),
    photos,
    photo: photos[0] || '',
    clientLinks: safeLinks(form.clientLinks),
    links: safeLinks(form.links),
    usage,
    usageLabel: USAGE_LABELS[usage] ?? '',
    deliveryPeriod: parsePeriod(String(form.deliveryPeriod ?? '').trim()),
  };
}

function csvCell(value) {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
  return str;
}

export function parseNotesCell(raw, recordId = 'csv') {
  const str = String(raw ?? '').trim();
  if (!str) return [];
  if (str.startsWith('[')) {
    try {
      const parsed = JSON.parse(str);
      if (Array.isArray(parsed)) {
        return parsed.filter(item => item && String(item.text ?? '').trim()).map((item, idx) => ({
          id: String(item.id || `${recordId}-note-${idx}`),
          text: String(item.text).trim(),
          createdAt: item.createdAt || '',
        }));
      }
    } catch {}
  }
  return str.split(/\r?\n/).map(line => line.trim()).filter(Boolean).map((line, idx) => {
    const match = line.match(/^(\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(?::\d{2})?(?:Z)?)\s*\|\s*(.+)$/);
    if (match) {
      return { id: `${recordId}-note-${idx}`, createdAt: match[1], text: match[2].trim() };
    }
    return { id: `${recordId}-note-${idx}`, createdAt: '', text: line };
  });
}

export function serializeNotesCell(notes) {
  if (!Array.isArray(notes) || !notes.length) return '';
  return notes.map(note => {
    const text = String(note.text ?? '').replace(/\r?\n/g, ' ').trim();
    if (!text) return '';
    const stamp = note.createdAt ? String(note.createdAt).slice(0, 16).replace('T', ' ') : '';
    return stamp ? `${stamp} | ${text}` : text;
  }).filter(Boolean).join('\n');
}

const CSV_HEADERS = [
  'Полное наименование заказчика',
  'Координаты',
  'Координаты приблизительны',
  'Город',
  'Область',
  'Адрес',
  'Сегмент',
  'Год поставки',
  'NB',
  'ND',
  'Партнёр',
  'Использование',
  'Контент',
  'Описание проекта',
  'Фото проекта',
  'Ссылка',
  'Фото/видео',
  'Соцсети',
  'Заметки менеджера',
];

export function serializeSalesToCsv(records, notesByRecord = {}) {
  const lines = [CSV_HEADERS.map(csvCell).join(',')];
  for (const r of records) {
    const coords = r.coordinates ? `${r.coordinates[0]}, ${r.coordinates[1]}` : '';
    const notes = Object.prototype.hasOwnProperty.call(notesByRecord, r.id) ? notesByRecord[r.id] : (r.notes || []);
    const photos = Array.isArray(r.photos) ? r.photos : (r.photo ? [r.photo] : []);
    const row = [
      r.customerName,
      coords,
      r.coordinatesAreRelative ? '1' : '',
      r.city,
      r.region,
      r.address,
      r.segment,
      r.deliveryPeriod?.raw ?? '',
      r.products?.nb ?? 0,
      r.products?.nd ?? 0,
      r.partner,
      r.usageLabel || USAGE_LABELS[r.usage] || '',
      r.content,
      r.description,
      photos.join(' '),
      (r.clientLinks || []).join(' '),
      (r.links || []).join(' '),
      '',
      serializeNotesCell(notes),
    ];
    lines.push(row.map(csvCell).join(','));
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
