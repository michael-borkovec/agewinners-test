/** Offline regression tests for Worker comment routing, storage and preferences. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
const modules = {};
function load(path) {
  const exports = {};
  const code = ts.transpileModule(readFileSync(path + ".ts", "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  new Function("exports", "require", code)(exports, (id) => modules[id] ?? {});
  return exports;
}
modules["@/lib/json-object"] = load("lib/json-object");
modules["@/lib/supabaseClient"] = load("lib/cloudflare/supabase-disabled");
modules["@/lib/cloudflare/client-auth"] = { isCloudflareBackend: true };
const comments = load("lib/api/comments");
const storage = load("lib/api/r2Storage");
let reply,
  status = 200,
  last;
global.fetch = async (path, options) => {
  last = { path, ...options };
  return Response.json(reply, { status });
};
for (const [type, id] of [
  ["Image", 11],
  ["Post", 22],
  ["Story", 33],
]) {
  const create = comments["create" + type + "Comment"];
  const args = {
    imageId: 11,
    postId: 22,
    storyId: 33,
    body: "test",
    parentCommentId: 4,
  };
  reply = { comment: { id: 99 } };
  assert.equal((await create(args)).id, 99);
  assert.equal(last.path, "/api/cloudflare/comments");
  assert.equal(last.method, "POST");
  assert.deepEqual(JSON.parse(last.body), {
    targetType: type.toLowerCase(),
    targetId: id,
    body: "test",
    parentCommentId: 4,
  });
  status = 403;
  reply = { error: "denied" };
  await assert.rejects(create(args), /denied/);
  status = 200;
}
const file = {
  bucket: "avatars",
  path: "a/p.jpg",
  file: new File(["test"], "p.jpg"),
};
const remove = () =>
  storage.deleteR2Files({ bucket: file.bucket, paths: [file.path] });
reply = { storagePath: file.path, r2Key: "avatars/a/p.jpg" };
assert.equal((await storage.uploadR2File(file)).storagePath, file.path);
assert.equal(last.path, "/api/cloudflare/storage");
for (reply of [null, {}, [], { storagePath: file.path }])
  await assert.rejects(storage.uploadR2File(file));
reply = { ok: true };
await remove();
assert.equal(last.method, "DELETE");
for (reply of [null, {}, { ok: false, failures: [] }, { failures: ["error"] }])
  await assert.rejects(remove());
modules["@/lib/cloudflare/runtime-auth"] = {
  getCloudflareSession: async () => ({ user: { id: "a" } }),
  CloudflareAuthUnavailableError: class extends Error {},
};
const prefs = load("app/api/cloudflare/profile/introductory-mode/route");
for (const body of [
  null,
  [],
  { enabled: "false" },
  { enabled: true, milestone: 31 },
  { enabled: true, milestone: "30" },
]) {
  assert.equal(
    (
      await prefs.PATCH(
        new Request("https://example.org", {
          method: "PATCH",
          body: JSON.stringify(body),
        }),
      )
    ).status,
    400,
  );
}
console.log(
  "Comment targets, replies, denied writes, R2 and invalid preferences OK",
);
