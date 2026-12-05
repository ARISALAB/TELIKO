// ══════════════════════════════════════════════════════
//  GoFinanceOS — License activation (server-side)
//  netlify/functions/license.js  →  POST /api/license
//
//  Lemon Squeezy keys (UUID): checked with the Lemon Squeezy License API.
//  Custom keys (REST-XXXX-XXXX-XXXX): looked up in Supabase with the
//  service key (env), never from the browser.
//
//  Optional env:
//    LS_STORE_ID      only accept keys from this Lemon Squeezy store
//    LS_PRODUCT_ID    only accept keys for this product
//    SUPABASE_URL, SUPABASE_SERVICE_KEY   for custom REST keys
//    REST_KEYS        comma list of custom keys (fallback if no Supabase)
// ══════════════════════════════════════════════════════

const UUID_RE = /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/i;
const REST_RE = /^(REST|CAF|HOT|FOS)-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;

const json = (statusCode, body) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  body: JSON.stringify(body),
});

async function lemonActivate(key, instanceName) {
  const form = new URLSearchParams({ license_key: key, instance_name: instanceName });
  const res = await fetch('https://api.lemonsqueezy.com/v1/licenses/activate', {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form,
  });
  const data = await res.json().catch(() => ({}));

  if (!data.activated) {
    const msg = String(data.error || '');
    if (/activation limit/i.test(msg)) return { ok: false, code: 'limit' };
    if (/disabled|expired/i.test(msg)) return { ok: false, code: 'disabled' };
    return { ok: false, code: 'invalid' };
  }

  const meta = data.meta || {};
  if (process.env.LS_STORE_ID && String(meta.store_id) !== String(process.env.LS_STORE_ID)) {
    return { ok: false, code: 'invalid' };
  }
  if (process.env.LS_PRODUCT_ID && String(meta.product_id) !== String(process.env.LS_PRODUCT_ID)) {
    return { ok: false, code: 'invalid' };
  }
  return {
    ok: true,
    source: 'lemonsqueezy',
    instance: data.instance ? data.instance.id : null,
    customer: meta.customer_name || null,
  };
}

async function restCheck(key) {
  const url = process.env.SUPABASE_URL;
  const service = process.env.SUPABASE_SERVICE_KEY;
  if (url && service) {
    const res = await fetch(
      `${url}/rest/v1/licenses?license_key=eq.${encodeURIComponent(key)}&select=license_key,is_active,business_name&limit=1`,
      { headers: { apikey: service, Authorization: `Bearer ${service}` } }
    );
    const rows = await res.json().catch(() => []);
    if (!Array.isArray(rows) || rows.length === 0) return { ok: false, code: 'invalid' };
    if (rows[0].is_active === false) return { ok: false, code: 'disabled' };
    return { ok: true, source: 'custom', customer: rows[0].business_name || null };
  }
  const list = (process.env.REST_KEYS || '').split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);
  return list.includes(key) ? { ok: true, source: 'custom' } : { ok: false, code: 'invalid' };
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return json(405, { ok: false, code: 'method' });

  let body;
  try { body = JSON.parse(event.body || '{}'); } catch (e) { return json(400, { ok: false, code: 'invalid' }); }

  const key = String(body.key || '').trim().toUpperCase();
  const instanceName = String(body.instance || 'GoFinanceOS').slice(0, 80);

  try {
    if (UUID_RE.test(key)) return json(200, await lemonActivate(key, instanceName));
    if (REST_RE.test(key)) return json(200, await restCheck(key));
    return json(200, { ok: false, code: 'format' });
  } catch (e) {
    return json(502, { ok: false, code: 'upstream' });
  }
};
