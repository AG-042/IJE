import {
  authenticatedBackendFetch,
  responseFromBackend,
  unauthenticatedResponse,
} from "../_lib/backend";

export async function GET() {
  const response = await authenticatedBackendFetch("/api/v1/goals/");
  if (!response) return unauthenticatedResponse();
  return responseFromBackend(response);
}
