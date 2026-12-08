export function sameLocation(records) {
  if (!records.length || !records[0]?.coordinates) return false;
  const first = records[0].coordinates;
  return records.every(record => record?.coordinates && record.coordinates.every((value, i) => Math.abs(value - first[i]) < 1e-7));
}

export function clusterZoom({ records, center, currentZoom, size, insets, projection }) {
  const cityZoom = 11;
  const target = Math.min(18, Math.max(cityZoom, Math.floor(currentZoom) + 2));
  const cityCounts = new Map();
  for (const { city } of records) {
    if (city) cityCounts.set(city, (cityCounts.get(city) ?? 0) + 1);
  }
  // A city cluster opens the city even if it includes a few nearby projects.
  if ([...cityCounts.values()].some(count => count / records.length >= .8)) return Math.max(currentZoom, target);

  const origin = projection.toGlobalPixels(center, cityZoom);
  let spanX = 0, spanY = 0;
  for (const { coordinates } of records) {
    const [x, y] = projection.toGlobalPixels(coordinates, cityZoom);
    spanX = Math.max(spanX, 2 * Math.abs(x - origin[0]));
    spanY = Math.max(spanY, 2 * Math.abs(y - origin[1]));
  }
  const width = Math.max(100, size[0] - insets.left - insets.right - 48);
  const height = Math.max(100, size[1] - insets.top - insets.bottom - 48);
  const fit = Math.floor(cityZoom - Math.log2(Math.max(spanX / width, spanY / height)));
  return Math.max(currentZoom, Math.min(target, Math.max(Math.floor(currentZoom) + 1, fit)));
}
