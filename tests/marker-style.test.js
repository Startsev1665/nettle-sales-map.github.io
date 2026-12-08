import test from 'node:test';
import assert from 'node:assert/strict';
import { markerOptions, markerProducts, markerSize, markerState, productShare } from '../src/map/marker-style.js';
test('product ring uses equipment quantities and tolerates missing values',()=>{
 assert.equal(productShare({nb:1,nd:3}),25);assert.equal(productShare({nb:2,nd:0}),100);assert.equal(productShare({}),0);
});

test('a mixed cluster remains mixed when the numeric share rounds to an endpoint', () => {
  const mixed = { nb: 1, nd: 500 };
  assert.equal(productShare(mixed), 0);
  assert.equal(markerProducts(mixed), 'has-mixed-products');
  assert.equal(markerProducts({ nb: 0, nd: 500 }), '');
  assert.equal(markerProducts({}), 'no-products');
});

test('cluster sizes grow with project count and their hit areas match the rendered disks', () => {
  const counts = [2, 5, 15, 35, 300];
  assert.deepEqual(counts.map(markerSize), [28, 34, 38, 40, 40]);
  for (const count of counts) assert.equal(markerOptions({}, count).iconShape.radius, markerSize(count) / 2);
});

test('group membership survives reclustering and keeps hover and selection visible', () => {
  const groupIds = new Set(['a', 'b']);
  const context = { selected: 'b', hovered: 'c', groupIds };
  assert.equal(markerState(['x', 'a'], context), 'is-in-group');
  assert.equal(markerState(['x'], context), '');
  assert.equal(markerState(['c'], context), 'is-hovered');
  assert.equal(markerState(['b', 'c'], context), 'is-selected');
  assert.equal(markerState(['x'], { ...context, groupIds: new Set() }), '');
});
