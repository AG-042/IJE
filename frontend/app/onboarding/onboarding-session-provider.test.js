import { afterEach, describe, expect, it, vi } from "vitest";

import { loadOnboardingSession, saveOnboardingSession } from "./onboarding-session-provider";

const SESSION = {
  goalId: "86a96755-a903-460c-9bb2-8ce45cfca013",
  goalStatus: "clarifying",
  clientDraftId: "0d58fa51-373b-469c-a40f-1da706e21f00",
  goal: "I want to learn data analysis for clearer reports",
  responses: [{
    questionKey: "starting_point",
    question: "Where are you starting from?",
    answer: "Brand new",
    choice: "brand_new",
    questionDefinition: {
      key: "starting_point",
      prompt: "Where are you starting from?",
      hint: "No judgment here.",
      options: [{ value: "brand_new", label: "Brand new" }],
    },
  }],
  currentStep: 1,
  state: "awaiting",
  interpretation: {
    desiredOutcome: "Create clearer reports",
    skillArea: "Data analysis",
    startingPoint: "Brand new",
    timeAvailable: null,
    preferredApproach: null,
    constraints: [],
    deadline: null,
  },
  missingFields: ["time_available"],
  currentQuestion: {
    key: "time_available",
    prompt: "How much time is available?",
    hint: "Choose a sustainable rhythm.",
    options: [],
  },
};

function apiSession() {
  return {
    goal_id: SESSION.goalId,
    goal_status: SESSION.goalStatus,
    client_draft_id: SESSION.clientDraftId,
    goal: SESSION.goal,
    responses: [{
      question_key: "starting_point",
      question: "Where are you starting from?",
      answer: "Brand new",
      choice: "brand_new",
      question_definition: SESSION.responses[0].questionDefinition,
    }],
    current_step: 1,
    state: "awaiting",
    interpretation: {
      desired_outcome: "Create clearer reports",
      skill_area: "Data analysis",
      starting_point: "Brand new",
      time_available: null,
      preferred_approach: null,
      constraints: [],
      deadline: null,
    },
    missing_fields: ["time_available"],
    current_question: SESSION.currentQuestion,
  };
}

afterEach(() => vi.unstubAllGlobals());

describe("onboarding session provider", () => {
  it("loads and maps a saved Django snapshot", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(apiSession()), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(loadOnboardingSession()).resolves.toEqual(SESSION);
    expect(fetchMock).toHaveBeenCalledWith("/api/onboarding/session", { cache: "no-store" });
  });

  it("can load one specific saved goal", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(apiSession()), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }));
    vi.stubGlobal("fetch", fetchMock);

    await loadOnboardingSession("goal with spaces");

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/onboarding/session?goal=goal%20with%20spaces",
      { cache: "no-store" },
    );
  });

  it("sends the full snapshot with a stable client draft ID", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(apiSession()), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }));
    vi.stubGlobal("fetch", fetchMock);

    await saveOnboardingSession(SESSION);

    expect(fetchMock).toHaveBeenCalledWith("/api/onboarding/session", expect.objectContaining({ method: "PUT" }));
    const payload = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(payload.client_draft_id).toBe(SESSION.clientDraftId);
    expect(payload.responses[0]).toMatchObject({
      question_key: "starting_point",
      answer: "Brand new",
      question_definition: SESSION.responses[0].questionDefinition,
    });
    expect(payload.interpretation.desired_outcome).toBe("Create clearer reports");
  });

  it("returns no session for the backend's empty response", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 204 })));
    await expect(loadOnboardingSession()).resolves.toBeNull();
  });
});
