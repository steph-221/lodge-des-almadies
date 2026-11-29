import type { APIRoute } from 'astro';
import { COOKIE, isAdmin, sameOrigin } from '../../../lib/auth';
import { getContent } from '../../../lib/content';
import { baseDictionary, TARGET_LANGS, type TargetLang } from '../../../lib/i18n';
import { loadTranslations, saveTranslations } from '../../../lib/translations';
import { buildEntries, checkEdit } from '../../../lib/translation-list';

export const prerender = false;

const langOf = (v: unknown): TargetLang | null => (TARGET_LANGS.includes(v as TargetLang) ? (v as TargetLang) : null);

const json = (status: number, body: object) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

// Liste des phrases du site avec leur traduction (?lang=en ou es ; anglais par défaut), les manquantes en premier.
export const GET: APIRoute = async ({ cookies, url }) => {
  if (!isAdmin(cookies.get(COOKIE)?.value)) return json(401, { error: 'unauthorized' });
  const lang = url.searchParams.has('lang') ? langOf(url.searchParams.get('lang')) : 'en';
  if (!lang) return json(400, { error: 'Langue inconnue' });
  const entries = buildEntries(baseDictionary(lang), await loadTranslations(lang, true), await getContent());
  return json(200, { entries, missing: entries.filter((e) => e.missing).length });
};

// Enregistre (ou, avec une case vide, retire) la correction d'une phrase.
export const PUT: APIRoute = async ({ request, cookies }) => {
  if (!sameOrigin(request) || !isAdmin(cookies.get(COOKIE)?.value)) return json(401, { error: 'unauthorized' });
  const body = (await request.json().catch(() => null)) as { lang?: unknown; fr?: unknown; text?: unknown } | null;
  const lang = body?.lang === undefined ? 'en' : langOf(body.lang);
  if (!lang) return json(400, { error: 'Langue inconnue' });
  const base = baseDictionary(lang);
  const overrides = await loadTranslations(lang, true);
  const allowed = new Set(buildEntries(base, overrides, await getContent()).map((e) => e.fr));
  const err = checkEdit(body?.fr, body?.text, allowed);
  if (err) return json(400, { error: err });
  const fr = body!.fr as string;
  const text = (body!.text as string).trim();
  const next = { ...overrides };
  // Une traduction identique à celle du dépôt n'a pas besoin d'être stockée ; une case vide rétablit celle du dépôt.
  if (!text || text === base[fr]) delete next[fr]; else next[fr] = text;
  try {
    await saveTranslations(next, lang);
  } catch (e) {
    return json(500, { error: 'Enregistrement impossible : ' + (e as Error).message });
  }
  return json(200, { ok: true, text: next[fr] ?? base[fr] ?? '', custom: fr in next });
};
