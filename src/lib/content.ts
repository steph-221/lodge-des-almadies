import defaults from '../data/content.default.json';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { head, put } from '@vercel/blob';
import { fmtNumber, getOverridesVersion, makeT, translateTree, type Lang } from './i18n';
import { loadTranslations } from './translations';

// Listes vides dans le JSON par défaut (typées never[]) : forme donnée par l'éditeur public/admin.js.
type Restaurant = Omit<typeof defaults.restaurant, 'internalLines' | 'menu'> & {
  internalLines: { label: string; phone: string }[];
  menu: { title: string; items: { name: string; desc: string; fcfa: number }[] }[];
};
export type Content = Omit<typeof defaults, 'restaurant'> & { restaurant: Restaurant };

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

// Boutiques : pas d'onglet principal, un lien dans Services, juste sous le Restaurant (le menu enregistré dans /admin peut encore avoir l'ancien onglet).
const isShop = (x: any): boolean => typeof x?.href === 'string' && /^\/boutiques\/?$/.test(x.href);
export function shopsUnderServices<N extends { href?: string; label?: string; children?: { href?: string; label?: string }[] }>(nav: N[]): N[] {
  const shop = nav.find(isShop) ?? nav.flatMap((n) => n.children ?? []).find(isShop) ?? { href: '/boutiques/', label: 'Boutiques' };
  const top = nav.filter((n) => !isShop(n));
  const i = top.findIndex((n) => n.href === '/services/');
  if (i < 0) return top;
  const kids = (top[i].children ?? []).filter((m) => !isShop(m));
  const r = kids.findIndex((m) => m.href === '/restaurant/');
  kids.splice(r < 0 ? kids.length : r + 1, 0, shop);
  return top.map((n, k) => (k === i ? { ...n, children: kids } : n));
}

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

// Cartes de services (page Services, accueil) : Séminaires, puis Restaurant, puis Boutiques tout de suite après, le reste ensuite dans l'ordre saisi.
export function orderServiceCards<X extends { href?: string }>(items: X[]): X[] {
  const pick = (h: string) => items.find((x) => x.href === h);
  const head = ['/seminaires/', '/restaurant/', '/boutiques/'].map(pick).filter((x): x is X => !!x);
  return [...head, ...items.filter((x) => !head.includes(x))];
}

export function withMenuRules<C extends Content>(c: C): C {
  const any = c as any;
  if (Array.isArray(any.nav)) any.nav = seminairesBeforeRestaurant(shopsUnderServices(any.nav));
  if (Array.isArray(any.services?.items)) any.services.items = orderServiceCards(any.services.items);
  if (Array.isArray(any.home?.services)) any.home.services = orderServiceCards(any.home.services);
  return c;
}

// Contenu du site (valeurs par défaut + modifications de /admin). En anglais et en espagnol, chaque texte est traduit par le dictionnaire (src/i18n/en.json, es.json) ;
// une phrase absente du dictionnaire (par exemple un texte tout juste modifié dans /admin) reste en français.
// Les règles du menu (Boutiques sous Services, Séminaires avant le Restaurant) s'appliquent aussi au menu déjà enregistré dans /admin.
export async function getContent(lang: Lang = 'fr'): Promise<Content> {
  let fr: Content;
  if (cache && Date.now() - cache.at < CACHE_MS) fr = cache.value;
  else {
    const stored = await readStored();
    fr = withMenuRules(stored ? (merge(clone(defaults), stored) as Content) : clone(defaults));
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
