import { describe, expect, it } from 'vitest';
import { scriptJson, securityHeaders } from '../src/lib/http';

describe('en-têtes de sécurité', () => {
  it('pages publiques : cadre limité au site, référent réduit, pas d’appareil photo', () => {
    const h = new Headers();
    securityHeaders(h);
    expect(h.get('x-content-type-options')).toBe('nosniff');
    expect(h.get('x-frame-options')).toBe('SAMEORIGIN');
    expect(h.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
    expect(h.get('content-security-policy')).toContain("frame-ancestors 'self'");
    expect(h.get('content-security-policy')).toContain("object-src 'none'");
    expect(h.get('permissions-policy')).toContain('camera=()');
  });

  it('espace protégé : aucun cadre, aucun référent, appareil photo pour le site seul', () => {
    const h = new Headers();
    securityHeaders(h, true);
    expect(h.get('x-frame-options')).toBe('DENY');
    expect(h.get('referrer-policy')).toBe('no-referrer');
    expect(h.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect(h.get('permissions-policy')).toContain('camera=(self)');
  });
});

describe('JSON dans une balise <script>', () => {
  it('ne peut pas refermer la balise et reste du JSON valide', () => {
    const v = { name: '</script><script>alert(1)</script>' };
    const out = scriptJson(v);
    expect(out).not.toContain('<');
    expect(JSON.parse(out)).toEqual(v);
  });
});
