import type { APIRoute } from 'astro';

// Ancienne adresse anglaise /en/chambres/<type> -> /en/rooms/<type>/. Route serveur plutôt que `redirects` d'astro.config :
// sur Vercel, l'adaptateur en faisait une règle statique qui renvoyait « /en/rooms/[slug]/ » en toutes lettres sans « / » final.
export const GET: APIRoute = ({ params, redirect }) => redirect(`/en/rooms/${encodeURIComponent(params.slug ?? '')}/`, 301);
