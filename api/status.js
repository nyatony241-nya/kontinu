// Statut d'un paiement, relu chez SasPay (jamais déduit de la seule redirection du client).
import { apiKey, json, sessionStatus } from './_saspay.js';

export async function GET(request) {
  if (!apiKey()) return json({ error: 'Paiement non configuré.' }, 503);
  const id = new URL(request.url).searchParams.get('session') || '';
  if (!/^[A-Za-z0-9_-]{4,80}$/.test(id)) return json({ error: 'Session invalide.' }, 400);
  try {
    const r = await sessionStatus(id);
    if (r.http) console.error(JSON.stringify({ evt: 'status_error', session: id, status: r.http, error: r.error }));
    return json({ status: r.status }, r.http === 404 ? 404 : 200);
  } catch (e) {
    console.error(JSON.stringify({ evt: 'status_exception', session: id, message: String(e && e.message) }));
    return json({ status: 'attente' });
  }
}
