import { RoutedJourneyReview } from "./journey-review";

export const metadata = {
  title: "Review your game plan | IJE",
  description: "Review, adjust, and approve your personalized IJE learning route.",
};

export default async function JourneyReviewPage({ searchParams }) {
  const params = await searchParams;
  const goalId = typeof params?.goal === "string" ? params.goal : "";
  const startGeneration = params?.start === "1";
  return <RoutedJourneyReview goalId={goalId} startGeneration={startGeneration} />;
}
