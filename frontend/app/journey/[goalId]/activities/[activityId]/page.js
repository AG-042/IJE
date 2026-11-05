import ActivityWorkspace from "./activity-workspace";

export const metadata = {
  title: "Activity | IJE",
  description: "Work through the next step in your IJE journey.",
};

export default async function ActivityPage({ params }) {
  const { goalId, activityId } = await params;
  return <ActivityWorkspace goalId={goalId} activityId={activityId} />;
}
