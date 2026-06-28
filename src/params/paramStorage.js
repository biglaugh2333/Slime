import { DEFAULT_PARAMS } from './defaultParams.js';

const STORAGE_KEY = 'bubble-single-prototype-params';
const STORAGE_VERSION = 1;
const PARAMS_URL = '/params.json';
const SAVE_DEBOUNCE_MS = 400;

let saveTimer = null;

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

function mergeSavedPayload(saved) {
  const params = structuredClone(DEFAULT_PARAMS);
  const payload = saved?.params ?? saved;

  params.visual = mergeCategory(params.visual, payload?.visual);
  params.interaction = mergeCategory(params.interaction, payload?.interaction);
  return params;
}

function readLocalStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return mergeSavedPayload(JSON.parse(raw));
  } catch (err) {
    console.warn('[params] failed to load local cache', err);
    return null;
  }
}

function writeLocalStorage(params) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(buildPayload(params)));
  } catch (err) {
    console.warn('[params] failed to update local cache', err);
  }
}

export function buildPayload(params) {
  return {
    version: STORAGE_VERSION,
    savedAt: Date.now(),
    params: {
      visual: params.visual,
      interaction: params.interaction,
    },
  };
}

export function parseParamsFile(text) {
  const data = JSON.parse(text);
  return mergeSavedPayload(data);
}

export async function loadParams() {
  try {
    const res = await fetch(`${PARAMS_URL}?t=${Date.now()}`);
    if (res.ok) {
      const data = await res.json();
      const params = mergeSavedPayload(data);
      writeLocalStorage(params);
      return params;
    }
  } catch (err) {
    console.warn('[params] failed to load params.json, trying local cache', err);
  }

  const cached = readLocalStorage();
  if (cached) return cached;

  return structuredClone(DEFAULT_PARAMS);
}

async function persistToFile(params) {
  try {
    const res = await fetch('/api/params', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildPayload(params)),
    });
    if (!res.ok) {
      console.warn('[params] file save unavailable (read-only mode)');
    }
  } catch (err) {
    console.warn('[params] file save unavailable (read-only mode)', err);
  }
}

export function saveParams(params) {
  writeLocalStorage(params);

  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    persistToFile(params);
  }, SAVE_DEBOUNCE_MS);
}

export async function saveParamsNow(params) {
  writeLocalStorage(params);
  clearTimeout(saveTimer);
  await persistToFile(params);
}

export function clearSavedParams() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch (err) {
    console.warn('[params] failed to clear local cache', err);
  }
}

export function downloadParamsFile(params) {
  const blob = new Blob([`${JSON.stringify(buildPayload(params), null, 2)}\n`], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'params.json';
  link.click();
  URL.revokeObjectURL(url);
}