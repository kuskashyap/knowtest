process.env.KNOWTEST_DB_PATH = ":memory:";
const test = require("node:test");
const assert = require("node:assert/strict");
const app = require("./server");

async function call(method, path, body, params = {}) {
  const route = app.router.stack.find(l => l.route?.path === path && l.route.methods[method]);
  assert.ok(route);
  const result = { status: 200 };
  const res = {
    status(code) { result.status = code; return this; },
    json(data) { result.data = data; return this; }
  };
  await route.route.stack[0].handle({ body, params }, res);
  return result;
}
test("library saves and retrieves study work and scores", async () => {
  const params = { workspace: "123e4567-e89b-42d3-a456-426614174000" };
  const path = "/api/library/:workspace";
  const created = await call("post", path, { type: "summary", payload: { text: "Notes" } }, params);
  assert.equal(created.status, 201);
  assert.equal((await call("post", path, { type: "attempt", payload: { correct: 2, total: 3 } }, params)).status, 201);
  assert.equal((await call("post", path, { type: "attempt", payload: { correct: 4, total: 3 } }, params)).status, 400);
  assert.equal((await call("get", path, null, params)).data.entries.length, 2);
  await call("delete", "/api/library/:workspace/:id", null, { ...params, id: created.data.entry.id });
  assert.equal((await call("get", path, null, params)).data.entries.length, 1);
});
test("study generation returns quiz and cards", async () => {
  const original = global.fetch;
  try {
    global.fetch = async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ questions: [{ question: "Q?", options: ["A","B","C","D"], answer: 0, explanation: "A" }], cards: [{ front: "Q?", back: "A" }] }) } }] }) });
    assert.equal((await call("post", "/api/study-generate", { type: "quiz", text: "Notes" })).data.questions.length, 1);
    assert.equal((await call("post", "/api/study-generate", { type: "flashcards", text: "Notes" })).data.cards.length, 1);
    assert.equal((await call("post", "/api/study-generate", { type: "quiz", text: "" })).status, 400);
  } finally { global.fetch = original; }
});
