import { authenticatedBackendFetch, backendFetch, rejectCrossSite, responseFromBackend, unauthenticatedResponse } from "../../_lib/backend";

export async function POST(request) {
  const rejected = rejectCrossSite(request);
  if (rejected) return rejected;

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json(
      { error: { code: "validation_error", message: "Send a valid JSON goal.", details: {} } },
      { status: 400 },
    );
  }

  const send = process.env.IJE_INVITE_ONLY === "1" ? authenticatedBackendFetch : backendFetch;
  const result = await send("/api/v1/onboarding/interpret/", {
    method: "POST",
    body: JSON.stringify(body),
  });
  return result ? responseFromBackend(result) : unauthenticatedResponse();
}
