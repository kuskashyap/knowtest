const $ = id => document.getElementById(id);
const input = $("textInput");
const summary = $("summary");
const error = $("errorMessage");
const button = $("summarizeButton");
const sample = "A good study routine combines focused work with regular breaks. Reviewing notes shortly after a lesson helps reinforce memory. Practising with questions also reveals gaps in understanding. A consistent schedule makes these habits easier to maintain.";
const local = ["localhost", "127.0.0.1"].includes(location.hostname);
const endpoint = local
  ? "/api/summarize"
  : location.protocol === "file:" ? "https://knowtest-backend.onrender.com/api/summarize"
  : location.hostname.endsWith("onrender.com") ? "/api/summarize"
  : "https://knowtest-backend.onrender.com/api/summarize";

function updateCount() {
  $("charCount").textContent = input.value.length.toLocaleString() + " characters";
}
function showError(message) {
  error.textContent = message;
  error.hidden = !message;
}
function resetOutput() {
  summary.textContent = "";
  summary.hidden = true;
  $("placeholder").hidden = false;
  $("loading").hidden = true;
  $("copyButton").disabled = true;
  $("downloadButton").disabled = true;
  $("saveButton").disabled = true;
  $("actionStatus").textContent = "";
}
input.addEventListener("input", updateCount);
$("sampleButton").addEventListener("click", () => {
  input.value = sample;
  updateCount();
  showError("");
  input.focus();
});
$("clearButton").addEventListener("click", () => {
  input.value = "";
  updateCount();
  showError("");
  resetOutput();
  input.focus();
});

button.addEventListener("click", async () => {
  const text = input.value.trim();
  if (!text) {
    showError("Paste some text first.");
    input.focus();
    return;
  }
  showError("");
  resetOutput();
  $("placeholder").hidden = true;
  $("loading").hidden = false;
  button.disabled = true;
  $("clearButton").disabled = true;
  $("sampleButton").disabled = true;
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, length: $("lengthSelect").value, format: $("formatSelect").value })
    });
    const data = await response.json();
    if (!response.ok || !data.summary) throw new Error(data.error || "Could not generate a summary.");
    summary.textContent = data.summary;
    summary.hidden = false;
    $("copyButton").disabled = false;
    $("downloadButton").disabled = false;
    $("saveButton").disabled = false;
    recordActivity("Summary generated");
  } catch (err) {
    $("placeholder").hidden = false;
    showError(err.message === "Failed to fetch" ? "Could not connect to the AI service. Please try again." : err.message);
  } finally {
    $("loading").hidden = true;
    button.disabled = false;
    $("clearButton").disabled = false;
    $("sampleButton").disabled = false;
  }
});

$("copyButton").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(summary.textContent);
    $("actionStatus").textContent = "Copied to clipboard.";
  } catch {
    $("actionStatus").textContent = "Copy unavailable. Select the summary text to copy it.";
  }
});
$("downloadButton").addEventListener("click", () => {
  const url = URL.createObjectURL(new Blob([summary.textContent], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "notepilot-summary.txt";
  link.click();
  URL.revokeObjectURL(url);
  $("actionStatus").textContent = "Download started.";
});

function setTheme(dark) {
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  $("themeToggle").textContent = dark ? "Light mode" : "Dark mode";
  $("themeToggle").setAttribute("aria-pressed", String(dark));
}
let initialDark = false;
try { initialDark = localStorage.getItem("knowtest-theme") === "dark"; } catch {}
setTheme(initialDark);
$("themeToggle").addEventListener("click", () => {
  const dark = document.documentElement.dataset.theme !== "dark";
  setTheme(dark);
  try { localStorage.setItem("knowtest-theme", dark ? "dark" : "light"); } catch {}
});

const historyKey = "knowtest-saved-summaries";
let savedSummaries = [];
try {
  const stored = JSON.parse(localStorage.getItem(historyKey) || "[]");
  if (Array.isArray(stored)) savedSummaries = stored.filter(item => item && typeof item.summary === "string");
} catch {
  // The studio remains usable when browser storage is unavailable.
}

function persistHistory(next) {
  try {
    localStorage.setItem(historyKey, JSON.stringify(next));
    savedSummaries = next;
    renderHistory();
    renderDashboard();
    return true;
  } catch {
    $("actionStatus").textContent = "Browser storage is unavailable or full.";
    return false;
  }
}
function renderHistory() {
  const list = $("historyList");
  list.replaceChildren();
  $("historyEmpty").hidden = savedSummaries.length > 0;
  $("clearHistory").disabled = savedSummaries.length === 0;
  savedSummaries.forEach((item, index) => {
    const row = document.createElement("article");
    row.className = "history-item";
    const title = document.createElement("strong");
    title.textContent = item.date || "Saved summary";
    const preview = document.createElement("p");
    preview.textContent = item.summary.slice(0, 180) + (item.summary.length > 180 ? "…" : "");
    const actions = document.createElement("div");
    actions.className = "output-actions";
    const open = document.createElement("button");
    open.className = "secondary";
    open.textContent = "Open";
    open.addEventListener("click", () => {
      summary.textContent = item.summary;
      summary.hidden = false;
      $("placeholder").hidden = true;
      $("copyButton").disabled = false;
      $("downloadButton").disabled = false;
      $("saveButton").disabled = false;
      $("actionStatus").textContent = "Saved summary opened.";
      summary.scrollIntoView({ behavior: "smooth", block: "center" });
    });
    const remove = document.createElement("button");
    remove.className = "secondary";
    remove.textContent = "Delete";
    remove.addEventListener("click", () => persistHistory(savedSummaries.filter((_, i) => i !== index)));
    actions.append(open, remove);
    row.append(title, preview, actions);
    list.append(row);
  });
}
$("saveButton").addEventListener("click", () => {
  if (!summary.textContent) return;
  const item = { summary: summary.textContent, date: new Date().toLocaleString() };
  if (persistHistory([item, ...savedSummaries].slice(0, 50))) {
    recordActivity("Summary saved");
    $("actionStatus").textContent = "Saved in this browser.";
  }
});
$("clearHistory").addEventListener("click", () => {
  if (confirm("Delete all saved summaries from this browser?")) persistHistory([]);
});
renderHistory();

const activityKey = "knowtest-study-activity";
let studyActivity = { generated: 0, events: [] };
try {
  const stored = JSON.parse(localStorage.getItem(activityKey) || "{}");
  if (Number.isSafeInteger(stored.generated) && stored.generated >= 0 && Array.isArray(stored.events)) {
    studyActivity = { generated: stored.generated, events: stored.events.filter(e => e && typeof e.type === "string" && Number.isFinite(e.time)) };
  }
} catch {}

function recordActivity(type) {
  studyActivity = {
    generated: studyActivity.generated + (type === "Summary generated" ? 1 : 0),
    events: [{ type, time: Date.now() }, ...studyActivity.events].slice(0, 500)
  };
  try { localStorage.setItem(activityKey, JSON.stringify(studyActivity)); } catch {}
  renderDashboard();
}

function renderDashboard() {
  $("generatedCount").textContent = studyActivity.generated.toLocaleString();
  $("savedCount").textContent = savedSummaries.length.toLocaleString();
  const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const days = new Set(studyActivity.events.filter(e => e.time >= cutoff).map(e => new Date(e.time).toDateString()));
  $("activeDays").textContent = days.size.toLocaleString();
  renderGoal();
  const list = $("activityList");
  list.replaceChildren();
  $("activityEmpty").hidden = studyActivity.events.length > 0;
  studyActivity.events.slice(0, 5).forEach(event => {
    const row = document.createElement("li");
    const label = document.createElement("span");
    label.textContent = event.type;
    const date = document.createElement("time");
    date.dateTime = new Date(event.time).toISOString();
    date.textContent = new Date(event.time).toLocaleString();
    row.append(label, date);
    list.append(row);
  });
}
function renderGoal() {
  const today = new Date().toDateString();
  const goalTypes = ["Summary generated", "Quiz completed", "Flashcards generated"];
  const count = studyActivity.events.filter(e => goalTypes.includes(e.type) && new Date(e.time).toDateString() === today).length;
  const progress = Math.min(3, count);
  $("goalFraction").textContent = progress + "/3";
  $("goalRing").setAttribute("aria-valuenow", String(progress));
  $("ringProgress").style.strokeDashoffset = String(100 - progress / 3 * 100);
  $("goalTitle").textContent = progress === 3 ? "Daily goal complete" : "Build your study streak";
  $("goalMessage").textContent = progress === 3 ? "Great work. You completed today's study goal." : "Generate a summary, finish a quiz or create flashcards.";
}
renderDashboard();
setInterval(renderGoal, 60000);
