export function mountFeedback(root = document) {
 const events = new AbortController(); const motion = matchMedia('(prefers-reduced-motion: reduce)');
 const coarse = matchMedia('(pointer: coarse)'); const toggle = root.querySelector('#haptic_feedback');
 let enabled = false, pressed, lastPulse = 0;
 try { enabled = localStorage.getItem('nettle.haptics') === 'on'; } catch {}
 function render() { if (toggle) { toggle.hidden = !coarse.matches || typeof navigator.vibrate !== 'function'; toggle.setAttribute('aria-pressed', String(enabled)); } }
 function release() { pressed?.classList.remove('is-pressed'); pressed = null; }
 function pulse() { if (!enabled || !coarse.matches || motion.matches || typeof navigator.vibrate !== 'function' || Date.now()-lastPulse<80) return; lastPulse=Date.now(); try { navigator.vibrate(8); } catch {} }
 root.addEventListener('pointerdown', event => { const button = event.target.closest('button:not(:disabled)'); if (!button || event.button !== 0) return; release(); pressed=button; button.classList.add('is-pressed'); }, {signal:events.signal});
 for (const type of ['pointerup','pointercancel','dragstart']) root.addEventListener(type,release,{signal:events.signal});
 window.addEventListener('blur',release,{signal:events.signal});
 root.addEventListener('click', event => { if (!event.isTrusted) return; const button=event.target.closest('button:not(:disabled)'); if (!button) return;
  if(button === toggle) { enabled=!enabled; try { localStorage.setItem('nettle.haptics',enabled?'on':'off'); } catch {} render(); }
  pulse();
 }, {signal:events.signal});
 root.addEventListener('change',event=>{if(event.isTrusted && event.target.matches('input[type="checkbox"],input[type="radio"]'))pulse()},{signal:events.signal});
 coarse.addEventListener('change',render);render();
 return () => { release(); events.abort(); coarse.removeEventListener('change',render); };
}
