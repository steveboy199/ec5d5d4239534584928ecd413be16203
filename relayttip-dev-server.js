// relaytip-dev-server.js
// Run: node relaytip-dev-server.js   (then open http://localhost, port 80)
// No dependencies. Serves a test page plus the /.well-known endpoint RelayTip calls.

const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 80;
const parsedCache = Number(process.env.CACHE_SECONDS);
const CACHE_SECONDS = process.env.CACHE_SECONDS !== undefined && Number.isFinite(parsedCache) && parsedCache >= 0
  ? Math.floor(parsedCache)
  : 300; // default: 5 minutes

// ---- Fill these in with your real test addresses ----
// ---- If needed this is where you would use the site query param
//      to retreive configuration details depening on the sites path 
//      the user is on. ---
// const pageUrl = reqUrl.searchParams.get('site') || ''
// examnple config. replace these with what is yours and the streamers. use 
// reqUrl.searchParams.get('site') || ''; to retreive the site the user is on.
// Then of course return the necessary config as exampled below.
// EXAMPLE ADDRESSES ONLY. These are valid-format burn addresses: funds sent to them are
// permanently lost. Override with your own test wallets via env vars, e.g.
//   STREAMER_ADDRESS="terra1...,0x..." SITE_ADDRESS="terra1...,0x..." node relaytip-dev-server.js
// Streamer and site use different addresses so you can verify each side of the split.
const EXAMPLE_STREAMER = 'terra1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq486l9a,0x0000000000000000000000000000000000000000';
const EXAMPLE_SITE     = 'terra1qqqqqqqqqqqqqqqqqqqqqqqqqqqqph4dnrfzzd,0x000000000000000000000000000000000000dEaD';

const CONFIG = {
  streamerName: process.env.STREAMER_NAME || 'TestStreamer',
  streamerAddress: process.env.STREAMER_ADDRESS || EXAMPLE_STREAMER,
  siteAddress: process.env.SITE_ADDRESS || EXAMPLE_SITE,
  split: 10, // site's percentage (max 15); RelayTip always takes 1%
  items: [
    { id: 'confetti',  name: 'Confetti Blast',  price: { amount: 1,  currency: 'USD' } },
    { id: 'fireworks', name: 'Fireworks',       price: { amount: 5,  currency: 'USD' } },
    { id: 'cheetah',   name: 'Cheetah Sprint',  price: { amount: 3,  currency: 'GBP' } },
    { id: 'confetti-1',    name: 'Confetti burst',  price: { amount: 1,   currency: 'USD' } },
    { id: 'fireworks-5',   name: 'Fireworks show',  price: { amount: 5,   currency: 'USD' } },
    { id: 'cheetah-dash',  name: 'Cheetah dash',    price: { amount: 3.5, currency: 'GBP' } },
  ],
};

// Simulate failures by adding ?simulate=... to the PAGE site, e.g.
//   http://localhost:3000/?simulate=500   -> endpoint returns 500 (RelayTip must reject)
//   http://localhost:3000/?simulate=404   -> endpoint returns 404
//   http://localhost:3000/?simulate=mismatch -> endpoint returns different wallets
function handleWellKnown(req, res, reqUrl) {
  const pageUrl = reqUrl.searchParams.get('site') || '';
  let simulate = '';
  try { simulate = new URL(pageUrl).searchParams.get('simulate') || ''; } catch (_) {}

  console.log(`[well-known] ${req.method} ${req.url}  (simulate=${simulate || 'none'})`);

  const headers = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    // Default ~5 minutes, as the docs advise. Override with CACHE_SECONDS (0 = no-store), e.g.
    //   CACHE_SECONDS=0 node relaytip-dev-server.js
    'Cache-Control': CACHE_SECONDS > 0 ? `public, max-age=${CACHE_SECONDS}` : 'no-store',
  };

  if (simulate === '404' || simulate === '500') {
    res.writeHead(Number(simulate), { ...headers, 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify({ error: `simulated ${simulate}` }));
  }

  const body = simulate === 'mismatch'
    ? { ...CONFIG, streamerAddress: CONFIG.siteAddress } // endpoint differs from the DOM; RelayTip should use the endpoint's values
    : CONFIG;

  res.writeHead(200, headers);
  res.end(JSON.stringify(body, null, 2));
}

const TEST_PAGE = `<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <title>RelayTip custom tip test</title>
  <style>
    /* IMPORTANT: keep the test page's styles scoped. Global rules on body/button/pre
       leak into the RelayTip (Semantic UI) modal and throw off its dropdown and offsets. */
    body { margin: 0; padding: 0; font-family: system-ui, sans-serif; }
    .test-wrap { max-width: 760px; margin: 2rem auto; padding: 0 1rem; }
    #buttons button { margin: .25rem; padding: .6rem 1rem; cursor: pointer; }
    #buttons table { border-collapse: collapse; width: 100%; }
    #buttons th, #buttons td { text-align: left; padding: .4rem .6rem; border-bottom: 1px solid #ddd; }
    #log { background: #111; color: #7fffd4; padding: 1rem; border-radius: 8px; max-height: 320px; overflow: auto; }
    .status { margin: .5rem 0; font-weight: 600; }

    /* RelayTip modal fixes: predictable sizing regardless of the host page.
       Move these into the extension's modal stylesheet too. If your modal uses a
       different wrapper than .ui.modal, swap the selector below. */
    /* Semantic UI component CSS assumes border-box. If only the component files are
       loaded (no reset), width:100% + padding overflows by exactly the padding
       (the "~15% too wide" symptom on .content and every input). */
    html { box-sizing: border-box; }
    *, *::before, *::after { box-sizing: inherit; }

    /* Belt and braces for the modal itself (also copy this into the extension's CSS,
       since host sites won't have a border-box reset) */
    .ui.modal,
    .ui.modal *,
    .ui.modal *::before,
    .ui.modal *::after,
    .ui.dimmer .ui.modal,
    .ui.dimmer .ui.modal * { box-sizing: border-box !important; }

    /* .content: width:auto fills its parent and can never overflow, unlike width:100% + padding */
    .ui.modal > .content,
    .ui.modal .content { width: auto !important; max-width: 100%; overflow-x: hidden; }

    /* Let flex/grid children shrink instead of forcing widths (forcing 100% on
       every .field/.input/.button can itself cause overflow, e.g. in action inputs) */
    .ui.modal .ui.form .field { min-width: 0; }

    /* Dropdown */
    .ui.modal .ui.form .field > .ui.selection.dropdown { width: 100%; min-width: 0; max-width: 100%; }
    .ui.modal .ui.dropdown .menu { min-width: 100%; max-width: 100%; }

    /* Inputs and textarea */
    .ui.modal .ui.form .field > .ui.input { width: 100%; max-width: 100%; }
    .ui.modal .ui.form input,
    .ui.modal .ui.form textarea { width: 100%; max-width: 100%; min-width: 0; }

    /* Inputs that have an attached button/label: let the input flex, not claim 100% */
    .ui.modal .ui.action.input > input,
    .ui.modal .ui.labeled.input > input { width: 1%; flex: 1 1 auto; min-width: 0; }

    /* Send tip button (direct child of the form only) */
    .ui.modal .ui.form > .ui.button,
    .ui.modal .ui.form > button { display: block; width: 100%; max-width: 100%; margin: 0; }
  </style>
</head>
<body>
 <div class="test-wrap">
  <h1>RelayTip custom tip test</h1>
  <div relaytip
       streamerName="${CONFIG.streamerName}"
       streamerAddress="${CONFIG.streamerAddress}"
       siteAddress="${CONFIG.siteAddress}"
       split="${CONFIG.split}"></div>

  <h3>Fire <code>relaytip:customtip</code></h3>
  <div id="buttons"></div>

  <h3>Failure scenarios (reloads the page)</h3>
  <a href="/">normal</a> |
  <a href="/?simulate=404">404</a> |
  <a href="/?simulate=500">500</a> |
  <a href="/?simulate=mismatch">mismatched wallets</a>

  <div class="status" id="status">Waiting for events…</div>
  <h3>Events received</h3>
  <pre id="log"></pre>
 </div>

  <script>
    const log = document.getElementById('log');
    const status = document.getElementById('status');
    const seen = new Set(); // tip ids already granted (sites should track this per user)

    function write(label, data) {
      log.textContent = new Date().toLocaleTimeString() + '  ' + label + '\\n' +
        JSON.stringify(data, null, 2) + '\\n\\n' + log.textContent;
    }

    // Build a button per item from the same endpoint RelayTip uses
    fetch('/.well-known/relaytip?url=' + encodeURIComponent(location.href))
      .then(r => r.ok ? r.json() : Promise.reject(r.status))
      .then(cfg => {
        const box = document.getElementById('buttons');
        const table = document.createElement('table');
        table.innerHTML = '<thead><tr><th>Item</th><th>Price</th><th>Id</th><th></th></tr></thead>';
        const tbody = document.createElement('tbody');
        cfg.items.forEach(item => {
          const tr = document.createElement('tr');
          const cell = (text, tag) => {
            const td = document.createElement('td');
            if (tag) { const el = document.createElement(tag); el.textContent = text; td.appendChild(el); }
            else td.textContent = text;
            tr.appendChild(td);
            return td;
          };
          cell(item.name);
          cell(item.price.amount + ' ' + item.price.currency);
          cell(item.id, 'code');
          const b = document.createElement('button');
          b.textContent = 'Send custom tip';
          b.onclick = () => {
            const detail = { customTipId: 'ct_' + Date.now(), item: item.id };
            write('SENT relaytip:customtip', detail);
            window.dispatchEvent(new CustomEvent('relaytip:customtip', { detail }));
          };
          const actionTd = document.createElement('td');
          actionTd.appendChild(b);
          tr.appendChild(actionTd);
          tbody.appendChild(tr);
        });
        table.appendChild(tbody);
        box.appendChild(table);
      })
      .catch(err => { status.textContent = 'Could not load items (' + err + ') - fine for failure tests'; });

    // Listen for broadcasts from the extension
    window.addEventListener('relaytip:tip', (e) => {
      const d = e.detail || {};
      write('RECEIVED relaytip:tip', d);
      if (d.type !== 'completedTransaction') return;

      if (!seen.has(d.tipId)) {
        seen.add(d.tipId);
        status.textContent = 'Tip received: ' + (d.customTipId || d.tipId) + ' -> play animation!';
      }

      // Acknowledge so RelayTip stops re-dispatching every 15s.
      // ASSUMPTION: event name below - change it to whatever RelayTip actually listens for.
      window.dispatchEvent(new CustomEvent('relaytip:ack', {
        detail: { tipId: d.tipId, status: 'acknowledged' }
      }));
      write('SENT acknowledgment', { tipId: d.tipId, status: 'acknowledged' });
    });
  </script>
</body>
</html>`;

const server = http.createServer((req, res) => {
  const reqUrl = new URL(req.url, `http://${req.headers.host}`);

  if (reqUrl.pathname.startsWith('/.well-known')) {
    return handleWellKnown(req, res, reqUrl);
  }

  // If you already have relaytip-test.html next to this file, it is served instead of the built-in page.
  if (reqUrl.pathname === '/' || reqUrl.pathname === '/index.html') {
    const custom = path.join(__dirname, 'relaytip-test.html');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(fs.existsSync(custom) ? fs.readFileSync(custom) : TEST_PAGE);
  }

  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end('Not found');
});

server.listen(PORT, () => {
  console.log(`RelayTip dev server: http://localhost:${PORT}`);
  console.log(`Well-known endpoint:  http://localhost:${PORT}/.well-known/relaytip?url=<page url>`);
});
