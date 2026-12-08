export function mountSheetGesture(element, onClose) {
  const handle = document.createElement('div');
  handle.className = 'sheet-grab';
  handle.setAttribute('aria-hidden', 'true');
  element.prepend(handle);

  const events = new AbortController();
  let drag = null;
  let expanded = false;
  let snapAnimation = null;
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isMobile = () => matchMedia('(max-width: 650px)').matches;

  function setExpanded(next) {
    expanded = next;
    element.classList.toggle('sheet-expanded', next);
  }

  function clearTransform() {
    snapAnimation?.cancel();
    snapAnimation = null;
    element.style.removeProperty('transform');
    element.classList.remove('sheet-dragging');
  }

  function reset() {
    drag = null;
    clearTransform();
    setExpanded(false);
  }

  function animateSnapBack(fromY) {
    clearTransform();
    if (reduced() || Math.abs(fromY) < 1) return;
    snapAnimation = element.animate(
      [{ transform: `translateY(${fromY}px)` }, { transform: 'translateY(0)' }],
      { duration: 240, easing: 'cubic-bezier(.22, 1, .36, 1)' },
    );
    snapAnimation.finished.then(() => { snapAnimation = null; }, () => {});
  }

  handle.addEventListener('pointerdown', event => {
    if (!isMobile() || event.button !== 0 || drag) return;
    snapAnimation?.cancel();
    drag = {
      id: event.pointerId,
      startY: event.clientY,
      lastY: event.clientY,
      lastTime: performance.now(),
      velocity: 0,
      distance: 0,
    };
    handle.setPointerCapture(event.pointerId);
    element.classList.add('sheet-dragging');
  }, { signal: events.signal });

  handle.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    const now = performance.now();
    const dt = Math.max(1, now - drag.lastTime);
    drag.velocity = (event.clientY - drag.lastY) / dt;
    drag.lastY = event.clientY;
    drag.lastTime = now;

    let delta = event.clientY - drag.startY;
    // Apply gentle rubber-band resistance when dragging upward while already expanded
    if (expanded && delta < 0) delta = delta * 0.25;
    else if (!expanded && delta < -120) delta = -120 + (delta + 120) * 0.25;

    drag.distance = delta;
    if (!reduced()) element.style.transform = `translateY(${delta}px)`;
  }, { signal: events.signal });

  handle.addEventListener('pointerup', event => {
    if (drag?.id !== event.pointerId) return;
    const { distance, velocity } = drag;
    drag = null;

    // Tap on grabber toggles half <-> full
    if (Math.abs(distance) < 6) {
      clearTransform();
      setExpanded(!expanded);
      return;
    }

    // Swiping up expands sheet to full height
    if (!expanded && (distance < -56 || velocity < -0.55)) {
      clearTransform();
      setExpanded(true);
      return;
    }

    // Swiping down from expanded collapses back to half (unless fast/deep flick)
    if (expanded && (distance > 64 || velocity > 0.55)) {
      if (distance > 220 || velocity > 1.35) {
        reset();
        onClose();
      } else {
        clearTransform();
        setExpanded(false);
      }
      return;
    }

    // Swiping down from half closes sheet
    if (!expanded && (distance > 90 || velocity > 0.65)) {
      reset();
      onClose();
      return;
    }

    // Otherwise smoothly spring back from actual drag distance
    animateSnapBack(distance);
  }, { signal: events.signal });

  handle.addEventListener('pointercancel', () => {
    const fromY = drag?.distance ?? 0;
    drag = null;
    animateSnapBack(fromY);
  }, { signal: events.signal });

  handle.addEventListener('lostpointercapture', () => {
    if (!drag) return;
    const fromY = drag.distance;
    drag = null;
    animateSnapBack(fromY);
  }, { signal: events.signal });

  return {
    reset,
    destroy() {
      reset();
      events.abort();
      handle.remove();
    },
  };
}
