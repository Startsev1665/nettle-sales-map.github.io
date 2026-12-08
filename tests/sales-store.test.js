import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addProjectNote,
  applyLocalEdits,
  buildRecordFromForm,
  countLocalChanges,
  deleteProjectNote,
  loadLocalEdits,
  loadManagerNotes,
  parseCoordinatesInput,
  parseNotesCell,
  saveLocalEdits,
  saveManagerNotes,
  serializeNotesCell,
  serializeSalesToCsv,
} from '../src/data/sales-store.js';

test('parseCoordinatesInput validates range and formats precision', () => {
  assert.deepEqual(parseCoordinatesInput('55.7558261, 37.6172999'), [55.755826, 37.6173]);
  assert.equal(parseCoordinatesInput('95, 37'), null);
  assert.equal(parseCoordinatesInput('abc, def'), null);
  assert.equal(parseCoordinatesInput(''), null);
});

test('buildRecordFromForm normalizes fields and filters unsafe URLs', () => {
  const record = buildRecordFromForm({
    customerName: '  Музей Nettle  ',
    city: 'Казань',
    coordinates: '55.79, 49.12',
    nb: '3',
    nd: '-2',
    deliveryPeriod: '2025',
    usage: 'active',
    clientLinks: 'https://example.org javascript:alert(1)',
    photo: 'https://example.org/img.webp',
  }, 'local-1');

  assert.equal(record.id, 'local-1');
  assert.equal(record.customerName, 'Музей Nettle');
  assert.deepEqual(record.coordinates, [55.79, 49.12]);
  assert.deepEqual(record.products, { nb: 3, nd: 0 });
  assert.deepEqual(record.clientLinks, ['https://example.org/']);
  assert.equal(record.photo, 'https://example.org/img.webp');
  assert.equal(record.deliveryPeriod.startYear, 2025);
});

test('applyLocalEdits merges added, updated, and deleted records without mutating base', () => {
  const base = [
    { id: 'row-2', customerName: 'Alpha' },
    { id: 'row-3', customerName: 'Beta' },
  ];
  const edits = {
    added: [{ id: 'local-1', customerName: 'Gamma' }],
    updated: { 'row-2': { id: 'row-2', customerName: 'Alpha Updated' } },
    deleted: ['row-3'],
  };

  assert.equal(countLocalChanges(edits), 3);
  const merged = applyLocalEdits(base, edits);
  assert.deepEqual(merged.map(r => r.customerName), ['Gamma', 'Alpha Updated']);
  assert.equal(base[0].customerName, 'Alpha');
});

test('localStorage persistence handles normal and failing storage safely', () => {
  const map = new Map();
  const storage = { getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) };
  const sample = { added: [{ id: 'local-1' }], updated: {}, deleted: ['row-5'] };
  assert.equal(saveLocalEdits(sample, storage), true);
  assert.deepEqual(loadLocalEdits(storage), sample);

  const broken = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  assert.equal(saveLocalEdits(sample, broken), false);
  assert.equal(countLocalChanges(loadLocalEdits(broken)), 0);
});

test('serializeSalesToCsv outputs UTF-8 BOM and properly quotes commas and quotes', () => {
  const rec = buildRecordFromForm({
    customerName: 'ООО "Ромашка", филиал',
    city: 'Москва',
    coordinates: '55.75, 37.61',
    nb: 2,
    nd: 1,
    deliveryPeriod: '2026',
    usage: 'active',
  }, 'local-1');

  const csv = serializeSalesToCsv([rec], {
    'local-1': [{ id: 'n1', text: 'Позвонить в понедельник', createdAt: '2026-12-08T10:25:00.000Z' }],
  });
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('"ООО ""Ромашка"", филиал"'));
  assert.ok(csv.includes('"55.75, 37.61"'));
  assert.ok(csv.includes('Активное'));
  assert.ok(csv.includes('Заметки менеджера'));
  assert.ok(csv.includes('2026-12-08 10:25 | Позвонить в понедельник'));

  const parsedNotes = parseNotesCell(serializeNotesCell([
    { id: 'n1', text: 'Первая заметка', createdAt: '2026-12-08T10:25:00.000Z' },
    { id: 'n2', text: 'Вторая заметка', createdAt: '' },
  ]), 'local-1');
  assert.equal(parsedNotes.length, 2);
  assert.equal(parsedNotes[0].text, 'Первая заметка');
  assert.equal(parsedNotes[0].createdAt, '2026-12-08 10:25');
  assert.equal(parsedNotes[1].text, 'Вторая заметка');
});

test('manager notes can be added, persisted, and deleted per record', () => {
  const map = new Map();
  const storage = { getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) };

  let notes = loadManagerNotes(storage);
  assert.deepEqual(notes, {});

  notes = addProjectNote(notes, 'row-2', '  Позвонить в понедельник  ');
  notes = addProjectNote(notes, 'row-2', '   '); // blank ignored
  assert.equal(notes['row-2'].length, 1);
  assert.equal(notes['row-2'][0].text, 'Позвонить в понедельник');

  assert.equal(saveManagerNotes(notes, storage), true);
  const restored = loadManagerNotes(storage);
  assert.equal(restored['row-2'].length, 1);

  const afterDelete = deleteProjectNote(restored, 'row-2', restored['row-2'][0].id);
  assert.equal(afterDelete['row-2'], undefined);
});

test('multiple project photos parse and export into data.csv', () => {
  const rec = buildRecordFromForm({
    customerName: 'РТУ МИРЭА',
    photos: 'https://example.org/1.jpg\nhttps://example.org/2.jpg javascript:alert(1)',
  }, 'row-10');
  assert.deepEqual(rec.photos, ['https://example.org/1.jpg', 'https://example.org/2.jpg']);
  assert.equal(rec.photo, 'https://example.org/1.jpg');

  const csv = serializeSalesToCsv([rec]);
  assert.ok(csv.includes('https://example.org/1.jpg https://example.org/2.jpg'));
});
