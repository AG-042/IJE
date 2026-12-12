"use client";
import { useEffect, useRef, useState } from "react";

const LABELS = { stack: "Built with", database: "Database", host: "Host", device: "Device" };

function CoachCard({ card }) {
  return <>
    {card.adjustment ? <p className="coach-adjustment">{card.adjustment}</p> : null}
    {card.explanation ? <p>{card.explanation}</p> : null}
    {card.action ? <p><strong>Try this</strong> {card.action}</p> : null}
    {card.check ? <p><strong>Check it</strong> {card.check}</p> : null}
    {card.question ? <p className="coach-question">{card.question}</p> : null}
  </>;
}

export default function LessonCoach({ goalId, activityId, client = fetch }) {
  const [thread, setThread] = useState(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const sending = useRef(false);
  const draft = useRef(null);
  const url = `/api/goals/${encodeURIComponent(goalId)}/journey/activities/${encodeURIComponent(activityId)}/coach`;

  useEffect(() => {
    const controller = new AbortController();
    client(url, { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw Error("I couldn’t open your coaching notes.");
        return response.json();
      })
      .then(setThread)
      .catch(error => { if (!controller.signal.aborted) setError(error.message); });
    return () => controller.abort();
  }, [client, url, refresh]);

  async function send(text) {
    text = text.trim();
    if (!text || sending.current || thread?.closed) return;
    sending.current = true;
    setBusy(true);
    setError("");
    try {
      if (draft.current?.message !== text)
        draft.current = { message: text, request_id: crypto.randomUUID() };
      const response = await client(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft.current),
      });
      const body = await response.json();
      if (!response.ok) {
        throw Error(body.error?.details?.message?.[0] || body.error?.message || "I couldn’t send that yet.");
      }
      setThread(body);
      setMessage("");
      draft.current = null;
    } catch (issue) {
      setError(issue.message);
      setMessage(text);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  return <section className="activity-lesson-panel lesson-coach" aria-busy={busy} aria-labelledby="lesson-coach-heading">
    <p className="prompt-kicker">Learn by doing</p>
    <h2 id="lesson-coach-heading">Your lesson coach</h2>
    {!thread ? (
      error ? <div role="alert"><p>{error}</p><button type="button" className="secondary-button" onClick={() => { setError(""); setRefresh(n => n + 1); }}>Try again</button></div>
        : <p role="status">Opening your coaching notes…</p>
    ) : <>
      {Object.keys(thread.known).length > 0 ? <dl className="coach-facts" aria-label="Your setup">
        {Object.entries(thread.known).map(([key, value]) => <div key={key}><dt>{LABELS[key] || key}</dt><dd>{value}</dd></div>)}
      </dl> : null}
      {thread.path?.length ? <details className="coach-history">
        <summary>Your practice path</summary>
        <ol>{thread.path.map(step => <li key={step}>{step}</li>)}</ol>
      </details> : null}
      {thread.history.length > 0 ? <details className="coach-history">
        <summary>Earlier conversation ({thread.history.length})</summary>
        <ol>{thread.history.map(turn => <li key={turn.id}><p><strong>You</strong> {turn.learner}</p><CoachCard card={turn.coach} /></li>)}</ol>
      </details> : null}
      <div className="coach-current" aria-live="polite" aria-atomic="true"><CoachCard card={thread.card} /></div>
      <div className="ije-work-status" role="status">{busy ? "Preparing your reply…" : ""}</div>
      {thread.closed ? <p>You’ve used the coaching turns in this preview. Your conversation is saved.</p> :
        <>
          {thread.card.choices?.length ? (
            <div className="coach-choices" aria-label="Quick replies">
              {thread.card.choices.map(choice => <button type="button" key={choice}
                className="secondary-button" disabled={busy} onClick={() => send(choice)}>{choice}</button>)}
            </div>
          ) : null}
          <form className="coach-form" onSubmit={event => { event.preventDefault(); send(message); }}>
            <label htmlFor="coach-input">Reply or ask a question</label>
            <textarea id="coach-input" rows={2} disabled={busy} maxLength={500} value={message}
              aria-describedby="coach-hint"
              onChange={event => setMessage(event.target.value)} placeholder="What does that mean? I’m on my phone…" />
            <p id="coach-hint">Replies are saved in this journey. Leave out passwords and API keys.{thread.ai_help ? " Extra help may use OpenAI." : ""}</p>
            {error ? <p role="alert">{error}</p> : null}
            <button type="submit" className="primary-button" disabled={busy || !message.trim()}>
              Send reply
            </button>
          </form>
        </>
      }
    </>}
  </section>;
}
