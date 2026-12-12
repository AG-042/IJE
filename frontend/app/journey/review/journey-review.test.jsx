import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { describe, expect, it, vi } from "vitest";

import JourneyReview from "./journey-review";

const CURRICULUM = {
  goalId: "goal-1",
  plan: {
    id: "plan-1",
    title: "Data route",
    summary: "A useful route",
    activeVersionId: null,
    versions: [{ id: "version-1", versionNumber: 1, status: "draft", title: "Data route", changeRequest: null }],
    selectedVersion: {
      id: "version-1",
      versionNumber: 1,
      status: "draft",
      title: "Data route",
      summary: "A useful route",
      estimatedDurationWeeks: 4,
      learningOutcomes: ["Build a dashboard"],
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
          estimatedMinutes: 45,
          expectedEvidence: [{ key: "artifact", description: "A chart", successCriteria: ["Readable"] }],
          resourceSearches: [{ key: "guide", title: "A guide", purpose: "Explain the technique" }],
          exercises: [{ key: "practice-exercise", title: "Create a chart", instructions: "Make it", rubric: [{ key: "clear", label: "Clarity", description: "Readable chart", weightPercent: 100 }] }],
        }],
      }],
    },
  },
};

function missingError() {
  const error = new Error("No plan yet");
  error.status = 404;
  return error;
}

function createProvider(overrides = {}) {
  return {
    activate: vi.fn(async () => ({ ...CURRICULUM, plan: { ...CURRICULUM.plan, activeVersionId: "version-1", selectedVersion: { ...CURRICULUM.plan.selectedVersion, status: "published" } } })),
    createRequestId: vi.fn(() => "request-1"),
    generate: vi.fn(async () => CURRICULUM),
    load: vi.fn(async () => CURRICULUM),
    ...overrides,
  };
}

describe("JourneyReview", () => {
  it("generates after a missing plan and renders a milestone-only review", async () => {
    let finish;
    const provider = createProvider({
      load: vi.fn(async () => { throw missingError(); }),
      generate: vi.fn(() => new Promise((resolve) => { finish = resolve; })),
    });
    render(<JourneyReview goalId="goal-1" startGeneration provider={provider} />);

    expect(await screen.findByRole("heading", { name: "Sketching your route…" })).toBeInTheDocument();
    finish(CURRICULUM);
    const title = await screen.findByRole("heading", { name: "Data route" });
    await waitFor(() => expect(title).toHaveFocus());
    expect(screen.getByRole("region", { name: "Milestones" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Foundation" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Foundation" })).not.toBeInTheDocument();
    expect(screen.getByText("Learn the essentials")).toBeInTheDocument();
    expect(screen.getByText("Milestone 1 · 1 step · 45 min")).toBeInTheDocument();
    for (const lessonText of [
      "Try an analysis", "Apply one technique", "Complete the practice",
      "A chart", "A guide", "Explain the technique", "Create a chart", "Make it", /Readable chart · 100%/,
    ]) {
      expect(screen.queryByText(lessonText)).not.toBeInTheDocument();
    }
    expect(provider.generate).toHaveBeenCalledWith("goal-1", { requestId: "request-1", baseVersionId: null, changeRequest: "" });
  });

  it("shares initialization across development Strict Mode effects", async () => {
    const provider = createProvider({
      load: vi.fn(async () => { throw missingError(); }),
    });

    render(
      <StrictMode>
        <JourneyReview goalId="goal-1" startGeneration provider={provider} />
      </StrictMode>,
    );

    expect(await screen.findByRole("heading", { name: "Data route" })).toBeInTheDocument();
    expect(provider.load).toHaveBeenCalledTimes(1);
    expect(provider.generate).toHaveBeenCalledTimes(1);
  });

  it("preserves an adjustment draft and retries the exact failed request", async () => {
    const user = userEvent.setup();
    let attempts = 0;
    const provider = createProvider({
      createRequestId: vi.fn(() => "request-adjust"),
      generate: vi.fn(async () => {
        attempts += 1;
        if (attempts === 1) throw new Error("A temporary sketching problem");
        return CURRICULUM;
      }),
    });
    render(<JourneyReview goalId="goal-1" provider={provider} />);
    await screen.findByRole("heading", { name: "Data route" });
    await user.click(screen.getByRole("button", { name: /Adjust this plan/ }));
    const note = screen.getByLabelText(/What would you like to change/);
    await user.type(note, "More visual exercises");
    await user.click(screen.getByRole("button", { name: "Create a new version" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("A temporary sketching problem");
    expect(screen.getByLabelText(/What would you like to change/)).toHaveValue("More visual exercises");
    const failedRequest = provider.generate.mock.calls[0][1];
    await user.click(screen.getByRole("button", { name: "Try the same request again" }));
    await screen.findByRole("heading", { name: "Data route" });
    expect(provider.generate.mock.calls[1][1]).toEqual(failedRequest);
  });

  it("loads retained versions and explicitly activates the selected plan", async () => {
    const user = userEvent.setup();
    const withVersions = {
      ...CURRICULUM,
      plan: {
        ...CURRICULUM.plan,
        versions: [
          ...CURRICULUM.plan.versions,
          { ...CURRICULUM.plan.versions[0], id: "version-0", versionNumber: 0, status: "superseded" },
        ],
      },
    };
    const provider = createProvider({ load: vi.fn(async (_goalId, versionId) => versionId ? CURRICULUM : withVersions) });
    render(<JourneyReview goalId="goal-1" provider={provider} />);
    await screen.findByRole("heading", { name: "Data route" });
    await user.selectOptions(screen.getByLabelText("Plan version"), "version-0");
    await waitFor(() => expect(provider.load).toHaveBeenCalledWith("goal-1", "version-0"));

    await user.click(screen.getByRole("button", { name: /Use this plan/ }));
    expect(await screen.findByText("Your game plan is active.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Open your journey/ })).toHaveAttribute("href", "/journey/goal-1");
    expect(screen.getByRole("link", { name: "Foundation" })).toHaveAttribute("href", "/journey/goal-1/activities/activity-1");
    expect(screen.queryByText("Complete the practice")).not.toBeInTheDocument();
    expect(provider.activate).toHaveBeenCalledWith("goal-1", "version-1");
  });
  it("navigates to the journey from a newly generated plan with one activation", async () => {
    const missing = Object.assign(new Error("No plan"), { status: 404 });
    const provider = createProvider({ load: vi.fn().mockRejectedValueOnce(missing) });
    const onActivated = vi.fn();
    const user = userEvent.setup();
    render(<JourneyReview goalId="goal-1" provider={provider} startGeneration onActivated={onActivated} />);
    await user.click(await screen.findByRole("button", { name: "Use this plan" }));
    expect(onActivated).toHaveBeenCalledExactlyOnceWith("/journey/goal-1");
    expect(provider.activate).toHaveBeenCalledTimes(1);
  });

  it("asks before replacing an active version and leaves it active on cancel", async () => {
    const user = userEvent.setup();
    const withActive = { ...CURRICULUM, plan: { ...CURRICULUM.plan, activeVersionId: "older" } };
    const provider = createProvider({ load: vi.fn(async () => withActive) });
    render(<JourneyReview goalId="goal-1" provider={provider} />);
    await user.click(await screen.findByRole("button", { name: "Switch to this plan" }));
    expect(screen.getByRole("dialog", { name: "Switch the active plan?" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Keep current plan" }));
    expect(provider.activate).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Switch to this plan" }));
    await user.click(screen.getByRole("button", { name: "Switch plan" }));
    expect(provider.activate).toHaveBeenCalledExactlyOnceWith("goal-1", "version-1");
  });

});
