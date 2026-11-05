import {
  authenticatedBackendFetch,
  rejectCrossSite,
  responseFromBackend,
  unauthenticatedResponse,
} from "../../../../_lib/backend";

export async function POST(request, { params }) {
  const rejected = rejectCrossSite(request);
  if (rejected) return rejected;
  const { goalId } = await params;
  const body = await request.json();
  const response = await authenticatedBackendFetch(
    `/api/v1/goals/${encodeURIComponent(goalId)}/curriculum/generate/`,
    { method: "POST", body: JSON.stringify(body) },
  );
  if (!response) return unauthenticatedResponse();
  return responseFromBackend(response);
}
