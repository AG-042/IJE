"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import IjeCompanion from "./components/ije-companion";
import { ArrowRightIcon, CodeIcon, PaintBrushIcon, PlantIcon } from "./components/icons";
import { getCurrentUser, signOut } from "./onboarding/auth-client";
import AuthDialog from "./onboarding/auth-dialog";
import { clearBrowserDraft, loadBrowserDraft } from "./onboarding/browser-draft";
import { loadOnboardingSession, saveOnboardingSession } from "./onboarding/onboarding-session-provider";

const MIN_GOAL_LENGTH = 15;
const DEFAULT_AUTH_PROVIDER = { getCurrentUser, signOut };
const DEFAULT_SESSION_PROVIDER = { load: loadOnboardingSession, save: saveOnboardingSession };

export default function HomeGoalEntry({
  authProvider = DEFAULT_AUTH_PROVIDER,
  sessionProvider = DEFAULT_SESSION_PROVIDER,
  forceNewGoal = false,
  pilot = false,
}) {
  const router = useRouter();
  const [goal, setGoal] = useState("");
  const [error, setError] = useState("");
  const [accountStatus, setAccountStatus] = useState("loading");
  const [user, setUser] = useState(null);
  const [savedSession, setSavedSession] = useState(null);
  const [showNewGoal, setShowNewGoal] = useState(forceNewGoal);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState("signin");
  const inputRef = useRef(null);
  const examples = [
    ...(pilot ? [{ label: "Edit my first CapCut video", icon: PaintBrushIcon, goal: "I have a five-second clip on my phone. I want to trim the first second in CapCut and take a screenshot of the timeline. I only want this one practice exercise, not a full video editing plan." }] : [
    { label: "Make something", icon: PaintBrushIcon, goal: "I want to learn illustration to create my own picture book" },
    { label: "Build an app", icon: CodeIcon, goal: "I want to build a simple app that brings my idea to life" },
    { label: "Try a new skill", icon: PlantIcon, goal: "I want to learn how to grow herbs in my small outdoor space" },
    ]),
  ];

  useEffect(() => {
    let active = true;
    async function loadAccount() {
      let currentUser = null;
      try {
        currentUser = await authProvider.getCurrentUser();
      } catch {
        // The public homepage still works when account status cannot be loaded.
      }
      if (!active) return;

      if (!currentUser) {
        setSavedSession(loadBrowserDraft());
        setAccountStatus("anonymous");
        return;
      }

      setUser(currentUser);
      setAccountStatus("authenticated");
      try {
        let saved = await sessionProvider.load();
        const browserDraft = loadBrowserDraft();
        if (!saved && browserDraft) {
          saved = await sessionProvider.save(browserDraft);
          clearBrowserDraft();
        }
        if (active) setSavedSession(saved);
      } catch {
        // Keep the homepage usable and let onboarding retry the saved session.
      }
    }
    loadAccount();
    return () => { active = false; };
  }, [authProvider, sessionProvider]);

  function openAuth(mode) {
    setAuthMode(mode);
    setAuthOpen(true);
  }

  async function handleAuthenticated(currentUser) {
    setUser(currentUser);
    setAccountStatus("authenticated");
    const browserDraft = loadBrowserDraft();
    try {
      const saved = browserDraft
        ? await sessionProvider.save(browserDraft)
        : await sessionProvider.load();
      if (browserDraft) clearBrowserDraft();
      setSavedSession(saved);
      setShowNewGoal(forceNewGoal);
    } catch {
      setSavedSession(browserDraft);
    }
  }

  async function handleSignOut() {
    await authProvider.signOut();
    setUser(null);
    setSavedSession(null);
    setShowNewGoal(false);
    setAccountStatus("anonymous");
  }

  function handleSubmit(event) {
    event.preventDefault();
    const trimmedGoal = goal.trim();

    if (trimmedGoal.length < MIN_GOAL_LENGTH) {
      setError("Give us a little more to be curious about.");
      return;
    }

    if (pilot && accountStatus !== "authenticated") return;
    clearBrowserDraft();
    router.push(`/onboarding?goal=${encodeURIComponent(trimmedGoal)}`);
  }

  const returning = savedSession && !showNewGoal;
  const hasActivePlan = savedSession?.goalStatus === "planned" && savedSession?.goalId;
  const returningTitle = hasActivePlan
    ? "Your game plan is ready."
    : savedSession?.state === "complete"
      ? "Your direction is ready."
    : "Your next question is waiting.";
  const returnHref = hasActivePlan
    ? `/journey/${encodeURIComponent(savedSession.goalId)}`
    : "/onboarding";
  const returnLabel = hasActivePlan
    ? "Continue your journey"
    : savedSession?.state === "complete"
      ? "Review your direction"
      : "Continue onboarding";

  return (
    <div className="home-entry-stack">
      <div className="home-account-row" aria-live="polite">
        {accountStatus === "loading" ? (
          <span>Checking for your progress…</span>
        ) : accountStatus === "authenticated" ? (
          <>
            <span>Welcome back, {user?.first_name || user?.email}</span>
            <Link href="/dashboard">Dashboard</Link>
            <Link href="/journeys">My journeys</Link>
            <button type="button" onClick={handleSignOut}>Sign out</button>
          </>
        ) : (
          <>
            <span>Already learning with IJE?</span>
            <button type="button" onClick={() => openAuth("signin")}>Sign in</button>
          </>
        )}
      </div>

      {pilot && accountStatus !== "authenticated" ? (
        <section className="returning-goal-card" aria-labelledby="pilot-join-title">
          <p className="form-eyebrow">Invite-only pilot</p>
          <h2 id="pilot-join-title">Edit your first CapCut video</h2>
          <p className="returning-goal-text">Use your invite code to join and get feedback on your first practice edit.</p>
          <div className="returning-goal-actions">
            <button className="primary-button" type="button" onClick={() => openAuth("register")}>Use an invite code</button>
          </div>
        </section>
      ) : returning ? (
        <section className="returning-goal-card" aria-labelledby="returning-goal-title">
          <div className="returning-goal-heading">
            <div>
              <p className="form-eyebrow">Pick up where you left off</p>
              <h2 id="returning-goal-title">{returningTitle}</h2>
            </div>
            <IjeCompanion expression={savedSession.state === "complete" ? "excited" : "peek"} className="home-companion" />
          </div>
          <p className="returning-goal-text">{savedSession.goal}</p>
          {accountStatus === "anonymous" ? (
            <p className="returning-save-note">This draft is safe in this browser session. Create an account to keep it across visits.</p>
          ) : null}
          <div className="returning-goal-actions">
            <Link className="primary-button" href={returnHref}>
              {returnLabel}
              <ArrowRightIcon size={19} aria-hidden="true" />
            </Link>
            {accountStatus === "anonymous" ? (
              <button className="secondary-button" type="button" onClick={() => openAuth("register")}>Create account and save</button>
            ) : (
              <>
                <Link className="secondary-button" href="/journeys">View all journeys</Link>
                <button className="secondary-button" type="button" onClick={() => setShowNewGoal(true)}>Start another goal</button>
              </>
            )}
          </div>
        </section>
      ) : (
        <form className="home-goal-form" onSubmit={handleSubmit} noValidate>
          <div className="home-form-heading">
            <div><p className="form-eyebrow">Start a journey</p><label htmlFor="home-learning-goal">What’s on your mind?</label></div>
            <IjeCompanion expression="peek" className="home-companion" />
          </div>
          <div className="home-input-wrap">
            <textarea
              id="home-learning-goal"
              ref={inputRef}
              value={goal}
              onChange={(event) => {
                setGoal(event.target.value);
                if (error) setError("");
              }}
              placeholder="I want to learn Spanish so I can talk with friends…"
              rows={3}
              maxLength={600}
              aria-describedby="home-goal-error home-goal-hint"
              aria-invalid={Boolean(error)}
            />
          </div>
          <div className="goal-examples" aria-label="Ideas to get you started">
            {examples.map(({ label, icon: Icon, goal: example }) => (
              <button type="button" key={label} onClick={() => { setGoal(example); setError(""); inputRef.current?.focus(); }}>
                <Icon size={17} weight="duotone" aria-hidden="true" />{label}
              </button>
            ))}
          </div>
          <div className="home-form-meta">
            <p id="home-goal-hint">An idea is enough. We’ll ask a few questions to make your plan fit.</p>
            <button className="primary-button" type="submit" aria-label="Start shaping this goal">Let’s explore <ArrowRightIcon size={19} aria-hidden="true" /></button>
          </div>
          {showNewGoal ? <button className="return-to-goal" type="button" onClick={() => setShowNewGoal(false)}>Back to my saved goal</button> : null}
          {error ? (
            <p className="field-error" id="home-goal-error" role="alert">
              {error}
            </p>
          ) : null}
        </form>
      )}

      <AuthDialog
        key={authMode}
        open={authOpen}
        initialMode={authMode}
        pilot={pilot}
        description={pilot ? "Use the invite code you were given, or sign in if you already joined." : "Sign in to continue your learning or create an account to keep a new goal."}
        onOpenChange={setAuthOpen}
        onAuthenticated={handleAuthenticated}
      />
    </div>
  );
}
