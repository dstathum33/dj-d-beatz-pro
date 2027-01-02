// DJ D Beatz Pro signup service: sends a welcome email to fans who join the list.
// Welcome emails only go out when WELCOME_ON=true (set in Render once Damion approves).
const http = require('http');

const PORT = process.env.PORT || 10000;
const KEY = process.env.RESEND_API_KEY || '';
const ON = process.env.WELCOME_ON === 'true';
const FROM = process.env.FROM_EMAIL || 'DJ D Beatz Pro <hello@djdbeatzpro.com>';
const REPLY_TO = process.env.REPLY_TO || 'dbeatzproductions@gmail.com';
const ORIGINS = ['https://djdbeatzpro.com', 'https://www.djdbeatzpro.com'];

const SUBJECT = 'Welcome to the DJ D Beatz Pro list';
const TEXT = [
  'Welcome to the list!',
  '',
  'Thanks for signing up. Stay tuned for news and updates, new beats and new tracks as soon as they drop.',
  '',
  'Damion',
  'DJ D Beatz Pro',
  'https://djdbeatzpro.com'
].join('\n');
const HTML = `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#141111">
<p style="font-size:22px;font-weight:bold;color:#c4170d;margin:0 0 12px">Welcome to the list!</p>
<p>Thanks for signing up. Stay tuned for news and updates, new beats and new tracks as soon as they drop.</p>
<p>Damion<br>DJ D Beatz Pro<br><a href="https://djdbeatzpro.com" style="color:#c4170d">djdbeatzpro.com</a></p>
</div>`;

const EMAIL_RE = /^[^\s@<>,;"]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

// small in-memory limits so the form can't be used to spam people
const recent = new Map(); // email -> time
const perIp = new Map();  // ip -> [times]
function allowed(ip, email) {
  const now = Date.now();
  if (recent.has(email) && now - recent.get(email) < 24 * 3600e3) return false;
  const list = (perIp.get(ip) || []).filter(t => now - t < 3600e3);
  if (list.length >= 5) return false;
  list.push(now); perIp.set(ip, list); recent.set(email, now);
  if (recent.size > 5000) recent.clear();
  return true;
}

function cors(req, res) {
  const o = req.headers.origin;
  if (ORIGINS.includes(o)) {
    res.setHeader('Access-Control-Allow-Origin', o);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  }
}

function send(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(obj));
}

http.createServer((req, res) => {
  cors(req, res);
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  if (req.method === 'GET' && (req.url === '/' || req.url === '/healthz')) return send(res, 200, { ok: true, welcome: ON });
  if (req.method !== 'POST' || req.url !== '/signup') return send(res, 404, { ok: false });
  if (!ORIGINS.includes(req.headers.origin)) return send(res, 403, { ok: false });
  let body = '';
  req.on('data', c => { body += c; if (body.length > 2000) req.destroy(); });
  req.on('end', async () => {
    let email = '';
    try { const d = JSON.parse(body || '{}'); if (d.botcheck) return send(res, 200, { ok: true }); email = String(d.email || '').trim().toLowerCase(); } catch { return send(res, 400, { ok: false }); }
    if (!EMAIL_RE.test(email)) return send(res, 400, { ok: false });
    if (!ON || !KEY) return send(res, 200, { ok: true, sent: false });
    const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress;
    if (!allowed(ip, email)) return send(res, 200, { ok: true, sent: false });
    try {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: FROM, to: [email], reply_to: REPLY_TO, subject: SUBJECT, text: TEXT, html: HTML })
      });
      if (!r.ok) console.log('resend error', r.status, (await r.text()).slice(0, 300));
      send(res, 200, { ok: true, sent: r.ok });
    } catch (e) { console.log('send failed', e.message); send(res, 200, { ok: true, sent: false }); }
  });
}).listen(PORT, () => console.log('signup service on', PORT, 'welcome', ON));
