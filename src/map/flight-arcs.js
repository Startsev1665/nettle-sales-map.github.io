export function mountFlightArcs(mapElement, { project }) {
  const canvas = document.createElement('canvas');
  canvas.className = 'flight-arcs-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  mapElement.parentElement.append(canvas);

  const ctx = canvas.getContext('2d');
  const arcs = [];
  const motes = Array.from({ length: 28 }, (_, i) => ({
    x: ((i * 73) % 100) / 100,
    y: ((i * 41 + 17) % 100) / 100,
    r: 1.1 + (i % 3) * 0.65,
    speed: 1.08 + (i % 4) * 0.09,
    hue: i % 3 === 0 ? '#0ab0cb' : i % 3 === 1 ? '#1764df' : '#08874f',
  }));
  let moteAlpha = 0;
  let frameId = null;
  let destroyed = false;
  let cachedDpr = 1;
  let cachedWidth = 1;
  let cachedHeight = 1;
  const reduced = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  function syncSize() {
    const rect = mapElement.getBoundingClientRect();
    cachedDpr = Math.min(window.devicePixelRatio || 1, 2);
    cachedWidth = Math.max(1, rect.width);
    cachedHeight = Math.max(1, rect.height);
    const w = Math.max(1, Math.round(cachedWidth * cachedDpr));
    const h = Math.max(1, Math.round(cachedHeight * cachedDpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    canvas.style.top = `${mapElement.offsetTop}px`;
    canvas.style.left = `${mapElement.offsetLeft}px`;
    canvas.style.width = `${cachedWidth}px`;
    canvas.style.height = `${cachedHeight}px`;
  }
  syncSize();
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(syncSize) : null;
  ro?.observe(mapElement);

  function quadPoint(p0, cp, p1, t) {
    const inv = 1 - t;
    return [
      inv * inv * p0[0] + 2 * inv * t * cp[0] + t * t * p1[0],
      inv * inv * p0[1] + 2 * inv * t * cp[1] + t * t * p1[1],
    ];
  }

  function draw(now) {
    frameId = null;
    if (destroyed || !ctx) return;

    const dpr = cachedDpr;
    const width = cachedWidth;
    const height = cachedHeight;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    // Subtle 3D altitude parallax motes visible while panning/flying
    if (moteAlpha > 0.01) {
      moteAlpha *= 0.94;
      const dark = document.documentElement.dataset.theme === 'dark';
      ctx.save();
      for (const m of motes) {
        const mx = ((m.x % 1) + 1) % 1 * width;
        const my = ((m.y % 1) + 1) % 1 * height;
        ctx.beginPath();
        ctx.arc(mx, my, m.r, 0, Math.PI * 2);
        ctx.fillStyle = dark ? m.hue : '#077d91';
        ctx.globalAlpha = moteAlpha * (dark ? 0.55 : 0.28);
        ctx.fill();
      }
      ctx.restore();
    } else {
      moteAlpha = 0;
    }

    for (let i = arcs.length - 1; i >= 0; i--) {
      const arc = arcs[i];
      const elapsed = now - arc.start;
      const total = arc.duration + 520;
      if (elapsed >= total) {
        arcs.splice(i, 1);
        continue;
      }

      const p0 = project(arc.from);
      const p1 = project(arc.to);
      if (!p0 || !p1) continue;

      const dx = p1[0] - p0[0];
      const dy = p1[1] - p0[1];
      const dist = Math.hypot(dx, dy);
      if (dist < 18) continue;

      // Control point arches smoothly upward proportional to screen distance
      const lift = Math.min(180, Math.max(42, dist * 0.28));
      const cp = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2 - lift];

      const flightT = Math.min(1, elapsed / arc.duration);
      const eased = 1 - Math.pow(1 - flightT, 3);
      const tailT = Math.max(0, eased - 0.36);
      const fadeOut = elapsed > arc.duration ? Math.max(0, 1 - (elapsed - arc.duration) / 520) : 1;

      // Faint full trajectory guide
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(p0[0], p0[1]);
      ctx.quadraticCurveTo(cp[0], cp[1], p1[0], p1[1]);
      ctx.strokeStyle = arc.color;
      ctx.globalAlpha = 0.16 * fadeOut;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 6]);
      ctx.stroke();
      ctx.restore();

      // Glowing comet trail
      const steps = 28;
      const head = quadPoint(p0, cp, p1, eased);
      const tail = quadPoint(p0, cp, p1, tailT);
      const grad = ctx.createLinearGradient(tail[0], tail[1], head[0], head[1]);
      grad.addColorStop(0, 'rgba(255,255,255,0)');
      grad.addColorStop(0.65, arc.color);
      grad.addColorStop(1, '#ffffff');

      ctx.save();
      ctx.beginPath();
      for (let s = 0; s <= steps; s++) {
        const u = tailT + (eased - tailT) * (s / steps);
        const pt = quadPoint(p0, cp, p1, u);
        if (s === 0) ctx.moveTo(pt[0], pt[1]);
        else ctx.lineTo(pt[0], pt[1]);
      }
      ctx.strokeStyle = grad;
      ctx.globalAlpha = 0.95 * fadeOut;
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.shadowColor = arc.color;
      ctx.shadowBlur = 14;
      ctx.stroke();

      // Luminous comet head
      ctx.beginPath();
      ctx.arc(head[0], head[1], 3.5 * fadeOut, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.shadowBlur = 18;
      ctx.fill();
      ctx.restore();

      // Landing sonar burst ring
      if (flightT >= 0.85) {
        const impactT = Math.min(1, (elapsed - arc.duration * 0.85) / 560);
        const radius = 8 + impactT * 36;
        ctx.save();
        ctx.beginPath();
        ctx.arc(p1[0], p1[1], radius, 0, Math.PI * 2);
        ctx.strokeStyle = arc.color;
        ctx.globalAlpha = (1 - impactT) * 0.72;
        ctx.lineWidth = 2 * (1 - impactT * 0.5);
        ctx.stroke();
        ctx.restore();
      }
    }

    if (arcs.length || moteAlpha > 0.01) {
      frameId = requestAnimationFrame(draw);
    }
  }

  return {
    launch(from, to, color = '#0ab0cb') {
      if (destroyed || reduced() || !ctx || !from || !to) return;
      if (Math.abs(from[0] - to[0]) < 1e-4 && Math.abs(from[1] - to[1]) < 1e-4) return;
      arcs.push({ from, to, color, start: performance.now(), duration: 820 });
      if (arcs.length > 4) arcs.shift();
      moteAlpha = Math.max(moteAlpha, 0.75);
      if (!frameId) frameId = requestAnimationFrame(draw);
    },
    shift(dx, dy) {
      if (destroyed || reduced() || !ctx) return;
      const w = mapElement.clientWidth || 1;
      const h = mapElement.clientHeight || 1;
      for (const m of motes) {
        m.x = (m.x + (dx / w) * m.speed) % 1;
        m.y = (m.y + (dy / h) * m.speed) % 1;
      }
      moteAlpha = Math.min(1, moteAlpha + Math.min(0.45, Math.hypot(dx, dy) / 60));
      if (!frameId) frameId = requestAnimationFrame(draw);
    },
    destroy() {
      destroyed = true;
      if (frameId) cancelAnimationFrame(frameId);
      ro?.disconnect();
      arcs.length = 0;
      canvas.remove();
    },
  };
}
