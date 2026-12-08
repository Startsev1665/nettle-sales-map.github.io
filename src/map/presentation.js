export function mountMapPresentation({ ground }) {
  const motion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  // Only the SDK's ground pane is shaded. Overlays and legal controls are unaffected.
  const observer = new MutationObserver(changes => {
    if (motion?.matches) return;
    for (const change of changes) for (const node of change.addedNodes) {
      if (node.nodeType !== 1) continue;
      const images = node.tagName === 'IMG' ? [node] : [...node.querySelectorAll('img')];
      for (const image of images) image.classList.add('nettle-tile');
    }
  });
  observer.observe(ground, { childList: true, subtree: true });
  return () => observer.disconnect();
}
