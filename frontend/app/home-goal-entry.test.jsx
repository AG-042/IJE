import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import HomeGoalEntry from "./home-goal-entry";
import { saveBrowserDraft } from "./onboarding/browser-draft";

const navigation = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => navigation }));

const SAVED_SESSION = {
  clientDraftId: "0d58fa51-373b-469c-a40f-1da706e21f00",
  goal: "I want to learn data analysis for clearer weekly reports",
  responses: [],
  currentStep: 0,
  state: "complete",
  interpretation: {
    desiredOutcome: "Create clearer weekly reports",
    skillArea: "Data analysis",
    startingPoint: null,
    timeAvailable: null,
    preferredApproach: null,
    constraints: [],
    deadline: null,
  },
  missingFields: [],
  currentQuestion: null,
};

beforeEach(() => {
  window.sessionStorage.clear();
  navigation.push.mockReset();
});

describe("HomeGoalEntry", () => {
  it("recognizes a returning learner and offers their saved goal", async () => {
    const authProvider = {
      getCurrentUser: vi.fn(async () => ({ email: "learner@example.com", first_name: "Learner" })),
      signOut: vi.fn(async () => null),
    };
    const sessionProvider = {
      load: vi.fn(async () => SAVED_SESSION),
      save: vi.fn(async (session) => session),
    };

    render(<HomeGoalEntry authProvider={authProvider} sessionProvider={sessionProvider} />);

    expect(await screen.findByText("Welcome back, Learner")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "My journeys" })).toHaveAttribute("href", "/journeys");
    expect(screen.getByRole("heading", { name: "Your direction is ready." })).toBeInTheDocument();
    expect(screen.getByText(SAVED_SESSION.goal)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Review your direction/ })).toHaveAttribute("href", "/onboarding");
  });

  it("offers to resume and save an anonymous browser draft", async () => {
    saveBrowserDraft(SAVED_SESSION);
    const authProvider = {
      getCurrentUser: vi.fn(async () => null),
      signOut: vi.fn(async () => null),
    };
    const sessionProvider = {
      load: vi.fn(async () => null),
      save: vi.fn(async (session) => session),
    };
    const user = userEvent.setup();

    render(<HomeGoalEntry authProvider={authProvider} sessionProvider={sessionProvider} />);

    expect(await screen.findByRole("heading", { name: "Your direction is ready." })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Create account and save" }));
    const dialog = screen.getByRole("dialog", { name: "Create your IJE account" });
    expect(within(dialog).getByText(/continue your learning/i)).toBeInTheDocument();
  });

  it("links a returning learner directly to an active game plan", async () => {
    const planned = { ...SAVED_SESSION, goalId: "goal-123", goalStatus: "planned" };
    const authProvider = {
      getCurrentUser: vi.fn(async () => ({ email: "learner@example.com", first_name: "Learner" })),
      signOut: vi.fn(async () => null),
    };
    const sessionProvider = {
      load: vi.fn(async () => planned),
      save: vi.fn(async (session) => session),
    };

    render(<HomeGoalEntry authProvider={authProvider} sessionProvider={sessionProvider} />);

    expect(await screen.findByRole("heading", { name: "Your game plan is ready." })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Continue your journey/ })).toHaveAttribute("href", "/journey/goal-123");
    expect(screen.getByRole("link", { name: "View all journeys" })).toHaveAttribute("href", "/journeys");
  });

  it("lets a returning learner start another goal", async () => {
    const authProvider = {
      getCurrentUser: vi.fn(async () => ({ email: "learner@example.com", first_name: "Learner" })),
      signOut: vi.fn(async () => null),
    };
    const sessionProvider = {
      load: vi.fn(async () => SAVED_SESSION),
      save: vi.fn(async (session) => session),
    };
    const user = userEvent.setup();

    render(<HomeGoalEntry authProvider={authProvider} sessionProvider={sessionProvider} />);
    await user.click(await screen.findByRole("button", { name: "Start another goal" }));

    expect(screen.getByLabelText("What’s on your mind?")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Back to my saved goal" })).toBeInTheDocument();
  });
});

it("offers invite redemption rather than anonymous AI onboarding for the pilot", async () => {
  const authProvider = { getCurrentUser: vi.fn(async () => null) };
  const user = userEvent.setup();
  render(<HomeGoalEntry pilot authProvider={authProvider} />);
  expect(await screen.findByRole("heading", { name: "Edit your first CapCut video" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Start shaping this goal" })).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Use an invite code" }));
  const dialog = screen.getByRole("dialog");
  const code = within(dialog).getByRole("textbox", { name: "Pilot invite code" });
  expect(code).toBeRequired();
  const join = within(dialog).getByRole("button", { name: "Join the pilot" });
  expect(join).toBeDisabled();
  expect(within(dialog).getByRole("link", { name: "Pilot Privacy Notice and Terms" })).toHaveAttribute("href", "/pilot-info");
  await user.click(within(dialog).getByRole("checkbox", { name: "I am 18 or older and accept the Pilot Terms." }));
  expect(join).toBeEnabled();
});
