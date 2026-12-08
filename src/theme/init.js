import { createTheme } from './theme.js';
let storage;
try { storage = globalThis.localStorage; } catch {}
export const theme = createTheme({ storage, media: globalThis.matchMedia?.('(prefers-color-scheme: dark)') });
document.documentElement.dataset.theme = theme.getTheme();
