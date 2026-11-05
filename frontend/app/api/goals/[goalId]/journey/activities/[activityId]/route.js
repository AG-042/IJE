import {
  authenticatedBackendFetch,
  responseFromBackend,
  unauthenticatedResponse,
} from "../../../../../_lib/backend";

export async function GET(_request, { params }) {
  const { goalId, activityId } = await params;
  const response = await authenticatedBackendFetch(
    `/api/v1/goals/${encodeURIComponent(goalId)}/journey/activities/${encodeURIComponent(activityId)}/`,
  );
  if (!response) return unauthenticatedResponse();
  return responseFromBackend(response);
}
