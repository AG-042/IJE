import { describe, expect, it, vi } from "vitest";

import {
  createLessonRequestId,
  generateJourneyLesson,
  loadJourney,
  loadJourneyActivity,
  mapJourneyActivityFromApi,
  mapJourneyFromApi,
  updateJourneyProgress,
} from "./journey-provider";

const HEADER = {
  plan_id: "plan-1",
  version_id: "version-1",
  version_number: 1,
  title: "Ship your website",
  summary: "A practical route",
  estimated_duration_weeks: 2,
  learning_outcomes: ["Publish a site"],
  progress: { completed_activities: 1, total_activities: 2, percent_complete: 50, is_complete: false, current_activity_id: "activity-2" },
};

const ACTIVITY = {
  id: "activity-2",
  key: "publish",
  position: 2,
  kind: "project",
  title: "Publish the site",
  objective: "Deploy the project",
  estimated_minutes: 45,
  progress: { status: "in_progress", percent_complete: 0, is_current: true, started_at: "2026-11-05T10:00:00Z", completed_at: null },
};

const JOURNEY_PAYLOAD = {
  goal_id: "goal-1",
  journey: {
    ...HEADER,
    milestones: [{ id: "milestone-1", key: "ship", position: 1, title: "Ship it", objective: "Go live", activities: [ACTIVITY] }],
  },
};

const DETAIL_PAYLOAD = {
  goal_id: "goal-1",
  journey: HEADER,
  milestone: { id: "milestone-1", key: "ship", position: 1, title: "Ship it", objective: "Go live" },
  activity: {
    ...ACTIVITY,
    instructions: "Connect the repository.",
    expected_evidence: [{ key: "url", kind: "artifact", description: "A live URL", success_criteria: ["Loads"] }],
    exercises: [{ id: "exercise-1", key: "check", position: 1, title: "Check it", instructions: "Open the URL", evidence_keys: ["url"], rubric: [{ key: "works", label: "Works", description: "It loads", evidence_key: "url", weight_percent: 100 }], max_attempts: 3 }],
    lesson: { available: true, content: "## Make the first move", schema_version: "1.0", generated_at: "2026-11-06T10:00:00Z" },
    resources: [{ id: "resource-1", title: "Deployment guide", url: "https://example.com/guide", source_name: "Example Docs", description: "A verified guide", position: 1, verified_at: "2026-11-06T09:00:00Z" }],
  },
  navigation: { previous_activity_id: "activity-1", next_activity_id: null, activity_number: 2, total_activities: 2 },
};

describe("journey provider", () => {
  it("maps journey summaries, activity progress, evidence, and navigation", () => {
    const journey = mapJourneyFromApi(JOURNEY_PAYLOAD);
    const detail = mapJourneyActivityFromApi(DETAIL_PAYLOAD);

    expect(journey.progress.currentActivityId).toBe("activity-2");
    expect(journey.milestones[0].activities[0].progress.isCurrent).toBe(true);
    expect(detail.activity.expectedEvidence[0].successCriteria).toEqual(["Loads"]);
    expect(detail.activity.exercises[0].rubric[0].weightPercent).toBe(100);
    expect(detail.activity.lesson.content).toContain("Make the first move");
    expect(detail.activity.resources[0].sourceName).toBe("Example Docs");
    expect(detail.navigation.previousActivityId).toBe("activity-1");
  });

  it("maps load, detail, and progress requests exactly", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) =>
      new Response(JSON.stringify(url.includes("activities") ? DETAIL_PAYLOAD : JOURNEY_PAYLOAD), { status: 200, headers: { "Content-Type": "application/json" } }),
    );

    await loadJourney("goal-1");
    expect(fetchMock).toHaveBeenLastCalledWith("/api/goals/goal-1/journey", { cache: "no-store" });
    await loadJourneyActivity("goal-1", "activity-2");
    expect(fetchMock).toHaveBeenLastCalledWith("/api/goals/goal-1/journey/activities/activity-2", { cache: "no-store" });
    await updateJourneyProgress("goal-1", "activity-2", "complete");
    const call = fetchMock.mock.calls.at(-1);
    expect(call[0]).toContain("/progress");
    expect(JSON.parse(call[1].body)).toEqual({ action: "complete" });
    await generateJourneyLesson("goal-1", "activity-2", "request-1");
    const lessonCall = fetchMock.mock.calls.at(-1);
    expect(lessonCall[0]).toContain("/lesson/generate");
    expect(JSON.parse(lessonCall[1].body)).toEqual({ request_id: "request-1" });
    fetchMock.mockRestore();
  });

  it("creates stable-shaped lesson request IDs", () => {
    expect(createLessonRequestId()).toEqual(expect.any(String));
  });

  it("preserves stable API error codes", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: "journey_not_ready", message: "Activate a plan.", details: {} } }), { status: 409, headers: { "Content-Type": "application/json" } }));
    await expect(loadJourney("goal-1")).rejects.toMatchObject({ code: "journey_not_ready", status: 409, message: "Activate a plan." });
    vi.restoreAllMocks();
  });
});

export { DETAIL_PAYLOAD, JOURNEY_PAYLOAD };
