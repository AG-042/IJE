"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useRef, useState } from "react";

import IjeCompanion from "../../components/ije-companion";
import {
  ArrowRightIcon,
  CheckIcon,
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

function formatActivityTime(minutes) {
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} hr${minutes % 60 ? ` ${minutes % 60} min` : ""}`;
}

function MilestoneSummary({ milestone, goalId, active }) {
  const count = milestone.activities.length;
  const minutes = milestone.activities.reduce((total, activity) => total + (activity.estimatedMinutes || 0), 0);
  const firstActivityId = milestone.activities[0]?.id;
  const href = active && firstActivityId
    ? `/journey/${encodeURIComponent(goalId)}/activities/${encodeURIComponent(firstActivityId)}`
    : null;

  return (
    <section className="journey-milestone">
      <header>
        <span aria-hidden="true">{String(milestone.position).padStart(2, "0")}</span>
        <div>
          <p className="prompt-kicker">
            Milestone {milestone.position} · {count} {count === 1 ? "step" : "steps"}
            {minutes > 0 ? ` · ${formatActivityTime(minutes)}` : null}
          </p>
          <h3>{href ? <Link href={href}>{milestone.title}<ArrowRightIcon size={18} aria-hidden="true" /></Link> : milestone.title}</h3>
          <p>{milestone.objective}</p>
        </div>
      </header>
    </section>
  );
}

export default function JourneyReview({ goalId, startGeneration = false, provider = DEFAULT_PROVIDER, onActivated }) {
  const [curriculum, setCurriculum] = useState(null);
  const [status, setStatus] = useState("loading");
  const [error, setError] = useState("");
  const [changeRequest, setChangeRequest] = useState("");
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [selectionBusy, setSelectionBusy] = useState(false);
  const [retryAvailable, setRetryAvailable] = useState(false);
  const [confirmSwitch, setConfirmSwitch] = useState(false);
  const requestBusy = useRef(false);
  const lastGenerationRef = useRef(null);
  const initializationRef = useRef(null);
  const initializationKeyRef = useRef(null);
  const titleRef = useRef(null);
  const confirmationRef = useRef(null);
  const switchTrigger = useRef(null);

  const selected = curriculum?.plan.selectedVersion;
  const active = selected && curriculum.plan.activeVersionId === selected.id;
  const activities = selected?.milestones.flatMap((milestone) => milestone.activities) || [];
  const totalMinutes = activities.reduce((total, activity) => total + (activity.estimatedMinutes || 0), 0);
  const effort = formatActivityTime(totalMinutes);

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
    if (requestBusy.current) return;
    requestBusy.current = true;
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
    } finally { requestBusy.current = false; }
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
    if (requestBusy.current) return;
    requestBusy.current = true;
    setConfirmSwitch(false);
    setError("");
    setStatus("activating");
    try {
      const activated = await provider.activate(goalId, selected.id);
      setCurriculum(activated);
      setStatus("active");
      onActivated?.(`/journey/${encodeURIComponent(goalId)}`);
    } catch (activationError) {
      setError(activationError.message);
      setStatus("ready");
    } finally { requestBusy.current = false; }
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
        <Link className="dashboard-context-link" href="/journeys">My journeys</Link>
          {curriculum.plan.versions.length > 1 ? <label className="version-select-label">
          <span>Plan version</span>
          <select value={selected.id} onChange={selectVersion} disabled={selectionBusy}>
            {curriculum.plan.versions.map((version) => (
              <option value={version.id} key={version.id}>
                Version {version.versionNumber} — {version.status === "active" ? "Active" : version.status === "draft" ? "Draft" : "Superseded"}
              </option>
            ))}
          </select>
        </label> : null}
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
            <div className="ije-plan-actions">
              {!active ? <button className="primary-button" type="button" ref={switchTrigger} disabled={status === "activating" || selectionBusy} onClick={() => curriculum.plan.activeVersionId ? setConfirmSwitch(true) : activateSelected()}>
                {status === "activating" ? "Activating…" : curriculum.plan.activeVersionId ? "Switch to this plan" : "Use this plan"}<ArrowRightIcon size={18} aria-hidden="true" />
              </button> : null}
              <button className="secondary-button" type="button" disabled={status === "activating"} aria-expanded={adjustOpen} onClick={() => setAdjustOpen(open => !open)}><PencilSimpleIcon size={17} aria-hidden="true" />Adjust this plan</button>
            </div>
            {adjustOpen ? <form className="adjust-plan-form" onSubmit={submitAdjustment}>
              <label htmlFor="change-request">What would you like to change?</label>
              <textarea id="change-request" rows={3} maxLength={1000} value={changeRequest} onChange={event => setChangeRequest(event.target.value)} placeholder="For example, fit the plan into two weeks." required />
              <button className="primary-button" type="submit" disabled={!changeRequest.trim()}>Create a new version</button>
            </form> : null}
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

        <section className="journey-milestones" aria-labelledby="plan-milestones-title">
          <h2 id="plan-milestones-title">Milestones</h2>
          {selected.milestones.map((milestone) => (
            <MilestoneSummary milestone={milestone} goalId={goalId} active={active} key={milestone.key} />
          ))}
        </section>

      </main>
      <Dialog.Root open={confirmSwitch} onOpenChange={setConfirmSwitch}>
        <Dialog.Portal>
          <Dialog.Overlay className="review-backdrop" />
          <Dialog.Content className="auth-dialog" onCloseAutoFocus={event => { event.preventDefault(); (switchTrigger.current || titleRef.current)?.focus(); }}>
            <Dialog.Title>Switch the active plan?</Dialog.Title>
            <Dialog.Description>The old plan and its progress will be kept. Your journey will open on this version instead.</Dialog.Description>
            <div className="activity-result-actions">
              <Dialog.Close asChild><button type="button" className="secondary-button">Keep current plan</button></Dialog.Close>
              <button className="primary-button" type="button" onClick={activateSelected}>Switch plan</button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <p className="journey-live-status sr-only" role="status" aria-live="polite">
        {selectionBusy ? "Loading the selected version." : status === "active" ? "Plan activated." : "Plan ready for review."}
      </p>
    </div>
  );
}

export function RoutedJourneyReview(props) {
  const router = useRouter();
  return <JourneyReview {...props} onActivated={href => router.replace(href)} />;
}
