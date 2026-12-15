// Corrections des versions anglaise et espagnole saisies dans l'admin : { phrase française : traduction }, un fichier par langue.
// Stockées comme le contenu (Vercel Blob en production, fichier local sinon) ; elles passent avant les dictionnaires du dépôt (src/i18n/en.json et es.json).
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { head, put } from '@vercel/blob';
import { setOverrides, type TargetLang } from './i18n';

const blobPath = (lang: TargetLang) => `content/translations-${lang}.json`;
const localFile = (lang: TargetLang) => `.data/translations-${lang}.json`;
const CACHE_MS = 30_000;

const env = (k: string): string | undefined => (import.meta.env as any)[k] ?? process.env[k];
const useBlob = () => Boolean(env('BLOB_READ_WRITE_TOKEN'));

const state: Record<TargetLang, { at: number; value: Record<string, string> }> = { en: { at: 0, value: {} }, es: { at: 0, value: {} } };

const clean = (v: any): Record<string, string> => {
  const out: Record<string, string> = {};
  if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (typeof x === 'string' && x.trim()) out[k] = x;
  return out;
};

async function read(lang: TargetLang): Promise<Record<string, string>> {
  try {
    if (useBlob()) {
      const meta = await head(blobPath(lang)).catch(() => null);
      if (!meta) return {};
      const res = await fetch(`${meta.url}?t=${Date.now()}`, { cache: 'no-store' });
      return res.ok ? clean(await res.json()) : {};
    }
    return clean(JSON.parse(await readFile(localFile(lang), 'utf8')));
  } catch {
    return {};
  }
}

// Recharge les corrections d'une langue (au plus toutes les 30 s) et les rend disponibles à t().
export async function loadTranslations(lang: TargetLang = 'en', force = false): Promise<Record<string, string>> {
  const st = state[lang];
  if (!force && st.at && Date.now() - st.at < CACHE_MS) return st.value;
  st.value = await read(lang);
  st.at = Date.now();
  setOverrides(st.value, lang);
  return st.value;
}

export async function saveTranslations(next: Record<string, string>, lang: TargetLang = 'en'): Promise<void> {
  const body = JSON.stringify(clean(next), null, 2);
  if (useBlob()) {
    await put(blobPath(lang), body, { access: 'public', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json', cacheControlMaxAge: 0 });
  } else {
    await mkdir('.data', { recursive: true });
    await writeFile(localFile(lang), body, 'utf8');
  }
  const st = state[lang];
  st.value = clean(next);
  st.at = Date.now();
  setOverrides(st.value, lang);
}
