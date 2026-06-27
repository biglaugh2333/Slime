import { DEFAULT_PARAMS } from './defaultParams.js';

const STORAGE_KEY = 'bubble-single-prototype-params';
const STORAGE_VERSION = 1;

function mergeCategory(defaults, saved) {
  const merged = { ...defaults };
  if (!saved || typeof saved !== 'object') return merged;

  for (const [key, value] of Object.entries(saved)) {
    if (!(key in defaults)) continue;
    if (typeof value !== typeof defaults[key]) continue;
    merged[key] = value;
  }
  return merged;
}

export function loadSavedParams() {
  const params = structuredClone(DEFAULT_PARAMS);

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return params;

    const data = JSON.parse(raw);
    const saved = data?.params ?? data;

    params.visual = mergeCategory(params.visual, saved.visual);
    params.interaction = mergeCategory(params.interaction, saved.interaction);
  } catch (err) {
    console.warn('[params] failed to load saved settings, using defaults', err);
  }

  return params;
}

export function saveParams(params) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      version: STORAGE_VERSION,
      savedAt: Date.now(),
      params: {
        visual: params.visual,
        interaction: params.interaction,
      },
    }));
  } catch (err) {
    console.warn('[params] failed to save settings', err);
  }
}

export function clearSavedParams() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch (err) {
    console.warn('[params] failed to clear saved settings', err);
  }
}