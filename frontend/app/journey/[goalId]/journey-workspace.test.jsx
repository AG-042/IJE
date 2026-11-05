import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import JourneyWorkspace from "./journey-workspace";

const JOURNEY = {
  goalId: "goal-1",
  planId: "plan-1",
  versionId: "version-1",
  versionNumber: 1,
  title: "Ship your website",
  summary: "A practical route to go live.",
  estimatedDurationWeeks: 2,
  learningOutcomes: ["Publish a site"],
  progress: { completedActivities: 1, totalActivities: 3, percentComplete: 33, isComplete: false, currentActivityId: "activity-2" },
  milestones: [{
    id: "milestone-1", key: "ship", position: 1, title: "Ship it", objective: "Prepare and publish.",
    activities: [
      { id: "activity-1", key: "prepare", position: 1, kind: "lesson", title: "Inspect the project", objective: "Know what you built.", estimatedMinutes: 20, progress: { status: "completed", percentComplete: 100, isCurrent: false } },
      { id: "activity-2", key: "publish", position: 2, kind: "project", title: "Publish the site", objective: "Deploy it.", estimatedMinutes: 45, progress: { status: "in_progress", percentComplete: 0, isCurrent: true } },
      { id: "activity-3", key: "verify", position: 3, kind: "assessment", title: "Verify the launch", objective: "Check the live flow.", estimatedMinutes: 15, progress: { status: "not_started", percentComplete: 0, isCurrent: false } },
    ],
  }],
};

describe("JourneyWorkspace", () => {
  it("renders ordered statuses, progress, and the current continue link", async () => {
    const provider = { load: vi.fn(async () => JOURNEY) };
    render(<JourneyWorkspace goalId="goal-1" provider={provider} />);

    const title = await screen.findByRole("heading", { name: "Ship your website" });
    await waitFor(() => expect(title).toHaveFocus());
    expect(screen.getByRole("progressbar", { name: "Journey completion" })).toHaveAttribute("aria-valuenow", "33");
    expect(screen.getByText("Complete")).toBeInTheDocument();
    expect(screen.getByText("Current step")).toBeInTheDocument();
    expect(screen.getByText("Up next")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Continue journey/ })).toHaveAttribute("href", "/journey/goal-1/activities/activity-2");
    expect(screen.getByRole("link", { name: /Verify the launch/ })).toHaveAttribute("href", "/journey/goal-1/activities/activity-3");
  });

  it("shows a completion celebration with no continue action", async () => {
    const complete = { ...JOURNEY, progress: { completedActivities: 3, totalActivities: 3, percentComplete: 100, isComplete: true, currentActivityId: null } };
    render(<JourneyWorkspace goalId="goal-1" provider={{ load: vi.fn(async () => complete) }} />);
    expect(await screen.findByText("This whole route is yours now.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Continue journey/ })).not.toBeInTheDocument();
  });

  it("handles not-ready and retryable failures", async () => {
    const notReady = Object.assign(new Error("Activate a plan."), { code: "journey_not_ready" });
    const provider = { load: vi.fn(async () => { throw notReady; }) };
    const { unmount } = render(<JourneyWorkspace goalId="goal-1" provider={provider} />);
    expect(await screen.findByRole("heading", { name: "Choose a game plan first." })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Review game plans" })).toHaveAttribute("href", "/journey/review?goal=goal-1");
    unmount();

    let attempts = 0;
    const retryProvider = { load: vi.fn(async () => { attempts += 1; if (attempts === 1) throw new Error("Temporary problem"); return JOURNEY; }) };
    const user = userEvent.setup();
    render(<JourneyWorkspace goalId="goal-1" provider={retryProvider} />);
    await user.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { name: "Ship your website" })).toBeInTheDocument();
  });
});
