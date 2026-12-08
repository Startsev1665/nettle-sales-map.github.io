export function pickTourStops(records, limit = 12) {
  const mapped = records.filter(r => Array.isArray(r.coordinates) && r.coordinates.length === 2);
  if (!mapped.length) return [];

  // Score records by equipment volume, rich description/photo, and recency; deduplicate by city for geographic variety
  const score = record => {
    const units = (record.products?.nb || 0) + (record.products?.nd || 0);
    const hasRichCopy = record.description ? 8 : record.content ? 3 : 0;
    const hasPhoto = record.photo ? 10 : 0;
    const recency = (record.deliveryPeriod?.endYear || 2015) - 2015;
    return units * 2 + hasRichCopy + hasPhoto + recency * 0.4;
  };

  const sorted = [...mapped].sort((a, b) => score(b) - score(a));
  const seenCities = new Set();
  const chosen = [];

  for (const record of sorted) {
    const cityKey = (record.city || record.region || record.id).toLowerCase();
    if (seenCities.has(cityKey)) continue;
    seenCities.add(cityKey);
    chosen.push(record);
    if (chosen.length >= limit) break;
  }

  // Order west-to-east for a sweeping cinematic arc across the map
  chosen.sort((a, b) => a.coordinates[1] - b.coordinates[1]);
  return chosen;
}

export function createTourController({ onStep, onStateChange, dwellMs = 6500 }) {
  let stops = [];
  let index = -1;
  let running = false;
  let paused = false;
  let timer = null;

  function emit() {
    onStateChange?.({
      running,
      paused,
      index,
      total: stops.length,
      current: stops[index] ?? null,
      dwellMs,
    });
  }

  function clearTimer() {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  }

  function scheduleNext() {
    clearTimer();
    if (!running || paused || !stops.length) return;
    timer = setTimeout(() => {
      goTo((index + 1) % stops.length);
    }, dwellMs);
  }

  function goTo(nextIndex) {
    if (!stops.length) return;
    index = ((nextIndex % stops.length) + stops.length) % stops.length;
    onStep?.(stops[index], index, stops.length);
    emit();
    scheduleNext();
  }

  return {
    start(records) {
      stops = pickTourStops(records);
      if (!stops.length) return false;
      running = true;
      paused = false;
      goTo(0);
      return true;
    },
    stop() {
      if (!running) return;
      clearTimer();
      running = false;
      paused = false;
      index = -1;
      emit();
    },
    pause() {
      if (!running || paused) return;
      clearTimer();
      paused = true;
      emit();
    },
    resume() {
      if (!running || !paused) return;
      paused = false;
      emit();
      scheduleNext();
    },
    togglePause() {
      if (!running) return;
      if (paused) this.resume();
      else this.pause();
    },
    next() {
      if (!running) return;
      goTo(index + 1);
    },
    prev() {
      if (!running) return;
      goTo(index - 1);
    },
    isRunning: () => running,
    isPaused: () => paused,
    destroy() {
      clearTimer();
      running = false;
      paused = false;
      stops = [];
    },
  };
}
