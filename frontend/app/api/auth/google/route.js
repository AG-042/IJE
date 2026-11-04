import {
  backendFetch,
  readJson,
  rejectCrossSite,
  responseFromBackend,
  setAuthCookies,
} from "../../_lib/backend";

export async function POST(request) {
  const rejected = rejectCrossSite(request);
  if (rejected) return rejected;
  const body = await request.json();
  const response = await backendFetch("/api/v1/auth/google/", {
    method: "POST",
    body: JSON.stringify({ credential: body.credential }),
  });
  if (!response.ok) return responseFromBackend(response);
  const payload = await readJson(response);
  await setAuthCookies(payload);
  return Response.json(payload.user, { status: response.status });
}
