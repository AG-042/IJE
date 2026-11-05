import {
  authenticatedBackendFetch,
  responseFromBackend,
  unauthenticatedResponse,
} from "../../../_lib/backend";

export async function GET(request, { params }) {
  const { goalId } = await params;
  const version = new URL(request.url).searchParams.get("version");
  const query = version ? `?version=${encodeURIComponent(version)}` : "";
  const response = await authenticatedBackendFetch(
    `/api/v1/goals/${encodeURIComponent(goalId)}/curriculum/${query}`,
  );
  if (!response) return unauthenticatedResponse();
  return responseFromBackend(response);
}
