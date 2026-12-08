export function productShare(counts) {
  const nb = Math.max(0, Number(counts.nb) || 0), nd = Math.max(0, Number(counts.nd) || 0);
  return nb + nd ? Math.round(nb / (nb + nd) * 100) : 0;
}
export function markerProducts({ nb = 0, nd = 0 }) {
  if (nb > 0 && nd > 0) return 'has-mixed-products';
  return nb > 0 || nd > 0 ? '' : 'no-products';
}

export function markerSize(count = 0) {
  if (count < 2) return 18;
  if (count < 5) return 28;
  if (count < 15) return 34;
  if (count < 35) return 38;
  return 40;
}

export function markerState(ids, { selected, hovered, groupIds }) {
  if (ids.includes(selected)) return 'is-selected';
  if (ids.includes(hovered)) return 'is-hovered';
  return ids.some(id => groupIds.has(id)) ? 'is-in-group' : '';
}

export function createMarkerLayout(sdk) {
  return sdk.templateLayoutFactory.createClass(`<div class="nettle-marker nettle-marker--{{ properties.kind }} {{ properties.hubState }} {{ properties.visualState }} {{ properties.productState }} {{ properties.pointerState }}" style="--marker-size:{{ properties.size }}px;--product-share:{{ properties.share }}%;--phase:{{ properties.phase }}s"><span class="marker-shadow"></span><span class="marker-halo"></span><span class="marker-ring"></span><span class="marker-core">{{ properties.count }}</span></div>`);
}
export function markerOptions(layout, count = 0) {
  return { iconLayout: layout, iconShape: { type: 'Circle', coordinates: [0, 0], radius: count ? markerSize(count) / 2 : 20 }, hideIconOnBalloonOpen: false };
}
