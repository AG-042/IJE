"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

import IjeCompanion from "../../../../components/ije-companion";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckCircleIcon,
  CheckIcon,
  ClockIcon,
  PlayIcon,
  SparkleIcon,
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

export default function ActivityWorkspace({ goalId, activityId, provider = DEFAULT_PROVIDER }) {
  const [detail, setDetail] = useState(null);
  const [status, setStatus] = useState("loading");
  const [error, setError] = useState(null);
  const [lessonStatus, setLessonStatus] = useState("idle");
  const [lessonError, setLessonError] = useState(null);
  const [announcement, setAnnouncement] = useState("");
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
      else await beginLessonGeneration(loaded);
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
      setDetail(updated);
      focusGeneratedLessonRef.current = true;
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
        } else {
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
            setDetail(generated);
            focusGeneratedLessonRef.current = true;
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
      lessonTitleRef.current?.focus();
    }
  }, [lessonStatus, detail?.activity.lesson?.available]);

  async function changeProgress(action) {
    setStatus("updating"); setError(null);
    try {
      const updated = await provider.progress(goalId, activityId, action);
      setDetail(updated); setStatus("ready");
      setAnnouncement(action === "complete" ? "Activity completed." : "Activity started.");
    } catch (requestError) { setError(requestError); setStatus("ready"); }
  }

  if (status === "loading") {
    return <main className="journey-workspace-state"><IjeCompanion expression="thinking" /><p className="prompt-kicker">One step at a time</p><h1>Opening this activity…</h1><span className="sr-only" role="status">Activity loading.</span></main>;
  }
  if (!detail) {
    return <main className="journey-workspace-state"><IjeCompanion expression="encourage" /><p className="prompt-kicker">A small detour</p><h1>We couldn’t open that activity.</h1><p role="alert">{error?.message || "This step may not belong to the active journey."}</p><div className="journey-error-actions"><button className="primary-button" type="button" onClick={load}>Try again</button><Link className="secondary-button" href={`/journey/${encodeURIComponent(goalId)}`}>Back to journey</Link></div></main>;
  }

  const { activity, journey, milestone, navigation } = detail;
  const completed = activity.progress.status === "completed";
  const inProgress = activity.progress.status === "in_progress";
  const activityHref = (id) => `/journey/${encodeURIComponent(goalId)}/activities/${encodeURIComponent(id)}`;
  const lesson = activity.lesson || { available: false, content: null };
  const resources = activity.resources || [];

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
          </div>
          <IjeCompanion expression={completed ? "excited" : inProgress ? "curious" : "peek"} />
        </section>

        {completed ? <div className="activity-complete-note" role="status"><CheckCircleIcon size={24} weight="fill" aria-hidden="true" /><div><strong>Step complete.</strong><span>You can revisit this brief whenever you need it.</span></div></div> : null}
        {error ? <div className="journey-inline-error" role="alert"><span>{error.message}</span><button type="button" onClick={() => changeProgress(inProgress ? "complete" : "start")}>Try again</button></div> : null}

        <div className="activity-brief-layout">
          <article className="activity-action-brief">
            <p className="prompt-kicker">Your action brief</p>
            <h2>What you’ll do</h2>
            <p className="activity-instructions">{activity.instructions}</p>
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
            {activity.expectedEvidence.length ? <section className="activity-evidence-section" aria-labelledby="evidence-title"><h3 id="evidence-title">What you’ll have to show</h3>{activity.expectedEvidence.map((evidence) => <div className="activity-evidence-card" key={evidence.key}><CheckIcon size={18} weight="bold" aria-hidden="true" /><div><strong>{evidence.description}</strong>{evidence.successCriteria.length ? <ul>{evidence.successCriteria.map((criterion) => <li key={criterion}>{criterion}</li>)}</ul> : null}</div></div>)}</section> : null}
            {activity.exercises.length ? <section className="activity-exercises" aria-labelledby="exercise-title"><h3 id="exercise-title">Try it for yourself</h3>{activity.exercises.map((exercise) => <article key={exercise.id}><div><SparkleIcon size={19} weight="duotone" aria-hidden="true" /><h4>{exercise.title}</h4></div><p>{exercise.instructions}</p>{exercise.rubric.length ? <ul aria-label={`Success criteria for ${exercise.title}`}>{exercise.rubric.map((criterion) => <li key={criterion.key}><strong>{criterion.label}</strong><span>{criterion.description} · {criterion.weightPercent}%</span></li>)}</ul> : null}</article>)}</section> : null}
          </article>

          <div className="activity-sidebar-stack">
            <aside className="activity-resource-panel" aria-labelledby="activity-resources-title">
              <p className="prompt-kicker">Supporting sources</p><h2 id="activity-resources-title">Resources</h2>
              {resources.length ? <ul>{resources.map((resource) => <li key={resource.id}><a href={resource.url} target="_blank" rel="noopener noreferrer"><strong>{resource.title}</strong><span>{resource.sourceName}</span>{resource.description ? <small>{resource.description}</small> : null}<span className="resource-external-label">Open verified source ↗</span></a></li>)}</ul> : <div className="activity-resource-empty"><SparkleIcon size={20} weight="duotone" aria-hidden="true" /><p>Sources are still being curated. IJE will only show them here after they’ve been verified.</p></div>}
            </aside>
            <aside className="activity-progress-panel" aria-labelledby="activity-progress-title">
              <p className="prompt-kicker">Your place</p><h2 id="activity-progress-title">{completed ? "Nicely done." : inProgress ? "You’re working on this." : "Ready when you are."}</h2><p>{completed ? "This activity counts toward your completed journey." : inProgress ? "Finish the brief, then mark it complete when the evidence feels real." : "Previewing never changes your progress. Start only when you want this to become your current step."}</p>
              {!completed ? <button className="primary-button" type="button" disabled={status === "updating"} onClick={() => changeProgress(inProgress ? "complete" : "start")}>{inProgress ? <CheckCircleIcon size={18} aria-hidden="true" /> : <PlayIcon size={18} weight="fill" aria-hidden="true" />}{status === "updating" ? "Saving…" : inProgress ? "Mark complete" : "Start activity"}</button> : navigation.nextActivityId ? <Link className="primary-button" href={activityHref(navigation.nextActivityId)}>Go to the next step <ArrowRightIcon size={18} aria-hidden="true" /></Link> : <Link className="primary-button" href={`/journey/${encodeURIComponent(goalId)}`}>See completed journey <ArrowRightIcon size={18} aria-hidden="true" /></Link>}
            </aside>
          </div>
        </div>

        <nav className="activity-step-navigation" aria-label="Activity navigation">
          {navigation.previousActivityId ? <Link href={activityHref(navigation.previousActivityId)}><ArrowLeftIcon size={18} aria-hidden="true" /><span><small>Previous</small>Earlier activity</span></Link> : <span />}
          {navigation.nextActivityId ? <Link href={activityHref(navigation.nextActivityId)}><span><small>Next</small>Next activity</span><ArrowRightIcon size={18} aria-hidden="true" /></Link> : null}
        </nav>
      </main>
      <p className="sr-only" role="status" aria-live="polite">{announcement}</p>
    </div>
  );
}
