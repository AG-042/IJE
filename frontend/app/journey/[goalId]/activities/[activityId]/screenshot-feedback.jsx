"use client";

import { useEffect, useState } from "react";

const ACCEPTED = ["image/png", "image/jpeg", "image/webp"];
const MAX_UPLOAD = 1_800_000;

export async function prepareScreenshot(file) {
  if (!ACCEPTED.includes(file.type)) throw new Error("Choose a PNG, JPG, or WebP screenshot.");
  if (file.size <= MAX_UPLOAD) return file;
  if (file.size > 15_000_000) throw new Error("Crop the screenshot to your timeline and try a smaller image.");
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    const ratio = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
    canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Crop the screenshot to the timeline and try again.");
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const image = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.87));
    if (!image || image.size > MAX_UPLOAD) throw new Error("Crop the screenshot to the timeline and try again.");
    return image;
  } finally {
    bitmap.close();
  }
}

export default function ScreenshotFeedback({ goalId, activityId }) {
  const url = `/api/goals/${encodeURIComponent(goalId)}/journey/activities/${encodeURIComponent(activityId)}/screenshot-feedback`;
  const [state, setState] = useState(null);
  const [file, setFile] = useState(null);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetch(url, { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Your screenshot reviews couldn’t load.");
        const data = await response.json();
        if (!controller.signal.aborted) setState(data);
      })
      .catch((failure) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [url, reload]);

  async function submit(event) {
    event.preventDefault();
    if (!file || !consent || busy || !state?.remaining) return;
    setBusy(true);
    setError("");
    const form = event.currentTarget;
    try {
      const screenshot = await prepareScreenshot(file);
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": screenshot.type, "X-IJE-Review-Consent": "1" },
        body: screenshot,
      });
      const json = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(json?.error?.message || "IJE couldn’t review this screenshot. Please try again.");
      }
      setState(json);
      setFile(null);
      setConsent(false);
      form.reset();
    } catch (failure) {
      setError(failure.message || "The screenshot couldn’t be reviewed.");
      setReload((count) => count + 1);
    } finally {
      setBusy(false);
    }
  }

  const latest = state?.attempts?.[0];
  const reviewing = latest?.status === "reviewing";
  return (
    <section className="activity-evidence-section pilot-review" aria-labelledby="pilot-review-title">
      <h3 id="pilot-review-title">Get feedback on your trim</h3>
      <p>Shorten one clip in CapCut. Take a screenshot that shows your timeline and the clip’s duration. Crop out faces, account names, and anything private. A screenshot can’t show playback, so check that yourself in CapCut.</p>
      {error ? <p role="alert">{error}</p> : null}
      {!state && !error ? <p role="status">Loading review history…</p> : null}
      {!state && error ? <button className="secondary-button" type="button" onClick={() => { setError(""); setReload((count) => count + 1); }}>Try loading again</button> : null}
      {reviewing ? <div><p role="status">A screenshot is being reviewed.</p><button className="secondary-button" type="button" onClick={() => setReload((count) => count + 1)}>Check for feedback</button></div> : null}
      {state?.attempts?.map((attempt) => attempt.status === "reviewed" ? (
        <div className="activity-evidence-card" key={attempt.number} aria-live="polite">
          <div><strong>Feedback for attempt {attempt.number}</strong><p>{attempt.observation}</p><p><strong>Try next:</strong> {attempt.next_action}</p></div>
        </div>
      ) : null)}
      {state?.remaining === 0 ? <p>No screenshot reviews left for this pilot. You can still use the feedback above and finish the activity.</p> : null}
      {state?.remaining > 0 && !reviewing ? (
        <form onSubmit={submit}>
          <label htmlFor="pilot-screenshot">CapCut timeline screenshot</label>
          <input id="pilot-screenshot" type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={(event) => setFile(event.target.files?.[0] || null)} />
          <label className="pilot-consent"><input type="checkbox" checked={consent} disabled={busy} onChange={(event) => setConsent(event.target.checked)} /> <span>I agree to send this screenshot to OpenAI for feedback. IJE saves the feedback, not the image.</span></label>
          <button className="primary-button" type="submit" disabled={busy || !file || !consent}>{busy ? "Reviewing screenshot…" : state.attempts.length ? "Submit another screenshot" : "Get feedback"}</button>
          <small>{state.remaining} {state.remaining === 1 ? "review" : "reviews"} left</small>
        </form>
      ) : null}
    </section>
  );
}
