// Build: dist/_worker.js (Cloudflare Pages advanced mode) and dist/index.html (standalone preview).
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
const here = new URL(".", import.meta.url);
const read = p => readFileSync(new URL(p, here), "utf8");
const logic = read("src/logic.js"), page = read("src/page.html").replace("/*LOGIC*/", () => logic);
mkdirSync(new URL("dist/", here), { recursive: true });
writeFileSync(new URL("preview.html", here), page); // local preview only; the Worker serves the page
writeFileSync(new URL("dist/_worker.js", here), logic + "\nconst PAGE = " + JSON.stringify(page) + ";\n" + read("src/worker.js"));
console.log("built", page.length, "bytes of page");
