"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import IjeCompanion from "../../components/ije-companion";
import {
  ArrowRightIcon,
  CheckCircleIcon,
  ClockIcon,
  PlayIcon,
  SparkleIcon,
  TrophyIcon,
} from "../../components/icons";
import { loadJourney } from "../journey-provider";

const DEFAULT_PROVIDER = { load: loadJourney };
const KIND_LABELS = { lesson: "Explore", practice: "Practice", project: "Make", assessment: "Reflect" };
const STATUS_LABELS = { not_started: "Up next", in_progress: "In progress", completed: "Complete" };

function JourneyLoading() {
  return (
    <main className="journey-workspace-state" aria-labelledby="workspace-loading-title">
      <IjeCompanion expression="thinking" />
      <p className="prompt-kicker">Finding your place</p>
      <h1 id="workspace-loading-title">Opening your journey…</h1>
      <div className="thinking-line" aria-hidden="true"><span /><span /><span /></div>
      <span className="sr-only" role="status">Your active journey is loading.</span>
    </main>
  );
}

export default function JourneyWorkspace({ goalId, provider = DEFAULT_PROVIDER }) {
  const [journey, setJourney] = useState(null);
  const [status, setStatus] = useState("loading");
  const [error, setError] = useState(null);
  const titleRef = useRef(null);
  const initializationRef = useRef(null);
  const initializationKeyRef = useRef(null);

  async function load() {
    setStatus("loading");
    setError(null);
    try {
      setJourney(await provider.load(goalId));
      setStatus("ready");
    } catch (requestError) {
      setError(requestError);
      setStatus("failed");
    }
  }

  useEffect(() => {
    let active = true;
    const key = { goalId, provider };
    const previous = initializationKeyRef.current;
    if (!previous || previous.goalId !== goalId || previous.provider !== provider) {
      initializationKeyRef.current = key;
      initializationRef.current = provider.load(goalId);
    }
    async function begin() {
      try {
        const loaded = await initializationRef.current;
        if (!active) return;
        setJourney(loaded); setStatus("ready");
      } catch (requestError) {
        if (!active) return;
        setError(requestError); setStatus("failed");
      }
    }
    begin();
    return () => { active = false; };
  }, [goalId, provider]);
  useEffect(() => { if (status === "ready") titleRef.current?.focus(); }, [status]);

  if (status === "loading") return <JourneyLoading />;
  if (!journey) {
    const notReady = error?.code === "journey_not_ready";
    const unauthenticated = error?.code === "not_authenticated";
    return (
      <main className="journey-workspace-state">
        <IjeCompanion expression="encourage" />
        <p className="prompt-kicker">Your journey is still here</p>
        <h1>{notReady ? "Choose a game plan first." : unauthenticated ? "Sign in to keep going." : "We lost the trail for a moment."}</h1>
        <p role="alert">{error?.message || "We couldn’t open this journey."}</p>
        <div className="journey-error-actions">
          {!notReady && !unauthenticated ? <button className="primary-button" type="button" onClick={load}>Try again</button> : null}
          <Link className={notReady ? "primary-button" : "secondary-button"} href={notReady ? `/journey/review?goal=${encodeURIComponent(goalId)}` : "/"}>
            {notReady ? "Review game plans" : "Back home"}
          </Link>
        </div>
      </main>
    );
  }

  const { progress } = journey;
  const currentHref = progress.currentActivityId
    ? `/journey/${encodeURIComponent(goalId)}/activities/${encodeURIComponent(progress.currentActivityId)}`
    : null;

  return (
    <div className="journey-workspace-page">
      <header className="journey-workspace-nav">
        <Link className="wordmark" href="/" aria-label="IJE home">IJE<span className="wordmark-dot">.</span></Link>
        <div>
          <span>{progress.completedActivities} of {progress.totalActivities} activities</span>
          <Link href={`/journey/review?goal=${encodeURIComponent(goalId)}`}>Review plan</Link>
        </div>
      </header>

      <main className="journey-workspace-main">
        <section className="journey-workspace-hero">
          <div>
            <p className="prompt-kicker">Your creative route</p>
            <h1 ref={titleRef} tabIndex={-1}>{journey.title}</h1>
            <p>{journey.summary}</p>
            {currentHref ? (
              <Link className="primary-button journey-continue" href={currentHref}>
                <PlayIcon size={18} weight="fill" aria-hidden="true" />
                {progress.completedActivities || progress.currentActivityId ? "Continue journey" : "Start the first step"}
              </Link>
            ) : null}
          </div>
          <IjeCompanion expression={progress.isComplete ? "excited" : "curious"} />
        </section>

        <section className="journey-progress-card" aria-labelledby="journey-progress-title">
          <div>
            <span className="journey-progress-icon" aria-hidden="true">{progress.isComplete ? <TrophyIcon size={23} weight="duotone" /> : <SparkleIcon size={23} weight="duotone" />}</span>
            <div><p className="prompt-kicker">{progress.isComplete ? "Route complete" : "Your momentum"}</p><h2 id="journey-progress-title">{progress.percentComplete}% explored</h2></div>
          </div>
          <div className="journey-progress-track" role="progressbar" aria-valuenow={progress.percentComplete} aria-valuemin="0" aria-valuemax="100" aria-label="Journey completion">
            <span style={{ width: `${progress.percentComplete}%` }} />
          </div>
          <p>{progress.isComplete ? "You’ve completed every activity in this game plan." : `${progress.completedActivities} complete · ${progress.totalActivities - progress.completedActivities} still to explore`}</p>
        </section>

        {progress.isComplete ? (
          <section className="journey-complete-banner" role="status">
            <IjeCompanion expression="excited" />
            <div><p className="prompt-kicker">Look what you made possible</p><h2>This whole route is yours now.</h2><p>You can revisit any activity, reflect on what worked, or shape a new direction when curiosity calls.</p></div>
          </section>
        ) : null}

        {journey.milestones.length ? (
          <section className="workspace-milestones" aria-label="Journey milestones">
            {journey.milestones.map((milestone) => (
              <section className="workspace-milestone" key={milestone.id}>
                <header><span>{String(milestone.position).padStart(2, "0")}</span><div><p className="prompt-kicker">Stage {milestone.position}</p><h2>{milestone.title}</h2><p>{milestone.objective}</p></div></header>
                <div className="workspace-activity-list">
                  {milestone.activities.map((activity) => {
                    const state = activity.progress.isCurrent && activity.progress.status !== "completed" ? "current" : activity.progress.status;
                    return (
                      <Link className={`workspace-activity-card workspace-activity-${state}`} href={`/journey/${encodeURIComponent(goalId)}/activities/${encodeURIComponent(activity.id)}`} key={activity.id}>
                        <span className="workspace-activity-marker" aria-hidden="true">{activity.progress.status === "completed" ? <CheckCircleIcon size={26} weight="fill" /> : activity.position}</span>
                        <div className="workspace-activity-copy">
                          <div><span className={`activity-kind activity-kind-${activity.kind}`}>{KIND_LABELS[activity.kind] || activity.kind}</span><span className={`workspace-status workspace-status-${state}`}>{state === "current" ? "Current step" : STATUS_LABELS[state]}</span></div>
                          <h3>{activity.title}</h3><p>{activity.objective}</p>
                          {activity.estimatedMinutes ? <small><ClockIcon size={15} aria-hidden="true" /> {activity.estimatedMinutes} min</small> : null}
                        </div>
                        <ArrowRightIcon size={20} aria-hidden="true" />
                      </Link>
                    );
                  })}
                </div>
              </section>
            ))}
          </section>
        ) : (
          <section className="journey-empty-card"><h2>This route needs some steps.</h2><p>Return to plan review and generate another version.</p><Link className="primary-button" href={`/journey/review?goal=${encodeURIComponent(goalId)}`}>Review game plans</Link></section>
        )}
      </main>
    </div>
  );
}
