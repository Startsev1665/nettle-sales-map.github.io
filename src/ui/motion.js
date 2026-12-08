const activeCounters = new WeakMap();

export function animateCount(element, target, { duration = 420, suffix = '' } = {}) {
  if (!element) return;
  const end = Number(target) || 0;
  const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const prevFrame = activeCounters.get(element);
  if (prevFrame) cancelAnimationFrame(prevFrame);

  const currentText = element.textContent?.replace(/[^\d-]/g, '');
  const start = currentText !== '' && Number.isFinite(Number(currentText)) ? Number(currentText) : 0;

  if (reduced || start === end || typeof requestAnimationFrame !== 'function') {
    element.textContent = `${end}${suffix}`;
    return;
  }

  const startTime = performance.now();
  function tick(now) {
    const progress = Math.min(1, (now - startTime) / duration);
    const eased = progress === 1 ? 1 : 1 - Math.pow(2, -10 * progress);
    const value = Math.round(start + (end - start) * eased);
    element.textContent = `${value}${suffix}`;
    if (progress < 1) {
      activeCounters.set(element, requestAnimationFrame(tick));
    } else {
      activeCounters.delete(element);
    }
  }
  activeCounters.set(element, requestAnimationFrame(tick));
}

export function mountSpotlightAndMagnet(root = document) {
  const finePointer = globalThis.matchMedia?.('(pointer: fine) and (hover: hover)');
  const reducedMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  if (!finePointer?.matches || reducedMotion?.matches) return () => {};

  const controller = new AbortController();
  const { signal } = controller;

  const SPOTLIGHT_SELECTOR = '.project-row, .group-project, .hero-overlay, .tour-hud, .fit-results, .action-btn, .project-actions a, .manager-btn, .legend-item, .filter-chip, .year-pill, .detail-back, .tour-toggle, .empty-reset-btn';
  const MAGNET_SELECTOR = '.tour-toggle, .fit-results, .manager-btn--primary, .editor-btn--primary';
  let activeMagnet = null;
  let pendingEvent = null;
  let rafId = null;

  function resetMagnet(el) {
    if (!el) return;
    el.style.removeProperty('--mag-x');
    el.style.removeProperty('--mag-y');
  }

  function flushMove() {
    rafId = null;
    const event = pendingEvent;
    pendingEvent = null;
    if (!event) return;
    const target = event.target;
    if (!(target instanceof Element)) return;

    const spot = target.closest(SPOTLIGHT_SELECTOR);
    if (spot) {
      const rect = spot.getBoundingClientRect();
      spot.style.setProperty('--mx', `${(event.clientX - rect.left).toFixed(1)}px`);
      spot.style.setProperty('--my', `${(event.clientY - rect.top).toFixed(1)}px`);
    }

    const magnet = target.closest(MAGNET_SELECTOR);
    if (activeMagnet && activeMagnet !== magnet) {
      resetMagnet(activeMagnet);
      activeMagnet = null;
    }
    if (magnet && !magnet.disabled) {
      activeMagnet = magnet;
      const rect = magnet.getBoundingClientRect();
      const dx = ((event.clientX - (rect.left + rect.width / 2)) / (rect.width / 2)) * 3.5;
      const dy = ((event.clientY - (rect.top + rect.height / 2)) / (rect.height / 2)) * 3.5;
      magnet.style.setProperty('--mag-x', `${dx.toFixed(2)}px`);
      magnet.style.setProperty('--mag-y', `${dy.toFixed(2)}px`);
    }
  }

  root.addEventListener('pointermove', event => {
    pendingEvent = event;
    if (!rafId) rafId = requestAnimationFrame(flushMove);
  }, { passive: true, signal });

  root.addEventListener('pointerleave', () => {
    pendingEvent = null;
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    resetMagnet(activeMagnet);
    activeMagnet = null;
  }, { passive: true, signal });

  return () => {
    if (rafId) cancelAnimationFrame(rafId);
    resetMagnet(activeMagnet);
    controller.abort();
  };
}

export function mountLiquidSegmented(container) {
  if (!container) return { sync() {}, destroy() {} };
  const pill = document.createElement('span');
  pill.className = 'liquid-pill';
  pill.setAttribute('aria-hidden', 'true');
  container.prepend(pill);
  container.classList.add('has-liquid-pill');

  let prevRect = null;
  let moveAnim = null;
  let morphAnim = null;
  const reduced = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  function place(x, width) {
    pill.style.width = `${width}px`;
    pill.style.transform = `translate3d(${x}px, 0, 0)`;
  }

  function sync(animate = false) {
    const active = container.querySelector('[aria-pressed="true"], :has(> input:checked)');
    if (!active) return;
    const x = active.offsetLeft;
    const width = active.offsetWidth;
    if (!width) return;

    const from = prevRect;
    prevRect = { x, width };

    moveAnim?.cancel();
    morphAnim?.cancel();

    if (!animate || !from || reduced() || (from.x === x && from.width === width)) {
      place(x, width);
      return;
    }

    const distance = Math.abs(x - from.x);
    const stretchX = Math.min(1.24, 1.08 + distance / 240);
    const squishY = Math.max(0.84, 0.94 - distance / 600);

    place(x, width);
    moveAnim = pill.animate(
      [
        { transform: `translate3d(${from.x}px, 0, 0)`, width: `${from.width}px` },
        { transform: `translate3d(${x}px, 0, 0)`, width: `${width}px` },
      ],
      { duration: 380, easing: 'cubic-bezier(.22, 1.24, .36, 1)' },
    );

    // Liquid surface-tension stretch mid-flight, then elastic settle
    morphAnim = pill.animate(
      [
        { scale: '1 1', filter: 'brightness(1)' },
        { scale: `${stretchX.toFixed(3)} ${squishY.toFixed(3)}`, filter: 'brightness(1.12)', offset: 0.36 },
        { scale: '0.96 1.04', filter: 'brightness(1.03)', offset: 0.72 },
        { scale: '1 1', filter: 'brightness(1)' },
      ],
      { duration: 420, easing: 'cubic-bezier(.22, 1, .36, 1)' },
    );
  }

  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => sync(false)) : null;
  ro?.observe(container);
  requestAnimationFrame(() => sync(false));

  // Liquid droplet separation on hover: separates smoothly from active pill and merges back on leave
  const fine = globalThis.matchMedia?.('(pointer: fine) and (hover: hover)');
  const hoverCtrl = new AbortController();
  const drop = document.createElement('span');
  drop.className = 'liquid-hover-pill';
  drop.setAttribute('aria-hidden', 'true');
  container.prepend(drop);

  let dropAnim = null;
  let dropRect = null;
  let hoveredBtn = null;

  function placeDrop(x, width) {
    drop.style.width = `${width}px`;
    drop.style.transform = `translate3d(${x}px, 0, 0)`;
  }

  function showDrop(btn) {
    if (!btn || btn === hoveredBtn) return;
    const active = container.querySelector('[aria-pressed="true"], :has(> input:checked)');
    if (!active || btn === active) {
      mergeDropBack();
      return;
    }
    hoveredBtn = btn;
    const targetX = btn.offsetLeft;
    const targetW = btn.offsetWidth;
    if (!targetW) return;

    const originX = dropRect ? dropRect.x : active.offsetLeft;
    const originW = dropRect ? dropRect.w : active.offsetWidth;
    const midX = Math.min(originX, targetX);
    const bridgeW = Math.max(originX + originW, targetX + targetW) - midX;
    dropRect = { x: targetX, w: targetW };

    dropAnim?.cancel();
    drop.classList.add('is-visible');
    placeDrop(targetX, targetW);

    // Subtle surface-tension lean on the main pill toward hovered button
    if (prevRect && !reduced()) {
      const dir = Math.sign(targetX - prevRect.x);
      pill.style.transform = `translate3d(${prevRect.x + dir * 1.5}px, 0, 0)`;
    }

    if (reduced()) return;
    dropAnim = drop.animate(
      [
        { transform: `translate3d(${originX}px, 0, 0)`, width: `${originW}px`, opacity: 0.45 },
        { transform: `translate3d(${midX}px, 0, 0)`, width: `${Math.min(bridgeW, targetW * 1.38)}px`, opacity: 0.85, offset: 0.34 },
        { transform: `translate3d(${targetX}px, 0, 0)`, width: `${targetW}px`, opacity: 1 },
      ],
      { duration: 300, easing: 'cubic-bezier(.22, 1.15, .36, 1)' },
    );
  }

  function mergeDropBack() {
    if (!hoveredBtn && !dropRect) return;
    hoveredBtn = null;
    if (prevRect) place(prevRect.x, prevRect.width);
    const active = container.querySelector('[aria-pressed="true"], :has(> input:checked)');
    const from = dropRect;
    dropRect = null;
    dropAnim?.cancel();

    if (!from || !active || reduced()) {
      drop.classList.remove('is-visible');
      return;
    }
    const backX = active.offsetLeft;
    const backW = active.offsetWidth;
    dropAnim = drop.animate(
      [
        { transform: `translate3d(${from.x}px, 0, 0)`, width: `${from.w}px`, opacity: 1 },
        { transform: `translate3d(${backX}px, 0, 0)`, width: `${backW}px`, opacity: 0 },
      ],
      { duration: 220, easing: 'cubic-bezier(.4, 0, .2, 1)' },
    );
    dropAnim.finished.then(() => {
      if (!hoveredBtn) drop.classList.remove('is-visible');
    }, () => {});
  }

  if (fine?.matches) {
    container.addEventListener('pointerover', event => {
      const btn = event.target instanceof Element ? event.target.closest('.segmented-btn') : null;
      if (btn && container.contains(btn)) showDrop(btn);
    }, { passive: true, signal: hoverCtrl.signal });
    container.addEventListener('pointerleave', mergeDropBack, { passive: true, signal: hoverCtrl.signal });
  }

  return {
    sync(animate = false) {
      hoveredBtn = null;
      dropRect = null;
      dropAnim?.cancel();
      drop.classList.remove('is-visible');
      sync(animate);
    },
    destroy() {
      hoverCtrl.abort();
      dropAnim?.cancel();
      drop.remove();
      moveAnim?.cancel();
      morphAnim?.cancel();
      ro?.disconnect();
      pill.remove();
      container.classList.remove('has-liquid-pill');
    },
  };
}

export function mountLiquidList(container) {
  if (!container) return { ensure() {}, sync() {}, destroy() {} };
  const pill = document.createElement('span');
  pill.className = 'liquid-row-pill';
  pill.setAttribute('aria-hidden', 'true');
  container.classList.add('has-liquid-list');

  let prevRect = null;
  let moveAnim = null;
  let morphAnim = null;
  const reduced = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  function ensure() {
    if (!pill.isConnected) container.prepend(pill);
  }

  function place(y, height) {
    pill.style.height = `${height}px`;
    pill.style.transform = `translate3d(0, ${y}px, 0)`;
  }

  function sync(animate = true) {
    ensure();
    const active = container.querySelector('.project-row[aria-pressed="true"]');
    moveAnim?.cancel();
    morphAnim?.cancel();

    if (!active) {
      pill.classList.remove('is-visible');
      prevRect = null;
      return;
    }

    const y = active.offsetTop;
    const height = active.offsetHeight;
    if (!height) return;

    const from = prevRect;
    prevRect = { y, height };
    pill.classList.add('is-visible');

    if (!animate || !from || reduced() || (from.y === y && from.height === height)) {
      place(y, height);
      return;
    }

    const rawDist = y - from.y;
    const absDist = Math.abs(rawDist);
    // Clamp travel start if jumping far down a long list so it glides smoothly into view
    const startY = absDist > 420 ? y - Math.sign(rawDist) * 140 : from.y;
    const startH = absDist > 420 ? height * 0.92 : from.height;
    const stretchY = Math.min(1.14, 1.04 + Math.min(absDist, 320) / 2600);
    const squishX = Math.max(0.95, 0.99 - Math.min(absDist, 320) / 8000);

    place(y, height);
    moveAnim = pill.animate(
      [
        { transform: `translate3d(0, ${startY}px, 0)`, height: `${startH}px`, opacity: absDist > 420 ? 0.35 : 1 },
        { transform: `translate3d(0, ${y}px, 0)`, height: `${height}px`, opacity: 1 },
      ],
      { duration: 380, easing: 'cubic-bezier(.22, 1.18, .36, 1)' },
    );

    morphAnim = pill.animate(
      [
        { scale: '1 1', filter: 'brightness(1)' },
        { scale: `${squishX.toFixed(3)} ${stretchY.toFixed(3)}`, filter: 'brightness(1.09)', offset: 0.36 },
        { scale: '1.01 0.985', filter: 'brightness(1.02)', offset: 0.72 },
        { scale: '1 1', filter: 'brightness(1)' },
      ],
      { duration: 400, easing: 'cubic-bezier(.22, 1, .36, 1)' },
    );
  }

  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => sync(false)) : null;
  ro?.observe(container);

  return {
    ensure,
    sync,
    destroy() {
      moveAnim?.cancel();
      morphAnim?.cancel();
      ro?.disconnect();
      pill.remove();
      container.classList.remove('has-liquid-list');
    },
  };
}

export function mountLiquidHover(container, itemSelector) {
  const fine = globalThis.matchMedia?.('(pointer: fine) and (hover: hover)');
  if (!container || !fine?.matches) return { ensure() {}, hide() {}, destroy() {} };

  const pill = document.createElement('span');
  pill.className = 'liquid-hover-pill';
  pill.setAttribute('aria-hidden', 'true');
  container.classList.add('has-liquid-hover');

  const controller = new AbortController();
  const reduced = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  let activeItem = null;
  let prevRect = null;
  let anim = null;

  function ensure() {
    if (!pill.isConnected) container.prepend(pill);
  }

  function place(x, y, w, h) {
    pill.style.width = `${w}px`;
    pill.style.height = `${h}px`;
    pill.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  }

  function moveTo(item) {
    ensure();
    if (!item || item === activeItem) return;
    activeItem = item;

    const itemRect = item.getBoundingClientRect();
    const hostRect = container.getBoundingClientRect();
    const x = itemRect.left - hostRect.left - container.clientLeft + container.scrollLeft;
    const y = itemRect.top - hostRect.top - container.clientTop + container.scrollTop;
    const w = itemRect.width;
    const h = itemRect.height;
    if (!w || !h) return;

    const from = prevRect;
    prevRect = { x, y, w, h };
    anim?.cancel();

    const wasVisible = pill.classList.contains('is-visible');
    pill.classList.add('is-visible');

    if (!wasVisible || !from || reduced()) {
      place(x, y, w, h);
      return;
    }

    place(x, y, w, h);
    anim = pill.animate(
      [
        { transform: `translate3d(${from.x}px, ${from.y}px, 0)`, width: `${from.w}px`, height: `${from.h}px` },
        { transform: `translate3d(${x}px, ${y}px, 0)`, width: `${w}px`, height: `${h}px` },
      ],
      { duration: 220, easing: 'cubic-bezier(.22, 1, .36, 1)' },
    );
  }

  function hide() {
    activeItem = null;
    prevRect = null;
    anim?.cancel();
    pill.classList.remove('is-visible');
  }

  container.addEventListener('pointerover', event => {
    const item = event.target instanceof Element ? event.target.closest(itemSelector) : null;
    if (item && container.contains(item)) moveTo(item);
  }, { passive: true, signal: controller.signal });

  container.addEventListener('pointerleave', hide, { passive: true, signal: controller.signal });

  return {
    ensure,
    hide,
    destroy() {
      anim?.cancel();
      controller.abort();
      pill.remove();
      container.classList.remove('has-liquid-hover');
    },
  };
}

export function mountTilt3D(element, { maxDeg = 4.5 } = {}) {
  const fine = globalThis.matchMedia?.('(pointer: fine) and (hover: hover)');
  const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  if (!element || !fine?.matches || reduced?.matches) return () => {};

  const controller = new AbortController();
  const { signal } = controller;

  element.addEventListener('pointermove', event => {
    const rect = element.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((event.clientY - rect.top) / rect.height) * 2 - 1;
    element.style.setProperty('--tilt-x', `${(-ny * maxDeg).toFixed(2)}deg`);
    element.style.setProperty('--tilt-y', `${(nx * maxDeg).toFixed(2)}deg`);
  }, { passive: true, signal });

  element.addEventListener('pointerleave', () => {
    element.style.setProperty('--tilt-x', '0deg');
    element.style.setProperty('--tilt-y', '0deg');
  }, { passive: true, signal });

  return () => {
    element.style.removeProperty('--tilt-x');
    element.style.removeProperty('--tilt-y');
    controller.abort();
  };
}

export function mountSpatialDepth(layers, root = document) {
  const fine = globalThis.matchMedia?.('(pointer: fine) and (hover: hover)');
  const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  if (!fine?.matches || reduced?.matches) return () => {};

  const items = layers.filter(item => item.element);
  if (!items.length) return () => {};

  const controller = new AbortController();
  let targetX = 0, targetY = 0;
  let currentX = 0, currentY = 0;
  let frameId = null;

  function tick() {
    frameId = null;
    currentX += (targetX - currentX) * 0.09;
    currentY += (targetY - currentY) * 0.09;

    for (const { element, depth = 4 } of items) {
      element.style.setProperty('--depth-x', `${(-currentX * depth).toFixed(2)}px`);
      element.style.setProperty('--depth-y', `${(-currentY * depth).toFixed(2)}px`);
    }

    if (Math.abs(targetX - currentX) > 0.002 || Math.abs(targetY - currentY) > 0.002) {
      frameId = requestAnimationFrame(tick);
    }
  }

  root.addEventListener('pointermove', event => {
    const w = window.innerWidth || 1;
    const h = window.innerHeight || 1;
    targetX = (event.clientX / w) * 2 - 1;
    targetY = (event.clientY / h) * 2 - 1;
    if (!frameId) frameId = requestAnimationFrame(tick);
  }, { passive: true, signal: controller.signal });

  root.addEventListener('pointerleave', () => {
    targetX = 0;
    targetY = 0;
    if (!frameId) frameId = requestAnimationFrame(tick);
  }, { passive: true, signal: controller.signal });

  return () => {
    if (frameId) cancelAnimationFrame(frameId);
    for (const { element } of items) {
      element.style.removeProperty('--depth-x');
      element.style.removeProperty('--depth-y');
    }
    controller.abort();
  };
}

export function mountLiquidRipple(root = document) {
  const reduced = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const controller = new AbortController();
  const RIPPLE_SELECTOR = 'button:not(.segmented-btn):not(.project-row):not(.group-project), .project-actions a, #info_links a, .year-pill';

  root.addEventListener('pointerdown', event => {
    if (reduced() || event.button !== 0) return;
    const target = event.target instanceof Element ? event.target.closest(RIPPLE_SELECTOR) : null;
    if (!target || target.disabled) return;

    const rect = target.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const radius = Math.hypot(Math.max(x, rect.width - x), Math.max(y, rect.height - y));

    if (!target.classList.contains('tour-toggle')) {
      const ripple = document.createElement('span');
      ripple.className = 'liquid-ripple';
      ripple.setAttribute('aria-hidden', 'true');
      ripple.style.left = `${x}px`;
      ripple.style.top = `${y}px`;
      ripple.style.width = `${radius * 2}px`;
      ripple.style.height = `${radius * 2}px`;

      target.classList.add('has-liquid-ripple');
      target.append(ripple);

      const anim = ripple.animate(
        [
          { transform: 'translate(-50%, -50%) scale(0.08)', opacity: 0.62 },
          { transform: 'translate(-50%, -50%) scale(1.06)', opacity: 0.22, offset: 0.65 },
          { transform: 'translate(-50%, -50%) scale(1.18)', opacity: 0 },
        ],
        { duration: 540, easing: 'cubic-bezier(.16, 1, .3, 1)', fill: 'forwards' },
      );
      anim.finished.finally(() => ripple.remove());
    }

    // Subtle elastic liquid squish-and-rebound on the button itself
    target.animate(
      [
        { scale: '1 1' },
        { scale: '0.96 1.03', offset: 0.32 },
        { scale: '1.015 0.988', offset: 0.68 },
        { scale: '1 1' },
      ],
      { duration: 340, easing: 'cubic-bezier(.22, 1, .36, 1)' },
    );
  }, { passive: true, signal: controller.signal });

  return () => controller.abort();
}






