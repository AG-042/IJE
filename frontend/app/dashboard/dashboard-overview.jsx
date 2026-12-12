"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import StepProgress from "../components/step-progress";
import IjeCompanion from "../components/ije-companion";
import { ArrowRightIcon, BooksIcon, CheckCircleIcon, CompassIcon, SparkleIcon } from "../components/icons";
import { loadGoalLibrary } from "../journeys/journeys-provider";
import { goalAction, journeyState } from "../journeys/journey-navigation";

const PROVIDER = { load: loadGoalLibrary };

export default function DashboardOverview({ provider = PROVIDER }) {
  const [goals, setGoals] = useState(null);
  const [error, setError] = useState(null);
  const request = useRef(null);
  const heading = useRef(null);
  useEffect(() => {
    let active = true;
    request.current ??= provider.load();
    request.current.then((data) => { if (active) setGoals(data); }).catch((reason) => { if (active) setError(reason); });
    return () => { active = false; };
  }, [provider]);
  useEffect(() => { if (goals) heading.current?.focus(); }, [goals]);
  async function retry() {
    setError(null);
    try { setGoals(await provider.load()); } catch (reason) { setError(reason); }
  }

  if (error) return <main className="dashboard-gate"><IjeCompanion expression="encourage" /><h1>Your space will be right back.</h1><p role="alert">{error.message}</p><button className="primary-button" onClick={retry}>Try again</button></main>;
  if (!goals) return <main className="dashboard-overview dashboard-skeleton" aria-busy="true"><p className="prompt-kicker">Your creative space</p><h1>A little room for possibility.</h1><p role="status">Gathering your journeys and progress…</p><div /><div /></main>;

  const active = goals.filter((goal) => journeyState(goal) === "active").sort((a, b) => new Date(b.journey.progress.lastAccessedAt || b.updatedAt) - new Date(a.journey.progress.lastAccessedAt || a.updatedAt));
  const shaping = goals.filter((goal) => ["ready", "shaping"].includes(journeyState(goal)));
  const complete = goals.filter((goal) => journeyState(goal) === "complete");
  const completedActivities = goals.filter((goal) => goal.status !== "archived").reduce((sum, goal) => sum + (goal.journey?.progress.completedActivities || 0), 0);
  const featured = active[0] || shaping[0];
  const otherActive = active.filter(goal => goal.goalId !== featured?.goalId);
  const otherDrafts = shaping.filter(goal => goal.goalId !== featured?.goalId);
  const action = featured ? goalAction(featured) : { href: "/?new=1", label: "Find your first spark" };
  const progress = featured?.journey?.progress;

  return <main className="dashboard-overview">
    <header className="dashboard-page-heading"><div><p className="prompt-kicker">MAKE A LITTLE ROOM FOR CURIOSITY</p><h1 ref={heading} tabIndex={-1}>{complete.length && !active.length && !shaping.length ? "Look how far you’ve come." : "Small steps. New possibilities."}</h1><p>Your ideas, your pace. Pick up a thread or follow a new one.</p></div><Link href="/journeys">View all journeys<ArrowRightIcon size={17} aria-hidden="true" /></Link></header>
    <section className="dashboard-featured" aria-label="Your next step">
      <div className="dashboard-featured-copy"><p className="dashboard-eyebrow"><span />{featured ? progress ? "PICK UP WHERE YOU LEFT OFF" : "LET’S GIVE THIS IDEA A DIRECTION" : "YOUR NEXT CHAPTER IS OPEN"}</p><h2>{featured ? featured.journey?.title || featured.title : "What have you always wanted to try?"}</h2><p>{featured ? featured.journey?.summary || featured.description : "A practical skill, a personal project, a big question. Start with a spark—we’ll help you find a way forward."}</p>
        {progress ? <StepProgress completed={progress.completedActivities} total={progress.totalActivities} label="Featured journey progress" /> : null}
        <Link className="primary-button" href={action.href}>{action.label}<ArrowRightIcon size={19} aria-hidden="true" /></Link>
      </div>
    </section>
    <section className="dashboard-stats" aria-label="Your progress at a glance">
      {[{ icon: CompassIcon, value: active.length, label: "Journeys in progress" }, { icon: CheckCircleIcon, value: completedActivities, label: "Activities completed" }, { icon: BooksIcon, value: complete.length, label: "Journeys completed" }].map(({ icon: Icon, value, label }) => <div className="dashboard-stat" key={label}><span><Icon size={25} weight="duotone" aria-hidden="true" /></span><div><strong>{value}</strong><p>{label}</p></div></div>)}
    </section>
    {otherActive.length ? <section className="dashboard-recent"><div className="dashboard-section-title"><div><p className="prompt-kicker">KEEP EXPLORING</p><h2>{active.length ? "Your open adventures" : "Your next possibilities"}</h2></div></div>
      <div className="dashboard-mini-grid">{otherActive.slice(0, 3).map((goal) => <Link className="dashboard-mini-card" href={goalAction(goal).href} key={goal.goalId}><CompassIcon size={27} weight="duotone" aria-hidden="true" /><span className="dashboard-mini-category">{goal.skillArea || "Your journey"}</span><h3>{goal.journey.title}</h3><span className="dashboard-mini-footer">{goal.journey.progress.completedActivities}/{goal.journey.progress.totalActivities} activities<ArrowRightIcon size={18} aria-hidden="true" /></span></Link>)}
      </div>
    </section> : null}
    {otherDrafts.length ? <section className="dashboard-drafts"><div className="dashboard-section-title"><div><p className="prompt-kicker">NO RUSH. THEY’RE RIGHT HERE.</p><h2>Ideas still taking shape</h2></div><span>{otherDrafts.length} saved {otherDrafts.length === 1 ? "idea" : "ideas"}</span></div>{otherDrafts.slice(0, 3).map((goal) => <Link className="dashboard-draft" key={goal.goalId} href={goalAction(goal).href}><span className="dashboard-draft-icon"><SparkleIcon size={22} weight="duotone" aria-hidden="true" /></span><div><h3>{goal.title}</h3><p>{journeyState(goal) === "ready" ? "Ready to make a game plan" : "A conversation worth coming back to"}</p></div><span className="dashboard-draft-label">{goalAction(goal).label}</span><ArrowRightIcon size={20} aria-hidden="true" /></Link>)}</section> : null}
  </main>;
}
