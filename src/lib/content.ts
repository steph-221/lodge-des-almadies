import defaults from '../data/content.default.json';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { head, put } from '@vercel/blob';
import { fmtNumber, getOverridesVersion, makeT, translateTree, type Lang } from './i18n';
import { loadTranslations } from './translations';

export type Content = typeof defaults;

const BLOB_PATH = 'content/content.json';
const LOCAL_FILE = '.data/content.json';
const CACHE_MS = 30_000;

const env = (k: string): string | undefined => (import.meta.env as any)[k] ?? process.env[k];
const useBlob = () => Boolean(env('BLOB_READ_WRITE_TOKEN'));

let cache: { at: number; value: Content } | null = null;
const cacheTr = new WeakMap<Content, Map<Lang, { ver: number; value: Content }>>();

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

// Fusionne le contenu enregistré par-dessus les valeurs par défaut (les nouveaux champs gardent leur défaut).
function merge(base: any, over: any): any {
  if (Array.isArray(base) || Array.isArray(over)) return over ?? base;
  if (base && typeof base === 'object' && over && typeof over === 'object') {
    const out: any = { ...base };
    for (const k of Object.keys(over)) out[k] = merge(base[k], over[k]);
    return out;
  }
  return over === undefined ? base : over;
}

async function readStored(): Promise<any | null> {
  try {
    if (useBlob()) {
      const meta = await head(BLOB_PATH).catch(() => null);
      if (!meta) return null;
      const res = await fetch(`${meta.url}?t=${Date.now()}`, { cache: 'no-store' });
      return res.ok ? await res.json() : null;
    }
    return JSON.parse(await readFile(LOCAL_FILE, 'utf8'));
  } catch {
    return null;
  }
}

// Contenu du site (valeurs par défaut + modifications de /admin). En anglais et en espagnol, chaque texte est traduit par le dictionnaire (src/i18n/en.json, es.json) ;
// une phrase absente du dictionnaire (par exemple un texte tout juste modifié dans /admin) reste en français.
// Les pages « Boutiques », supprimées du site, sont retirées du contenu enregistré (menu, services) même si l'admin les contient encore.
// Retire du contenu les liens vers /boutiques/ (menu, sous-menus, cartes de services) : la page n'existe plus.
const isShop = (x: any): boolean => typeof x?.href === 'string' && /^\/boutiques\/?$/.test(x.href);
// Séminaires doit précéder le Restaurant dans le menu (le restaurant peut être un élément ou un sous-menu, selon le contenu enregistré).
export function seminairesBeforeRestaurant<N extends { href?: string; children?: { href?: string }[] }>(nav: N[]): N[] {
  const hasResto = (n: N) => n.href === '/restaurant/' || (n.children ?? []).some((m) => m.href === '/restaurant/');
  const r = nav.findIndex(hasResto);
  const s = nav.findIndex((n) => n.href === '/seminaires/');
  if (r < 0 || s < 0 || s < r) return nav;
  const out = nav.slice();
  const [sem] = out.splice(s, 1);
  out.splice(r, 0, sem);
  return out;
}

export function withoutBoutiques<C extends Content>(c: C): C {
  const any = c as any;
  if (Array.isArray(any.nav)) any.nav = any.nav.filter((n: any) => !isShop(n)).map((n: any) => (Array.isArray(n.children) ? { ...n, children: n.children.filter((m: any) => !isShop(m)) } : n));
  if (Array.isArray(any.nav)) any.nav = seminairesBeforeRestaurant(any.nav);
  if (Array.isArray(any.services?.items)) any.services.items = any.services.items.filter((x: any) => !isShop(x));
  if (Array.isArray(any.home?.services)) any.home.services = any.home.services.filter((x: any) => !isShop(x));
  if (Array.isArray(any.hotel?.cards)) any.hotel.cards = any.hotel.cards.filter((x: any) => !isShop(x) && !/boutique/i.test(String(x?.img ?? '')));
  if (Array.isArray(any.hotel?.items)) any.hotel.items = any.hotel.items.filter((x: any) => !/boutique/i.test(String(x)));
  if (Array.isArray(any.gallery)) any.gallery = any.gallery.filter((x: any) => !/boutique/i.test(String(x?.alt ?? '')));
  delete any.boutiques;
  return c;
}

export async function getContent(lang: Lang = 'fr'): Promise<Content> {
  let fr: Content;
  if (cache && Date.now() - cache.at < CACHE_MS) fr = cache.value;
  else {
    const stored = await readStored();
    fr = withoutBoutiques(stored ? (merge(clone(defaults), stored) as Content) : clone(defaults));
    cache = { at: Date.now(), value: fr };
  }
  if (lang === 'fr') return fr;
  await loadTranslations(lang);
  const ver = getOverridesVersion();
  let byLang = cacheTr.get(fr);
  if (!byLang) { byLang = new Map(); cacheTr.set(fr, byLang); }
  let tr = byLang.get(lang);
  if (!tr || tr.ver !== ver) { tr = { ver, value: translateTree(fr, makeT(lang)) }; byLang.set(lang, tr); }
  return tr.value;
}

export async function saveContent(next: Content): Promise<void> {
  const body = JSON.stringify(next, null, 2);
  if (useBlob()) {
    await put(BLOB_PATH, body, {
      access: 'public',
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: 'application/json',
      cacheControlMaxAge: 0,
    });
  } else {
    await mkdir('.data', { recursive: true });
    await writeFile(LOCAL_FILE, body, 'utf8');
  }
  cache = { at: Date.now(), value: next };
}

export const getDefaults = (): Content => clone(defaults);

// "hotel" -> /img/hotel.jpg ; une URL ou un chemin absolu est conservé tel quel.
export const imgSrc = (s: string): string => (/^(https?:)?\/\//.test(s) || s.startsWith('/') ? s : `/img/${s}.jpg`);

export const fmtFcfa = (n: number, lang: Lang = 'fr'): string => `${fmtNumber(n, lang)} FCFA`;
export const fmtEur = (n: number, rate: number, lang: Lang = 'fr'): string => (lang === 'en' ? `≈ €${fmtNumber(n / rate, lang)}` : `≈ ${fmtNumber(n / rate, lang)} €`);
