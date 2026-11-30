/**
 * tipply-dev-server.js
 * Minimal Node.js server for Tipply's verification endpoint.
 *
 * Run:  node tipply-dev-server.js
 * Try:  http://localhost:3000/.well-known/tipply?site=http%3A%2F%2Flocalhost%3A3000%2Fstream%2F42
 */

const http = require("http");
const { URL } = require("url");

const PORT = process.env.PORT || 80;
const TTL_SECONDS = 5 * 60; // how long a response may be cached

const config = {
  siteAddresses:
    "terra1siteexampleaddress000000000000000000000,0xSiteEvmAddress0000000000000000000000000000,SiteSolanaAddress0000000000000000000000000",
  contentCreatorAddresses:
    "terra1creatorexampleaddress00000000000000000,0xCreatorEvmAddress00000000000000000000000,CreatorSolanaAddress00000000000000000000",
  split: 10,
};

http
  .createServer((req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);

    if (req.method === "GET" && url.pathname === "/.well-known/tipply") {
      const site = url.searchParams.get("site"); // the page URL

      // TODO: replace this static config with a DB lookup using the
      // request's `site` query param (the page URL), e.g.:
      //   const config = await db.getTipplyConfig(site);
      //   if (!config) -> respond 404

      res.writeHead(200, {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
        // browsers and CDNs may reuse this response for TTL_SECONDS
        // (caches key on the full URL, so each ?site= value is cached separately)
        "Cache-Control": `public, max-age=${TTL_SECONDS}`,
      });
      // expires is computed per request so it always matches the cache window
      const expires = new Date(Date.now() + TTL_SECONDS * 1000).toISOString();
      return res.end(JSON.stringify({ ...config, expires }));
    }

    res.writeHead(404);
    res.end();
  })
  .listen(PORT, () => console.log(`Tipply server on http://localhost:${PORT}`));
