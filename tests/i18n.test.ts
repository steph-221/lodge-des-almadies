import { describe, expect, it } from 'vitest';
import en from '../src/i18n/en.json';
import es from '../src/i18n/es.json';
import defaults from '../src/data/content.default.json';
// @ts-ignore : script Node sans types, partagé avec « npm run i18n:missing »
import { codeKeys, contentKeys } from '../scripts/i18n-missing.mjs';
import { fmtEur, fmtFcfa, seminairesBeforeRestaurant, withoutBoutiques } from '../src/lib/content';
import { fmtNumber, langOf, localePath, makeT, switchPath, translateTree } from '../src/lib/i18n';
import { commonEquipment } from '../src/lib/hotel/amenities-core';
import { equipmentFor, pricesFor, typeName, cleanNameEn, type PublicType } from '../src/lib/public-rooms';

const dict = en as Record<string, string>;
const dictEs = es as Record<string, string>;
const t = makeT('en');
const tEs = makeT('es');

describe('chemins par langue', () => {
  it('détecte la langue depuis l’URL', () => {
    expect(langOf('/en/')).toBe('en');
    expect(langOf('/en')).toBe('en');
    expect(langOf('/en/tarifs/')).toBe('en');
    expect(langOf('/')).toBe('fr');
    expect(langOf('/engagement/')).toBe('fr');
    expect(langOf('/es/')).toBe('es');
    expect(langOf('/es/tarifas/')).toBe('es');
    expect(langOf('/espace/')).toBe('fr');
  });
  it('préfixe les liens internes en anglais et laisse le reste', () => {
    expect(localePath('en', '/')).toBe('/en/');
    expect(localePath('en', '/tarifs/')).toBe('/en/rates/');
    expect(localePath('en', '/tarifs/seminaire/')).toBe('/en/rates/meetings-events/');
    expect(localePath('en', '/seminaires/')).toBe('/en/meetings-events/');
    expect(localePath('en', '/chambres/twin/')).toBe('/en/rooms/twin/');
    expect(localePath('en', '/contact/?objet=seminaire')).toBe('/en/contact/?objet=seminaire');
    expect(localePath('en', '/en/hotel/')).toBe('/en/hotel/');
    expect(localePath('en', '/img/logo.png')).toBe('/img/logo.png');
    expect(localePath('en', 'https://exemple.com/')).toBe('https://exemple.com/');
    expect(localePath('fr', '/tarifs/')).toBe('/tarifs/');
  });
  it('préfixe les liens internes en espagnol', () => {
    expect(localePath('es', '/')).toBe('/es/');
    expect(localePath('es', '/tarifs/')).toBe('/es/tarifas/');
    expect(localePath('es', '/tarifs/seminaire/')).toBe('/es/tarifas/seminarios/');
    expect(localePath('es', '/seminaires/')).toBe('/es/seminarios/');
    expect(localePath('es', '/chambres/twin/')).toBe('/es/habitaciones/twin/');
    expect(localePath('es', '/restaurant/')).toBe('/es/restaurante/');
    expect(localePath('es', '/contact/?objet=seminaire')).toBe('/es/contacto/?objet=seminaire');
    expect(localePath('es', '/hotel/')).toBe('/es/hotel/');
    expect(localePath('es', '/es/hotel/')).toBe('/es/hotel/');
    expect(localePath('es', '/en/hotel/')).toBe('/en/hotel/');
    expect(localePath('es', '/img/logo.png')).toBe('/img/logo.png');
  });
  it('passe d’une langue à n’importe quelle autre', () => {
    expect(switchPath('fr', '/tarifs/', 'es')).toBe('/es/tarifas/');
    expect(switchPath('fr', '/tarifs/', 'en')).toBe('/en/rates/');
    expect(switchPath('es', '/es/habitaciones/twin/', 'fr')).toBe('/chambres/twin/');
    expect(switchPath('es', '/es/habitaciones/twin/', 'en')).toBe('/en/rooms/twin/');
    expect(switchPath('en', '/en/rates/meetings-events/', 'es')).toBe('/es/tarifas/seminarios/');
    expect(switchPath('es', '/es/', 'en')).toBe('/en/');
    expect(switchPath('es', '/es/')).toBe('/');
    expect(switchPath('es', '/es/restaurante/', 'fr')).toBe('/restaurant/');
  });
  it('trouve la page équivalente dans l’autre langue', () => {
    expect(switchPath('fr', '/')).toBe('/en/');
    expect(switchPath('fr', '/hotel/')).toBe('/en/hotel/');
    expect(switchPath('en', '/en/')).toBe('/');
    expect(switchPath('en', '/en/rooms/twin/')).toBe('/chambres/twin/');
    expect(switchPath('en', '/en/rates/meetings-events/')).toBe('/tarifs/seminaire/');
    expect(switchPath('en', '/en/meetings-events/')).toBe('/seminaires/');
    expect(switchPath('fr', '/tarifs/seminaire/')).toBe('/en/rates/meetings-events/');
  });
});

describe('traduction', () => {
  it('traduit par le texte français, avec variables', () => {
    expect(t('Réserver')).toBe('Book now');
    expect(t('Séminaires')).toBe('Meetings & Events');
    expect(t('{n} chambres', { n: 3 })).toBe('3 rooms');
    expect(makeT('fr')('Réserver')).toBe('Réserver');
  });
  it('affiche le français quand la phrase n’est pas traduite (texte modifié dans /admin)', () => {
    expect(t('Une phrase toute neuve saisie dans l’admin')).toBe('Une phrase toute neuve saisie dans l’admin');
    expect(t.has('Réserver')).toBe(true);
    expect(t.has('Une phrase toute neuve')).toBe(false);
  });
  it('traduit un arbre de contenu sans toucher aux prix, images ni numéros, et préfixe les liens', () => {
    const out = translateTree({ title: 'Suites', fcfa: 78000, img: 'suite-01', images: ['suite-01'], phone: '(+221) 33', href: '/hotel/', items: [{ label: 'Coffre-fort' }] }, t);
    expect(out).toEqual({ title: 'Suites', fcfa: 78000, img: 'suite-01', images: ['suite-01'], phone: '(+221) 33', href: '/en/hotel/', items: [{ label: 'In-room safe' }] });
  });
  it('traduit en espagnol, avec variables, et retombe sur le français sans traduction', () => {
    expect(tEs('Réserver')).toBe('Reservar');
    expect(tEs('Séminaires')).toBe('Seminarios');
    expect(tEs('{n} chambres', { n: 3 })).toBe('3 habitaciones');
    expect(tEs('Une phrase toute neuve saisie dans l’admin')).toBe('Une phrase toute neuve saisie dans l’admin');
    expect(tEs.has('Réserver')).toBe(true);
  });
  it('formate les montants à l’espagnole (point des milliers, même sous 10 000)', () => {
    expect(fmtFcfa(78000, 'es')).toBe('78.000 FCFA');
    expect(fmtFcfa(9000, 'es')).toBe('9.000 FCFA');
    expect(fmtEur(78000, 650, 'es')).toBe('≈ 120 €');
    expect(fmtNumber(9000, 'fr')).toBe('9\u00a0000');
  });
  it('formate les montants à l’anglaise sans changer le français', () => {
    expect(fmtFcfa(78000, 'en')).toBe('78,000 FCFA');
    expect(fmtEur(78000, 650, 'en')).toBe('≈ €120');
    expect(fmtNumber(49000, 'fr')).toBe('49 000');
    expect(fmtFcfa(49000)).toBe('49 000 FCFA');
    expect(fmtEur(49000, 650)).toBe('≈ 75 €');
  });
});

describe('dictionnaire anglais', () => {
  it('couvre tous les textes du code et du contenu par défaut', () => {
    const keys = new Set<string>([...codeKeys('src'), ...contentKeys(defaults)]);
    const missing = [...keys].filter((k) => !(k in dict));
    expect(missing, 'phrases à ajouter dans src/i18n/en.json (npm run i18n:missing)').toEqual([]);
  });
  it('garde les mêmes variables {x} que le français et ne contient aucune traduction vide', () => {
    for (const d of [dict, dictEs]) for (const [fr, en] of Object.entries(d)) {
      expect(en.trim(), fr).not.toBe('');
      expect([...en.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort(), fr).toEqual([...fr.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort());
    }
  });
  it('le dictionnaire espagnol couvre tous les textes du code et du contenu par défaut, et les mêmes phrases que l’anglais', () => {
    const keys = new Set<string>([...codeKeys('src'), ...contentKeys(defaults)]);
    expect([...keys].filter((k) => !(k in dictEs)), 'phrases à ajouter dans src/i18n/es.json (npm run i18n:missing)').toEqual([]);
    expect(Object.keys(dictEs).sort()).toEqual(Object.keys(dict).sort());
  });
  it('n’emploie pas de guillemet droit pour l’apostrophe dans les textes anglais (typographie du site)', () => {
    for (const [fr, en] of Object.entries(dict)) expect(en, fr).not.toMatch(/\w'\w/);
  });
});

describe('chambres en anglais (textes venus de la base)', () => {
  const am = (key: string, label: string, labelEn: string, value: any) => ({ key, label, labelEn, value });
  const type = (code: string, name: string, nameEn: string, fcfa: number, amenities: any[]): PublicType => ({ code, name, nameEn, building: 'A', view: 'Côté piscine', fcfa, extraBed: 10000, count: 1, twin: false, suite: /^suite/i.test(name), amenities });
  const a = type('std-ap', 'Chambre Standard côté piscine', 'Standard Room – Pool side', 53000, [am('wifi', 'Wi-Fi haut débit gratuit', 'Free high-speed Wi-Fi', 'oui'), am('minibar', 'Minibar', 'Minibar', 'supplement')]);
  const b = type('bal-ap', 'Chambre côté piscine avec balcon', 'Room with balcony – Pool side', 53000, [am('wifi', 'Wi-Fi haut débit gratuit', 'Free high-speed Wi-Fi', 'oui'), am('minibar', 'Minibar', 'Minibar', 'oui')]);
  it('retire le bâtiment du nom anglais', () => {
    expect(cleanNameEn('Standard Room – Street side (Building A)')).toBe('Standard Room – Street side');
    expect(cleanNameEn('')).toBe('');
  });
  it('utilise les libellés anglais des équipements et des variantes', () => {
    expect(commonEquipment([a, b], 'en')).toEqual({ all: ['Free high-speed Wi-Fi'], some: ['Minibar (extra charge or included, depending on the room)'] });
    expect(commonEquipment([a, b])).toEqual({ all: ['Wi-Fi haut débit gratuit'], some: ['Minibar (en supplément ou inclus selon la chambre)'] });
    expect(equipmentFor('double', [a, b], 'en')?.all).toEqual(['Free high-speed Wi-Fi']);
  });
  it('compose le libellé de tarif en anglais, et retombe sur le français sans nom anglais', () => {
    const tr = (s: string) => t(s);
    expect(pricesFor('double', [a], 'en', tr)?.[0].label).toBe('Standard Room – Pool side · Building A · Pool side');
    expect(pricesFor('double', [a])?.[0].label).toBe('Chambre Standard côté piscine · bâtiment A · Côté piscine');
    expect(typeName({ ...a, nameEn: undefined }, 'en')).toBe('Chambre Standard côté piscine');
  });
});

describe('corrections saisies dans l’admin', () => {
  it('passent avant le dictionnaire, et se retirent', async () => {
    const { setOverrides } = await import('../src/lib/i18n');
    setOverrides({ 'Réserver': 'Reserve' });
    expect(makeT('en')('Réserver')).toBe('Reserve');
    expect(makeT('fr')('Réserver')).toBe('Réserver');
    setOverrides({});
    expect(makeT('en')('Réserver')).toBe('Book now');
  });
  it('garde les corrections de chaque langue séparées', async () => {
    const { setOverrides } = await import('../src/lib/i18n');
    setOverrides({ 'Réserver': 'Reserve' }, 'en');
    setOverrides({ 'Réserver': 'Apartar' }, 'es');
    expect(makeT('en')('Réserver')).toBe('Reserve');
    expect(makeT('es')('Réserver')).toBe('Apartar');
    setOverrides({}, 'en');
    setOverrides({}, 'es');
    expect(makeT('es')('Réserver')).toBe('Reservar');
  });
  it('liste les phrases manquantes en premier et marque les corrections', async () => {
    const { buildEntries, checkEdit } = await import('../src/lib/translation-list');
    const rows = buildEntries({ A: 'a', B: 'b' }, { B: 'bb' }, { title: 'Nouvelle phrase', img: 'hotel', n: 3 });
    expect(rows[0]).toMatchObject({ fr: 'Nouvelle phrase', missing: true, where: 'content' });
    expect(rows.find((r) => r.fr === 'B')).toMatchObject({ text: 'bb', base: 'b', custom: true, missing: false });
    expect(rows.some((r) => r.fr === 'hotel')).toBe(false);
    const allowed = new Set(rows.map((r) => r.fr));
    expect(checkEdit('A', 'x', allowed)).toBeNull();
    expect(checkEdit('Inconnue', 'x', allowed)).toBe('Phrase inconnue');
    expect(checkEdit('{n} chambres', '{n} rooms', new Set(['{n} chambres']))).toBeNull();
    expect(checkEdit('{n} chambres', 'rooms', new Set(['{n} chambres']))).toMatch(/accolades/);
  });
});

describe('menu et pages du site public', () => {
  const nav = (defaults as any).nav as { href: string; children?: { href: string }[] }[];
  const hrefs = nav.flatMap((n) => [n.href, ...(n.children ?? []).map((m) => m.href)]);
  it('n’a plus d’onglet Boutique et place Séminaires avant le Restaurant', () => {
    expect(hrefs.some((h) => /boutique/.test(h))).toBe(false);
    expect(hrefs.indexOf('/seminaires/')).toBeGreaterThan(-1);
    expect(hrefs.indexOf('/seminaires/')).toBeLessThan(hrefs.indexOf('/restaurant/'));
    const items = (defaults as any).services.items.map((i: any) => i.href);
    expect(items.indexOf('/seminaires/')).toBeLessThan(items.indexOf('/restaurant/'));
    expect(JSON.stringify(defaults)).not.toMatch(/boutique/i);
  });
  it('place Séminaires avant le Restaurant dans un menu déjà enregistré', () => {
    const nav = [{ href: '/' }, { href: '/services/', children: [{ href: '/restaurant/' }] }, { href: '/tarifs/' }, { href: '/seminaires/' }];
    expect(seminairesBeforeRestaurant(nav).map((n) => n.href)).toEqual(['/', '/seminaires/', '/services/', '/tarifs/']);
    expect(seminairesBeforeRestaurant([{ href: '/seminaires/' }, { href: '/restaurant/' }]).map((n) => n.href)).toEqual(['/seminaires/', '/restaurant/']);
  });
  it('retire les boutiques d’un contenu déjà enregistré dans l’admin', () => {
    const stored: any = {
      nav: [{ href: '/', label: 'Accueil' }, { href: '/services/', label: 'Services', children: [{ href: '/restaurant/', label: 'R' }, { href: '/boutiques/', label: 'Boutiques' }] }, { href: '/boutiques/', label: 'Boutique' }],
      services: { items: [{ href: '/restaurant/' }, { href: '/boutiques/' }] },
      home: { services: [{ href: '/boutiques/' }, { href: '/seminaires/' }] },
      hotel: { items: ['2 boutiques', 'Parking'], cards: [{ title: 'Boutiques', img: 'svc-boutique' }, { title: 'R', img: 'svc-restaurant' }] },
      gallery: [{ alt: 'Les boutiques du Lodge' }, { alt: 'Piscine' }],
      boutiques: { items: [] },
    };
    const out: any = withoutBoutiques(stored);
    expect(out.nav.map((n: any) => n.href)).toEqual(['/', '/services/']);
    expect(out.nav[1].children).toEqual([{ href: '/restaurant/', label: 'R' }]);
    expect(out.services.items).toEqual([{ href: '/restaurant/' }]);
    expect(out.home.services).toEqual([{ href: '/seminaires/' }]);
    expect(out.hotel.items).toEqual(['Parking']);
    expect(out.hotel.cards).toHaveLength(1);
    expect(out.gallery).toEqual([{ alt: 'Piscine' }]);
    expect('boutiques' in out).toBe(false);
  });
});
