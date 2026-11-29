// Stockage privé Vercel Blob (store « kontinu-avis ») : commandes (pour vérifier les achats) et avis clients.
import crypto from 'node:crypto';
import { put, get, list } from '@vercel/blob';

export const storeOK = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN);

export async function readJSON(pathname) {
  const r = await get(pathname, { access: 'private', useCache: false });
  if (!r || !r.stream) return null;
  return JSON.parse(await new Response(r.stream).text());
}

export function writeJSON(pathname, data) {
  return put(pathname, JSON.stringify(data), {
    access: 'private', contentType: 'application/json', addRandomSuffix: false, allowOverwrite: true
  });
}

export async function listPaths(prefix) {
  const out = [];
  let cursor;
  do {
    const r = await list({ prefix, cursor, limit: 1000 });
    out.push(...r.blobs);
    cursor = r.hasMore ? r.cursor : undefined;
  } while (cursor && out.length < 5000);
  return out;
}

// Empreinte du téléphone (8 derniers chiffres) : on ne conserve jamais le numéro lui-même.
export const phoneHash = phone => {
  const d = String(phone || '').replace(/\D/g, '').slice(-8);
  return d.length === 8 ? crypto.createHash('sha256').update('kontinu-tel|' + d).digest('hex') : '';
};
