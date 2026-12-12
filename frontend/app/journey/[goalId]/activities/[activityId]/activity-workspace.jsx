"use client";

import * as Dialog from "@radix-ui/react-dialog";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

import ScreenshotFeedback from "./screenshot-feedback";
import LessonCoach from "./lesson-coach";
import TrimDiagram, { isFiveSecondTrim } from "./trim-diagram";
import StepProgress from "../../../../components/step-progress";
import IjeCompanion from "../../../../components/ije-companion";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckCircleIcon,
  CheckIcon,
  ClockIcon,
  SparkleIcon,
  XIcon,
} from "../../../../components/icons";
import {
  createLessonRequestId,
  generateJourneyLesson,
  loadJourneyActivity,
  updateJourneyProgress,
} from "../../../journey-provider";

const DEFAULT_PROVIDER = {
  load: loadJourneyActivity,
  progress: updateJourneyProgress,
  generateLesson: generateJourneyLesson,
  createLessonRequestId,
};
const KIND_LABELS = { lesson: "Explore", practice: "Practice", project: "Make", assessment: "Reflect" };

function LessonReading({ compact, children, onOpen }) {
  return compact ? <details className="coach-reading" onToggle={event => { if (event.currentTarget.open) onOpen?.(); }}><summary>Lesson notes</summary>{children}</details> : children;
}

export default function ActivityWorkspace({ goalId, activityId, startOnArrival = false, provider = DEFAULT_PROVIDER }) {
  const [detail, setDetail] = useState(null);
  const [status, setStatus] = useState("loading");
  const [error, setError] = useState(null);
  const [lessonStatus, setLessonStatus] = useState("idle");
  const [lessonError, setLessonError] = useState(null);
  const [announcement, setAnnouncement] = useState("");
  const [progressPending, setProgressPending] = useState(false);
  const [progressResult, setProgressResult] = useState(null);
  const progressRequestPending = useRef(false);
  const autoStartHandled = useRef(false);
  const taskRef = useRef(null);
  const progressControlRef = useRef(null);
  const titleRef = useRef(null);
  const lessonTitleRef = useRef(null);
  const initializationRef = useRef(null);
  const initializationKeyRef = useRef(null);
  const lessonRequestRef = useRef(null);
  const lessonPromiseRef = useRef(null);
  const focusGeneratedLessonRef = useRef(false);

  async function load() {
    setStatus("loading"); setError(null);
    try {
      const loaded = await provider.load(goalId, activityId);
      setDetail(loaded); setStatus("ready");
      if (loaded.activity.lesson?.available) setLessonStatus("ready");
      else if (!loaded.activity.lessonCoach) await beginLessonGeneration(loaded);
    }
    catch (requestError) { setError(requestError); setStatus("failed"); }
  }

  async function beginLessonGeneration(currentDetail, { retry = false } = {}) {
    if (currentDetail.activity.lesson?.available) {
      setLessonStatus("ready");
      return;
    }
    if (!lessonRequestRef.current) {
      lessonRequestRef.current = provider.createLessonRequestId();
    }
    setLessonError(null);
    setLessonStatus(retry ? "retrying" : "generating");
    setAnnouncement(retry ? "Trying the same lesson request again." : "Lesson generation started.");
    if (!lessonPromiseRef.current || retry) {
      lessonPromiseRef.current = provider.generateLesson(
        goalId,
        activityId,
        lessonRequestRef.current,
      );
    }
    try {
      const updated = await lessonPromiseRef.current;
      setDetail((current) => ({ ...current, activity: { ...current.activity, lesson: updated.activity.lesson, resources: updated.activity.resources } }));
      focusGeneratedLessonRef.current = !currentDetail.activity.lessonCoach;
      setLessonStatus("ready");
      setAnnouncement("Your lesson is ready.");
    } catch (requestError) {
      setLessonError(requestError);
      setLessonStatus("failed");
      setAnnouncement("Lesson generation failed. Your activity brief is still available.");
    } finally {
      lessonPromiseRef.current = null;
    }
  }

  useEffect(() => {
    let active = true;
    const previous = initializationKeyRef.current;
    if (!previous || previous.goalId !== goalId || previous.activityId !== activityId || previous.provider !== provider) {
      initializationKeyRef.current = { goalId, activityId, provider };
      initializationRef.current = provider.load(goalId, activityId);
    }
    async function begin() {
      try {
        const loaded = await initializationRef.current;
        if (!active) return;
        setDetail(loaded); setStatus("ready");
        if (loaded.activity.lesson?.available) {
          setLessonStatus("ready");
        } else if (!loaded.activity.lessonCoach) {
          if (!lessonRequestRef.current) {
            lessonRequestRef.current = provider.createLessonRequestId();
          }
          setLessonStatus("generating");
          setAnnouncement("Lesson generation started.");
          if (!lessonPromiseRef.current) {
            lessonPromiseRef.current = provider.generateLesson(
              goalId,
              activityId,
              lessonRequestRef.current,
            );
          }
          try {
            const generated = await lessonPromiseRef.current;
            if (!active) return;
            setDetail((current) => ({ ...current, activity: { ...current.activity, lesson: generated.activity.lesson, resources: generated.activity.resources } }));
            focusGeneratedLessonRef.current = !loaded.activity.lessonCoach;
            setLessonStatus("ready");
            setAnnouncement("Your lesson is ready.");
          } catch (requestError) {
            if (!active) return;
            setLessonError(requestError);
            setLessonStatus("failed");
            setAnnouncement("Lesson generation failed. Your activity brief is still available.");
          } finally {
            lessonPromiseRef.current = null;
          }
        }
      } catch (requestError) {
        if (!active) return;
        setError(requestError); setStatus("failed");
      }
    }
    begin();
    return () => { active = false; };
  }, [goalId, activityId, provider]);
  useEffect(() => { if (status === "ready") titleRef.current?.focus(); }, [status, activityId]);
  useEffect(() => {
    if (
      lessonStatus === "ready"
      && detail?.activity.lesson?.available
      && focusGeneratedLessonRef.current
    ) {
      focusGeneratedLessonRef.current = false;
      if (!progressResult && !progressPending && document.activeElement !== progressControlRef.current) {
        lessonTitleRef.current?.focus();
      }
    }
  }, [lessonStatus, detail?.activity.lesson?.available, progressResult, progressPending]);

  async function changeProgress(action, { focus = true } = {}) {
    if (progressRequestPending.current) return;
    progressRequestPending.current = true;
    setProgressPending(true);
    setProgressResult(null);
    try {
      const updated = await provider.progress(goalId, activityId, action);
      setDetail((current) => ({
        ...updated,
        activity: {
          ...updated.activity,
          lesson: updated.activity.lesson?.available ? updated.activity.lesson : current.activity.lesson,
          resources: updated.activity.lesson?.available ? updated.activity.resources : current.activity.resources,
        },
      }));
      if (action === "complete") setProgressResult({ action });
      else {
        setAnnouncement("Activity started. Your progress is saved.");
        if (focus) taskRef.current?.focus();
      }
    } catch (requestError) {
      setProgressResult({ action, error: requestError.message || "Your progress hasn’t changed. Please try again." });
    } finally {
      progressRequestPending.current = false;
      setProgressPending(false);
    }
  }

  useEffect(() => {
    if (!startOnArrival || !detail || autoStartHandled.current) return;
    autoStartHandled.current = true;
    if (new URLSearchParams(window.location.search).get("start") === "1") {
      const url = new URL(window.location.href);
      url.searchParams.delete("start");
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    }
    if (detail.activity.progress.status === "not_started") queueMicrotask(() => { void changeProgress("start", { focus: false }); });
    // A Start navigation records one start for this keyed activity. In-page retry stays explicit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail, startOnArrival]);

  if (status === "loading") {
    return <main className="journey-workspace-state"><IjeCompanion expression="thinking" /><p className="prompt-kicker">One step at a time</p><h1>Opening this activity…</h1><span className="sr-only" role="status">Activity loading.</span></main>;
  }
  if (!detail) {
    return <main className="journey-workspace-state"><IjeCompanion expression="encourage" /><p className="prompt-kicker">A small detour</p><h1>We couldn’t open that activity.</h1><p role="alert">{error?.message || "This step may not belong to the active journey."}</p><div className="journey-error-actions"><button className="primary-button" type="button" onClick={load}>Try again</button><Link className="secondary-button" href={`/journey/${encodeURIComponent(goalId)}`}>Back to journey</Link></div></main>;
  }

  const { activity, milestone, navigation } = detail;
  const completed = activity.progress.status === "completed";
  const inProgress = activity.progress.status === "in_progress";
  const activityHref = (id) => `/journey/${encodeURIComponent(goalId)}/activities/${encodeURIComponent(id)}`;
  const lesson = activity.lesson || { available: false, content: null };
  const resources = activity.resources || [];
  const progress = detail.journey.progress;
  const onwardHref = navigation.nextActivityId ? activityHref(navigation.nextActivityId) : `/journey/${encodeURIComponent(goalId)}`;
  const onwardLabel = navigation.nextActivityId ? "Go to the next step" : "See completed journey";

  return (
    <div className="activity-workspace-page">
      <header className="activity-workspace-nav">
        <Link className="activity-back-link" href={`/journey/${encodeURIComponent(goalId)}`}><ArrowLeftIcon size={18} aria-hidden="true" /> Back to journey</Link>
        <span>Activity {navigation.activityNumber} of {navigation.totalActivities}</span>
      </header>
      <main className="activity-workspace-main">
        <section className="activity-brief-hero">
          <div>
            <div className="activity-brief-meta"><span className={`activity-kind activity-kind-${activity.kind}`}>{KIND_LABELS[activity.kind] || activity.kind}</span><span>{milestone.title}</span>{activity.estimatedMinutes ? <span><ClockIcon size={15} aria-hidden="true" /> {activity.estimatedMinutes} min</span> : null}</div>
            <h1 ref={titleRef} tabIndex={-1}>{activity.title}</h1>
            <p>{activity.objective}</p>
            <div className="activity-hero-actions">
              {completed ? (
                <>
                  <span className="activity-hero-status"><CheckCircleIcon size={18} weight="fill" aria-hidden="true" /> Step complete</span>
                  <Link className="primary-button" href={navigation.nextActivityId ? `${onwardHref}?start=1` : onwardHref} prefetch={false} ref={progressControlRef}>{onwardLabel}<ArrowRightIcon size={18} weight="bold" aria-hidden="true" /></Link>
                </>
              ) : (
                <button className="primary-button" type="button" ref={progressControlRef} disabled={progressPending} onClick={() => changeProgress(inProgress ? "complete" : "start")}>
                  {progressPending ? "Saving…" : inProgress ? "Mark complete" : "Start activity"}
                  {inProgress ? <CheckIcon size={18} weight="bold" aria-hidden="true" /> : <ArrowRightIcon size={18} weight="bold" aria-hidden="true" />}
                </button>
              )}
            </div>
          </div>
        </section>

        <div className="activity-brief-layout">
          <article className="activity-action-brief">
            <h2 ref={taskRef} tabIndex={-1}>What you’ll do</h2>
            <p className="activity-instructions">{activity.instructions}</p>
            {isFiveSecondTrim(activity) ? <TrimDiagram /> : null}
            {activity.lessonCoach ? <LessonCoach key={activityId} goalId={goalId} activityId={activityId} /> : null}
            <LessonReading compact={activity.lessonCoach} onOpen={() => { if (lessonStatus === "idle") beginLessonGeneration(detail); }}>
            <section className="activity-lesson-panel" aria-labelledby="activity-lesson-title">
              {lesson.available ? <>
                <p className="prompt-kicker">Your lesson</p>
                <h2 id="activity-lesson-title" ref={lessonTitleRef} tabIndex={-1}>Learn this step</h2>
                <div className="activity-lesson-markdown">
                  <ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml>{lesson.content}</ReactMarkdown>
                </div>
              </> : lessonStatus === "failed" ? <div className="activity-lesson-state activity-lesson-error" role="alert">
                <IjeCompanion expression="encourage" />
                <div><p className="prompt-kicker">Your brief is still here</p><h2 id="activity-lesson-title">The lesson needs another try.</h2><p>{lessonError?.message || "We couldn’t prepare the lesson just yet."}</p><button className="secondary-button" type="button" onClick={() => beginLessonGeneration(detail, { retry: true })}>Try the same request again</button></div>
              </div> : <div className="activity-lesson-state" role="status" aria-live="polite">
                <IjeCompanion expression="thinking" />
                <div><p className="prompt-kicker">Sketching your guide</p><h2 id="activity-lesson-title">Making this lesson fit the step…</h2><p>Your action brief and progress controls remain ready while IJE works.</p></div>
              </div>}
            </section>
            </LessonReading>
            {activity.screenshotFeedback ? (
              <ScreenshotFeedback key={activityId} goalId={goalId} activityId={activityId} />
            ) : null}
            {activity.expectedEvidence.length ? <section className="activity-evidence-section" aria-labelledby="evidence-title"><h3 id="evidence-title">What you’ll have to show</h3>{activity.expectedEvidence.map((evidence) => <div className="activity-evidence-card" key={evidence.key}><CheckIcon size={18} weight="bold" aria-hidden="true" /><div><strong>{evidence.description}</strong>{evidence.successCriteria.length ? <ul>{evidence.successCriteria.map((criterion) => <li key={criterion}>{criterion}</li>)}</ul> : null}</div></div>)}</section> : null}
            {activity.exercises.length ? <section className="activity-exercises" aria-labelledby="exercise-title"><h3 id="exercise-title">Try it for yourself</h3>{activity.exercises.map((exercise) => <article key={exercise.id}><div><SparkleIcon size={19} weight="duotone" aria-hidden="true" /><h4>{exercise.title}</h4></div><p>{exercise.instructions}</p>{exercise.rubric.length ? <ul aria-label={`Success criteria for ${exercise.title}`}>{exercise.rubric.map((criterion) => <li key={criterion.key}><strong>{criterion.label}</strong><span>{criterion.description} · {criterion.weightPercent}%</span></li>)}</ul> : null}</article>)}</section> : null}
          </article>

          <div className="activity-sidebar-stack">
            <aside className="activity-resource-panel" aria-labelledby="activity-resources-title">
              <p className="prompt-kicker">Supporting sources</p><h2 id="activity-resources-title">Resources</h2>
              {resources.length ? <ul>{resources.map((resource) => <li key={resource.id}><a href={resource.url} target="_blank" rel="noopener noreferrer"><strong>{resource.title}</strong><span>{resource.sourceName}</span>{resource.description ? <small>{resource.description}</small> : null}<span className="resource-external-label">Open verified source ↗</span></a></li>)}</ul> : <div className="activity-resource-empty"><SparkleIcon size={20} weight="duotone" aria-hidden="true" /><p>Sources are still being curated. IJE will only show them here after they’ve been verified.</p></div>}
            </aside>
          </div>
        </div>

        <nav className="activity-step-navigation" aria-label="Activity navigation">
          {navigation.previousActivityId ? <Link href={activityHref(navigation.previousActivityId)}><ArrowLeftIcon size={18} aria-hidden="true" /><span><small>Previous</small>Earlier activity</span></Link> : <span />}
          {navigation.nextActivityId ? <Link href={activityHref(navigation.nextActivityId)}><span><small>Next</small>Next activity</span><ArrowRightIcon size={18} weight="bold" aria-hidden="true" /></Link> : null}
        </nav>
      </main>
      <Dialog.Root open={Boolean(progressResult)} onOpenChange={(open) => { if (!open) setProgressResult(null); }}>
        <Dialog.Portal>
          <Dialog.Overlay className="review-backdrop" />
          <Dialog.Content className="auth-dialog" onCloseAutoFocus={(event) => {
            event.preventDefault();
            const control = progressControlRef.current;
            (control && !control.disabled ? control : titleRef.current)?.focus();
          }}>
            <div className="auth-dialog-heading">
              <Dialog.Title>{progressResult?.error ? "Couldn’t save progress" : progressResult?.action === "complete" ? "Step complete" : "Progress saved"}</Dialog.Title>
              <Dialog.Close className="close-review" aria-label="Close progress message"><XIcon size={18} weight="bold" aria-hidden="true" /></Dialog.Close>
            </div>
            <Dialog.Description>
              {progressResult?.error || (progressResult?.action === "complete" ? "Your progress is saved. Move on when you’re ready." : "Your progress is saved.")}
            </Dialog.Description>
            {!progressResult?.error && progressResult?.action === "complete" ? <StepProgress completed={progress.completedActivities} total={progress.totalActivities} animate /> : null}
            <div className="activity-result-actions">
              {progressResult?.error ? (
                <>
                  <button className="primary-button" type="button" onClick={() => changeProgress(progressResult.action)}>Try again</button>
                  <Dialog.Close asChild><button className="secondary-button" type="button">Dismiss</button></Dialog.Close>
                </>
              ) : progressResult?.action === "complete" ? (
                <>
                  <Link className="primary-button" href={navigation.nextActivityId ? `${onwardHref}?start=1` : onwardHref} prefetch={false}>{onwardLabel}<ArrowRightIcon size={18} weight="bold" aria-hidden="true" /></Link>
                  <Dialog.Close asChild><button className="secondary-button ije-stay" type="button">Stay here</button></Dialog.Close>
                </>
              ) : (
                null
              )}
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <p className="sr-only" role="status" aria-live="polite">{announcement}</p>
    </div>
  );
}
