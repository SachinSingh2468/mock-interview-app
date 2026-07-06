import "dotenv/config";
import express from "express";
import cors from "cors";
import Anthropic from "@anthropic-ai/sdk";

const PORT = process.env.PORT || 8787;
const MODEL = process.env.MODEL || "claude-sonnet-5";
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || "http://localhost:5173";

if (!process.env.ANTHROPIC_API_KEY) {
  console.error("\n[FATAL] ANTHROPIC_API_KEY is not set. Copy server/.env.example to server/.env and add your key.\n");
  process.exit(1);
}

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

const app = express();
app.use(cors({ origin: CLIENT_ORIGIN }));
app.use(express.json({ limit: "1mb" }));

// ---- helpers -------------------------------------------------------------

async function askClaude(system, userPrompt, maxTokens = 1000) {
  const msg = await anthropic.messages.create({
    model: MODEL,
    max_tokens: maxTokens,
    system,
    messages: [{ role: "user", content: userPrompt }],
  });
  return msg.content
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("\n");
}

function parseJSON(raw) {
  let cleaned = raw.trim().replace(/^```json/i, "").replace(/^```/, "").replace(/```$/, "").trim();
  const braceStart = cleaned.indexOf("{");
  const bracketStart = cleaned.indexOf("[");
  const candidates = [braceStart, bracketStart].filter((n) => n !== -1);
  const start = candidates.length ? Math.min(...candidates) : -1;
  const end = Math.max(cleaned.lastIndexOf("}"), cleaned.lastIndexOf("]"));
  if (start !== -1 && end !== -1) cleaned = cleaned.slice(start, end + 1);
  return JSON.parse(cleaned);
}

// ---- routes ---------------------------------------------------------------

// Generate the interview question set
app.post("/api/questions", async (req, res) => {
  try {
    const { role, level, interviewType, numQuestions } = req.body;
    const system =
      "You are Ava, a senior interview coach who writes sharp, realistic interview questions. Output ONLY valid JSON, no markdown fences, no preamble.";
    const userPrompt = `Generate ${numQuestions} ${String(interviewType).toLowerCase()} interview questions for a ${level} candidate interviewing for the role: "${role || "a professional role"}".
Return ONLY a JSON array like:
[{"id":1,"category":"short category label","question":"the question text"}]
Vary categories appropriately for the interview type. Keep each question under 30 words. Make them feel like they come from a real, attentive interviewer.`;
    const raw = await askClaude(system, userPrompt, 1200);
    const questions = parseJSON(raw);
    res.json({ questions });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to generate questions." });
  }
});

// Score an answer, and optionally produce a natural follow-up question
app.post("/api/respond", async (req, res) => {
  try {
    const { role, level, question, category, answer, allowFollowUp } = req.body;
    const system =
      "You are Ava, a warm but rigorous interviewer conducting a live interview. Output ONLY valid JSON, no markdown fences, no preamble.";
    const userPrompt = `Role: ${role || "professional role"} | Level: ${level}
Question asked (${category}): "${question}"
Candidate's spoken answer (auto-transcribed, may contain minor errors): "${answer}"

1. Rate the answer 1-10 and give one concise, specific sentence of feedback (as if noting it privately, not said aloud to the candidate).
2. ${allowFollowUp ? "If the answer leaves something important unexplored or vague, write ONE short, natural spoken follow-up question Ava would ask next (conversational, under 25 words). If the answer was already thorough, leave followUp as null." : "Set followUp to null."}

Return ONLY: {"score": N, "feedback": "...", "followUp": "..." or null}`;
    const raw = await askClaude(system, userPrompt, 400);
    const parsed = parseJSON(raw);
    res.json(parsed);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to analyze answer." });
  }
});

// Generate the final performance report
app.post("/api/report", async (req, res) => {
  try {
    const { role, level, interviewType, transcript } = req.body;
    const system =
      "You are Ava, an expert interview coach producing a final performance report. Output ONLY valid JSON, no markdown fences, no preamble.";
    const qaBlock = transcript
      .map(
        (a, i) =>
          `Q${i + 1} [${a.category}]: ${a.question}\nAnswer: ${a.answer}\nQuick score: ${a.score ?? "n/a"}/10`
      )
      .join("\n\n");
    const userPrompt = `Role: ${role || "professional role"} | Level: ${level} | Interview type: ${interviewType}

Full transcript of the mock interview:

${qaBlock}

Produce a final report as ONLY this JSON shape:
{
  "overallScore": N (1-10),
  "summary": "2-3 sentence overall assessment, written directly to the candidate",
  "categoryScores": {"Communication": N, "Structure & Clarity": N, "Depth & Substance": N, "Confidence": N},
  "strengths": ["...", "..."],
  "growthAreas": ["...", "..."],
  "perQuestion": [{"question": "...", "score": N, "feedback": "..."}]
}
Scores are 1-10, grounded in the actual answers given.`;
    const raw = await askClaude(system, userPrompt, 1800);
    const report = parseJSON(raw);
    res.json(report);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to generate report." });
  }
});

app.get("/api/health", (_req, res) => res.json({ ok: true, model: MODEL }));

app.listen(PORT, () => {
  console.log(`Mock interview server running at http://localhost:${PORT}`);
});
