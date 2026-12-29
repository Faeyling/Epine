const U = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const T = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const R = async (a) => (await fetch(U, { method: 'POST', headers: { Authorization: 'Bearer ' + T }, body: JSON.stringify(a) })).json();

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!U || !T || !process.env.SYNC_KEY) return res.status(500).json({ error: 'config' });
  // 10 codes faux depuis la même adresse : bloqué 15 minutes
  const fail = 'epine-fail:' + String(req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  if (+(await R(['GET', fail])).result >= 10) return res.status(429).json({ error: 'wait' });
  if (req.headers['x-key'] !== process.env.SYNC_KEY) {
    await R(['INCR', fail]);
    await R(['EXPIRE', fail, 900]);
    return res.status(401).json({ error: 'key' });
  }
  const cur = (await R(['GET', 'epine'])).result;
  const o = cur ? JSON.parse(cur) : { v: 0, d: '' };
  if (req.method === 'GET') return res.status(200).json(o);
  if (req.method === 'PUT') {
    const b = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    if (b.base !== o.v) return res.status(409).json(o);
    const n = { v: o.v + 1, d: b.d };
    await R(['SET', 'epine', JSON.stringify(n)]);
    return res.status(200).json({ v: n.v });
  }
  res.status(405).end();
};
