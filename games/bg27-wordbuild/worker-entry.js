// Deploy bundle: Pages advanced mode (_worker.js) serving the page, the shared scripts and the API,
// so a deploy needs no separate asset upload. Build with deploy.sh.
import HTML from "./public/index.html";
import GAME from "./dist/game.txt";
import WORDS from "./dist/words.txt";
import { onRequest } from "./functions/api/[[path]].js";

const FILES = {
  "/": [HTML, "text/html; charset=utf-8"], "/index.html": [HTML, "text/html; charset=utf-8"],
  "/game.js": [GAME, "text/javascript; charset=utf-8"], "/words.js": [WORDS, "text/javascript; charset=utf-8"],
};
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) return onRequest({ request, env, params: { path: url.pathname.slice(5).split("/") } });
    const f = FILES[url.pathname];
    if (!f) return new Response("Not found", { status: 404 });
    return new Response(f[0], { headers: { "content-type": f[1], "cache-control": url.pathname.endsWith(".js") ? "public, max-age=300" : "no-cache" } });
  },
};
