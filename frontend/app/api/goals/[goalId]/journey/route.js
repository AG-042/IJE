import {
  authenticatedBackendFetch,
  responseFromBackend,
  unauthenticatedResponse,
} from "../../../_lib/backend";

export async function GET(_request, { params }) {
  const { goalId } = await params;
  const response = await authenticatedBackendFetch(
    `/api/v1/goals/${encodeURIComponent(goalId)}/journey/`,
  );
  if (!response) return unauthenticatedResponse();
  return responseFromBackend(response);
}
