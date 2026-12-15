import { readFileSync } from "node:fs";

const file = process.argv[2] ?? "dist/sw.js";
const sw = readFileSync(file, "utf8");
const entries = [...sw.matchAll(/\{url:"([^"]+)",revision:(null|"[^"]*")\}/g)].map(([, url, revision]) => ({ url, revision }));
const seen = new Map();
const repeated = new Set();
for (const e of entries) {
  if (seen.has(e.url)) repeated.add(e.url);
  else seen.set(e.url, e.revision);
}
const unversioned = entries.filter((e) => e.revision === "null" && !/-[A-Za-z0-9_-]{8,}\.\w+$/.test(e.url)).map((e) => e.url);
const problems = [];
if (entries.length === 0) problems.push("no precache entries found");
if (repeated.size) problems.push(`listed more than once (workbox stops and caches nothing): ${[...repeated].slice(0, 10).join(", ")}${repeated.size > 10 ? ` and ${repeated.size - 10} more` : ""}`);
if (unversioned.length) problems.push(`no revision on a file whose name does not change (it would never update): ${unversioned.slice(0, 10).join(", ")}`);
if (!sw.includes('"index.html"')) problems.push("index.html is not precached");
if (problems.length) {
  console.error(`check-precache: ${file}\n  ${problems.join("\n  ")}`);
  process.exit(1);
}
console.log(`check-precache: ${entries.length} entries, each listed once with a revision`);
