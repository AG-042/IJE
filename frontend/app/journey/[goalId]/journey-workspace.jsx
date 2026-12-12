"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import StepProgress from "../../components/step-progress";
import IjeCompanion from "../../components/ije-companion";
import {
  ArrowRightIcon,
  CheckCircleIcon,
} from "../../components/icons";
import { loadJourney } from "../journey-provider";

const DEFAULT_PROVIDER = { load: loadJourney };
const STATUS_LABELS = { not_started: "Up next", in_progress: "In progress", completed: "Complete" };

function JourneyLoading() {
  return (
    <main className="journey-workspace-state" aria-labelledby="workspace-loading-title">
      <h1 id="workspace-loading-title">Your journey</h1>
      <p className="ije-work-status" role="status">Loading milestones…</p>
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
  const currentActivity = journey.milestones.flatMap(({ activities }) => activities).find(({ id }) => id === progress.currentActivityId);
  const nextTitle = currentActivity?.title;
  const startsCurrent = currentActivity?.progress.status === "not_started";
  const currentHref = progress.currentActivityId
    ? `/journey/${encodeURIComponent(goalId)}/activities/${encodeURIComponent(progress.currentActivityId)}`
    : null;

  return (
    <div className="journey-workspace-page">
      <header className="journey-workspace-nav">
        <Link className="dashboard-context-link" href="/journeys">My journeys</Link>
        <div>
          <Link href={`/journey/review?goal=${encodeURIComponent(goalId)}`}>Review plan</Link>
        </div>
      </header>

      <main className="journey-workspace-main">
        <section className="journey-workspace-hero">
          <div>
            <p className="prompt-kicker">Your journey</p>
            <h1 ref={titleRef} tabIndex={-1}>{journey.title}</h1>
            {currentHref ? (
              <Link className="primary-button journey-continue" href={startsCurrent ? `${currentHref}?start=1` : currentHref} prefetch={false}>
                {startsCurrent ? "Start lesson" : "Continue journey"}
                <ArrowRightIcon size={18} weight="bold" aria-hidden="true" />
              </Link>
            ) : null}
            {nextTitle ? <small className="ije-current-destination">Next: {nextTitle}</small> : null}
          </div>
        </section>

        <StepProgress completed={progress.completedActivities} total={progress.totalActivities} />

        {progress.isComplete ? (
          <section className="journey-complete-banner" role="status">
            <IjeCompanion expression="excited" />
            <div><p className="prompt-kicker">Look what you made possible</p><h2>You finished this journey.</h2><p>You can revisit any step below.</p></div>
          </section>
        ) : null}

        {journey.milestones.length ? (
          <section className="workspace-milestones" aria-label="Journey milestones">
            {journey.milestones.map((milestone) => (
              <section className="workspace-milestone" key={milestone.id}>
                <header><span>{String(milestone.position).padStart(2, "0")}</span><div><h2>{milestone.title}</h2></div></header>
                <div className="workspace-activity-list">
                  {milestone.activities.map((activity) => {
                    const state = activity.progress.isCurrent && activity.progress.status !== "completed" ? "current" : activity.progress.status;
                    return (
                      <Link className={`workspace-activity-card workspace-activity-${state}`} href={state === "current" && startsCurrent ? `${currentHref}?start=1` : `/journey/${encodeURIComponent(goalId)}/activities/${encodeURIComponent(activity.id)}`} prefetch={false} key={activity.id}>
                        <span className="workspace-activity-marker" aria-hidden="true">{activity.progress.status === "completed" ? <CheckCircleIcon size={18} weight="bold" /> : activity.position}</span>
                        <div className="workspace-activity-copy">
                          <div><span className={`workspace-status workspace-status-${state}`}>{state === "current" ? "Current step" : STATUS_LABELS[state]}</span></div>
                          <h3>{activity.title}</h3>
                        </div>
                        <ArrowRightIcon size={16} weight="bold" aria-hidden="true" />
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
