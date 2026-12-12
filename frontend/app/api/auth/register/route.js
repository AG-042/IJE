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
  const registration = await backendFetch("/api/v1/auth/register/", {
    method: "POST",
    body: JSON.stringify({
      email: body.email,
      password: body.password,
      first_name: body.firstName || "",
      last_name: body.lastName || "",
      invite_code: body.inviteCode || undefined,
      pilot_terms_version: body.pilotTermsVersion || undefined,
      pilot_age_confirmed: body.pilotAgeConfirmed === true ? true : undefined,
    }),
  });
  if (!registration.ok) return responseFromBackend(registration);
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
