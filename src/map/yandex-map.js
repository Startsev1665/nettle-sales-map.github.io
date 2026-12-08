import { mountMapPreview } from '../ui/map-preview.js';
import { clusterZoom, sameLocation } from './cluster-details.js';
import { createMarkerLayout, markerOptions, markerProducts, markerSize, markerState, productShare } from './marker-style.js';
import { createCamera, targetCenter } from './camera.js';
import { mountMapPresentation } from './presentation.js';
import { mountGroupPulse } from './group-pulse.js';
import { mountFlightArcs } from './flight-arcs.js';
import { config, products } from '../config.js';
let sdkPromise;
function loadSdk() {
  if (sdkPromise) return sdkPromise;
  sdkPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const timer = setTimeout(() => fail(), config.mapTimeout);
    function fail() { clearTimeout(timer); script.remove(); reject(new Error('Не удалось загрузить Яндекс Карты. Проверьте сеть и ключ API.')); }
    script.onerror = fail;
    script.onload = () => {
      if (!globalThis.ymaps) return fail();
      globalThis.ymaps.ready(() => { clearTimeout(timer); resolve(globalThis.ymaps); });
    };
    if (globalThis.ymaps) script.onload();
    else { script.src = config.mapUrl; document.head.append(script); }
  }).catch(error => { sdkPromise = undefined; throw error; });
  return sdkPromise;
}
export async function createYandexMap(element, { onSelect, onGroup, onBackgroundClick, theme, getInsets }) {
  const sdk = await loadSdk();
  const map = new sdk.Map(element, { center: config.center, zoom: config.zoom, type: 'yandex#map', controls: ['zoomControl'], behaviors: ['drag', 'scrollZoom'] }, { backgroundColor: 'transparent' });
  const projection = map.options.get('projection');
  const initialCenter = projection.toGlobalPixels(config.center, config.zoom);
  map.setGlobalPixelCenter(targetCenter(initialCenter, map.container.getSize(), getInsets()), config.zoom);
  const ground = map.panes.get('ground').getElement();
  ground.classList.add('nettle-map-ground');
  const stopPresentation = mountMapPresentation({ ground });
  const markerLayout = createMarkerLayout(sdk);
  const clusterer = new sdk.Clusterer({ hasBalloon: false, clusterDisableClickZoom: true, zoomMargin: 70, viewportMargin: 160 });
  const markers = new Map();
  const recordsById = new Map();
  const preview = mountMapPreview(element.parentElement);
  const groupPulse = mountGroupPulse(element);
  const label = document.createElement('div'); label.className = 'selected-map-label'; label.hidden = true; element.parentElement.append(label);
  function viewportPoint(coordinates) {
    const pixel = projection.toGlobalPixels(coordinates, map.getZoom());
    const center = map.getGlobalPixelCenter(), size = map.container.getSize();
    return [pixel[0] - center[0] + size[0] / 2, pixel[1] - center[1] + size[1] / 2];
  }
  const flightArcs = mountFlightArcs(element, { project: viewportPoint });
  let lastFocusedCoords = [55.7558, 37.6173];
  let lastMapPixel = map.getGlobalPixelCenter();
  function syncParallaxShift() {
    const nextPixel = map.getGlobalPixelCenter();
    const dx = lastMapPixel[0] - nextPixel[0];
    const dy = lastMapPixel[1] - nextPixel[1];
    lastMapPixel = nextPixel;
    if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) flightArcs.shift(dx, dy);
  }
  map.events.add('actiontick', syncParallaxShift);
  map.events.add('boundschange', syncParallaxShift);
  function positionLabel() {
    const record = recordsById.get(selected);
    if (!record?.coordinates) { label.hidden = true; return; }
    const [x, y] = viewportPoint(record.coordinates), size = map.container.getSize();
    label.hidden = x < 20 || x > size[0]-20 || y < 45 || y > size[1]-30;
    label.textContent = record.customerName; label.title = record.customerName;
    label.style.left = `${element.offsetLeft+x}px`; label.style.top = `${element.offsetTop+y-30}px`;
  }
  map.events.add('boundschange', positionLabel);
  map.events.add('boundschange', preview.close);
  let selected = null, hovered = null, activeRecords = [], activeGroup = null, groupIds = new Set();
  let pickHandler = null;
  function handleMapClick(event) {
    if (pickHandler) {
      const coords = event.get('coords');
      const cb = pickHandler;
      pickHandler = null;
      element.classList.remove('is-picking');
      cb(coords);
      return;
    }
    onBackgroundClick?.();
  }
  map.events.add('click', handleMapClick);
  const camera = createCamera({ map, projection, getInsets,
    reducedMotion: () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches });
  const cancelCamera = () => camera.cancel();
  element.addEventListener('pointerdown', cancelCamera); element.addEventListener('wheel', cancelCamera, { passive: true });
  function openGroup(records, center) {
    if (!records.length) return;
    preview.close();
    groupPulse.play(...viewportPoint(center), markerSize(records.length));
    const identical = sameLocation(records);
    onGroup({ records, center, identical, startZoom: map.getZoom() });
  }
  function bindPointer(marker, previewGroup) {
    marker.properties.set('pointerState', '');
    marker.events.add('mouseenter', () => {
      marker.properties.set('pointerState', 'is-pointer-over');
      previewGroup?.();
    });
    marker.events.add('mouseleave', () => {
      marker.properties.set('pointerState', '');
      if (previewGroup) preview.close();
    });
  }
  function visualState(ids) { return markerState(ids, { selected, hovered, groupIds }); }
  function highlight() {
    for (const [id, marker] of markers) {
      const state = visualState([id]);
      if (marker.properties.get('visualState') !== state) {
        marker.properties.set('visualState', state);
        marker.options.set('zIndex', id === selected ? 1000 : id === hovered ? 900 : 0);
      }
    }
    for (const cluster of clusterer.getClusters()) {
      const state = visualState(cluster.properties.get('geoObjects').map(marker => marker.properties.get('id')));
      if (cluster.properties.get('visualState') !== state) cluster.properties.set('visualState', state);
    }
  }
  clusterer.createCluster = function(center, objects) {
    const cluster = sdk.Clusterer.prototype.createCluster.call(this, center, objects);
    const counts = Object.fromEntries(products.map(product => [product.id, objects.reduce((sum, object) => sum + (object.properties.get('counts')[product.id] ?? 0), 0)]));
    cluster.properties.set({
      share: productShare(counts), count: objects.length, size: markerSize(objects.length), kind: 'cluster',
      hubState: objects.length >= 10 ? 'is-hub' : '',
      phase: ((objects.length * 0.73) % 4).toFixed(2),
      productState: markerProducts(counts),
      visualState: visualState(objects.map(object => object.properties.get('id'))),
    });
    cluster.options.set(markerOptions(markerLayout, objects.length));
    const items = () => objects.map(object => recordsById.get(object.properties.get('id'))).filter(Boolean);
    bindPointer(cluster, () => {
      const records = items();
      preview.show(records, sameLocation(records));
    });
    cluster.events.add('click', () => openGroup(items(), center));
    return cluster;
  };
  map.geoObjects.add(clusterer);
  map.events.add('click', onBackgroundClick);
  map.controls.get('zoomControl').options.set({ position: { right: 20, bottom: 115 }, size: 'small' });
  return {
    setRecords(records) {
      preview.close();
      recordsById.clear(); for (const record of records) recordsById.set(record.id, record);
      const visible = [];
      for (const record of records) {
        if (!record.coordinates) continue;
        if (!markers.has(record.id)) {
          const marker = new sdk.Placemark(record.coordinates, { id: record.id, counts: record.products, share: productShare(record.products), count: '', size: markerSize(), hubState: '', phase: '0', productState: markerProducts(record.products), kind: 'point', visualState: '' },
            markerOptions(markerLayout));
          bindPointer(marker);
          marker.events.add('click', () => {
            const current = recordsById.get(record.id);
            const matches = [...recordsById.values()].filter(item => sameLocation([current, item]));
            if (matches.length > 1) openGroup(matches, record.coordinates);
            else {
              preview.close();
              onSelect(record.id, 15);
            }
          });
          markers.set(record.id, marker);
        }
        visible.push(markers.get(record.id));
      }
      const next = new Set(visible.map(marker => marker.properties.get('id')));
      const previous = new Set(activeRecords);
      const removed = activeRecords.filter(id => !next.has(id) && id !== selected).map(id => markers.get(id));
      const added = [...next].filter(id => !previous.has(id) && id !== selected).map(id => markers.get(id));
      if (removed.length) clusterer.remove(removed);
      if (added.length) clusterer.add(added);
      // Update existing markers' coordinates & visual properties when edited by manager
      for (const record of records) {
        if (!record.coordinates) continue;
        const marker = markers.get(record.id);
        if (!marker) continue;
        const prev = marker.geometry.getCoordinates();
        if (prev[0] !== record.coordinates[0] || prev[1] !== record.coordinates[1]) {
          marker.geometry.setCoordinates(record.coordinates);
        }
        marker.properties.set({
          counts: record.products,
          share: productShare(record.products),
          productState: markerProducts(record.products),
        });
      }
      activeRecords = [...next]; hovered = null;
      highlight();
    },
    fitRecords() { camera.cancel(); const points = activeRecords.map(id => markers.get(id).geometry.getCoordinates()); const bounds = points.length ? [ [Math.min(...points.map(p => p[0])), Math.min(...points.map(p => p[1]))], [Math.max(...points.map(p => p[0])), Math.max(...points.map(p => p[1]))] ] : null; if (bounds) map.setBounds(bounds, { checkZoomRange: true, zoomMargin: element.clientWidth < 651 ? [150, 25, 260, 25] : [100, 50, 80, 350] }); },
    focusRecord(id, minimumZoom) {
      const marker = markers.get(id);
      if (!marker) return;
      const coords = marker.geometry.getCoordinates();
      const record = recordsById.get(id);
      const nb = record?.products?.nb || 0;
      const nd = record?.products?.nd || 0;
      const color = nb > nd ? '#1764df' : nd > nb ? '#08874f' : '#0ab0cb';
      flightArcs.launch(lastFocusedCoords, coords, color);
      lastFocusedCoords = coords;
      camera.focus(coords, minimumZoom);
    },
    focusGroup({ records, center, identical, startZoom }, exactZoom = false) {
      const zoom = identical ? Math.max(startZoom, 15) : clusterZoom({
        records, center, currentZoom: startZoom,
        size: map.container.getSize(), insets: getInsets(), projection,
      });
      camera.focus(center, zoom, { exactZoom });
    },
    setHover(id) { if (id === hovered) return; hovered = id; highlight(); },
    setSelection(id, group) {
      if (id === selected && group === activeGroup) return;
      if (group !== activeGroup) {
        activeGroup = group;
        groupIds = new Set(group?.records.map(record => record.id));
      }
      if (id === selected) { highlight(); return; }
      camera.cancel();
      const previous = markers.get(selected);
      if (previous) { map.geoObjects.remove(previous); if (activeRecords.includes(selected)) clusterer.add(previous); }
      selected = id;
      const marker = markers.get(id);
      if (marker && activeRecords.includes(id)) { clusterer.remove(marker); map.geoObjects.add(marker); }
      highlight();
      preview.close(); positionLabel();
      element.classList.toggle('has-map-selection', Boolean(marker));
    },
    setPickMode(active, onPick) {
      pickHandler = active ? onPick : null;
      element.classList.toggle('is-picking', Boolean(active));
    },
    destroy() { pickHandler = null; element.classList.remove('is-picking'); map.events.remove('click', handleMapClick); flightArcs.destroy(); groupPulse.destroy(); preview.destroy(); label.remove(); map.events.remove('actiontick', syncParallaxShift); map.events.remove('boundschange', syncParallaxShift); map.events.remove('boundschange', positionLabel); map.events.remove('boundschange', preview.close); camera.cancel(); element.removeEventListener('pointerdown', cancelCamera); element.removeEventListener('wheel', cancelCamera); stopPresentation(); ground.classList.remove('nettle-map-ground'); markers.clear(); map.destroy(); },
  };
}
