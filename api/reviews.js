// Avis clients : tout visiteur peut en déposer un ; « Achat vérifié » seulement si un paiement confirmé chez SasPay
// correspond à la référence de commande (et au téléphone ou au navigateur utilisé pour payer).
import crypto from 'node:crypto';
import { apiKey, json, sessionStatus } from './_saspay.js';
import { storeOK, readJSON, writeJSON, listPaths, phoneHash } from './_store.js';

const MAX_SHOWN = 120;
const REVIEWS_OPEN = false; // dépôt d'avis fermé à la demande de Tony (29/11) : remettre true pour rouvrir
const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const maskPhones = t => t.replace(/\+?\d(?:[\s.-]?\d){7,}/g, '…');

export async function GET() {
  if (!storeOK()) return json({ reviews: [] });
  try {
    const blobs = (await listPaths('reviews/')).sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt)).slice(0, MAX_SHOWN);
    const items = (await Promise.all(blobs.map(b => readJSON(b.pathname).catch(() => null)))).filter(r => r && !r.hidden);
    return new Response(JSON.stringify({ reviews: items }), {
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
    });
  } catch (e) {
    console.error(JSON.stringify({ evt: 'reviews_list_error', message: String(e && e.message) }));
    return json({ reviews: [] });
  }
}

export async function POST(request) {
  if (!REVIEWS_OPEN) return json({ error: 'Le dépôt de nouveaux avis est fermé pour le moment.' }, 403);
  if (!storeOK()) return json({ error: 'Les avis sont momentanément indisponibles.' }, 503);
  let b;
  try { b = await request.json(); } catch { return json({ error: 'Requête invalide.' }, 400); }
  if (b && b.website) return json({ ok: true }); // piège à robots : rien n'est enregistré

  const name = clean(b.name, 40);
  const city = clean(b.city, 40);
  const country = /^[A-Z]{2}$/.test(String(b.country || '')) ? String(b.country) : '';
  const rating = Math.round(Number(b.rating));
  const text = maskPhones(clean(b.text, 600));
  if (name.length < 2) return json({ error: 'Indiquez votre prénom.' }, 400);
  if (!(rating >= 1 && rating <= 5)) return json({ error: 'Choisissez une note de 1 à 5 étoiles.' }, 400);
  if (text.length < 10) return json({ error: 'Votre avis doit faire au moins 10 caractères.' }, 400);
  if (/https?:|www\.|\.(com|net|org|fr|io|ly)\b/i.test(text)) return json({ error: 'Les liens ne sont pas acceptés dans les avis.' }, 400);

  // Vérification d'achat (facultative)
  let verified = false;
  const ref = clean(b.ref, 30).toUpperCase();
  if (ref) {
    if (!/^CMD-\d{6}-[A-Z0-9]{6}$/.test(ref)) return json({ error: 'Référence de commande introuvable. Laissez ce champ vide si vous n’en avez pas.' }, 400);
    const o = await readJSON(`orders/${ref}.json`).catch(() => null);
    const sessOK = o && b.session && String(b.session) === o.session;
    const telOK = o && o.ph && phoneHash(b.phone) === o.ph;
    if (!o || !(sessOK || telOK)) return json({ error: 'Nous ne retrouvons pas cette commande avec ce numéro de téléphone. Vérifiez-les, ou laissez la référence vide.' }, 400);
    const done = await readJSON(`reviews-ref/${ref}.json`).catch(() => null);
    if (done) return json({ error: 'Un avis a déjà été publié pour cette commande.' }, 409);
    if (!apiKey()) return json({ error: 'Vérification momentanément indisponible. Réessayez plus tard ou laissez la référence vide.' }, 503);
    const st = await sessionStatus(o.session).catch(() => ({ status: 'attente' }));
    if (st.status !== 'confirme') return json({ error: 'Le paiement de cette commande n’est pas confirmé : l’avis ne peut pas être marqué « Achat vérifié ». Laissez la référence vide pour publier votre avis.' }, 400);
    verified = true;
  }

  const at = new Date().toISOString();
  const id = Date.now().toString(36) + crypto.randomBytes(4).toString('hex');
  const review = { id, name, city, country, rating, text, at, verified };
  try {
    await writeJSON(`reviews/${id}.json`, review);
    if (verified) await writeJSON(`reviews-ref/${ref}.json`, { id, at });
  } catch (e) {
    console.error(JSON.stringify({ evt: 'review_store_error', message: String(e && e.message) }));
    return json({ error: 'Votre avis n’a pas pu être enregistré. Réessayez dans un instant.' }, 500);
  }
  console.log(JSON.stringify({ evt: 'review_created', id, rating, verified }));
  return json({ ok: true, review });
}
