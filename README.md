# On Record — Mock Interview Studio

A standalone mock-interview app you run on your own machine. It:

- Generates real interview questions for a role/level/style you choose
- Lets you answer by **speaking** (live transcription) or typing
- Has "Ava," an AI interviewer, ask natural **follow-up questions** when your answer is thin
- Scores each answer and gives feedback in real time
- Produces a full **performance report** at the end (overall score, competency breakdown, strengths, growth areas, downloadable as a text file)

It's a two-part app:
- `server/` — a small Node/Express backend that holds your Anthropic API key and talks to Claude
- `client/` — the React (Vite) app you interact with in the browser

Your API key never touches the browser — it stays on the server, which is the safe way to do this.

## 1. Prerequisites

- [Node.js](https://nodejs.org) 18 or newer
- An Anthropic API key from https://console.anthropic.com/ (Settings → API Keys)
- Google Chrome or Microsoft Edge recommended (best support for live voice transcription via the Web Speech API). Other browsers will still work — you'll just type your answers instead of speaking.

## 2. Setup

```bash
# 1. Unzip / open this project folder, then from the root:
npm run install-all

# 2. Add your API key
cd server
cp .env.example .env
# open .env and paste your key into ANTHROPIC_API_KEY=...
cd ..
```

## 3. Run it

From the project root:

```bash
npm run dev
```

This starts both the backend (http://localhost:8787) and the frontend (http://localhost:5173) together.

Open **http://localhost:5173** in your browser, allow microphone access when prompted, and start your interview.

### Running the two parts separately (optional)

```bash
# Terminal 1
cd server && npm run dev

# Terminal 2
cd client && npm run dev
```

## 4. Configuration

Edit `server/.env`:

| Variable | Purpose | Default |
|---|---|---|
| `ANTHROPIC_API_KEY` | Your Anthropic API key (required) | — |
| `MODEL` | Which Claude model to use | `claude-sonnet-5` |
| `PORT` | Backend port | `8787` |
| `CLIENT_ORIGIN` | Allowed frontend origin (CORS) | `http://localhost:5173` |

## 5. Notes & troubleshooting

- **"Voice capture isn't supported"** — the Web Speech API isn't available in your browser. Firefox and Safari have limited/no support; Chrome and Edge work best. You can always type answers instead.
- **Nothing happens when you click "Start the interview"** — make sure the server terminal shows `Mock interview server running at http://localhost:8787` and that `server/.env` has a valid key.
- **CORS errors** — make sure `CLIENT_ORIGIN` in `server/.env` matches the URL you're opening the client at.
- **Deploying for others to use** — put the server behind your own hosting (Render, Fly.io, a VPS, etc.), keep the `.env` key there only, and point the client's Vite proxy / fetch base URL at that server's public URL instead of localhost.

## 6. Project structure

```
mock-interview-app/
  server/
    index.js         # Express API: /api/questions, /api/respond, /api/report
    .env.example
    package.json
  client/
    src/
      App.jsx         # Full interview UI (setup, live chat, report)
      index.css        # Design system
      main.jsx
    index.html
    vite.config.js
    package.json
  package.json         # convenience scripts to run both together
```

Enjoy the interview — and good luck with the real one.
