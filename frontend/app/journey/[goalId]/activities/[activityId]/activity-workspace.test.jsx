import { StrictMode } from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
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
      lesson: { available: true, content: "## Make the first move\n\nUse the smallest useful deployment.", schemaVersion: "1.0", generatedAt: "2026-11-06T10:00:00Z" },
      resources: [],
    },
    navigation: { previousActivityId: null, nextActivityId: "activity-2", activityNumber: 1, totalActivities: 2 },
  };
}

describe("ActivityWorkspace", () => {
  it("renders the action brief and open navigation without changing progress", async () => {
    const provider = { load: vi.fn(async () => detail()), progress: vi.fn(), generateLesson: vi.fn(), createLessonRequestId: vi.fn(() => "lesson-request") };
    render(<ActivityWorkspace goalId="goal-1" activityId="activity-1" provider={provider} />);
    const title = await screen.findByRole("heading", { name: "Publish the site" });
    await waitFor(() => expect(title).toHaveFocus());
    expect(screen.getByText("Connect the repository and run the first deployment.")).toBeInTheDocument();
    const start = screen.getByRole("button", { name: "Start activity" });
    const lesson = screen.getByRole("heading", { name: "Learn this step" });
    expect(title.compareDocumentPosition(start) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(start.compareDocumentPosition(lesson) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText("A working live URL")).toBeInTheDocument();
    expect(screen.getByText(/The page loads · 100%/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Make the first move" })).toBeInTheDocument();
    expect(screen.getByText(/Sources are still being curated/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Next activity/ })).toHaveAttribute("href", "/journey/goal-1/activities/activity-2");
    expect(provider.progress).not.toHaveBeenCalled();
    expect(provider.generateLesson).not.toHaveBeenCalled();
  });

  it("explicitly starts and completes an activity then offers the next step", async () => {
    const user = userEvent.setup();
    const provider = {
      load: vi.fn(async () => detail()),
      progress: vi.fn(async (_goalId, _activityId, action) => detail(action === "start" ? "in_progress" : "completed")),
      generateLesson: vi.fn(), createLessonRequestId: vi.fn(() => "lesson-request"),
    };
    render(<ActivityWorkspace goalId="goal-1" activityId="activity-1" provider={provider} />);
    await user.click(await screen.findByRole("button", { name: "Start activity" }));
    expect(provider.progress).toHaveBeenLastCalledWith("goal-1", "activity-1", "start");
    const complete = await screen.findByRole("button", { name: "Mark complete" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "What you’ll do" })).toHaveFocus();
    await user.click(complete);
    expect(provider.progress).toHaveBeenLastCalledWith("goal-1", "activity-1", "complete");
    const finished = await screen.findByRole("dialog", { name: "Step complete" });
    expect(within(finished).getByRole("link", { name: /Go to the next step/ })).toHaveAttribute("href", "/journey/goal-1/activities/activity-2?start=1");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.getByRole("link", { name: "Go to the next step" })).toHaveFocus());
  });

  it("records just one start from the journey button, without a confirmation click", async () => {
    const provider = { load: vi.fn(async () => detail()), progress: vi.fn(async () => detail("in_progress")), generateLesson: vi.fn(), createLessonRequestId: vi.fn() };
    render(<StrictMode><ActivityWorkspace goalId="goal-1" activityId="activity-1" provider={provider} startOnArrival /></StrictMode>);
    expect(await screen.findByRole("button", { name: "Mark complete" })).toBeEnabled();
    expect(provider.progress).toHaveBeenCalledExactlyOnceWith("goal-1", "activity-1", "start");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("preserves the activity when a progress request fails and supports retry", async () => {
    const user = userEvent.setup();
    let attempts = 0;
    const provider = {
      load: vi.fn(async () => detail("in_progress")),
      progress: vi.fn(async () => { attempts += 1; if (attempts === 1) throw new Error("Could not save progress"); return detail("completed"); }),
      generateLesson: vi.fn(), createLessonRequestId: vi.fn(() => "lesson-request"),
    };
    render(<ActivityWorkspace goalId="goal-1" activityId="activity-1" provider={provider} />);
    await user.click(await screen.findByRole("button", { name: "Mark complete" }));
    const error = await screen.findByRole("dialog", { name: "Couldn’t save progress" });
    expect(error).toHaveAccessibleDescription("Could not save progress");
    expect(screen.getByText("Publish the site")).toBeInTheDocument();
    await user.click(within(error).getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("dialog", { name: "Step complete" })).toBeInTheDocument();
  });

  it("generates a missing lesson once in Strict Mode and focuses it when ready", async () => {
    let resolveLesson;
    const missing = detail();
    missing.activity.lesson = { available: false, content: null, schemaVersion: null, generatedAt: null };
    const generated = detail();
    const provider = {
      load: vi.fn(async () => missing),
      progress: vi.fn(),
      createLessonRequestId: vi.fn(() => "same-request-id"),
      generateLesson: vi.fn(() => new Promise((resolve) => { resolveLesson = resolve; })),
    };

    render(<StrictMode><ActivityWorkspace goalId="goal-1" activityId="activity-1" provider={provider} /></StrictMode>);
    expect(await screen.findByRole("heading", { name: /Making this lesson fit/ })).toBeInTheDocument();
    expect(screen.getByText("Connect the repository and run the first deployment.")).toBeInTheDocument();
    expect(provider.generateLesson).toHaveBeenCalledTimes(1);
    resolveLesson(generated);
    const lessonTitle = await screen.findByRole("heading", { name: "Learn this step" });
    await waitFor(() => expect(lessonTitle).toHaveFocus());
    expect(provider.generateLesson).toHaveBeenCalledWith("goal-1", "activity-1", "same-request-id");
  });

  it("retries the exact failed lesson request without hiding the brief", async () => {
    const user = userEvent.setup();
    const missing = detail();
    missing.activity.lesson = { available: false, content: null, schemaVersion: null, generatedAt: null };
    const provider = {
      load: vi.fn(async () => missing),
      progress: vi.fn(),
      createLessonRequestId: vi.fn(() => "preserved-request-id"),
      generateLesson: vi.fn()
        .mockRejectedValueOnce(new Error("Lesson service is busy"))
        .mockResolvedValueOnce(detail()),
    };

    render(<ActivityWorkspace goalId="goal-1" activityId="activity-1" provider={provider} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Lesson service is busy");
    expect(screen.getByText("Connect the repository and run the first deployment.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try the same request again" }));
    expect(await screen.findByRole("heading", { name: "Learn this step" })).toBeInTheDocument();
    expect(provider.generateLesson).toHaveBeenNthCalledWith(1, "goal-1", "activity-1", "preserved-request-id");
    expect(provider.generateLesson).toHaveBeenNthCalledWith(2, "goal-1", "activity-1", "preserved-request-id");
  });

  it("renders Markdown safely and attributes verified external resources", async () => {
    const withContent = detail();
    withContent.activity.lesson.content = "## Setup\n\n- First step\n\nUse `npm run build`.\n\n<div>unsafe markup</div>";
    withContent.activity.resources = [{ id: "resource-1", title: "Deployment guide", url: "https://example.com/guide", sourceName: "Example Docs", description: "A checked guide." }];
    const provider = { load: vi.fn(async () => withContent), progress: vi.fn(), generateLesson: vi.fn(), createLessonRequestId: vi.fn(() => "lesson-request") };

    render(<ActivityWorkspace goalId="goal-1" activityId="activity-1" provider={provider} />);
    expect(await screen.findByRole("heading", { name: "Setup" })).toBeInTheDocument();
    expect(screen.getByText("First step")).toBeInTheDocument();
    expect(screen.getByText("npm run build")).toBeInTheDocument();
    expect(screen.queryByText("unsafe markup")).not.toBeInTheDocument();
    const resource = screen.getByRole("link", { name: /Deployment guide/ });
    expect(resource).toHaveAttribute("target", "_blank");
    expect(resource).toHaveAttribute("rel", "noopener noreferrer");
    expect(resource).toHaveTextContent("Example Docs");
  });
});
