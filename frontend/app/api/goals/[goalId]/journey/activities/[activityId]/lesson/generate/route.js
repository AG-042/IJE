import {
  authenticatedBackendFetch,
  rejectCrossSite,
  responseFromBackend,
  unauthenticatedResponse,
} from "../../../../../../../_lib/backend";

export async function POST(request, { params }) {
  const rejected = rejectCrossSite(request);
  if (rejected) return rejected;
  const { goalId, activityId } = await params;
  const body = await request.json();
  const response = await authenticatedBackendFetch(
    `/api/v1/goals/${encodeURIComponent(goalId)}/journey/activities/${encodeURIComponent(activityId)}/lesson/generate/`,
    { method: "POST", body: JSON.stringify(body) },
  );
  if (!response) return unauthenticatedResponse();
  return responseFromBackend(response);
}
