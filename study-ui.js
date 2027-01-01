(() => {
  const el = id => document.getElementById(id);
  const base = endpoint.endsWith("/api/summarize") ? endpoint.slice(0, -"/api/summarize".length) : "";
  const api = path => base + path;
  const status = message => { el("studyStatus").textContent = message; };
  let workspace;
  try {
    workspace = localStorage.getItem("knowtest-workspace");
    if (!workspace) {
      workspace = crypto.randomUUID();
      localStorage.setItem("knowtest-workspace", workspace);
    }
  } catch { status("Browser storage is needed to use the database library."); }
  async function request(path, options = {}) {
    const response = await fetch(api(path), options);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Request failed.");
    return data;
  }
  const post = (path, data) => request(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
  const libraryPath = () => {
    if (!workspace) throw new Error("Browser storage is unavailable.");
    return "/api/library/" + encodeURIComponent(workspace);
  };
  async function save(type, payload) {
    await post(libraryPath(), { type, payload });
    await refresh();
  }
  function make(tag, text, cls) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  }
  function action(label, handler) {
    const button = make("button", label, "secondary");
    button.type = "button";
    button.addEventListener("click", handler);
    return button;
  }
  function chart(entries) {
    const week = el("activityChart");
    week.replaceChildren();
    for (let i = 6; i >= 0; i--) {
      const day = new Date();
      day.setDate(day.getDate() - i);
      const count = entries.filter(e => new Date(e.created).toDateString() === day.toDateString()).length;
      const cell = make("div", undefined, "week-cell");
      const bar = make("div", undefined, "week-bar");
      bar.style.height = Math.min(64, count * 10) + "px";
      cell.title = day.toLocaleDateString() + " · " + count + " entries";
      cell.append(make("strong", String(count)), bar, make("span", day.toLocaleDateString(undefined, { weekday: "short" })));
      week.append(cell);
    }
    const attempts = entries.filter(e => e.type === "attempt").slice(0, 10).reverse();
    const chart = el("scoreChart");
    chart.replaceChildren();
    if (!attempts.length) {
      el("scoreSummary").textContent = "No quiz attempts yet.";
      return;
    }
    const all = entries.filter(e => e.type === "attempt");
    const total = all.reduce((a, e) => a + e.payload.total, 0);
    const correct = all.reduce((a, e) => a + e.payload.correct, 0);
    el("scoreSummary").textContent = all.length + " quiz attempts · " + Math.round(100 * correct / total) + "% correct overall";
    attempts.forEach((entry, i) => {
      const percent = Math.round(100 * entry.payload.correct / entry.payload.total);
      const col = make("div", undefined, "score-column");
      const bar = make("div", undefined, "score-bar");
      bar.style.height = Math.max(2, percent) + "%";
      col.title = "Attempt " + (i + 1) + " · " + percent + "%";
      col.append(bar);
      chart.append(col);
    });
  }
  async function refresh() {
    const container = el("dbLibrary");
    try {
      const { entries } = await request(libraryPath());
      chart(entries);
      container.replaceChildren();
      const saved = entries.filter(e => e.type !== "attempt");
      if (!saved.length) container.append(make("p", "No saved material yet.", "history-note"));
      saved.forEach(entry => {
        const row = make("article", undefined, "history-item");
        row.append(make("strong", entry.type + " · " + new Date(entry.created).toLocaleString()));
        const actions = make("div", undefined, "output-actions");
        actions.append(action("Open", () => {
          if (entry.type === "summary") {
            el("summary").textContent = entry.payload.text;
            el("summary").hidden = false;
            el("placeholder").hidden = true;
            for (const id of ["copyButton", "downloadButton", "saveButton", "saveDbButton"]) el(id).disabled = false;
            el("summary").scrollIntoView({ block: "center", behavior: "smooth" });
          } else {
            showMaterial(entry.type, entry.payload);
            el("studyTools").scrollIntoView({ behavior: "smooth" });
          }
        }), action("Delete", async () => {
          try { await request(libraryPath() + "/" + entry.id, { method: "DELETE" }); await refresh(); }
          catch (e) { status(e.message); }
        }));
        row.append(actions);
        container.append(row);
      });
    } catch {
      container.replaceChildren(make("p", "Database unavailable. Run the updated backend to use the library and analytics.", "history-note"));
    }
  }
  function showMaterial(type, payload) {
    const root = el("studyResult");
    root.replaceChildren();
    const saveButton = action("Save to library", async () => {
      try { await save(type, payload); status("Saved to database library."); }
      catch (e) { status(e.message); }
    });
    root.append(saveButton);
    const stage = make("div", undefined, "study-stage");
    root.append(stage);
    if (type === "flashcards") {
      const cards = payload.cards || [];
      let index = 0, flipped = false;
      function draw() {
        stage.replaceChildren();
        if (!cards.length) return;
        stage.append(make("p", "Card " + (index + 1) + " of " + cards.length, "history-note"));
        const card = action(flipped ? cards[index].back : cards[index].front, () => { flipped = !flipped; draw(); });
        card.className = "flash-card";
        stage.append(card, make("p", "Click the card to flip.", "history-note"));
        const controls = make("div", undefined, "output-actions");
        controls.append(action("Previous", () => { index = (index + cards.length - 1) % cards.length; flipped = false; draw(); }),
          action("Next", () => { index = (index + 1) % cards.length; flipped = false; draw(); }));
        stage.append(controls);
      }
      draw();
      return;
    }
    const questions = payload.questions || [];
    const answers = new Array(questions.length).fill(null);
    let index = 0;
    function drawQuiz() {
      stage.replaceChildren();
      if (!questions.length) return;
      const q = questions[index];
      stage.append(make("p", "Question " + (index + 1) + " of " + questions.length, "history-note"), make("h3", q.question));
      q.options.forEach((option, i) => {
        const label = make("label", undefined, "quiz-option");
        const radio = make("input");
        radio.type = "radio"; radio.name = "quizAnswer"; radio.checked = answers[index] === i;
        radio.addEventListener("change", () => { answers[index] = i; drawQuiz(); });
        label.append(radio, make("span", option));
        stage.append(label);
      });
      if (answers[index] !== null) stage.append(make("p", q.explanation, "history-note"));
      const controls = make("div", undefined, "output-actions");
      if (index > 0) controls.append(action("Back", () => { index--; drawQuiz(); }));
      const next = action(index === questions.length - 1 ? "Finish quiz" : "Next", async () => {
        if (index < questions.length - 1) { index++; drawQuiz(); return; }
        const correct = questions.filter((item, i) => item.answer === answers[i]).length;
        stage.replaceChildren(make("h3", "Score " + correct + " / " + questions.length));
        recordActivity("Quiz completed");
        try { await save("attempt", { correct, total: questions.length }); status("Quiz score saved."); }
        catch (e) { status("Score could not be saved: " + e.message); }
      });
      next.disabled = answers[index] === null;
      controls.append(next);
      stage.append(controls);
    }
    drawQuiz();
  }
  async function generate(type) {
    const text = el("textInput").value.trim();
    if (!text) { status("Paste text or upload a PDF in the studio first."); return; }
    el("quizButton").disabled = el("cardsButton").disabled = true;
    status("Generating study material…");
    try {
      const data = await post("/api/study-generate", { text, type });
      showMaterial(type, data);
      if (type === "flashcards") recordActivity("Flashcards generated");
      status("Ready to practise.");
    } catch (e) { status(e.message); }
    finally { el("quizButton").disabled = el("cardsButton").disabled = false; }
  }
  el("quizButton").addEventListener("click", () => generate("quiz"));
  el("cardsButton").addEventListener("click", () => generate("flashcards"));
  el("reloadLibrary").addEventListener("click", refresh);
  el("saveDbButton").addEventListener("click", async () => {
    try { await save("summary", { text: el("summary").textContent }); el("actionStatus").textContent = "Saved to database library."; }
    catch (e) { el("actionStatus").textContent = e.message; }
  });
  new MutationObserver(() => { el("saveDbButton").disabled = el("summary").hidden || !el("summary").textContent; })
    .observe(el("summary"), { attributes: true, childList: true, subtree: true });
  el("pdfInput").addEventListener("change", async event => {
    const file = event.target.files[0];
    if (!file) return;
    const message = el("pdfStatus");
    if (file.size > 10 * 1024 * 1024) { message.textContent = "PDF must be 10 MB or less."; return; }
    if (el("textInput").value.trim() && !confirm("Replace the current studio text with this PDF?")) return;
    message.textContent = "Reading PDF…";
    try {
      const data = await request("/api/pdf-text", { method: "POST", headers: { "Content-Type": "application/pdf" }, body: file });
      el("textInput").value = data.text;
      el("textInput").dispatchEvent(new Event("input"));
      message.textContent = data.truncated ? "PDF imported, limited to 40,000 characters." : "PDF text imported.";
    } catch (e) { message.textContent = e.message; }
    finally { event.target.value = ""; }
  });
  refresh();
})();
