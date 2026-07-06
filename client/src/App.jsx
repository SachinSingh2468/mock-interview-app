import React, { useState, useEffect, useRef, useCallback } from "react";
import { Mic, Square, Volume2, VolumeX, ArrowRight, RotateCcw, AlertTriangle, Radio, Download, Send } from "lucide-react";

const LEVELS = ["Entry-level", "Mid-level", "Senior", "Lead / Staff"];
const TYPES = ["Behavioral", "Technical", "Mixed"];
const COUNTS = [3, 5, 7];

let bubbleId = 0;
const nextId = () => ++bubbleId;

async function api(path, body) {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error("Request failed: " + res.status);
  return res.json();
}

function formatTime(sec) {
  const m = Math.floor(sec / 60).toString().padStart(2, "0");
  const s = Math.floor(sec % 60).toString().padStart(2, "0");
  return `${m}:${s}`;
}

export default function App() {
  const [phase, setPhase] = useState("setup"); // setup | interview | analyzing | report

  // setup fields
  const [role, setRole] = useState("");
  const [level, setLevel] = useState("Mid-level");
  const [interviewType, setInterviewType] = useState("Mixed");
  const [numQuestions, setNumQuestions] = useState(5);

  // interview state
  const [questions, setQuestions] = useState([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [messages, setMessages] = useState([]);
  const [answers, setAnswers] = useState([]);
  const [answerBuffer, setAnswerBuffer] = useState("");
  const [followUpUsed, setFollowUpUsed] = useState(false);

  // input state
  const [isRecording, setIsRecording] = useState(false);
  const [finalTranscript, setFinalTranscript] = useState("");
  const [interimTranscript, setInterimTranscript] = useState("");
  const [manualText, setManualText] = useState("");
  const [elapsed, setElapsed] = useState(0);

  const [loading, setLoading] = useState(false);
  const [loadingMsg, setLoadingMsg] = useState("");
  const [error, setError] = useState("");
  const [report, setReport] = useState(null);
  const [micSupported, setMicSupported] = useState(true);
  const [speakEnabled, setSpeakEnabled] = useState(true);

  const recognitionRef = useRef(null);
  const timerRef = useRef(null);
  const feedEndRef = useRef(null);

  useEffect(() => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      setMicSupported(false);
      return;
    }
    const rec = new SR();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = "en-US";
    rec.onresult = (e) => {
      let final = "";
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript;
        if (e.results[i].isFinal) final += t + " ";
        else interim += t;
      }
      if (final) setFinalTranscript((prev) => prev + final);
      setInterimTranscript(interim);
    };
    rec.onerror = () => setIsRecording(false);
    rec.onend = () => setIsRecording(false);
    recognitionRef.current = rec;
    return () => {
      try { rec.stop(); } catch (e) {}
    };
  }, []);

  useEffect(() => {
    if (isRecording) {
      timerRef.current = setInterval(() => setElapsed((e) => e + 1), 1000);
    } else if (timerRef.current) {
      clearInterval(timerRef.current);
    }
    return () => clearInterval(timerRef.current);
  }, [isRecording]);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  const speak = useCallback((text) => {
    if (!speakEnabled) return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.rate = 0.98;
      window.speechSynthesis.speak(u);
    } catch (e) {}
  }, [speakEnabled]);

  function addMessage(sender, text, extra = {}) {
    setMessages((prev) => [...prev, { id: nextId(), sender, text, ...extra }]);
  }

  function toggleRecording() {
    if (!micSupported) return;
    if (isRecording) {
      try { recognitionRef.current.stop(); } catch (e) {}
      setIsRecording(false);
    } else {
      setError("");
      try {
        recognitionRef.current.start();
        setIsRecording(true);
      } catch (e) {}
    }
  }

  async function startInterview() {
    setError("");
    setLoading(true);
    setLoadingMsg("Ava is drafting your questions...");
    try {
      const { questions: qs } = await api("/api/questions", { role, level, interviewType, numQuestions });
      if (!Array.isArray(qs) || qs.length === 0) throw new Error("bad format");
      setQuestions(qs);
      setCurrentIndex(0);
      setAnswers([]);
      setAnswerBuffer("");
      setFollowUpUsed(false);
      setMessages([
        { id: nextId(), sender: "ava", text: `Hi, I'm Ava. Thanks for making time today — let's dive in.` },
        { id: nextId(), sender: "ava", text: qs[0].question, tag: qs[0].category },
      ]);
      speak(qs[0].question);
      setPhase("interview");
    } catch (e) {
      setError("Couldn't generate questions. Check that the server is running and your API key is set.");
    } finally {
      setLoading(false);
    }
  }

  async function handleSend() {
    const transcript = (finalTranscript + " " + interimTranscript + " " + manualText).trim();
    if (!transcript) {
      setError("Say or type something first.");
      return;
    }
    if (isRecording) {
      try { recognitionRef.current.stop(); } catch (e) {}
      setIsRecording(false);
    }
    setError("");
    addMessage("user", transcript);
    setFinalTranscript("");
    setInterimTranscript("");
    setManualText("");
    setElapsed(0);

    const combined = answerBuffer ? answerBuffer + " " + transcript : transcript;
    const q = questions[currentIndex];

    setLoading(true);
    setLoadingMsg("Ava is thinking...");
    try {
      const result = await api("/api/respond", {
        role,
        level,
        question: q.question,
        category: q.category,
        answer: combined,
        allowFollowUp: !followUpUsed,
      });

      if (result.followUp) {
        setAnswerBuffer(combined);
        setFollowUpUsed(true);
        addMessage("ava", result.followUp);
        speak(result.followUp);
      } else {
        const record = { question: q.question, category: q.category, answer: combined, score: result.score, feedback: result.feedback };
        setAnswers((prev) => [...prev, record]);
        addMessage("system", null, { score: result.score });
        setAnswerBuffer("");
        setFollowUpUsed(false);
        advance();
      }
    } catch (e) {
      const record = { question: q.question, category: q.category, answer: combined, score: null, feedback: "Feedback unavailable." };
      setAnswers((prev) => [...prev, record]);
      addMessage("system", null, { score: null, note: "Couldn't score that one, moving on." });
      setAnswerBuffer("");
      setFollowUpUsed(false);
      advance();
    } finally {
      setLoading(false);
    }
  }

  function advance() {
    const next = currentIndex + 1;
    if (next < questions.length) {
      setCurrentIndex(next);
      setTimeout(() => {
        addMessage("ava", questions[next].question, { tag: questions[next].category });
        speak(questions[next].question);
      }, 300);
    } else {
      setTimeout(() => {
        addMessage("ava", "That's a wrap — give me a moment to put your report together.");
        generateReport();
      }, 300);
    }
  }

  async function generateReport() {
    setPhase("analyzing");
    setLoading(true);
    setLoadingMsg("Compiling your report...");
    try {
      const rep = await api("/api/report", { role, level, interviewType, transcript: answers });
      setReport(rep);
      setPhase("report");
    } catch (e) {
      setError("Couldn't compile the final report. Please try again.");
      setPhase("interview");
    } finally {
      setLoading(false);
    }
  }

  function resetAll() {
    setPhase("setup");
    setRole("");
    setQuestions([]);
    setCurrentIndex(0);
    setMessages([]);
    setAnswers([]);
    setAnswerBuffer("");
    setFollowUpUsed(false);
    setFinalTranscript("");
    setInterimTranscript("");
    setManualText("");
    setElapsed(0);
    setReport(null);
    setError("");
  }

  function downloadReport() {
    if (!report) return;
    const lines = [];
    lines.push(`ON RECORD — MOCK INTERVIEW REPORT`);
    lines.push(`Role: ${role || "N/A"} | Level: ${level} | Style: ${interviewType}`);
    lines.push("");
    lines.push(`Overall score: ${report.overallScore}/10`);
    lines.push(report.summary || "");
    lines.push("");
    lines.push("Competency breakdown:");
    Object.entries(report.categoryScores || {}).forEach(([k, v]) => lines.push(`  - ${k}: ${v}/10`));
    lines.push("");
    lines.push("Strengths:");
    (report.strengths || []).forEach((s) => lines.push(`  - ${s}`));
    lines.push("");
    lines.push("Growth areas:");
    (report.growthAreas || []).forEach((s) => lines.push(`  - ${s}`));
    lines.push("");
    lines.push("Question by question:");
    (report.perQuestion || []).forEach((q, i) => {
      lines.push(`  Q${i + 1}. ${q.question} (${q.score}/10)`);
      lines.push(`     ${q.feedback}`);
    });
    const blob = new Blob([lines.join("\n")], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "interview-report.txt";
    a.click();
    URL.revokeObjectURL(url);
  }

  const liveText = (finalTranscript + interimTranscript).trim();
  const currentQuestion = questions[currentIndex];

  return (
    <div className="ia-app">
      <div className="ia-header">
        <div className="ia-brand">
          <span className="ia-dot" />
          <span className="ia-brand-text">On Record</span>
          <span className="ia-brand-sub">mock interview studio</span>
        </div>
        {phase !== "setup" && (
          <button className="ia-icon-toggle" onClick={() => setSpeakEnabled((s) => !s)}>
            {speakEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
            {speakEnabled ? "Voice on" : "Voice off"}
          </button>
        )}
      </div>

      <div className="ia-body">
        {phase === "setup" && (
          <div>
            <div className="ia-setup-hero">
              <div className="ia-eyebrow">Pre-flight</div>
              <div className="ia-h1">Talk to Ava before the real thing.</div>
              <div className="ia-sub">
                Tell her who you're interviewing to be. She'll ask real questions, follow up when your answer needs
                more, and hand you a full report at the end.
              </div>
            </div>

            <div className="ia-field-grid">
              <div className="ia-field">
                <label className="ia-label">Role you're interviewing for</label>
                <input
                  className="ia-input"
                  placeholder="e.g. Product Manager, Backend Engineer, Data Analyst"
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                />
              </div>
              <div className="ia-field half">
                <label className="ia-label">Experience level</label>
                <div className="ia-chip-row">
                  {LEVELS.map((l) => (
                    <button key={l} className={"ia-chip" + (level === l ? " active" : "")} onClick={() => setLevel(l)}>{l}</button>
                  ))}
                </div>
              </div>
              <div className="ia-field half">
                <label className="ia-label">Interview style</label>
                <div className="ia-chip-row">
                  {TYPES.map((t) => (
                    <button key={t} className={"ia-chip" + (interviewType === t ? " active" : "")} onClick={() => setInterviewType(t)}>{t}</button>
                  ))}
                </div>
              </div>
              <div className="ia-field half">
                <label className="ia-label">Number of questions</label>
                <div className="ia-chip-row">
                  {COUNTS.map((n) => (
                    <button key={n} className={"ia-chip" + (numQuestions === n ? " active" : "")} onClick={() => setNumQuestions(n)}>{n} questions</button>
                  ))}
                </div>
              </div>
            </div>

            {!micSupported && (
              <div className="ia-error"><AlertTriangle size={14} /> Voice capture isn't supported in this browser — you can type your answers instead.</div>
            )}
            {error && <div className="ia-error"><AlertTriangle size={14} /> {error}</div>}

            <div style={{ marginTop: 26 }}>
              <button className="ia-btn" onClick={startInterview} disabled={loading}>
                <Radio size={16} />
                {loading ? loadingMsg : "Start the interview"}
              </button>
            </div>
          </div>
        )}

        {phase === "interview" && currentQuestion && (
          <div>
            <div className="ia-progress-row">
              <div className="ia-progress-label">Q{currentIndex + 1} / {questions.length}</div>
              <div className="ia-progress-track">
                <div className="ia-progress-fill" style={{ width: `${(currentIndex / questions.length) * 100}%` }} />
              </div>
              <div className="ia-progress-label ia-mono">{formatTime(elapsed)}</div>
            </div>

            <div className="ia-interview-grid">
              <div className="ia-chat-panel">
                <div className="ia-chat-feed">
                  {messages.map((m) => {
                    if (m.sender === "system") {
                      return (
                        <div key={m.id} className="ia-bubble system">
                          {m.note ? m.note : <>Noted — <span className="score">{m.score ?? "—"}/10</span></>}
                        </div>
                      );
                    }
                    return (
                      <div key={m.id} className={"ia-bubble " + m.sender}>
                        {m.tag && <span className="ia-bubble-tag">{m.tag}</span>}
                        {m.text}
                      </div>
                    );
                  })}
                  {loading && <div className="ia-bubble thinking">{loadingMsg}</div>}
                  <div ref={feedEndRef} />
                </div>

                <div className="ia-dock">
                  <div className="ia-dock-row">
                    <button
                      className={"ia-rec-btn" + (isRecording ? " active" : "")}
                      onClick={toggleRecording}
                      disabled={!micSupported}
                      title={micSupported ? "Toggle recording" : "Voice capture not supported"}
                    >
                      {isRecording ? <Square size={18} /> : <Mic size={20} />}
                    </button>
                    <textarea
                      className="ia-manual"
                      placeholder={micSupported ? "Speak, or type/edit your answer here..." : "Type your answer here..."}
                      value={manualText || liveText}
                      onChange={(e) => {
                        setManualText(e.target.value);
                        setFinalTranscript("");
                        setInterimTranscript("");
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSend(); }
                      }}
                    />
                    <button className="ia-send-btn" onClick={handleSend} disabled={loading}>
                      <Send size={15} /> Send
                    </button>
                  </div>
                  <div className="ia-dock-meta">
                    <span>{isRecording ? "Recording..." : micSupported ? "Tap mic to speak" : "Voice unavailable"}</span>
                    <span>Enter to send · Shift+Enter for newline</span>
                  </div>
                </div>
              </div>

              <div className="ia-side-panel">
                <div>
                  <div className="ia-side-title">Current focus</div>
                  <div className="ia-side-tag">{currentQuestion.category}</div>
                </div>
                <div>
                  <div className="ia-side-title">Mic level</div>
                  <div className={"ia-wave" + (isRecording ? " live" : "")}>
                    {[0, 1, 2, 3, 4, 5].map((i) => <span key={i} />)}
                  </div>
                </div>
                <div>
                  <div className="ia-side-title">Session</div>
                  <div style={{ color: "var(--text-mid)", fontSize: 13, marginTop: 6 }}>{level} · {interviewType}</div>
                </div>
              </div>
            </div>

            {error && <div className="ia-error"><AlertTriangle size={14} /> {error}</div>}
          </div>
        )}

        {phase === "analyzing" && (
          <div className="ia-analyzing">
            <div className="ia-wave live" style={{ height: 40 }}>
              {[0, 1, 2, 3, 4, 5].map((i) => <span key={i} style={{ width: 5 }} />)}
            </div>
            <div className="ia-sub" style={{ textAlign: "center" }}>{loadingMsg || "Compiling your report..."}</div>
          </div>
        )}

        {phase === "report" && report && (
          <div>
            <div className="ia-report-top">
              <div className="ia-score-hero">
                <div className="num">{report.overallScore}</div>
                <div className="lbl">Overall / 10</div>
              </div>
              <div className="ia-summary">
                <div className="ia-eyebrow">Debrief — {role || "your role"} · {level}</div>
                <div style={{ marginTop: 8 }}>{report.summary}</div>
              </div>
            </div>

            {report.categoryScores && (
              <>
                <div className="ia-section-title">Competency breakdown</div>
                {Object.entries(report.categoryScores).map(([name, val]) => (
                  <div className="ia-bar-row" key={name}>
                    <div className="ia-bar-name">{name}</div>
                    <div className="ia-bar-track"><div className="ia-bar-fill" style={{ width: `${(val / 10) * 100}%` }} /></div>
                    <div className="ia-bar-val">{val}/10</div>
                  </div>
                ))}
              </>
            )}

            <div className="ia-section-title">Where you stood out — and where to grow</div>
            <div className="ia-two-col">
              <div className="ia-list-card">
                <div className="ia-list-title">Strengths</div>
                <ul>{(report.strengths || []).map((s, i) => <li key={i}>{s}</li>)}</ul>
              </div>
              <div className="ia-list-card">
                <div className="ia-list-title">Growth areas</div>
                <ul>{(report.growthAreas || []).map((s, i) => <li key={i}>{s}</li>)}</ul>
              </div>
            </div>

            <div className="ia-section-title">Question by question</div>
            {(report.perQuestion || []).map((q, i) => (
              <div className="ia-qa-item" key={i}>
                <div className="ia-qa-top">
                  <div className="ia-qa-q">Q{i + 1}. {q.question}</div>
                  <div className="ia-qa-score">{q.score}/10</div>
                </div>
                <div className="ia-qa-fb">{q.feedback}</div>
              </div>
            ))}

            <div className="ia-report-footer">
              <button className="ia-btn-ghost" onClick={downloadReport}><Download size={15} /> Download report</button>
              <button className="ia-btn-ghost" onClick={resetAll}><RotateCcw size={15} /> Start a new interview</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
