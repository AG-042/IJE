import { describe, expect, it, vi } from "vitest";

import { loadGoalLibrary, mapGoalLibraryFromApi } from "./journeys-provider";

const PAYLOAD = {
  goals: [{
    goal_id: "goal-1",
    title: "Learn pottery",
    description: "Make a useful breakfast bowl",
    skill_area: "Pottery",
    status: "planned",
    created_at: "2026-11-01T10:00:00Z",
    updated_at: "2026-11-06T10:00:00Z",
    journey: {
      plan_id: "plan-1",
      version_id: "version-1",
      title: "Make your first bowl",
      summary: "A practical pottery route.",
      progress: { completed_activities: 2, total_activities: 4, percent_complete: 50, is_complete: false, last_accessed_at: "2026-11-06T09:00:00Z" },
    },
  }],
};

describe("journeys provider", () => {
  it("maps all goal and active journey fields", () => {
    const goals = mapGoalLibraryFromApi(PAYLOAD);
    expect(goals[0]).toMatchObject({ goalId: "goal-1", skillArea: "Pottery", status: "planned" });
    expect(goals[0].journey.progress).toMatchObject({ completedActivities: 2, totalActivities: 4, percentComplete: 50 });
  });

  it("loads the authenticated goal library without caching", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(new Response(JSON.stringify(PAYLOAD), { status: 200, headers: { "Content-Type": "application/json" } }));
    await expect(loadGoalLibrary()).resolves.toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledWith("/api/goals", { cache: "no-store" });
    fetchMock.mockRestore();
  });

  it("preserves stable API errors", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: "not_authenticated", message: "Sign in." } }), { status: 401, headers: { "Content-Type": "application/json" } }));
    await expect(loadGoalLibrary()).rejects.toMatchObject({ code: "not_authenticated", status: 401 });
    vi.restoreAllMocks();
  });
});

export { PAYLOAD };
