const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const app = require("./server");

test("summary validation and options", async () => {
    const route = app.router.stack.find(layer => layer.route?.path === "/api/summarize");
    assert.ok(route);
    const handler = route.route.stack[0].handle;
    const invoke = async body => {
        const result = { status: 200 };
        const res = {
            status(code) { result.status = code; return this; },
            json(data) { result.data = data; return this; }
        };
        await handler({ body }, res);
        return result;
    };
    const originalFetch = global.fetch;
    let prompt = "";
    global.fetch = async (url, options) => {
        prompt = JSON.parse(options.body).messages[0].content;
        return { ok: true, json: async () => ({ choices: [{ message: { content: "Example summary" } }] }) };
    };
    try {
        for (const file of ["index.html", "kush.css", "kush.js"]) {
            assert.ok(fs.existsSync(path.join(__dirname, "..", file)));
        }
        assert.equal((await invoke({ text: "" })).status, 400);
        assert.equal((await invoke({ text: "Example", length: "unknown" })).status, 400);
        const result = await invoke({ text: "Example", length: "short", format: "bullets" });
        assert.equal(result.status, 200);
        assert.equal(result.data.summary, "Example summary");
        assert.match(prompt, /2 to 3 sentences/);
        assert.match(prompt, /bullet list/);
        assert.equal((await invoke({ text: "Example" })).status, 200);
    } finally {
        global.fetch = originalFetch;
    }
});
