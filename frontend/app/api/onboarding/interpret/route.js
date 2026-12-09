import { backendFetch, rejectCrossSite, responseFromBackend } from "../../_lib/backend";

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

  return responseFromBackend(await backendFetch("/api/v1/onboarding/interpret/", {
    method: "POST",
    body: JSON.stringify(body),
  }));
}
