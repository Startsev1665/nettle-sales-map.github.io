export function targetCenter(point, size, insets) {
  const [width, height] = size;
  const x = (insets.left + width - insets.right) / 2;
  const y = (insets.top + height - insets.bottom) / 2;
  return [point[0] + width / 2 - x, point[1] + height / 2 - y];
}
export function createCamera({ map, projection, getInsets, reducedMotion, requestFrame = globalThis.requestAnimationFrame, cancelFrame = globalThis.cancelAnimationFrame }) {
  let frame;
  const cancel = () => { if (frame !== undefined) cancelFrame(frame); frame = undefined; };
  return { cancel, focus(coordinates, minimumZoom, { exactZoom = false } = {}) {
    cancel();
    const zoom = map.getZoom();
    const finalZoom = exactZoom ? minimumZoom : Math.max(zoom, minimumZoom ?? zoom);
    const finalCenter = targetCenter(projection.toGlobalPixels(coordinates, finalZoom), map.container.getSize(), getInsets());
    if (minimumZoom !== undefined) {
      map.setGlobalPixelCenter(finalCenter, finalZoom, {
        duration: reducedMotion() ? 0 : 360,
        timingFunction: 'ease-out',
      });
      return;
    }
    const target = finalCenter;
    const start = map.getGlobalPixelCenter();
    if (reducedMotion()) { map.setGlobalPixelCenter(finalCenter, finalZoom); return; }
    const size = map.container.getSize();
    const screens = Math.hypot(target[0] - start[0], target[1] - start[1]) / Math.max(...size);
    const depth = screens > 1.5 ? Math.min(2.5, Math.max(0, zoom - 2), Math.log2(screens)) : 0;
    const duration = depth ? 850 : 420;
    let beginning;
    function step(time) {
      beginning ??= time;
      const progress = Math.min(1, (time - beginning) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const currentZoom = zoom - depth * Math.sin(Math.PI * progress) ** 2;
      const scale = 2 ** (currentZoom - zoom);
      const position = start.map((value, index) => (value + (target[index] - value) * eased) * scale);
      map.setGlobalPixelCenter(position, currentZoom);
      if (progress < 1) frame = requestFrame(step); else frame = undefined;
    }
    frame = requestFrame(step);
  } };
}
