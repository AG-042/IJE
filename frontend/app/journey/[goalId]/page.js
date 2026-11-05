import JourneyWorkspace from "./journey-workspace";

export const metadata = {
  title: "Your journey | IJE",
  description: "Follow your active IJE game plan and see what comes next.",
};

export default async function JourneyPage({ params }) {
  const { goalId } = await params;
  return <JourneyWorkspace goalId={goalId} />;
}
