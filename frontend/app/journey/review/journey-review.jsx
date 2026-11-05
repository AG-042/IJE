"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import IjeCompanion from "../../components/ije-companion";
import {
  ArrowRightIcon,
  CheckIcon,
  CompassIcon,
  PencilSimpleIcon,
  SparkleIcon,
} from "../../components/icons";
import {
  activateCurriculum,
  createGenerationRequestId,
  generateCurriculum,
  loadCurriculum,
} from "./curriculum-provider";

const DEFAULT_PROVIDER = {
  activate: activateCurriculum,
  createRequestId: createGenerationRequestId,
  generate: generateCurriculum,
  load: loadCurriculum,
};

const KIND_LABELS = {
  lesson: "Explore",
  practice: "Practice",
  project: "Make",
  assessment: "Reflect",
};

function VersionBadge({ status }) {
  const label = status === "active" || status === "published" ? "Active" : status === "draft" ? "Draft" : "Superseded";
  return <span className={`version-badge version-badge-${status}`}>{label}</span>;
}

function LoadingRoute({ retrying = false }) {
  return (
    <main className="journey-loading" aria-labelledby="journey-loading-title">
      <IjeCompanion expression="thinking" />
      <p className="prompt-kicker">A route made for you</p>
      <h1 id="journey-loading-title">{retrying ? "Sketching that route again…" : "Sketching your route…"}</h1>
      <p>IJE is shaping the steps you need to reach your goal.</p>
      <div className="thinking-line" aria-hidden="true"><span /><span /><span /></div>
      <span className="sr-only" role="status">Your personalized game plan is being prepared.</span>
    </main>
  );
}

function ExerciseCard({ exercise }) {
  return (
    <div className="exercise-card">
      <div className="activity-subheading"><span>Try it</span><strong>{exercise.title}</strong></div>
      <p>{exercise.instructions}</p>
      <ul className="rubric-list" aria-label={`Success criteria for ${exercise.title}`}>
        {exercise.rubric.map((criterion) => (
          <li key={criterion.key}>
            <span>{criterion.label}</span>
            <small>{criterion.description} · {criterion.weightPercent}%</small>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ActivityCard({ activity }) {
  return (
    <article className="journey-activity">
      <div className="activity-topline">
        <span className={`activity-kind activity-kind-${activity.kind}`}>{KIND_LABELS[activity.kind] || activity.kind}</span>
        <span>{activity.estimatedMinutes} min</span>
      </div>
      <h3>{activity.title}</h3>
      <p className="activity-objective">{activity.objective}</p>
      <p>{activity.instructions}</p>

      <div className="activity-details-grid">
        <section aria-label="Evidence to create">
          <h4>What you’ll have to show</h4>
          {activity.expectedEvidence.map((evidence) => (
            <div className="evidence-item" key={evidence.key}>
              <CheckIcon size={16} weight="bold" aria-hidden="true" />
              <div><strong>{evidence.description}</strong><span>{evidence.successCriteria.join(" · ")}</span></div>
            </div>
          ))}
        </section>
        {activity.resourceSearches.length ? (
          <section aria-label="Resource searches">
            <h4>What IJE will look for</h4>
            {activity.resourceSearches.map((resource) => (
              <div className="resource-intent" key={resource.key}>
                <CompassIcon size={17} weight="duotone" aria-hidden="true" />
                <div><strong>{resource.title}</strong><span>{resource.purpose}</span></div>
              </div>
            ))}
          </section>
        ) : null}
      </div>

      {activity.exercises.map((exercise) => <ExerciseCard exercise={exercise} key={exercise.key} />)}
    </article>
  );
}

export default function JourneyReview({ goalId, startGeneration = false, provider = DEFAULT_PROVIDER }) {
  const [curriculum, setCurriculum] = useState(null);
  const [status, setStatus] = useState("loading");
  const [error, setError] = useState("");
  const [changeRequest, setChangeRequest] = useState("");
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [selectionBusy, setSelectionBusy] = useState(false);
  const [retryAvailable, setRetryAvailable] = useState(false);
  const lastGenerationRef = useRef(null);
  const initializationRef = useRef(null);
  const initializationKeyRef = useRef(null);
  const titleRef = useRef(null);
  const confirmationRef = useRef(null);

  const selected = curriculum?.plan.selectedVersion;
  const active = selected && curriculum.plan.activeVersionId === selected.id;
  const activities = selected?.milestones.flatMap((milestone) => milestone.activities) || [];
  const totalMinutes = activities.reduce((total, activity) => total + (activity.estimatedMinutes || 0), 0);
  const effort = totalMinutes < 60
    ? `${totalMinutes} min`
    : `${Math.floor(totalMinutes / 60)} hr${totalMinutes % 60 ? ` ${totalMinutes % 60} min` : ""}`;
  const singleStage = selected?.milestones.length === 1;

  useEffect(() => {
    let activeEffect = true;

    const initializationKey = { goalId, provider, startGeneration };
    const previousKey = initializationKeyRef.current;
    const sameInitialization = previousKey
      && previousKey.goalId === initializationKey.goalId
      && previousKey.provider === initializationKey.provider
      && previousKey.startGeneration === initializationKey.startGeneration;

    if (!sameInitialization) {
      initializationKeyRef.current = initializationKey;
      initializationRef.current = (async () => {
        if (!goalId) {
          throw new Error("This game plan link is missing its learning goal.");
        }
        try {
          return await provider.load(goalId);
        } catch (loadError) {
          if (!startGeneration || loadError.status !== 404) throw loadError;

          const request = {
            requestId: provider.createRequestId(),
            baseVersionId: null,
            changeRequest: "",
          };
          lastGenerationRef.current = request;
          setRetryAvailable(true);
          setStatus("generating");
          return provider.generate(goalId, request);
        }
      })();
    }

    async function begin() {
      try {
        const existing = await initializationRef.current;
        if (!activeEffect) return;
        setCurriculum(existing);
        setRetryAvailable(false);
        setStatus("ready");
      } catch (requestError) {
        if (!activeEffect) return;
        setError(requestError.message);
        setStatus("failed");
      }
    }
    begin();
    return () => { activeEffect = false; };
  }, [goalId, provider, startGeneration]);

  useEffect(() => {
    if (status === "ready") titleRef.current?.focus();
    if (status === "active") confirmationRef.current?.focus();
  }, [status, selected?.id]);

  async function runGeneration(request, retrying = false) {
    lastGenerationRef.current = request;
    setRetryAvailable(true);
    setError("");
    setStatus(retrying ? "retrying" : "generating");
    try {
      const generated = await provider.generate(goalId, request);
      setCurriculum(generated);
      setRetryAvailable(false);
      setStatus("ready");
      setAdjustOpen(false);
      setChangeRequest("");
    } catch (generationError) {
      setError(generationError.message);
      setStatus("failed");
    }
  }

  function retryGeneration() {
    if (lastGenerationRef.current) runGeneration(lastGenerationRef.current, true);
    else window.location.reload();
  }

  async function selectVersion(event) {
    const versionId = event.target.value;
    setSelectionBusy(true);
    setError("");
    try {
      setCurriculum(await provider.load(goalId, versionId));
      setStatus("ready");
    } catch (loadError) {
      setError(loadError.message);
    } finally {
      setSelectionBusy(false);
    }
  }

  function submitAdjustment(event) {
    event.preventDefault();
    runGeneration({
      requestId: provider.createRequestId(),
      baseVersionId: selected.id,
      changeRequest: changeRequest.trim(),
    });
  }

  async function activateSelected() {
    setError("");
    setStatus("activating");
    try {
      const activated = await provider.activate(goalId, selected.id);
      setCurriculum(activated);
      setStatus("active");
    } catch (activationError) {
      setError(activationError.message);
      setStatus("ready");
    }
  }

  if (status === "loading" || status === "generating" || status === "retrying") {
    return <LoadingRoute retrying={status === "retrying"} />;
  }

  if (!curriculum || !selected) {
    return (
      <main className="journey-error-shell">
        <IjeCompanion expression="encourage" />
        <p className="prompt-kicker">Your direction is safe</p>
        <h1>That route needs another pass.</h1>
        <p role="alert">{error || "We couldn’t find a game plan for this goal."}</p>
        <div className="journey-error-actions">
          {retryAvailable ? <button className="primary-button" type="button" onClick={retryGeneration}>Try the same request again</button> : null}
          <Link className="secondary-button" href="/onboarding">Back to your direction</Link>
        </div>
      </main>
    );
  }

  return (
    <div className="journey-review-page">
      <header className="journey-review-nav">
        <Link className="wordmark" href="/" aria-label="IJE home">IJE<span className="wordmark-dot">.</span></Link>
        <label className="version-select-label">
          <span>Plan version</span>
          <select value={selected.id} onChange={selectVersion} disabled={selectionBusy}>
            {curriculum.plan.versions.map((version) => (
              <option value={version.id} key={version.id}>
                Version {version.versionNumber} — {version.status === "active" ? "Active" : version.status === "draft" ? "Draft" : "Superseded"}
              </option>
            ))}
          </select>
        </label>
      </header>

      <main className="journey-review-main">
        <section className="journey-plan-hero">
          <div className="journey-plan-copy">
            <div className="journey-plan-kicker">
              <VersionBadge status={active ? "active" : selected.status} />
              <span>Version {selected.versionNumber}</span>
              {totalMinutes > 0 ? <span>About {effort} of activity time</span> : null}
              {selected.estimatedDurationWeeks > 1 ? <span>Suggested pace: {selected.estimatedDurationWeeks} weeks</span> : null}
            </div>
            <h1 ref={titleRef} tabIndex={-1}>{selected.title}</h1>
            <p>{selected.summary}</p>
          </div>
          <IjeCompanion expression={active || status === "active" ? "excited" : "curious"} />
        </section>

        {active || status === "active" ? (
          <div className="active-plan-confirmation" ref={confirmationRef} tabIndex={-1} role="status">
            <CheckIcon size={22} weight="bold" aria-hidden="true" />
            <div><strong>Your game plan is active.</strong><span>Your journey workspace is ready whenever you are.</span></div>
            <Link className="active-plan-link" href={`/journey/${encodeURIComponent(goalId)}`}>Open your journey <ArrowRightIcon size={17} aria-hidden="true" /></Link>
          </div>
        ) : null}
        {error ? (
          <div className="journey-inline-error" role="alert">
            <span>{error}</span>
            {retryAvailable ? <button type="button" onClick={retryGeneration}>Try the same request again</button> : null}
          </div>
        ) : null}

        <section className="journey-outcomes" aria-labelledby="outcomes-title">
          <div><SparkleIcon size={23} weight="duotone" aria-hidden="true" /><h2 id="outcomes-title">Where this route takes you</h2></div>
          <ul>{selected.learningOutcomes.map((outcome) => <li key={outcome}>{outcome}</li>)}</ul>
        </section>

        <section className="journey-milestones" aria-label={singleStage ? "Your steps" : "Plan stages"}>
          {selected.milestones.map((milestone) => (
            <section className="journey-milestone" key={milestone.key}>
              <header>
                <span>{String(milestone.position).padStart(2, "0")}</span>
                <div><p className="prompt-kicker">{singleStage ? `${activities.length} steps` : `Stage ${milestone.position}`}</p><h2>{milestone.title}</h2><p>{milestone.objective}</p></div>
              </header>
              <div className="journey-activity-list">
                {milestone.activities.map((activity) => <ActivityCard activity={activity} key={activity.key} />)}
              </div>
            </section>
          ))}
        </section>

        <section className="journey-decision-card" aria-labelledby="plan-decision-title">
          <IjeCompanion expression={active ? "excited" : "peek"} />
          <div>
            <p className="prompt-kicker">You’re in control</p>
            <h2 id="plan-decision-title">{active ? "This route is ready when you are." : "Does this route feel like yours?"}</h2>
            <p>{active ? "You can activate a different retained version at any time." : "Approve this version, or ask IJE to sketch another pass."}</p>
            <div className="journey-decision-actions">
              {!active ? (
                <button className="primary-button" type="button" onClick={activateSelected} disabled={status === "activating"}>
                  {status === "activating" ? "Activating…" : "Use this plan"}<ArrowRightIcon size={18} aria-hidden="true" />
                </button>
              ) : null}
              <button className="secondary-button" type="button" onClick={() => setAdjustOpen((current) => !current)} aria-expanded={adjustOpen}>
                <PencilSimpleIcon size={17} aria-hidden="true" /> Adjust this plan
              </button>
            </div>
            {adjustOpen ? (
              <form className="adjust-plan-form" onSubmit={submitAdjustment}>
                <label htmlFor="change-request">What would you like to change? <span>Optional</span></label>
                <textarea id="change-request" rows={3} maxLength={1000} value={changeRequest} onChange={(event) => setChangeRequest(event.target.value)} placeholder="For example, make it more project-based or fit it into two weeks." />
                <button className="primary-button" type="submit">Sketch another version</button>
              </form>
            ) : null}
          </div>
        </section>
      </main>
      <p className="journey-live-status sr-only" role="status" aria-live="polite">
        {selectionBusy ? "Loading the selected version." : status === "active" ? "Plan activated." : "Plan ready for review."}
      </p>
    </div>
  );
}
