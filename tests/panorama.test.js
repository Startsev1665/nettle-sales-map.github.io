import test from 'node:test';
import assert from 'node:assert/strict';
import { mountPanorama } from '../src/map/panorama.js';

function createFakeContainer() {
  const stage = { replaceChildren() {} };
  return {
    hidden: true,
    dataset: {},
    querySelector(selector) { return selector === '.panorama-stage' ? stage : null; },
  };
}

test('panorama mounts player, caches lookups, and destroys previous player', async () => {
  let locateCalls = 0;
  let destroyCalls = 0;
  const fakeSdk = {
    panorama: {
      isSupported: () => true,
      async locate(coords) {
        locateCalls++;
        return [{ id: `pano-${coords[0]}` }];
      },
      Player: class {
        constructor(el, pano, opts) {
          this.el = el;
          this.pano = pano;
          this.opts = opts;
        }
        destroy() { destroyCalls++; }
      },
    },
  };

  const container = createFakeContainer();
  const controller = mountPanorama(container, { getSdk: () => fakeSdk });

  assert.equal(await controller.show([55.75, 37.61]), true);
  assert.equal(container.hidden, false);
  assert.equal(container.dataset.state, 'ready');
  assert.equal(locateCalls, 1);

  // Repeat same coordinates uses cache and destroys previous player
  assert.equal(await controller.show([55.75, 37.61]), true);
  assert.equal(locateCalls, 1);
  assert.equal(destroyCalls, 1);

  controller.destroy();
  assert.equal(container.hidden, true);
  assert.equal(destroyCalls, 2);
});

test('panorama hides gracefully when none found or SDK unsupported', async () => {
  const container = createFakeContainer();
  const unsupported = mountPanorama(container, { getSdk: () => null });
  assert.equal(await unsupported.show([55.75, 37.61]), false);
  assert.equal(container.hidden, true);

  const emptySdk = {
    panorama: {
      isSupported: () => true,
      async locate() { return []; },
      Player: class {},
    },
  };
  const empty = mountPanorama(container, { getSdk: () => emptySdk });
  assert.equal(await empty.show([55.75, 37.61]), false);
  assert.equal(container.hidden, true);
});

test('panorama cancels stale async locate when switching rapidly', async () => {
  let resolveFirst;
  let mounted = [];
  const fakeSdk = {
    panorama: {
      isSupported: () => true,
      locate(coords) {
        if (coords[0] === 1) return new Promise(resolve => { resolveFirst = () => resolve([{ id: 'first' }]); });
        return Promise.resolve([{ id: 'second' }]);
      },
      Player: class {
        constructor(_el, pano) { mounted.push(pano.id); }
        destroy() {}
      },
    },
  };

  const container = createFakeContainer();
  const controller = mountPanorama(container, { getSdk: () => fakeSdk });
  const firstPromise = controller.show([1, 1]);
  const secondResult = await controller.show([2, 2]);
  resolveFirst();
  const firstResult = await firstPromise;

  assert.equal(secondResult, true);
  assert.equal(firstResult, false);
  assert.deepEqual(mounted, ['second']);
});
