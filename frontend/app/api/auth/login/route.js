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
  const tokenResponse = await backendFetch("/api/v1/auth/token/", {
    method: "POST",
    body: JSON.stringify({ email: body.email, password: body.password }),
  });
  if (!tokenResponse.ok) return responseFromBackend(tokenResponse);
  const tokens = await readJson(tokenResponse);
  await setAuthCookies(tokens);
  const userResponse = await backendFetch("/api/v1/me/", {
    headers: { Authorization: `Bearer ${tokens.access}` },
  });
  return responseFromBackend(userResponse);
}
