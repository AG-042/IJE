import { StrictMode } from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import DashboardOverview from "./dashboard-overview";

const goal = (id, date, complete = false) => ({ goalId: id, title: id, status: "planned", updatedAt: date, journey: { title: `${id} plan`, summary: "A meaningful next step.", progress: { lastAccessedAt: date, completedActivities: complete ? 4 : 2, totalActivities: 4, percentComplete: complete ? 100 : 50, isComplete: complete } } });

describe("DashboardOverview", () => {
  it("prioritizes recent active work and shows real progress totals", async () => {
    const provider = { load: vi.fn(async () => [goal("older", "2026-11-01"), goal("recent", "2026-11-06"), goal("finished", "2026-11-07", true)]) };
    render(<StrictMode><DashboardOverview provider={provider} /></StrictMode>);
    const heading = await screen.findByRole("heading", { name: "Small steps. New possibilities." });
    await waitFor(() => expect(heading).toHaveFocus());
    const featured = screen.getByRole("region", { name: "Your next step" });
    expect(within(featured).getByRole("link", { name: /Continue journey/ })).toHaveAttribute("href", "/journey/recent");
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "50");
    expect(screen.getByRole("region", { name: "Your progress at a glance" })).toHaveTextContent("8Activities completed");
    expect(provider.load).toHaveBeenCalledTimes(1);
  });
  it("resumes unfinished ideas when no journey is active", async () => {
    render(<DashboardOverview provider={{ load: vi.fn(async () => [{ goalId: "idea", title: "Grow herbs", description: "My balcony garden", status: "clarifying" }]) }} />);
    await screen.findByRole("heading", { name: "Small steps. New possibilities." });
    expect(within(screen.getByRole("region", { name: "Your next step" })).getByRole("link", { name: /Continue shaping/ })).toHaveAttribute("href", "/onboarding?resume=idea");
  });
  it("offers a next step when there are no goals", async () => {
    render(<DashboardOverview provider={{ load: vi.fn(async () => []) }} />);
    expect(await screen.findByRole("link", { name: /Find your first spark/ })).toHaveAttribute("href", "/?new=1");
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });
  it("does not suggest completed journeys as unfinished", async () => {
    render(<DashboardOverview provider={{ load: vi.fn(async () => [goal("finished", "2026-11-07", true)]) }} />);
    expect(await screen.findByRole("heading", { name: "Look how far you’ve come." })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /View all journeys/ })).toHaveAttribute("href", "/journeys");
    expect(screen.queryByRole("link", { name: /Continue journey/ })).not.toBeInTheDocument();
  });
  it("announces loading and recovers from a failed request", async () => {
    const user = userEvent.setup();
    const provider = { load: vi.fn().mockRejectedValueOnce(new Error("Connection lost")).mockResolvedValueOnce([]) };
    render(<DashboardOverview provider={provider} />);
    expect(screen.getByRole("status")).toHaveTextContent("Gathering");
    expect(await screen.findByRole("alert")).toHaveTextContent("Connection lost");
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("link", { name: /Find your first spark/ })).toBeInTheDocument();
  });
});
