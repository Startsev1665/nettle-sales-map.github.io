import { config } from '../config.js';

let pending;

export function loadVectorSdk() {
  if (pending) return pending;
  pending = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const url = new URL('https://api-maps.yandex.ru/v3/');
    url.search = new URLSearchParams({ apikey: config.vectorMapKey.trim(), lang: 'ru_RU' });
    const timer = setTimeout(fail, config.mapTimeout);
    function fail() {
      clearTimeout(timer);
      script.remove();
      reject(new Error('Yandex Maps 3.0 failed to load'));
    }

    script.onerror = fail;
    script.onload = async () => {
      try {
        const sdk = globalThis.ymaps3;
        await sdk.ready;
        sdk.import.registerCdn('https://cdn.jsdelivr.net/npm/{package}', [
          '@yandex/ymaps3-clusterer@0.0.13',
          '@yandex/ymaps3-default-ui-theme@0.0.25',
        ]);
        const [clustering, controls] = await Promise.all([
          sdk.import('@yandex/ymaps3-clusterer'),
          sdk.import('@yandex/ymaps3-default-ui-theme'),
        ]);
        clearTimeout(timer);
        resolve({ sdk, clustering, controls });
      } catch {
        fail();
      }
    };
    script.src = url.href;
    document.head.append(script);
  }).catch(error => {
    pending = undefined;
    throw error;
  });
  return pending;
}
