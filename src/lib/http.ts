// Corps JSON toujours sous forme d'objet : un corps absent, `null` ou un tableau donne {} (jamais d'exception).
export async function readJson(req: Request): Promise<Record<string, unknown>> {
  const v: unknown = await req.json().catch(() => null);
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

// En-têtes de sécurité de toutes les réponses du serveur. strict = espace protégé et page de connexion :
// aucun cadre, aucun référent. L'appareil photo reste permis à l'espace protégé (photo des fiches de ménage).
export function securityHeaders(h: Headers, strict = false): void {
  h.set('x-content-type-options', 'nosniff');
  h.set('referrer-policy', strict ? 'no-referrer' : 'strict-origin-when-cross-origin');
  h.set('x-frame-options', strict ? 'DENY' : 'SAMEORIGIN');
  h.set('content-security-policy', `frame-ancestors ${strict ? "'none'" : "'self'"}; base-uri 'self'; object-src 'none'`);
  h.set('permissions-policy', `camera=(${strict ? 'self' : ''}), microphone=(), geolocation=(), payment=(), usb=()`);
}

// Échappe « < » pour placer du JSON dans une balise <script> sans pouvoir la refermer (</script>).
export const scriptJson = (v: unknown): string => JSON.stringify(v).replace(/</g, '\\u003c');

// Réponse JSON sans mise en cache, utilisée par toutes les routes d'administration.
export const json = (status: number, body: object, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers } });
