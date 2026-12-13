// Récaps « Où j'en suis » écrits par Claude (un texte par prospect), stockés à part des prospects :
// l'appli ne les modifie jamais, donc aucun risque d'écraser les notes ou les étapes de Hugo.
// GET : toutes les fiches. PUT {fiches:{<id>:{txt,u}}} : fusion, la plus récente (u) gagne.
// Protégé par le même code d'accès que /api/data.

const KEY = 'prospectpro:fiches';

async function redis(cmd) {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  const r = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmd),
  });
  const j = await r.json();
  if (!r.ok || j.error) throw new Error(j.error || `Redis HTTP ${r.status}`);
  return j.result;
}

function sameCode(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const expected = process.env.ACCESS_CODE;
  if (!expected) return res.status(500).json({ error: 'Serveur non configuré (ACCESS_CODE manquant)' });
  if (!sameCode(req.headers['x-access-code'], expected)) {
    return res.status(401).json({ error: "Code d'accès incorrect" });
  }
  try {
    const raw = await redis(['GET', KEY]);
    const cur = raw ? JSON.parse(raw) : {};
    if (req.method === 'GET') return res.status(200).json(cur);
    if (req.method === 'PUT') {
      const inc = (typeof req.body === 'string' ? JSON.parse(req.body) : req.body)?.fiches || {};
      for (const [id, f] of Object.entries(inc)) {
        if (!f || typeof f.txt !== 'string' || f.txt.length > 20000) continue;
        if (!cur[id] || (f.u || 0) > (cur[id].u || 0)) cur[id] = { txt: f.txt, u: f.u || Date.now() };
      }
      await redis(['SET', KEY, JSON.stringify(cur)]);
      return res.status(200).json({ ok: true, n: Object.keys(cur).length });
    }
    return res.status(405).json({ error: 'Méthode non autorisée' });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
