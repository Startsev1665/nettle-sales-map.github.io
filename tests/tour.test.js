import test from 'node:test';
import assert from 'node:assert/strict';
import { pickTourStops, createTourController } from '../src/ui/tour.js';
import { animateCount } from '../src/ui/motion.js';

test('pickTourStops deduplicates cities, skips unmapped, and orders west-to-east', () => {
  const sample = [
    { id: '1', city: 'Владивосток', coordinates: [43.1, 131.9], products: { nb: 2, nd: 0 }, deliveryPeriod: { endYear: 2023 } },
    { id: '2', city: 'Москва', coordinates: [55.7, 37.6], products: { nb: 1, nd: 1 }, deliveryPeriod: { endYear: 2022 } },
    { id: '3', city: 'Москва', coordinates: [55.8, 37.5], products: { nb: 5, nd: 2 }, deliveryPeriod: { endYear: 2024 } },
    { id: '4', city: 'Без координат', coordinates: null, products: { nb: 9, nd: 9 }, deliveryPeriod: { endYear: 2025 } },
    { id: '5', city: 'Калининград', coordinates: [54.7, 20.5], products: { nb: 0, nd: 1 }, deliveryPeriod: { endYear: 2021 } },
  ];

  const stops = pickTourStops(sample, 10);
  assert.equal(stops.length, 3);
  assert.deepEqual(stops.map(s => s.id), ['5', '3', '1']);
});

test('tour controller steps through stops, pauses, resumes, and stops cleanly', () => {
  const records = [
    { id: 'a', city: 'A', coordinates: [55, 30], products: { nb: 1, nd: 0 }, deliveryPeriod: {} },
    { id: 'b', city: 'B', coordinates: [55, 40], products: { nb: 1, nd: 0 }, deliveryPeriod: {} },
  ];
  const visited = [];
  const states = [];
  const tour = createTourController({
    dwellMs: 60000,
    onStep: r => visited.push(r.id),
    onStateChange: s => states.push({ running: s.running, paused: s.paused, index: s.index }),
  });

  assert.equal(tour.start(records), true);
  assert.equal(tour.isRunning(), true);
  assert.deepEqual(visited, ['a']);

  tour.next();
  assert.deepEqual(visited, ['a', 'b']);

  tour.pause();
  assert.equal(tour.isPaused(), true);

  tour.resume();
  assert.equal(tour.isPaused(), false);

  tour.stop();
  assert.equal(tour.isRunning(), false);
  tour.destroy();
});

test('animateCount sets value immediately when requestAnimationFrame is unavailable', () => {
  const el = { textContent: '0' };
  animateCount(el, 85, { suffix: '+' });
  assert.equal(el.textContent, '85+');
});
