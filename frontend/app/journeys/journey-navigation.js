export function journeyState(goal) {
  if (goal.status === "archived") return "archived";
  if (goal.journey?.progress.isComplete) return "complete";
  if (goal.journey) return "active";
  if (goal.status === "ready" || goal.status === "planned") return "ready";
  return "shaping";
}

export function goalAction(goal, state = journeyState(goal)) {
  if (state === "archived") return { href: `/onboarding?goal=${encodeURIComponent(goal.description)}`, label: "Restart this idea" };
  if (goal.journey) return { href: `/journey/${encodeURIComponent(goal.goalId)}`, label: state === "complete" ? "Revisit journey" : "Continue journey" };
  if (state === "ready") return { href: `/journey/review?goal=${encodeURIComponent(goal.goalId)}&start=1`, label: "Create game plan" };
  return { href: `/onboarding?resume=${encodeURIComponent(goal.goalId)}`, label: "Continue shaping" };
}
