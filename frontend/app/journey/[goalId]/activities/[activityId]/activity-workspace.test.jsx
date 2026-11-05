import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import ActivityWorkspace from "./activity-workspace";

function detail(status = "not_started") {
  return {
    journey: { goalId: "goal-1", planId: "plan-1", versionId: "version-1", title: "Ship your website", progress: { completedActivities: status === "completed" ? 1 : 0, totalActivities: 2, percentComplete: status === "completed" ? 50 : 0, isComplete: false, currentActivityId: "activity-1" } },
    milestone: { id: "milestone-1", key: "ship", position: 1, title: "Ship it", objective: "Go live" },
    activity: {
      id: "activity-1", key: "publish", position: 1, kind: "project", title: "Publish the site", objective: "Deploy your project.", instructions: "Connect the repository and run the first deployment.", estimatedMinutes: 45,
      progress: { status, percentComplete: status === "completed" ? 100 : 0, isCurrent: true },
      expectedEvidence: [{ key: "url", kind: "artifact", description: "A working live URL", successCriteria: ["Loads without errors"] }],
      exercises: [{ id: "exercise-1", key: "check", title: "Launch check", instructions: "Open the live URL.", evidenceKeys: ["url"], rubric: [{ key: "works", label: "Working", description: "The page loads", weightPercent: 100 }], maxAttempts: 3 }],
    },
    navigation: { previousActivityId: null, nextActivityId: "activity-2", activityNumber: 1, totalActivities: 2 },
  };
}

describe("ActivityWorkspace", () => {
  it("renders the action brief and open navigation without changing progress", async () => {
    const provider = { load: vi.fn(async () => detail()), progress: vi.fn() };
    render(<ActivityWorkspace goalId="goal-1" activityId="activity-1" provider={provider} />);
    const title = await screen.findByRole("heading", { name: "Publish the site" });
    await waitFor(() => expect(title).toHaveFocus());
    expect(screen.getByText("Connect the repository and run the first deployment.")).toBeInTheDocument();
    expect(screen.getByText("A working live URL")).toBeInTheDocument();
    expect(screen.getByText(/The page loads · 100%/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Next activity/ })).toHaveAttribute("href", "/journey/goal-1/activities/activity-2");
    expect(provider.progress).not.toHaveBeenCalled();
  });

  it("explicitly starts and completes an activity then offers the next step", async () => {
    const user = userEvent.setup();
    const provider = {
      load: vi.fn(async () => detail()),
      progress: vi.fn(async (_goalId, _activityId, action) => detail(action === "start" ? "in_progress" : "completed")),
    };
    render(<ActivityWorkspace goalId="goal-1" activityId="activity-1" provider={provider} />);
    await user.click(await screen.findByRole("button", { name: "Start activity" }));
    expect(provider.progress).toHaveBeenLastCalledWith("goal-1", "activity-1", "start");
    expect(await screen.findByRole("button", { name: "Mark complete" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Mark complete" }));
    expect(provider.progress).toHaveBeenLastCalledWith("goal-1", "activity-1", "complete");
    expect(await screen.findByText("Step complete.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Go to the next step/ })).toHaveAttribute("href", "/journey/goal-1/activities/activity-2");
  });

  it("preserves the activity when a progress request fails and supports retry", async () => {
    const user = userEvent.setup();
    let attempts = 0;
    const provider = {
      load: vi.fn(async () => detail("in_progress")),
      progress: vi.fn(async () => { attempts += 1; if (attempts === 1) throw new Error("Could not save progress"); return detail("completed"); }),
    };
    render(<ActivityWorkspace goalId="goal-1" activityId="activity-1" provider={provider} />);
    await user.click(await screen.findByRole("button", { name: "Mark complete" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not save progress");
    expect(screen.getByRole("heading", { name: "Publish the site" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Step complete.")).toBeInTheDocument();
  });
});
