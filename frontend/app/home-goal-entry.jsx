"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import IjeCompanion from "./components/ije-companion";
import { ArrowRightIcon, CodeIcon, PaintBrushIcon, PlantIcon } from "./components/icons";

const MIN_GOAL_LENGTH = 15;

export default function HomeGoalEntry() {
  const router = useRouter();
  const [goal, setGoal] = useState("");
  const [error, setError] = useState("");
  const inputRef = useRef(null);
  const examples = [
    { label: "Make something", icon: PaintBrushIcon, goal: "I want to learn illustration to create my own picture book" },
    { label: "Build an app", icon: CodeIcon, goal: "I want to build a simple app that brings my idea to life" },
    { label: "Try a new skill", icon: PlantIcon, goal: "I want to learn how to grow herbs in my small outdoor space" },
  ];

  function handleSubmit(event) {
    event.preventDefault();
    const trimmedGoal = goal.trim();

    if (trimmedGoal.length < MIN_GOAL_LENGTH) {
      setError("Give us a little more to be curious about.");
      return;
    }

    router.push(`/onboarding?goal=${encodeURIComponent(trimmedGoal)}`);
  }

  return (
    <form className="home-goal-form" onSubmit={handleSubmit} noValidate>
      <div className="home-form-heading">
        <div><p className="form-eyebrow">A good place to begin</p><label htmlFor="home-learning-goal">What’s on your mind?</label></div>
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
          placeholder="I’ve always wanted to learn…"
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
        <p id="home-goal-hint">Just an idea is enough.<br />We’ll work out the details together.</p>
        <button className="primary-button" type="submit" aria-label="Start shaping this goal">Let’s explore <ArrowRightIcon size={19} aria-hidden="true" /></button>
      </div>
        {error ? (
          <p className="field-error" id="home-goal-error" role="alert">
            {error}
          </p>
        ) : null}
    </form>
  );
}
