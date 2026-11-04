import {
  authenticatedBackendFetch,
  responseFromBackend,
  unauthenticatedResponse,
} from "../../_lib/backend";

export async function GET() {
  const response = await authenticatedBackendFetch("/api/v1/me/");
  if (!response) return unauthenticatedResponse();
  return responseFromBackend(response);
}
