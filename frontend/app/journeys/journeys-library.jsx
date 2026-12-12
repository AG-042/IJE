"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";

import IjeCompanion from "../components/ije-companion";
import {
  ArrowRightIcon,
  CheckCircleIcon,
  CompassIcon,
  MagnifyingGlassIcon,
  SparkleIcon,
} from "../components/icons";
import { loadGoalLibrary } from "./journeys-provider";
import { journeyState, goalAction } from "./journey-navigation";

const DEFAULT_PROVIDER = { load: loadGoalLibrary };
const FILTERS = [
  { key: "all", label: "All" },
  { key: "active", label: "In progress" },
  { key: "planning", label: "Still shaping" },
  { key: "complete", label: "Complete" },
];

const STATE_COPY = {
  active: { label: "In progress", note: "Keep your momentum" },
  complete: { label: "Complete", note: "Ready to revisit" },
  ready: { label: "Ready for a plan", note: "Your direction is clear" },
  shaping: { label: "Still shaping", note: "Continue the conversation" },
  archived: { label: "Archived", note: "Saved for later" },
};

export default function JourneysLibrary({ provider = DEFAULT_PROVIDER }) {
  const [goals, setGoals] = useState(null);
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [error, setError] = useState(null);
  const titleRef = useRef(null);
  const initializationRef = useRef(null);
  const providerRef = useRef(null);

  async function load() {
    setError(null);
    try { setGoals(await provider.load()); }
    catch (requestError) { setError(requestError); setGoals(null); }
  }

  useEffect(() => {
    let active = true;
    if (providerRef.current !== provider) {
      providerRef.current = provider;
      initializationRef.current = provider.load();
    }
    async function begin() {
      try {
        const loaded = await initializationRef.current;
        if (!active) return;
        setGoals(loaded);
      } catch (requestError) {
        if (!active) return;
        setError(requestError);
        setGoals(null);
      }
    }
    begin();
    return () => { active = false; };
  }, [provider]);
  useEffect(() => { if (goals) titleRef.current?.focus(); }, [goals]);

  const enriched = useMemo(() => (goals || []).map((goal) => ({
    ...goal,
    viewState: journeyState(goal),
  })).sort((left, right) => {
    const order = { active: 0, ready: 1, shaping: 2, complete: 3, archived: 4 };
    return order[left.viewState] - order[right.viewState]
      || new Date(right.updatedAt) - new Date(left.updatedAt);
  }), [goals]);
  const visible = enriched.filter((goal) => {
    const haystack = [goal.title, goal.description, goal.skillArea, goal.journey?.title, goal.journey?.summary].filter(Boolean).join(" ").toLowerCase();
    if (!haystack.includes(query.trim().toLowerCase())) return false;
    if (filter === "all") return true;
    if (filter === "planning") return ["ready", "shaping"].includes(goal.viewState);
    return goal.viewState === filter;
  });
  const activeCount = enriched.filter((goal) => goal.viewState === "active").length;
  const completeCount = enriched.filter((goal) => goal.viewState === "complete").length;

  if (!goals && !error) {
    return <main className="journeys-state"><IjeCompanion expression="thinking" /><p className="prompt-kicker">Gathering your sparks</p><h1>Finding all your journeys…</h1><span className="sr-only" role="status">Your journey library is loading.</span></main>;
  }
  if (error) {
    const unauthenticated = error.code === "not_authenticated";
    return <main className="journeys-state"><IjeCompanion expression="encourage" /><p className="prompt-kicker">Your journeys are safe</p><h1>{unauthenticated ? "Sign in to see your journeys." : "We couldn’t gather them just yet."}</h1><p role="alert">{error.message}</p><div className="journey-error-actions">{!unauthenticated ? <button className="primary-button" type="button" onClick={load}>Try again</button> : null}<Link className="secondary-button" href="/">Back home</Link></div></main>;
  }

  return (
    <div className="journeys-library-page">
      <main className="journeys-library-main">
        <section className="journeys-library-hero">
          <div><p className="prompt-kicker">Your learning library</p><h1 ref={titleRef} tabIndex={-1}>Every spark has a place.</h1><p>Return to what you’re learning, finish shaping a new direction, or revisit something you’ve completed.</p></div>
          <div className="journeys-library-totals" aria-label="Journey totals"><span><strong>{activeCount}</strong> in progress</span><span><strong>{completeCount}</strong> complete</span><span><strong>{enriched.length}</strong> total</span></div>
        </section>

        {enriched.length ? <>
          <div className="dashboard-library-tools"><div className="journeys-filter" role="group" aria-label="Filter journeys">{FILTERS.map((item) => <button className={filter === item.key ? "journeys-filter-active" : ""} type="button" aria-pressed={filter === item.key} onClick={() => setFilter(item.key)} key={item.key}>{item.label}</button>)}</div><label className="dashboard-search"><MagnifyingGlassIcon size={18} aria-hidden="true" /><span className="sr-only">Search journeys</span><input type="search" placeholder="Search journeys" value={query} onChange={(event) => setQuery(event.target.value)} /></label></div>
          <p className="sr-only" role="status">{visible.length} {visible.length === 1 ? "journey" : "journeys"} found.</p>
          {visible.length ? <section className="journeys-grid" aria-live="polite" aria-label="Your journeys">{visible.map((goal) => {
            const copy = STATE_COPY[goal.viewState];
            const action = goalAction(goal, goal.viewState);
            const progress = goal.journey?.progress;
            return <article className={`journey-library-card journey-library-${goal.viewState}`} key={goal.goalId}>
              <div className="journey-library-card-top"><span className="journey-library-icon" aria-hidden="true">{goal.viewState === "complete" ? <CheckCircleIcon size={23} weight="fill" /> : goal.viewState === "active" ? <CompassIcon size={23} weight="duotone" /> : <SparkleIcon size={23} weight="duotone" />}</span><span className="journey-library-status">{copy.label}</span></div>
              <div><p className="journey-library-skill">{goal.skillArea || "A new direction"}</p><h2>{goal.journey?.title || goal.title}</h2><p>{goal.journey?.summary || goal.description}</p></div>
              {progress ? <div className="journey-library-progress"><div><span>{copy.note}</span><strong>{progress.percentComplete}%</strong></div><div role="progressbar" aria-label={`${goal.journey.title} progress`} aria-valuenow={progress.percentComplete} aria-valuemin="0" aria-valuemax="100"><span style={{ width: `${progress.percentComplete}%` }} /></div><small>{progress.completedActivities} of {progress.totalActivities} activities complete</small></div> : <p className="journey-library-next">{copy.note}</p>}
              <Link className="journey-library-action" href={action.href}>{action.label}<ArrowRightIcon size={18} aria-hidden="true" /></Link>
            </article>;
          })}</section> : <section className="journeys-filter-empty"><IjeCompanion expression="peek" /><h2>{query ? "No journeys match your search." : "No journeys in this view yet."}</h2><button type="button" onClick={() => { setFilter("all"); setQuery(""); }}>Show all journeys</button></section>}
        </> : <section className="journeys-empty"><IjeCompanion expression="curious" /><p className="prompt-kicker">A fresh page</p><h2>Your first journey starts with a spark.</h2><p>Tell IJE what you want to make possible and we’ll shape the route together.</p><Link className="primary-button" href="/?new=1">Start your first goal<ArrowRightIcon size={18} aria-hidden="true" /></Link></section>}
      </main>
    </div>
  );
}
