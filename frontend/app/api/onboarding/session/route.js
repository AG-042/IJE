import {
  authenticatedBackendFetch,
  rejectCrossSite,
  responseFromBackend,
  unauthenticatedResponse,
} from "../../_lib/backend";

export async function GET(request) {
  const goal = new URL(request.url).searchParams.get("goal");
  const query = goal ? `?goal=${encodeURIComponent(goal)}` : "";
  const response = await authenticatedBackendFetch(`/api/v1/onboarding/session/${query}`);
  if (!response) return unauthenticatedResponse();
  return responseFromBackend(response);
}

export async function PUT(request) {
  const rejected = rejectCrossSite(request);
  if (rejected) return rejected;
  const body = await request.json();
  const response = await authenticatedBackendFetch("/api/v1/onboarding/session/", {
    method: "PUT",
    body: JSON.stringify(body),
  });
  if (!response) return unauthenticatedResponse();
  return responseFromBackend(response);
}
