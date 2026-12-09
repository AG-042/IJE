import Link from "next/link";

import { CompassIcon, LightbulbIcon, PlantIcon } from "./components/icons";
import ThemeSelect from "./components/theme-select";
import HomeGoalEntry from "./home-goal-entry";

const steps = [
  { title: "Set a goal", detail: "Tell IJE what you’d like to do.", Icon: LightbulbIcon },
  { title: "Shape a plan", detail: "Make it fit your interests, time, and level.", Icon: CompassIcon },
  { title: "Learn by doing", detail: "Work through practical activities at your pace.", Icon: PlantIcon },
];

export default async function Home({ searchParams }) {
  const params = await searchParams;
  const forceNewGoal = params?.new === "1";

  return (
    <main className="playground-home">
      <nav className="home-nav" aria-label="Primary navigation">
        <Link className="wordmark" href="/" aria-label="IJE home">
          IJE<span className="wordmark-dot">.</span>
        </Link>
        <div className="home-nav-actions">
          <span className="home-nav-caption">YOUR LEARNING STUDIO</span>
          <ThemeSelect />
        </div>
      </nav>

      <section className="playground-hero" aria-labelledby="landing-title">
        <div className="hero-copy">
          <p className="eyebrow"><span className="eyebrow-dot" /> Learn with direction</p>
          <h1 id="landing-title">Learn something.<br /><span>Make it yours.</span></h1>
          <p className="intro">
            Start with what you want to do. IJE turns it into a learning plan that
            fits your time and shows you what to try next.
          </p>
        </div>

        <div className="home-play-zone">
          <HomeGoalEntry forceNewGoal={forceNewGoal} />
        </div>
      </section>

      <ol className="home-footer" aria-label="How IJE works">
        {steps.map(({ title, detail, Icon }, index) => (
          <li key={title}>
            <span className="step-icon"><Icon size={22} weight="duotone" aria-hidden="true" /></span>
            <div><span className="home-step-number" aria-hidden="true">0{index + 1}</span><strong>{title}</strong><p>{detail}</p></div>
          </li>
        ))}
      </ol>
    </main>
  );
}
