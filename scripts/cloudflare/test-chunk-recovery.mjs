/** Offline regression for early Vite/ES module failure handling. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { runInNewContext } from "node:vm";
const exports = {};
runInNewContext(
  ts.transpileModule(readFileSync("lib/chunk-recovery.ts", "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText,
  { exports },
);
const session = new Map();
const src =
  "https://www.agewinners.cz/_next/static/chunks/layout-segment-context-BNRcqQhP.js";
function page(online = true) {
  const result = { reloads: 0, alerts: 0 };
  const events = {};
  const addEventListener = (name, fn) => {
    events[name] = fn;
  };
  class HTMLScriptElement {}
  const document = {
    addEventListener,
    createElement: () => ({ style: {}, setAttribute() {}, append() {} }),
    body: {
      append() {
        result.alerts++;
      },
    },
  };
  runInNewContext(exports.chunkRecovery, {
    HTMLScriptElement,
    URL,
    window: { addEventListener },
    document,
    location: {
      href: "https://www.agewinners.cz/demo",
      origin: "https://www.agewinners.cz",
      reload() {
        result.reloads++;
      },
    },
    sessionStorage: {
      getItem: (k) => session.get(k),
      setItem: (k, v) => session.set(k, v),
    },
    navigator: { onLine: online },
  });
  return {
    events,
    result,
    fail(url = src) {
      events["vite:preloadError"]({
        payload: new TypeError(
          "Failed to fetch dynamically imported module: " + url,
        ),
      });
    },
    script() {
      events.error({ target: Object.assign(new HTMLScriptElement(), { src }) });
    },
  };
}
let p = page();
p.fail(src.replace("www.agewinners.cz", "example.org"));
p.fail(src.replace("_next/static/chunks", "unrelated"));
p.events.unhandledrejection({ reason: new Error("Bad response") });
assert.equal(p.result.reloads, 0);
p.fail();
p.script();
assert.equal(p.result.reloads, 1);
p = page();
p.script();
p.fail();
assert.deepEqual(p.result, { reloads: 0, alerts: 1 });
session.clear();
p = page();
p.events.input();
p.fail();
assert.deepEqual(p.result, { reloads: 0, alerts: 1 });
p = page(false);
p.fail();
assert.deepEqual(p.result, { reloads: 0, alerts: 1 });
console.log(
  "AW script retry, loop guard, offline, unsaved input and unrelated failures OK",
);
