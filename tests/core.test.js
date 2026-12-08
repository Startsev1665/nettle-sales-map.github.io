import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { parsePeriod, periodYears } from '../src/domain/delivery-period.js';
import { normalizeSales } from '../src/data/normalize-sales.js';
import { filterOptions, initialFilters, selectVisibleSales } from '../src/domain/filters.js';
import { loadSales } from '../src/data/csv-source.js';
import { createAppState } from '../src/state/app-state.js';
const context = { module: { exports: {} }, exports: {} }; vm.runInNewContext(fs.readFileSync(new URL('../papaparse.min.js', import.meta.url), 'utf8'), context);
const papa = context.module.exports;
const parsed = papa.parse(fs.readFileSync(new URL('../data.csv', import.meta.url), 'utf8'), { header: true, skipEmptyLines: 'greedy' });
const { records, issues } = normalizeSales(parsed.data);
test('real CSV parses and normalizes without losing rows', () => {
 assert.equal(parsed.errors.length, 0); assert.equal(records.length, 300);
 assert.equal(new Set(records.map(r => r.id)).size, records.length);
 assert.ok(records.some(r => r.coordinates)); assert.ok(issues.length);
 assert.ok(records.every(r => Object.values(r.products).every(Number.isFinite)));
});
test('periods preserve uncertainty and include closed ranges', () => {
 assert.deepEqual(periodYears(parsePeriod('2015-2018')), [2015,2016,2017,2018]);
 assert.equal(parsePeriod('2024…').kind, 'open'); assert.equal(parsePeriod('').startYear, null);
 assert.equal(parsePeriod('2025-2020').kind, 'unknown');
});
test('filter combinations, empty selections, search and unknown periods', () => {
 const options = filterOptions(records); const f = initialFilters(options);
 const all = selectVisibleSales(records, f); assert.ok(all.length > 0);
 assert.equal(selectVisibleSales(records, {...f, products: []}).length, 0);
 assert.equal(selectVisibleSales(records, {...f, segments: []}).length, 0);
 assert.ok(selectVisibleSales(records, {...f, supply:'direct'}).every(r => !r.partner));
 assert.ok(selectVisibleSales(records, {...f, supply:'partner'}).every(r => r.partner));
 assert.ok(selectVisibleSales(records, {...f, unknownPeriod:false}).every(r => r.deliveryPeriod.startYear !== null));
 const query=all[0].customerName; assert.ok(selectVisibleSales(records, {...f, query}).some(r => r.id === all[0].id));
 assert.equal(selectVisibleSales(records, {...f, query:'__NO_SUCH_CUSTOMER__'}).length, 0);
});
test('normalizer rejects unsafe links and invalid coordinates', () => {
 const { records, issues } = normalizeSales([{'Координаты':'999,10','Фото/видео':'javascript:alert(1)','NB':'oops','ND':'-1'}]);
 assert.equal(records[0].coordinates,null); assert.deepEqual(records[0].links,[]); assert.equal(records[0].products.nb,0); assert.ok(issues.length >= 3);
});
test('client links stay separate from materials and case fields remain optional', () => {
 const { records, issues } = normalizeSales([
   { 'Ссылка': 'https://example.org https://example.org/ javascript:alert(1)', 'Фото/видео': 'https://example.net/video',
     'Описание проекта': '  Описание объекта  ', 'Фото проекта': 'https://example.net/photo.webp' },
   {},
 ]);
 assert.deepEqual(records[0].clientLinks, ['https://example.org/']);
 assert.deepEqual(records[0].links, ['https://example.net/video']);
 assert.equal(records[0].description, 'Описание объекта');
 assert.equal(records[0].photo, 'https://example.net/photo.webp');
 assert.ok(issues.some(issue => issue.code === 'invalid-url'));
 assert.deepEqual(records[1].clientLinks, []);
 assert.equal(records[1].description, '');
 assert.equal(records[1].photo, '');
});
test('subscriptions can be disposed', () => {
 const state=createAppState({ selectedId:null }); let calls=0;
 const off=state.subscribe(() => calls++); state.dispatch({selectedId:'row-2'}); off(); state.dispatch({selectedId:null}); assert.equal(calls,1);
});
test('loader reports HTTP and schema errors and accepts real CSV', async () => {
 const original=globalThis.fetch; globalThis.Papa=papa;
 try {
 globalThis.fetch=async()=>({ok:false,status:404}); await assert.rejects(loadSales({url:'test'}),/404/);
 globalThis.fetch=async()=>({ok:true,text:async()=> 'bad,header\n1,2'}); await assert.rejects(loadSales({url:'test'}),{ code: 'csvColumns' });
 globalThis.fetch=async()=>({ok:true,text:async()=>fs.readFileSync(new URL('../data.csv',import.meta.url),'utf8')}); assert.equal((await loadSales({url:'test'})).records.length,300);
 } finally { globalThis.fetch=original; delete globalThis.Papa; }
});

