async function request(path, body) {
  const response = await fetch(path, {
    method: body === undefined ? "GET" : "POST",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (response.status === 204) return null;
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(payload?.error?.message || "Authentication failed. Please try again.");
    error.code = payload?.error?.code || "authentication_failed";
    error.details = payload?.error?.details || {};
    error.status = response.status;
    throw error;
  }
  return payload;
}

export async function getCurrentUser() {
  try {
    return await request("/api/auth/session");
  } catch (error) {
    if (error.status === 401) return null;
    throw error;
  }
}

export function signInWithPassword({ email, password }) {
  return request("/api/auth/login", { email, password });
}

export function registerWithPassword({ email, password, firstName, inviteCode, pilotTermsVersion, pilotAgeConfirmed }) {
  return request("/api/auth/register", { email, password, firstName, inviteCode, pilotTermsVersion, pilotAgeConfirmed });
}

export function signInWithGoogle(credential) {
  return request("/api/auth/google", { credential });
}

export function signOut() {
  return request("/api/auth/logout", {});
}
