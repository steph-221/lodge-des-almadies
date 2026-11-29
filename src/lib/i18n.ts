// Site public multilingue : français (langue source, à la racine) et anglais (sous /en/).
//
// Principe : le texte français sert de clé. t('Réserver') renvoie « Book now » en anglais.
// Si une phrase n'a pas (encore) de traduction, on affiche le français : jamais de page vide ni de clé technique à l'écran.
// Cela vaut aussi pour les textes modifiés dans /admin : tant que la nouvelle phrase n'est pas ajoutée à src/i18n/en.json, la page anglaise l'affiche en français.
import en from '../i18n/en.json';
import es from '../i18n/es.json';

export type Lang = 'fr' | 'en' | 'es';
export const LANGS: Lang[] = ['fr', 'en', 'es'];
export const DEFAULT_LANG: Lang = 'fr';
export type TargetLang = Exclude<Lang, 'fr'>;
export const TARGET_LANGS: TargetLang[] = ['en', 'es'];
export const LANG_NAMES: Record<Lang, string> = { fr: 'Français', en: 'English', es: 'Español' };

const DICT: Record<Lang, Record<string, string>> = { fr: {}, en: en as Record<string, string>, es: es as Record<string, string> };

// Corrections saisies dans l'admin (onglet « Traductions »), par-dessus les dictionnaires du dépôt.
let overrides: Record<TargetLang, Record<string, string>> = { en: {}, es: {} };
let overridesVersion = 0;
export const setOverrides = (o: Record<string, string>, lang: TargetLang = 'en'): void => { overrides = { ...overrides, [lang]: o }; overridesVersion++; };
export const getOverridesVersion = (): number => overridesVersion;
export const baseDictionary = (lang: TargetLang = 'en'): Record<string, string> => DICT[lang];

export const langOf = (url: URL | string): Lang => {
  const p = typeof url === 'string' ? url : url.pathname;
  const m = /^\/(en|es)(\/|$)/.exec(p);
  return m ? (m[1] as Lang) : 'fr';
};

// Adresses traduites : les chemins français sont remplacés par leur équivalent dans la langue (le plus long d'abord).
const ROUTES: Record<TargetLang, [string, string][]> = {
  en: [
    ['/tarifs/seminaire/', '/rates/meetings-events/'],
    ['/tarifs/', '/rates/'],
    ['/seminaires/', '/meetings-events/'],
    ['/chambres/', '/rooms/'],
    ['/galerie/', '/gallery/'],
  ],
  es: [
    ['/tarifs/seminaire/', '/tarifas/seminarios/'],
    ['/tarifs/', '/tarifas/'],
    ['/seminaires/', '/seminarios/'],
    ['/chambres/', '/habitaciones/'],
    ['/galerie/', '/galeria/'],
    ['/restaurant/', '/restaurante/'],
    ['/boutiques/', '/tiendas/'],
    ['/services/', '/servicios/'],
    ['/contact/', '/contacto/'],
  ],
};
const swap = (path: string, lang: TargetLang, from: 0 | 1): string => {
  const slash = path.endsWith('/') ? path : path + '/';
  for (const r of ROUTES[lang]) if (slash.startsWith(r[from])) return r[1 - from] + slash.slice(r[from].length);
  return path;
};
const fixSlash = (orig: string, out: string): string => (orig.endsWith('/') || out === orig ? out : out.replace(/\/$/, ''));

// Adresse française -> adresse dans la langue demandée.
const fromFr = (lang: Lang, path: string): string => (lang === 'fr' ? path : path === '/' ? `/${lang}/` : `/${lang}` + fixSlash(path, swap(path, lang, 0)));

// « /tarifs/ » -> « /en/rates/ » ; un lien déjà préfixé, externe ou technique est laissé tel quel.
export function localePath(lang: Lang, href: string): string {
  if (lang === 'fr' || !href.startsWith('/') || href.startsWith('//')) return href;
  if (/^\/(en(\/|$)|es(\/|$)|img\/|api\/|admin|c\/|_)/.test(href)) return href;
  const [path, ...q] = href.split('?');
  const out = fromFr(lang, path);
  return q.length ? `${out}?${q.join('?')}` : out;
}

// Chemin équivalent dans une autre langue (sélecteur de langue et balises hreflang).
// Sans `target` : le français bascule vers l'anglais, les autres langues vers le français.
export function switchPath(lang: Lang, pathname: string, target?: Lang): string {
  const to = target ?? (lang === 'fr' ? 'en' : 'fr');
  let fr = pathname;
  if (lang !== 'fr') {
    const p = pathname.replace(/^\/(en|es)(?=\/|$)/, '') || '/';
    fr = fixSlash(p, swap(p, lang, 1));
  }
  return fromFr(to, fr);
}

export type T = ((fr: string, vars?: Record<string, string | number>) => string) & { lang: Lang; has: (fr: string) => boolean };

export function makeT(lang: Lang): T {
  const d = DICT[lang];
  const f = ((fr: string, vars?: Record<string, string | number>) => {
    let s = (lang !== 'fr' && overrides[lang][fr]) || d[fr] || fr;
    if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
    return s;
  }) as T;
  f.lang = lang;
  f.has = (fr: string) => lang === 'fr' || fr in d || (lang !== 'fr' && !!overrides[lang][fr]);
  return f;
}

// Champs qui ne sont pas du texte à traduire (adresses, identifiants, images).
const SKIP_KEYS = new Set(['whatsapp', 'href', 'img', 'src', 'slug', 'images', 'carousel', 'heroImage', 'seminaireHeroImage', 'phone', 'phoneHref', 'email', 'maps', 'tripadvisor', 'url', 'menuImages', 'restaurantPhone', 'pageHeroes', 'building']);

// Textes français d'un arbre de contenu qui méritent une traduction (hors liens, images, téléphones…).
export function contentStrings(tree: unknown): string[] {
  const out = new Set<string>();
  const walk = (v: any, key = ''): void => {
    if (typeof v === 'string') { if (!SKIP_KEYS.has(key) && /\p{L}/u.test(v)) out.add(v); }
    else if (Array.isArray(v)) v.forEach((x) => walk(x, key));
    else if (v && typeof v === 'object') Object.entries(v).forEach(([k, x]) => { if (!SKIP_KEYS.has(k)) walk(x, k); });
  };
  walk(tree);
  return [...out];
}

// Traduit toutes les chaînes d'un arbre de contenu (celui de /admin) et préfixe ses liens internes. Chiffres, prix et images sont conservés.
export function translateTree<X>(tree: X, t: T): X {
  const walk = (v: any, key = ''): any => {
    if (typeof v === 'string') {
      if (key === 'href') return localePath(t.lang, v);
      return SKIP_KEYS.has(key) ? v : t(v);
    }
    if (Array.isArray(v)) return v.map((x) => walk(x, key));
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k !== 'href' && SKIP_KEYS.has(k) ? x : walk(x, k)]));
    return v;
  };
  return walk(tree);
}

// Espagnol : « 78.000 » et aussi « 9.000 » (le groupement est forcé, il est facultatif sous 10 000 par défaut).
export const fmtNumber = (n: number, lang: Lang): string => {
  const loc = lang === 'en' ? 'en-GB' : lang === 'es' ? 'es-ES' : 'fr-FR';
  return Math.round(n).toLocaleString(loc, { useGrouping: 'always' } as Intl.NumberFormatOptions).replace(/[\u202f\u00a0]/g, '\u00a0');
};
export const ogLocale = (lang: Lang): string => (lang === 'en' ? 'en_GB' : lang === 'es' ? 'es_ES' : 'fr_FR');
// Deux-points : sans espace avant en anglais et en espagnol, avec espace insécable en français.
export const colon = (lang: Lang): string => (lang === 'fr' ? ' :' : ':');
