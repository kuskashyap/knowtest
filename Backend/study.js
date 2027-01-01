const express = require("express");
const { DatabaseSync } = require("node:sqlite");
const { PDFParse } = require("pdf-parse");
const fs = require("node:fs");
const path = require("node:path");

let db;
function database() {
  if (!db) {
    const file = process.env.KNOWTEST_DB_PATH || path.join(__dirname, "data", "knowtest.sqlite");
    if (file !== ":memory:") fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
    db = new DatabaseSync(file);
    db.exec("CREATE TABLE IF NOT EXISTS entries (id INTEGER PRIMARY KEY, workspace TEXT NOT NULL, type TEXT NOT NULL, payload TEXT NOT NULL, created TEXT NOT NULL)");
  }
  return db;
}
async function generate(instruction, text) {
  const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + process.env.GROQ_API_KEY },
    body: JSON.stringify({
      model: "openai/gpt-oss-20b",
      response_format: { type: "json_object" },
      messages: [{ role: "system", content: instruction }, { role: "user", content: text }]
    })
  });
  if (!response.ok) throw new Error("AI service unavailable.");
  const data = await response.json();
  return JSON.parse(data.choices?.[0]?.message?.content || "{}");
}
function validWorkspace(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
function installStudyRoutes(app) {
  app.post("/api/pdf-text", express.raw({ type: "application/pdf", limit: "10mb" }), async (req, res) => {
    if (!Buffer.isBuffer(req.body) || !req.body.length) return res.status(400).json({ error: "Choose a PDF file." });
    let parser;
    try {
      parser = new PDFParse({ data: req.body });
      const result = await parser.getText();
      const text = result.text.trim();
      if (!text) return res.status(400).json({ error: "No text found. Scanned PDFs need OCR." });
      res.json({ text: text.slice(0, 40000), truncated: text.length > 40000 });
    } catch {
      res.status(400).json({ error: "Could not read this PDF." });
    } finally {
      if (parser) await parser.destroy();
    }
  });
  app.post("/api/study-generate", async (req, res) => {
    const { text, type } = req.body || {};
    if (typeof text !== "string" || !text.trim() || text.length > 40000 || !["quiz", "flashcards"].includes(type))
      return res.status(400).json({ error: "Provide text up to 40,000 characters and a valid study type." });
    try {
      if (type === "quiz") {
        const result = await generate('Create 5 multiple-choice questions based only on the supplied text. Return JSON with a "questions" array. Each item has "question" string, "options" array of 4 distinct strings, "answer" zero-based correct option index, and "explanation" string.', text);
        const questions = Array.isArray(result.questions) ? result.questions.filter(q => q && typeof q.question === "string" && Array.isArray(q.options) && q.options.length === 4 && q.options.every(o => typeof o === "string") && Number.isInteger(q.answer) && q.answer >= 0 && q.answer < 4 && typeof q.explanation === "string").slice(0, 5) : [];
        if (!questions.length) throw new Error("Invalid quiz");
        return res.json({ questions });
      }
      const result = await generate('Create 8 study flashcards based only on the supplied text. Return JSON with a "cards" array. Each item has "front" question string and "back" answer string.', text);
      const cards = Array.isArray(result.cards) ? result.cards.filter(c => c && typeof c.front === "string" && typeof c.back === "string").slice(0, 8) : [];
      if (!cards.length) throw new Error("Invalid cards");
      res.json({ cards });
    } catch {
      res.status(502).json({ error: "Could not generate study material. Please try again." });
    }
  });
  app.use("/api/library/:workspace", (req, res, next) => {
    if (!validWorkspace(req.params.workspace)) return res.status(400).json({ error: "Invalid workspace." });
    next();
  });
  app.get("/api/library/:workspace", (req, res) => {
    try {
      const rows = database().prepare("SELECT id, type, payload, created FROM entries WHERE workspace = ? ORDER BY id DESC LIMIT 500").all(req.params.workspace);
      res.json({ entries: rows.map(r => ({ ...r, payload: JSON.parse(r.payload) })) });
    } catch { res.status(500).json({ error: "Could not load library." }); }
  });
  app.post("/api/library/:workspace", (req, res) => {
    const { type, payload } = req.body || {};
    if (!["summary", "quiz", "flashcards", "attempt"].includes(type) || !payload || typeof payload !== "object" || JSON.stringify(payload).length > 100000)
      return res.status(400).json({ error: "Invalid library entry." });
    if (type === "attempt" && (!Number.isInteger(payload.correct) || !Number.isInteger(payload.total) || payload.total < 1 || payload.correct < 0 || payload.correct > payload.total))
      return res.status(400).json({ error: "Invalid score." });
    try {
      const created = new Date().toISOString();
      const result = database().prepare("INSERT INTO entries (workspace, type, payload, created) VALUES (?, ?, ?, ?)").run(req.params.workspace, type, JSON.stringify(payload), created);
      res.status(201).json({ entry: { id: Number(result.lastInsertRowid), type, payload, created } });
    } catch { res.status(500).json({ error: "Could not save entry." }); }
  });
  app.delete("/api/library/:workspace/:id", (req, res) => {
    try {
      database().prepare("DELETE FROM entries WHERE workspace = ? AND id = ?").run(req.params.workspace, Number(req.params.id));
      res.json({ ok: true });
    } catch { res.status(500).json({ error: "Could not delete entry." }); }
  });
}
module.exports = { installStudyRoutes };
