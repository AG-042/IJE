import Link from "next/link";

import { CompassIcon, LightbulbIcon, PlantIcon, SparkleIcon } from "./components/icons";
import HomeGoalEntry from "./home-goal-entry";

export default async function Home({ searchParams }) {
  const params = await searchParams;
  const forceNewGoal = params?.new === "1";
  return (
    <main className="playground-home">
      <nav className="home-nav" aria-label="Primary navigation">
        <Link className="wordmark" href="/" aria-label="IJE home">
          IJE<span className="wordmark-dot">.</span>
        </Link>
        <span className="nav-note"><SparkleIcon size={18} weight="duotone" aria-hidden="true" /> A little curiosity goes a long way</span>
      </nav>

      <section className="playground-hero" aria-labelledby="landing-title">
        <div className="hero-copy">
          <p className="eyebrow"><span className="eyebrow-dot" /> Your next little adventure</p>
          <h1 id="landing-title">
            What will you <span>make possible?</span>
          </h1>
          <p className="intro">
            A new skill. A side project. That thing you’ve always wanted to try.
            Let’s find your way into it.
          </p>
        </div>

        <div className="home-play-zone">
          <HomeGoalEntry forceNewGoal={forceNewGoal} />
        </div>
      </section>

      <footer className="home-footer">
        <div><span className="step-icon"><LightbulbIcon size={24} weight="duotone" aria-hidden="true" /></span><p><strong>Bring an idea</strong><span>Start wherever curiosity takes you.</span></p></div>
        <div><span className="step-icon"><CompassIcon size={24} weight="duotone" aria-hidden="true" /></span><p><strong>Find your direction</strong><span>A few questions to make it yours.</span></p></div>
        <div><span className="step-icon"><PlantIcon size={24} weight="duotone" aria-hidden="true" /></span><p><strong>Grow at your pace</strong><span>Small steps. Something to show for it.</span></p></div>
      </footer>
    </main>
  );
}
