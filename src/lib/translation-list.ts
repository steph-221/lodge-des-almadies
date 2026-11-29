// Liste de travail de l'onglet « Traductions » (une langue à la fois) : toutes les phrases françaises du site, avec leur traduction actuelle. Logique pure, testée.
import { contentStrings } from './i18n';

export type Entry = { fr: string; text: string; base: string; custom: boolean; missing: boolean; where: 'content' | 'site' };

const vars = (s: string): string => [...s.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort().join(',');

export function buildEntries(base: Record<string, string>, overrides: Record<string, string>, content: unknown): Entry[] {
  const inContent = new Set(contentStrings(content));
  const keys = new Set<string>([...Object.keys(base), ...inContent, ...Object.keys(overrides)]);
  const rows: Entry[] = [...keys].map((fr) => {
    const custom = Boolean(overrides[fr]);
    const text = overrides[fr] || base[fr] || '';
    return { fr, text, base: base[fr] ?? '', custom, missing: !text, where: inContent.has(fr) ? 'content' : 'site' };
  });
  // Manquantes d'abord, puis les textes du contenu (modifiables dans l'admin), puis le reste du site.
  const rank = (r: Entry) => (r.missing ? 0 : r.where === 'content' ? 1 : 2);
  return rows.sort((a, b) => rank(a) - rank(b));
}

// Vérifie une correction saisie : la phrase doit exister et garder les mêmes variables {x}.
export function checkEdit(fr: unknown, text: unknown, allowed: Set<string>): string | null {
  if (typeof fr !== 'string' || typeof text !== 'string') return 'Requête invalide';
  if (!allowed.has(fr)) return 'Phrase inconnue';
  if (text.length > 2000) return 'Traduction trop longue (2000 caractères maximum)';
  if (text.trim() && vars(fr) !== vars(text)) return 'Gardez les mots entre accolades, par exemple {n} ou {price}, tels quels';
  return null;
}
