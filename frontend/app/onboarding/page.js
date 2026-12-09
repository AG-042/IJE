import GoalOnboarding from "./goal-onboarding";

export const metadata = {
  title: "Shape your learning goal | IJE",
  description: "Turn a learning goal into a clear direction with IJE.",
};

export default async function OnboardingPage({ searchParams }) {
  const params = await searchParams;
  const initialGoal = typeof params?.goal === "string" ? params.goal.slice(0, 600) : "";
  const resumeGoalId = typeof params?.resume === "string" ? params.resume : null;

  return <GoalOnboarding initialGoal={initialGoal} resumeGoalId={resumeGoalId} />;
}
