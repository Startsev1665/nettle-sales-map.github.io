// The pulse stays at the click position even when the SDK immediately replaces the cluster.
export function mountGroupPulse(element) {
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let pulse;

  function clear() {
    if (!pulse) return;
    for (const animation of pulse.getAnimations({ subtree: true })) animation.cancel();
    pulse.remove();
    pulse = undefined;
  }

  return {
    play(x, y, size) {
      clear();
      if (motion.matches || x < 0 || y < 0 || x > element.clientWidth || y > element.clientHeight) return;
      const current = document.createElement('span');
      current.className = 'cluster-pulse';
      current.setAttribute('aria-hidden', 'true');
      current.style.left = `${x}px`;
      current.style.top = `${y}px`;
      current.style.setProperty('--pulse-size', `${size}px`);
      const inner = document.createElement('span');
      const outer = document.createElement('span');
      current.append(inner, outer);

      // Radial luminous micro-sparks in NettleBox / NettleDesk / Nettle Cyan palette
      const sparkCount = 8;
      const sparkColors = ['var(--product-nb)', 'var(--product-nd)', 'var(--brand-primary)'];
      const sparks = [];
      for (let i = 0; i < sparkCount; i++) {
        const spark = document.createElement('i');
        spark.className = 'pulse-spark';
        spark.style.background = sparkColors[i % sparkColors.length];
        current.append(spark);
        sparks.push(spark);
      }

      element.append(current);
      pulse = current;

      const frames = [
        { opacity: .85, scale: .88 },
        { opacity: .48, scale: 1.52, offset: .36 },
        { opacity: 0, scale: 2.55 },
      ];
      const easing = 'cubic-bezier(.16, 1, .3, 1)';
      inner.animate(frames, { duration: 540, easing, fill: 'both' });
      const trailing = outer.animate(frames, { duration: 580, delay: 90, easing, fill: 'both' });

      const baseDist = Math.max(26, size * 0.95);
      sparks.forEach((spark, i) => {
        const angle = (Math.PI * 2 * i) / sparkCount + (i % 2 ? 0.18 : -0.12);
        const dist = baseDist * (0.85 + (i % 3) * 0.22);
        const tx = Math.cos(angle) * dist;
        const ty = Math.sin(angle) * dist;
        spark.animate(
          [
            { opacity: 0.95, transform: 'translate(-50%, -50%) translate3d(0, 0, 0) scale(1.1)' },
            { opacity: 0.75, transform: `translate(-50%, -50%) translate3d(${(tx * 0.72).toFixed(1)}px, ${(ty * 0.72).toFixed(1)}px, 0) scale(0.9)`, offset: 0.48 },
            { opacity: 0, transform: `translate(-50%, -50%) translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) scale(0.2)` },
          ],
          { duration: 540 + (i % 3) * 45, delay: 20 + (i % 2) * 35, easing, fill: 'both' },
        );
      });

      trailing.finished.then(() => {
        if (pulse === current) clear();
      }, () => {});
    },
    destroy: clear,
  };
}
