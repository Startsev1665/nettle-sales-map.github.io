export function mountPanorama(container, { getSdk = () => globalThis.ymaps } = {}) {
  const stage = container.querySelector('.panorama-stage') || container;
  const cache = new Map();
  let player = null;
  let generation = 0;

  function destroyPlayer() {
    if (player) {
      try { player.destroy(); } catch {}
      player = null;
    }
    stage.replaceChildren();
  }

  function clear() {
    generation++;
    destroyPlayer();
    container.hidden = true;
    delete container.dataset.state;
  }

  function ensureModules(sdk) {
    if (sdk.panorama?.locate && sdk.panorama?.Player && sdk.panorama?.isSupported) return null;
    if (typeof sdk.ready !== 'function') return null;
    return new Promise((resolve, reject) => {
      try {
        const maybePromise = sdk.ready(['panorama.locate', 'panorama.Player', 'panorama.isSupported']);
        if (maybePromise && typeof maybePromise.then === 'function') {
          maybePromise.then(resolve, reject);
        } else {
          sdk.ready(resolve);
        }
      } catch (err) {
        reject(err);
      }
    });
  }

  async function locate(sdk, coordinates) {
    const key = `${coordinates[0].toFixed(6)},${coordinates[1].toFixed(6)}`;
    if (cache.has(key)) return cache.get(key);

    let panoramas = await sdk.panorama.locate(coordinates, { layer: 'yandex#panorama' });
    if (!Array.isArray(panoramas) || !panoramas.length) {
      try {
        panoramas = await sdk.panorama.locate(coordinates, { layer: 'yandex#airPanorama' });
      } catch {
        panoramas = [];
      }
    }
    const found = Array.isArray(panoramas) && panoramas.length > 0 ? panoramas[0] : null;
    if (cache.size > 80) cache.delete(cache.keys().next().value);
    cache.set(key, found);
    return found;
  }

  async function show(coordinates) {
    const token = ++generation;
    destroyPlayer();
    if (!coordinates || !Array.isArray(coordinates) || coordinates.length !== 2) {
      container.hidden = true;
      delete container.dataset.state;
      return false;
    }

    const sdk = getSdk();
    if (!sdk) {
      container.hidden = true;
      delete container.dataset.state;
      return false;
    }

    container.hidden = false;
    container.dataset.state = 'loading';

    try {
      const pendingModules = ensureModules(sdk);
      if (pendingModules) await pendingModules;
      if (token !== generation) return false;

      if (!sdk.panorama?.isSupported?.()) {
        container.hidden = true;
        delete container.dataset.state;
        return false;
      }

      const panorama = await locate(sdk, coordinates);
      if (token !== generation) return false;
      if (!panorama) {
        container.hidden = true;
        delete container.dataset.state;
        return false;
      }

      player = new sdk.panorama.Player(stage, panorama, {
        controls: ['zoomControl', 'fullscreenControl', 'panoramaName'],
        hotkeysEnabled: false,
        suppressMapOpenBlock: true,
      });
      container.dataset.state = 'ready';
      return true;
    } catch (error) {
      console.warn('[Nettle Panorama]', error);
      if (token === generation) {
        container.hidden = true;
        delete container.dataset.state;
      }
      return false;
    }
  }

  return {
    show,
    clear,
    destroy() {
      clear();
      cache.clear();
    },
  };
}
