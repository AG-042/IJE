import { afterEach, describe, expect, it, vi } from "vitest";

import {
  getCurrentUser,
  registerWithPassword,
  signInWithGoogle,
  signInWithPassword,
  signOut,
} from "./auth-client";

afterEach(() => vi.unstubAllGlobals());

describe("authentication client", () => {
  it("maps password, registration, Google, and logout requests to same-origin routes", async () => {
    const fetchMock = vi.fn(async (path) => new Response(
      path.endsWith("logout") ? null : JSON.stringify({ email: "learner@example.com" }),
      { status: path.endsWith("logout") ? 204 : 200, headers: { "Content-Type": "application/json" } },
    ));
    vi.stubGlobal("fetch", fetchMock);

    await signInWithPassword({ email: "learner@example.com", password: "a secure password" });
    await registerWithPassword({ email: "new@example.com", password: "a secure password", firstName: "New" });
    await signInWithGoogle("google-id-token");
    await signOut();

    expect(fetchMock.mock.calls.map(([path]) => path)).toEqual([
      "/api/auth/login",
      "/api/auth/register",
      "/api/auth/google",
      "/api/auth/logout",
    ]);
    expect(JSON.parse(fetchMock.mock.calls[2][1].body)).toEqual({ credential: "google-id-token" });
  });

  it("treats an unauthenticated session as signed out", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      error: { code: "not_authenticated", message: "Sign in to continue.", details: {} },
    }), { status: 401, headers: { "Content-Type": "application/json" } })));

    await expect(getCurrentUser()).resolves.toBeNull();
  });

  it("preserves the standard error details for the dialog", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      error: {
        code: "validation_error",
        message: "Request validation failed.",
        details: { email: ["Enter a valid email address."] },
      },
    }), { status: 400, headers: { "Content-Type": "application/json" } })));

    await expect(signInWithPassword({ email: "bad", password: "short" })).rejects.toMatchObject({
      code: "validation_error",
      details: { email: ["Enter a valid email address."] },
      status: 400,
    });
  });
});
