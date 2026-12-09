import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import JourneysLibrary from "./journeys-library";

const GOALS = [
  {
    goalId: "active-goal", title: "Learn pottery", description: "Make a bowl", skillArea: "Pottery", status: "planned", updatedAt: "2026-11-06T10:00:00Z",
    journey: { title: "Make your first bowl", summary: "A practical pottery route.", progress: { completedActivities: 2, totalActivities: 4, percentComplete: 50, isComplete: false } },
  },
  {
    goalId: "ready-goal", title: "Take better portraits", description: "Learn natural light portraits", skillArea: "Photography", status: "ready", updatedAt: "2026-11-05T10:00:00Z", journey: null,
  },
  {
    goalId: "shaping-goal", title: "Learn guitar", description: "Play songs with friends", skillArea: "Music", status: "clarifying", updatedAt: "2026-11-04T10:00:00Z", journey: null,
  },
  {
    goalId: "complete-goal", title: "Grow herbs", description: "Grow basil", skillArea: "Gardening", status: "planned", updatedAt: "2026-11-03T10:00:00Z",
    journey: { title: "Grow your first herbs", summary: "A finished garden route.", progress: { completedActivities: 3, totalActivities: 3, percentComplete: 100, isComplete: true } },
  },
];

describe("JourneysLibrary", () => {
  it("searches and clears an empty search without losing goals", async () => {
    const user = userEvent.setup();
    render(<JourneysLibrary provider={{ load: vi.fn(async () => GOALS) }} />);
    const search = await screen.findByRole("searchbox", { name: "Search journeys" });
    await user.type(search, "photography");
    expect(screen.getByRole("heading", { name: "Take better portraits" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Make your first bowl" })).not.toBeInTheDocument();
    await user.clear(search);
    await user.type(search, "nothing matches");
    expect(screen.getByRole("heading", { name: "No journeys match your search." })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Show all journeys" }));
    expect(search).toHaveValue("");
    expect(screen.getByRole("heading", { name: "Make your first bowl" })).toBeInTheDocument();
  });
  it("shows every journey with the right continuation action", async () => {
    const provider = { load: vi.fn(async () => GOALS) };
    render(<JourneysLibrary provider={provider} />);

    expect(await screen.findByRole("heading", { name: "Every spark has a place." })).toBeInTheDocument();
    expect(screen.getByLabelText("Journey totals")).toHaveTextContent("4 total");
    expect(screen.getByRole("link", { name: /Continue journey/ })).toHaveAttribute("href", "/journey/active-goal");
    expect(screen.getByRole("link", { name: /Create game plan/ })).toHaveAttribute("href", "/journey/review?goal=ready-goal&start=1");
    expect(screen.getByRole("link", { name: /Continue shaping/ })).toHaveAttribute("href", "/onboarding?resume=shaping-goal");
    expect(screen.getByRole("link", { name: /Revisit journey/ })).toHaveAttribute("href", "/journey/complete-goal");
  });

  it("filters without losing access to the full library", async () => {
    const user = userEvent.setup();
    render(<JourneysLibrary provider={{ load: vi.fn(async () => GOALS) }} />);
    await screen.findByRole("heading", { name: "Every spark has a place." });
    await user.click(screen.getByRole("button", { name: "Complete" }));
    expect(screen.getByRole("heading", { name: "Grow your first herbs" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Make your first bowl" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "All" }));
    expect(screen.getByRole("heading", { name: "Make your first bowl" })).toBeInTheDocument();
  });

  it("shows a clear authentication state", async () => {
    const error = Object.assign(new Error("Please sign in."), { code: "not_authenticated" });
    render(<JourneysLibrary provider={{ load: vi.fn(async () => { throw error; }) }} />);
    expect(await screen.findByRole("heading", { name: "Sign in to see your journeys." })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back home" })).toHaveAttribute("href", "/");
  });
});
