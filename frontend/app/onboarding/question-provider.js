const FOLLOW_UP_QUESTIONS = [
  {
    key: "starting_point",
    prompt: "Where are you starting from?",
    hint: "No judgment here — this just helps us find the right first step.",
    options: [
      { value: "brand_new", label: "Brand new" },
      { value: "tried_basics", label: "I’ve tried the basics" },
      { value: "some_experience", label: "I have some experience" },
      { value: "leveling_up", label: "I’m ready to level up" },
    ],
  },
  {
    key: "learning_rhythm",
    prompt: "What kind of rhythm fits your life?",
    hint: "Pick a starting pace, or tell us about a deadline or constraint.",
    options: [
      { value: "daily_moments", label: "15–20 min a day" },
      { value: "few_sessions", label: "A few sessions a week" },
      { value: "weekend_focus", label: "Weekend deep dives" },
      { value: "flexible", label: "Keep it flexible" },
    ],
  },
];

const QUESTION_DELAY_MS = 450;

function wait(milliseconds) {
  return new Promise((resolve) => window.setTimeout(resolve, milliseconds));
}

export async function getNextOnboardingStep({ goal, responses }) {
  if (!goal?.trim()) {
    throw new Error("A learning goal is required before continuing.");
  }

  await wait(QUESTION_DELAY_MS);

  const nextQuestion = FOLLOW_UP_QUESTIONS[responses.length];

  if (nextQuestion) {
    return { type: "question", question: nextQuestion };
  }

  return {
    type: "complete",
    summary: {
      goal: goal.trim(),
      responses,
    },
  };
}

export { FOLLOW_UP_QUESTIONS };
