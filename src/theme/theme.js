export function createTheme({ storage, media } = {}) {
  let preference = 'system';
  try { const saved = storage?.getItem('nettle.theme'); if (['light', 'dark', 'system'].includes(saved)) preference = saved; } catch {}
  const listeners = new Set();
  const getTheme = () => preference === 'system' ? (media?.matches ? 'dark' : 'light') : preference;
  const notify = () => { for (const listener of listeners) listener(getTheme()); };
  const systemChanged = () => { if (preference === 'system') notify(); };
  media?.addEventListener('change', systemChanged);
  return { getTheme, getPreference: () => preference,
    setPreference(value) {
      if (!['light', 'dark', 'system'].includes(value) || preference === value) return;
      preference = value;
      try { storage?.setItem('nettle.theme', value); } catch {}
      notify();
    },
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    destroy() { listeners.clear(); media?.removeEventListener('change', systemChanged); },
  };
}
