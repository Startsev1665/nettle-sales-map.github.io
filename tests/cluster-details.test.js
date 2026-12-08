import test from 'node:test';
import assert from 'node:assert/strict';
import { clusterZoom, sameLocation } from '../src/map/cluster-details.js';
test('coincident records are identified without grouping different locations',()=>{
 assert.equal(sameLocation([{coordinates:[55,37]},{coordinates:[55,37]}]),true);
 assert.equal(sameLocation([{coordinates:[55,37]},{coordinates:[55.001,37]}]),false);
 assert.equal(sameLocation([{coordinates:null}]),false);assert.equal(sameLocation([]),false);
});

test('group camera approaches cities and frames wider groups at a lower zoom', () => {
 const view = { center: [0, 0], currentZoom: 4, size: [1280, 720],
   insets: { left: 380, right: 440, top: 100, bottom: 60 },
   projection: { toGlobalPixels: point => point } };
 assert.equal(clusterZoom({ ...view, records: [
  { city: 'Москва', coordinates: [100, -100] }, { city: 'Москва', coordinates: [150, 100] },
 ] }), 11);
 assert.equal(clusterZoom({ ...view, records: [
  { city: 'Казань', coordinates: [-4800, -900] }, { city: 'Пермь', coordinates: [4800, 900] },
 ] }), 6);
});
