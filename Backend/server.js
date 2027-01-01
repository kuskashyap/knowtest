const express = require("express");
const cors = require("cors");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: "1mb" }));
require("./study").installStudyRoutes(app);

const lengths = {
    short: "Use roughly 2 to 3 sentences or equivalent points.",
    medium: "Use roughly 1 to 2 short paragraphs or 4 to 6 points.",
    detailed: "Cover the main ideas and important supporting details in a detailed summary."
};
const formats = {
    paragraph: "Write in clear paragraphs.",
    bullets: "Write a concise bullet list.",
    takeaways: "Write the most important key takeaways as a numbered list."
};

app.get("/api/status", (req, res) => {
    res.json({ message: "NotePilot backend is running!" });
});

app.post("/api/summarize", async (req, res) => {
    try {
        const { text, length = "medium", format = "paragraph" } = req.body || {};
        if (typeof text !== "string" || !text.trim()) {
            return res.status(400).json({ error: "Please provide some text." });
        }
        if (text.length > 40000) {
            return res.status(400).json({ error: "Text must be 40,000 characters or less." });
        }
        if (!Object.hasOwn(lengths, length) || !Object.hasOwn(formats, format)) {
            return res.status(400).json({ error: "Choose a valid length and format." });
        }

        const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${process.env.GROQ_API_KEY}`
            },
            body: JSON.stringify({
                model: "openai/gpt-oss-20b",
                messages: [
                    {
                        role: "system",
                        content: `Summarize the supplied text accurately in its original language. ${lengths[length]} ${formats[format]} Return only the summary as plain text.`
                    },
                    { role: "user", content: text }
                ]
            })
        });
        const data = await response.json();
        if (!response.ok) {
            return res.status(response.status).json({ error: "AI service could not complete the request." });
        }
        const summary = data.choices?.[0]?.message?.content;
        if (!summary) return res.status(500).json({ error: "No summary returned." });
        res.json({ summary, length, format });
    } catch (error) {
        res.status(500).json({ error: "Failed to generate summary. Please try again." });
    }
});

// Serve the studio alongside the API for local use and a single-service deployment.
for (const file of ["index.html", "kush.css", "kush.js", "study-ui.js", "favicon.svg"]) {
    const route = file === "index.html" ? "/" : "/" + file;
    app.get(route, (req, res) => res.sendFile(path.join(__dirname, "..", file)));
}

if (require.main === module) {
    app.listen(PORT, "0.0.0.0", () => {
        console.log(`NotePilot running on port ${PORT}`);
    });
}

module.exports = app;
