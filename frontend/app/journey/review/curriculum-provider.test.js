import { describe, expect, it, vi } from "vitest";

import {
  activateCurriculum,
  generateCurriculum,
  loadCurriculum,
  mapCurriculumFromApi,
} from "./curriculum-provider";

const API_PAYLOAD = {
  goal_id: "goal-1",
  plan: {
    id: "plan-1",
    title: "Data route",
    summary: "A useful route",
    active_version_id: null,
    versions: [{ id: "version-1", version_number: 1, status: "draft", title: "Data route", change_request: null, created_at: "2026-11-04T10:00:00Z", published_at: null }],
    selected_version: {
      id: "version-1",
      version_number: 1,
      status: "draft",
      title: "Data route",
      summary: "A useful route",
      estimated_duration_weeks: 4,
      learning_outcomes: ["Build a dashboard"],
      schema_version: "1.0",
      base_version_id: null,
      change_request: null,
      created_at: "2026-11-04T10:00:00Z",
      published_at: null,
      milestones: [{
        id: "milestone-1",
        key: "foundation",
        position: 1,
        title: "Foundation",
        objective: "Learn the essentials",
        activities: [{
          id: "activity-1",
          key: "first-practice",
          position: 1,
          kind: "practice",
          title: "Try an analysis",
          objective: "Apply one technique",
          instructions: "Complete the practice",
          estimated_minutes: 45,
          expected_evidence: [{ key: "artifact", kind: "artifact", description: "A chart", success_criteria: ["Readable"] }],
          resource_searches: [{ key: "guide", position: 1, title: "A guide", purpose: "Explain the technique", search_query: "data guide", preferred_formats: ["article"], selection_criteria: ["Accurate"] }],
          exercises: [{ id: "exercise-1", key: "practice-exercise", position: 1, title: "Create a chart", instructions: "Make it", evidence_keys: ["artifact"], rubric: [{ key: "clear", label: "Clarity", description: "Readable chart", evidence_key: "artifact", weight_percent: 100 }], max_attempts: 3 }],
        }],
      }],
    },
  },
};

describe("curriculum provider", () => {
  it("maps the nested Django response to browser-friendly fields", () => {
    const mapped = mapCurriculumFromApi(API_PAYLOAD);
    const activity = mapped.plan.selectedVersion.milestones[0].activities[0];
    expect(mapped.goalId).toBe("goal-1");
    expect(mapped.plan.selectedVersion.estimatedDurationWeeks).toBe(4);
    expect(activity.estimatedMinutes).toBe(45);
    expect(activity.expectedEvidence[0].successCriteria).toEqual(["Readable"]);
    expect(activity.resourceSearches[0].preferredFormats).toEqual(["article"]);
    expect(activity.exercises[0].rubric[0].weightPercent).toBe(100);
  });

  it("maps load, generate, and activation requests exactly", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      new Response(JSON.stringify(API_PAYLOAD), { status: 200, headers: { "Content-Type": "application/json" } }),
    );
    await loadCurriculum("goal-1", "version-1");
    expect(fetchMock).toHaveBeenLastCalledWith("/api/goals/goal-1/curriculum?version=version-1", { cache: "no-store" });

    await generateCurriculum("goal-1", { requestId: "request-1", baseVersionId: "version-1", changeRequest: "More projects" });
    const generateBody = JSON.parse(fetchMock.mock.calls.at(-1)[1].body);
    expect(generateBody).toEqual({ request_id: "request-1", base_version_id: "version-1", change_request: "More projects" });

    await activateCurriculum("goal-1", "version-1");
    expect(fetchMock.mock.calls.at(-1)[0]).toContain("/versions/version-1/activate");
    fetchMock.mockRestore();
  });
});

export { API_PAYLOAD };
