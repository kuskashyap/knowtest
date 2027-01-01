# NotePilot — AI Study Workspace

A responsive study studio with an Express backend, Groq-generated summaries, quizzes and flashcards, PDF text import, a SQLite library and study analytics.

## Run locally

Use Node.js 24 or later. The backend uses the built-in SQLite module.

1. In `Backend`, run `npm install`.
2. Provide the existing `GROQ_API_KEY` environment variable to the backend.
3. Run `npm start` and open http://localhost:3000.

Run `npm test` in `Backend` for the included tests.

## Features

- Generate and save summaries, multiple-choice quizzes and flip cards.
- Import text from PDFs up to 10 MB. Scanned PDFs require OCR, which is not included. Imported text is limited to 40,000 characters.
- Save study material and quiz scores in SQLite. The dashboard charts recent scores and library activity.
- The browser stores an anonymous workspace identifier. This is a demo workspace without account login or cross-device sync. Clearing browser data can remove access to its library. Do not store sensitive material in this demo.
- The original local summary history remains available independently.

## Deployment

Deploy the repository as a Node web service with the repository root, build command `npm ci --prefix Backend`, start command `npm start --prefix Backend`, and Node 24. The service serves both the UI and API. Configure the existing Groq environment variable on the service.

SQLite defaults to `Backend/data/knowtest.sqlite`. Set `KNOWTEST_DB_PATH` to a file on a persistent disk for durable hosting. Render's default filesystem is ephemeral, so data can disappear on redeploy without a persistent disk. A persistent disk may require a paid service.

GitHub Pages can serve the frontend separately. Its API URL is set in `kush.js`. Deploy the updated backend before using the new features on Pages.
