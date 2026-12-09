import "server-only";

import { cookies } from "next/headers";

const ACCESS_COOKIE = "ije_access";
const REFRESH_COOKIE = "ije_refresh";
const ACCESS_MAX_AGE = 15 * 60;
const REFRESH_MAX_AGE = 7 * 24 * 60 * 60;

function backendUrl() {
  const url = process.env.DJANGO_API_BASE_URL
    || (process.env.VERCEL === "1" ? "" : (
      process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000"
    ));
  if (!url) throw new Error("Django service URL is not configured.");
  return url.replace(/\/$/, "");
}

function cookieOptions(maxAge) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge,
  };
}

export function rejectCrossSite(request) {
  const origin = request.headers.get("origin");
  if (!origin || origin === new URL(request.url).origin) return null;
  return Response.json(
    { error: { code: "forbidden", message: "Cross-site request rejected.", details: {} } },
    { status: 403 },
  );
}

export async function backendFetch(path, init = {}) {
  try {
    return await fetch(`${backendUrl()}${path}`, {
      ...init,
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        ...init.headers,
      },
    });
  } catch {
    return Response.json(
      {
        error: {
          code: "api_unavailable",
          message: "The IJE service is temporarily unavailable. Please try again.",
          details: {},
        },
      },
      { status: 503 },
    );
  }
}

export async function readJson(response) {
  if (response.status === 204) return null;
  try {
    return await response.json();
  } catch {
    return { error: { code: "invalid_response", message: "The server returned an unreadable response.", details: {} } };
  }
}

export async function responseFromBackend(response) {
  const payload = await readJson(response);
  if (response.status === 204) return new Response(null, { status: 204 });
  return Response.json(payload, { status: response.status });
}

export async function setAuthCookies({ access, refresh }) {
  const cookieStore = await cookies();
  cookieStore.set(ACCESS_COOKIE, access, cookieOptions(ACCESS_MAX_AGE));
  if (refresh) cookieStore.set(REFRESH_COOKIE, refresh, cookieOptions(REFRESH_MAX_AGE));
}

export async function clearAuthCookies() {
  const cookieStore = await cookies();
  cookieStore.delete(ACCESS_COOKIE);
  cookieStore.delete(REFRESH_COOKIE);
}

async function refreshAccessToken(cookieStore) {
  const refresh = cookieStore.get(REFRESH_COOKIE)?.value;
  if (!refresh) return null;
  const response = await backendFetch("/api/v1/auth/token/refresh/", {
    method: "POST",
    body: JSON.stringify({ refresh }),
  });
  if (!response.ok) return null;
  const tokens = await readJson(response);
  cookieStore.set(ACCESS_COOKIE, tokens.access, cookieOptions(ACCESS_MAX_AGE));
  if (tokens.refresh) {
    cookieStore.set(REFRESH_COOKIE, tokens.refresh, cookieOptions(REFRESH_MAX_AGE));
  }
  return tokens.access;
}

export async function authenticatedBackendFetch(path, init = {}) {
  const cookieStore = await cookies();
  let access = cookieStore.get(ACCESS_COOKIE)?.value;
  if (!access) access = await refreshAccessToken(cookieStore);
  if (!access) return null;

  let response = await backendFetch(path, {
    ...init,
    headers: { ...init.headers, Authorization: `Bearer ${access}` },
  });
  if (response.status !== 401) return response;

  access = await refreshAccessToken(cookieStore);
  if (!access) {
    await clearAuthCookies();
    return null;
  }
  response = await backendFetch(path, {
    ...init,
    headers: { ...init.headers, Authorization: `Bearer ${access}` },
  });
  return response;
}

export function unauthenticatedResponse() {
  return Response.json(
    { error: { code: "not_authenticated", message: "Sign in to continue.", details: {} } },
    { status: 401 },
  );
}
