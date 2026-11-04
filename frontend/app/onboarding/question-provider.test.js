import { afterEach, describe, expect, it, vi } from "vitest";

import { getNextOnboardingStep, OnboardingProviderError } from "./question-provider";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("getNextOnboardingStep", () => {
  it("maps the browser request and structured API response", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        type: "question",
        interpretation: {
          desired_outcome: "Build a dashboard",
          skill_area: "Data analysis",
          starting_point: "Spreadsheet basics",
          time_available: null,
          preferred_approach: "Projects",
          constraints: ["Use free tools"],
          deadline: "2027-02-01",
        },
        missing_fields: ["time_available"],
        applicable_response_keys: ["starting_point"],
        question: {
          key: "time_available",
          prompt: "How much time can you make?",
          hint: "A rough estimate is enough.",
          options: [{ value: "weekends", label: "Weekends" }],
        },
      }),
    }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await getNextOnboardingStep({
      goal: "I want to build a dashboard for work",
      responses: [{
        questionKey: "starting_point",
        question: "Where are you starting?",
        answer: "Spreadsheet basics",
        choice: "basics",
      }],
      currentStep: 1,
    });

    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8000/api/v1/onboarding/interpret/",
      expect.objectContaining({ method: "POST", headers: { "Content-Type": "application/json" } }),
    );
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      goal: "I want to build a dashboard for work",
      responses: [{
        question_key: "starting_point",
        question: "Where are you starting?",
        answer: "Spreadsheet basics",
        choice: "basics",
      }],
      current_step: 1,
    });
    expect(result).toMatchObject({
      type: "question",
      missingFields: ["time_available"],
      applicableResponseKeys: ["starting_point"],
      interpretation: {
        desiredOutcome: "Build a dashboard",
        skillArea: "Data analysis",
        preferredApproach: "Projects",
        constraints: ["Use free tools"],
        deadline: "2027-02-01",
      },
    });
  });

  it("surfaces the standard API error envelope", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: false,
      status: 503,
      json: async () => ({ error: { code: "provider_timeout", message: "The interpretation service timed out." } }),
    })));

    await expect(getNextOnboardingStep({ goal: "A sufficiently detailed learning goal", responses: [], currentStep: 0 }))
      .rejects.toMatchObject({
        name: "OnboardingProviderError",
        code: "provider_timeout",
        status: 503,
        message: "The interpretation service timed out.",
      });
  });

  it("returns a stable connection error without exposing browser credentials", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("offline"); }));

    await expect(getNextOnboardingStep({ goal: "A sufficiently detailed learning goal", responses: [], currentStep: 0 }))
      .rejects.toBeInstanceOf(OnboardingProviderError);
  });
});
