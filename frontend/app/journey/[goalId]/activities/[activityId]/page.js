import ActivityWorkspace from "./activity-workspace";

export const metadata = {
  title: "Activity | IJE",
  description: "Work through the next step in your IJE journey.",
};

export default async function ActivityPage({ params, searchParams }) {
  const { goalId, activityId } = await params;
  const query = await searchParams;
  return <ActivityWorkspace key={`${goalId}/${activityId}`} goalId={goalId} activityId={activityId} startOnArrival={query?.start === "1"} />;
}
