import {
  authenticatedBackendFetch,
  rejectCrossSite,
  responseFromBackend,
  unauthenticatedResponse,
} from "../../../../../../_lib/backend";

export async function POST(request, { params }) {
  const rejected = rejectCrossSite(request);
  if (rejected) return rejected;
  const { goalId, versionId } = await params;
  const response = await authenticatedBackendFetch(
    `/api/v1/goals/${encodeURIComponent(goalId)}/curriculum/versions/${encodeURIComponent(versionId)}/activate/`,
    { method: "POST", body: JSON.stringify({}) },
  );
  if (!response) return unauthenticatedResponse();
  return responseFromBackend(response);
}
