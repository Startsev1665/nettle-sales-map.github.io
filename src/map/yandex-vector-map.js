import { config } from '../config.js';
import { onLocaleChange, t } from '../i18n/index.js';
import { clusterZoom, sameLocation } from './cluster-details.js';
import { markerProducts, markerSize, markerState, productShare } from './marker-style.js';
import { vectorPalette } from './vector-palette.js';
import { loadVectorSdk } from './vector-sdk.js';
import { mountGroupPulse } from './group-pulse.js';

// The app uses [latitude, longitude]. Only the SDK adapter uses [longitude, latitude].
const swap = ([first, second]) => [second, first];

export async function createYandexVectorMap(element, options) {
  return mountVectorMap(element, options, await loadVectorSdk());
}

function mountVectorMap(element, { theme, getInsets, onSelect, onGroup, onBackgroundClick }, dependencies) {
  const { sdk, clustering: { YMapClusterer, clusterByGrid }, controls: { YMapZoomControl } } = dependencies;
  const { YMap, YMapDefaultSchemeLayer, YMapDefaultFeaturesLayer, YMapControls, YMapMarker, YMapListener } = sdk;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const groupPulse = mountGroupPulse(element);
  const records = new Map();
  let selection = null;
  let selectedMarker;
  let hovered = null;
  let activeGroup = null;
  let groupIds = new Set();

  function margins() {
    const { top, right, bottom, left } = getInsets();
    return [top, right, bottom, left].map(value => Math.max(0, Math.round(value)));
  }
  const scheme = new YMapDefaultSchemeLayer({ customization: vectorPalette(theme.getTheme()) });
  const map = new YMap(element, {
    mode: 'vector',
    theme: theme.getTheme(),
    location: { center: swap(config.center), zoom: config.zoom },
    margin: margins(),
    zoomRange: { min: 2, max: 19 },
  });

  function move(location) {
    map.update({ margin: margins(), location: {
      ...location, duration: motion.matches ? 0 : 420, easing: 'ease-out',
    } });
  }

  function updateMarkerState(marker) {
    const state = markerState(marker.dataset.vectorRecords.split(' '), { selected: selection, hovered, groupIds });
    for (const className of ['is-selected', 'is-hovered', 'is-in-group']) {
      marker.classList.toggle(className, className === state);
    }
  }

  function highlight() {
    for (const marker of element.querySelectorAll('[data-vector-records]')) {
      updateMarkerState(marker);
    }
  }

  function groupClick(items, coordinates, button) {
    const marker = button.getBoundingClientRect();
    const view = element.getBoundingClientRect();
    groupPulse.play(marker.left + marker.width / 2 - view.left, marker.top + marker.height / 2 - view.top, markerSize(items.length));
    onGroup({ records: items, center: swap(coordinates), identical: sameLocation(items), startZoom: map.zoom });
  }

  function markerAt(coordinates, items, { cluster = false, selected = false } = {}) {
    const anchor = document.createElement('div');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `nettle-marker vector-marker nettle-marker--${cluster ? 'cluster' : 'point'}`;
    button.dataset.vectorRecords = items.map(item => item.id).join(' ');
    updateMarkerState(button);
    if (cluster) {
      button.style.setProperty('--marker-size', `${markerSize(items.length)}px`);
      button.dataset.vectorCount = items.length;
    }
    const name = items[0].customerName || t('unknown');
    button.setAttribute('aria-label', cluster ? t('groupedProjects', { count: items.length }) : name);
    const counts = { nb: 0, nd: 0 };
    for (const item of items) {
      counts.nb += item.products.nb;
      counts.nd += item.products.nd;
    }
    const ring = document.createElement('span');
    ring.className = 'marker-ring';
    const productClass = markerProducts(counts);
    if (productClass) button.classList.add(productClass);
    button.style.setProperty('--product-share', `${productShare(counts)}%`);
    const core = document.createElement('span');
    core.className = 'marker-core';
    if (cluster) core.textContent = items.length;
    button.append(ring, core);
    anchor.append(button);
    button.addEventListener('click', event => {
      event.stopPropagation();
      if (cluster) {
        const visibleItems = items.filter(item => records.has(item.id));
        if (visibleItems.length) groupClick(visibleItems, coordinates, button);
        return;
      }
      const current = records.get(items[0].id);
      if (!current) return;
      const coincident = [...records.values()].filter(item => sameLocation([current, item]));
      if (!selected && coincident.length > 1) groupClick(coincident, coordinates, button);
      else onSelect(current.id, 15);
    });
    if (selected) {
      const label = document.createElement('span');
      label.className = 'selected-map-label vector-marker-label';
      label.textContent = name;
      anchor.append(label);
    }
    return new YMapMarker({ coordinates, zIndex: selected ? 100 : cluster ? items.length : 1 }, anchor);
  }

  let clusterer;
  try {
    clusterer = new YMapClusterer({
      method: clusterByGrid({ gridSize: 64 }),
      features: [],
      marker: feature => markerAt(feature.geometry.coordinates, [feature.properties.record]),
      cluster: (coordinates, features) => markerAt(coordinates, features.map(feature => feature.properties.record), { cluster: true }),
    });
    map.addChild(scheme)
      .addChild(new YMapDefaultFeaturesLayer({}))
      .addChild(clusterer)
      .addChild(new YMapControls({ position: 'right' }, [new YMapZoomControl({})]))
      .addChild(new YMapListener({ layer: 'any', onClick: onBackgroundClick }));
  } catch (error) {
    map.destroy();
    throw error;
  }

  const stopTheme = theme.subscribe(value => {
    map.update({ theme: value });
    scheme.update({ customization: vectorPalette(value) });
  });
  const stopLocale = onLocaleChange(() => {
    for (const marker of element.querySelectorAll('[data-vector-count]')) {
      marker.setAttribute('aria-label', t('groupedProjects', { count: marker.dataset.vectorCount }));
    }
  });
  function updateSelection() {
    if (selectedMarker) map.removeChild(selectedMarker);
    const features = [...records.values()].filter(record => record.id !== selection).map(record => ({
      type: 'Feature', id: record.id, geometry: { type: 'Point', coordinates: swap(record.coordinates) },
      properties: { record },
    }));
    clusterer.update({ features });
    const record = records.get(selection);
    selectedMarker = record ? markerAt(swap(record.coordinates), [record], { selected: true }) : undefined;
    if (selectedMarker) map.addChild(selectedMarker);
  }

  return {
    setRecords(visible) {
      records.clear();
      for (const record of visible) if (record.coordinates) records.set(record.id, record);
      updateSelection();
    },
    fitRecords() {
      const mapped = [...records.values()];
      if (!mapped.length) return;
      if (sameLocation(mapped)) { move({ center: swap(mapped[0].coordinates), zoom: 15 }); return; }
      const [latitudes, longitudes] = [0, 1].map(axis => mapped.map(record => record.coordinates[axis]));
      move({ bounds: [
        [Math.min(...longitudes), Math.min(...latitudes)],
        [Math.max(...longitudes), Math.max(...latitudes)],
      ] });
    },
    focusRecord(id, minimumZoom = 15) {
      const record = records.get(id);
      if (record) move({ center: swap(record.coordinates), zoom: Math.max(map.zoom, minimumZoom) });
    },
    focusGroup({ records: items, center, identical, startZoom }) {
      const projection = {
        toGlobalPixels(point, zoom) {
          const scale = 256 * 2 ** zoom;
          const { x, y } = map.projection.toWorldCoordinates(swap(point));
          return [(x + 1) * scale / 2, (1 - y) * scale / 2];
        },
      };
      const zoom = identical ? Math.max(startZoom, 15) : clusterZoom({
        records: items, center, currentZoom: startZoom,
        size: [element.clientWidth, element.clientHeight], insets: getInsets(), projection,
      });
      move({ center: swap(center), zoom });
    },
    setSelection(id, group) {
      if (group !== activeGroup) {
        activeGroup = group;
        groupIds = new Set(group?.records.map(record => record.id));
        if (selection === id) highlight();
      }
      if (selection === id) return;
      selection = id;
      updateSelection();
      highlight();
    },
    setHover(id) { if (hovered !== id) { hovered = id; highlight(); } },
    destroy() { groupPulse.destroy(); stopTheme(); stopLocale(); map.destroy(); },
  };
}
