import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import GoalOnboarding from "./goal-onboarding";

const navigation = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => navigation }));

const QUESTIONS = [
  {
    key: "starting_point",
    prompt: "Where are you starting from?",
    hint: "No judgment here.",
    options: [
      { value: "brand_new", label: "Brand new" },
      { value: "some_experience", label: "I have some experience" },
    ],
  },
  {
    key: "time_available",
    prompt: "What kind of rhythm fits your life?",
    hint: "Pick a starting pace.",
    options: [
      { value: "daily_moments", label: "15–20 min a day" },
      { value: "weekend_focus", label: "Weekend deep dives" },
    ],
  },
];

const INTERPRETATION = {
  desiredOutcome: "Create clearer weekly reports with data analysis",
  skillArea: "Data analysis",
  startingPoint: "Brand new",
  timeAvailable: "Weekend deep dives",
  preferredApproach: null,
  constraints: [],
  deadline: null,
};

const anonymousAuthProvider = {
  getCurrentUser: vi.fn(async () => null),
  signOut: vi.fn(async () => null),
};
const emptySessionProvider = {
  load: vi.fn(async () => null),
  save: vi.fn(async (session) => session),
};

function renderOnboarding(props = {}) {
  return render(
    <GoalOnboarding
      authProvider={anonymousAuthProvider}
      sessionProvider={emptySessionProvider}
      {...props}
    />,
  );
}

function createProvider() {
  return vi.fn(async ({ responses }) => {
    const question = QUESTIONS[responses.length];
    return question
      ? {
          type: "question",
          question,
          interpretation: INTERPRETATION,
          applicableResponseKeys: responses.map(({ questionKey }) => questionKey),
        }
      : {
          type: "complete",
          question: null,
          interpretation: INTERPRETATION,
          applicableResponseKeys: responses.map(({ questionKey }) => questionKey),
        };
  });
}

async function startConversation(user, goal = "I want to learn data analysis for clearer weekly reports") {
  await user.type(screen.getByLabelText("Your learning goal"), goal);
  await user.click(screen.getByRole("button", { name: "That’s the spark" }));
  const heading = await screen.findByRole("heading", { name: QUESTIONS[0].prompt });
  await waitFor(() => expect(heading).toHaveFocus());
}

async function completeConversation(user) {
  await startConversation(user);
  await user.click(screen.getByRole("radio", { name: "Brand new" }));
  await user.click(screen.getByRole("button", { name: "Keep going" }));
  await screen.findByRole("heading", { name: QUESTIONS[1].prompt });
  await user.click(screen.getByRole("radio", { name: "Weekend deep dives" }));
  await user.click(screen.getByRole("button", { name: "Keep going" }));
  return screen.findByRole("heading", { name: "Your game plan has a direction." });
}

describe("GoalOnboarding", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    navigation.push.mockReset();
    vi.unstubAllGlobals();
  });

  it("validates the goal and announces the loading state", async () => {
    const user = userEvent.setup();
    let resolveRequest;
    const provider = vi.fn(() => new Promise((resolve) => { resolveRequest = resolve; }));

    renderOnboarding({ questionProvider: provider });
    await user.click(screen.getByRole("button", { name: "That’s the spark" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Tell us what you’re curious to learn");

    await user.type(screen.getByLabelText("Your learning goal"), "I want to learn Python for useful automation");
    await user.click(screen.getByRole("button", { name: "That’s the spark" }));
    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Finding the next useful question…" })).toBeInTheDocument();

    resolveRequest({ type: "question", question: QUESTIONS[0], interpretation: INTERPRETATION, applicableResponseKeys: [] });
    expect(await screen.findByRole("heading", { name: QUESTIONS[0].prompt })).toHaveFocus();
  });

  it("renders dynamic choices and the structured completion summary", async () => {
    const user = userEvent.setup();
    const provider = createProvider();
    renderOnboarding({ questionProvider: provider });

    const completion = await completeConversation(user);
    expect(completion).toHaveFocus();
    expect(screen.getByText("Create clearer weekly reports with data analysis")).toBeInTheDocument();
    expect(screen.getByText("Data analysis")).toBeInTheDocument();
    expect(screen.getAllByText("Weekend deep dives").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Let’s make your game plan" })).toBeInTheDocument();
    expect(provider.mock.calls.at(-1)[0].responses.map((response) => response.questionKey)).toEqual([
      "starting_point",
      "time_available",
    ]);
    expect(provider.mock.calls.at(-1)[0].currentStep).toBe(2);
  });

  it("keeps prior answers during normal progression when applicability metadata is empty", async () => {
    const user = userEvent.setup();
    const provider = vi.fn(async ({ responses }) => {
      const question = QUESTIONS[responses.length];
      return question
        ? {
            type: "question",
            question,
            interpretation: INTERPRETATION,
            applicableResponseKeys: [],
          }
        : {
            type: "complete",
            question: null,
            interpretation: INTERPRETATION,
            applicableResponseKeys: [],
          };
    });
    renderOnboarding({ questionProvider: provider });

    await completeConversation(user);

    expect(provider.mock.calls.at(-1)[0].responses.map((response) => response.questionKey)).toEqual([
      "starting_point",
      "time_available",
    ]);
    expect(provider.mock.calls.at(-1)[0].currentStep).toBe(2);
    expect(screen.getByRole("heading", { name: "Your game plan has a direction." })).toBeInTheDocument();
  });

  it("supports an immediate completion when the goal is already sufficient", async () => {
    const user = userEvent.setup();
    const provider = vi.fn(async () => ({
      type: "complete",
      question: null,
      interpretation: INTERPRETATION,
      applicableResponseKeys: [],
    }));
    renderOnboarding({ questionProvider: provider });

    await user.type(screen.getByLabelText("Your learning goal"), "I know Excel and want to learn data analysis in two hours each weekend through projects");
    await user.click(screen.getByRole("button", { name: "That’s the spark" }));

    expect(await screen.findByRole("heading", { name: "Your game plan has a direction." })).toBeInTheDocument();
    expect(screen.queryByText(QUESTIONS[0].prompt)).not.toBeInTheDocument();
  });

  it("supports a custom answer and keeps its question definition", async () => {
    const user = userEvent.setup();
    const provider = createProvider();
    renderOnboarding({ questionProvider: provider });
    await startConversation(user);

    await user.click(screen.getByRole("button", { name: "Say it your way" }));
    const customAnswer = screen.getByLabelText(`Your answer to: ${QUESTIONS[0].prompt}`);
    expect(customAnswer).toHaveFocus();
    await user.type(customAnswer, "I know spreadsheets but have not used a programming language");
    await user.click(screen.getByRole("button", { name: "Keep going" }));

    await screen.findByRole("heading", { name: QUESTIONS[1].prompt });
    expect(provider.mock.calls.at(-1)[0].responses[0]).toMatchObject({
      questionKey: "starting_point",
      choice: null,
      answer: "I know spreadsheets but have not used a programming language",
      questionDefinition: QUESTIONS[0],
    });
  });

  it("reviews and edits a previous response using its stored dynamic question", async () => {
    const user = userEvent.setup();
    const provider = createProvider();
    renderOnboarding({ questionProvider: provider });
    await completeConversation(user);

    await user.click(screen.getByRole("button", { name: "Review answers" }));
    const dialog = screen.getByRole("dialog", { name: "Review your answers" });
    const startingArticle = within(dialog).getByText("Brand new").closest("article");
    await user.click(within(startingArticle).getByRole("button", { name: "Edit answer" }));
    expect(screen.getByRole("heading", { name: QUESTIONS[0].prompt })).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "I have some experience" }));
    await user.click(screen.getByRole("button", { name: "Save answer" }));

    await screen.findByRole("heading", { name: "Your game plan has a direction." });
    expect(provider.mock.calls.at(-1)[0].responses[0].answer).toBe("I have some experience");
    expect(provider.mock.calls.at(-1)[0].responses[1].answer).toBe("Weekend deep dives");
  });

  it("retries the exact failed request and preserves the draft without duplication", async () => {
    const user = userEvent.setup();
    let answerAttempts = 0;
    const provider = vi.fn(async ({ responses }) => {
      if (responses.length === 0) return { type: "question", question: QUESTIONS[0], interpretation: INTERPRETATION, applicableResponseKeys: [] };
      answerAttempts += 1;
      if (answerAttempts === 1) throw new Error("Temporary failure");
      return { type: "question", question: QUESTIONS[1], interpretation: INTERPRETATION, applicableResponseKeys: ["starting_point"] };
    });

    renderOnboarding({ questionProvider: provider });
    await startConversation(user);
    await user.click(screen.getByRole("radio", { name: "Brand new" }));
    await user.click(screen.getByRole("button", { name: "Keep going" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Temporary failure");
    expect(screen.getByRole("radio", { name: "Brand new" })).toBeChecked();
    const failedRequest = provider.mock.calls.at(-1)[0];

    await user.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByRole("heading", { name: QUESTIONS[1].prompt });
    expect(provider.mock.calls.at(-1)[0]).toEqual(failedRequest);
    expect(provider.mock.calls.at(-1)[0].responses).toHaveLength(1);
  });

  it("reinterprets an edited goal and retains only applicable prior answers", async () => {
    const user = userEvent.setup();
    const provider = createProvider();
    provider.mockImplementationOnce(async () => ({ type: "question", question: QUESTIONS[0], interpretation: INTERPRETATION, applicableResponseKeys: [] }));
    renderOnboarding({ questionProvider: provider });
    await completeConversation(user);

    provider.mockImplementationOnce(async () => ({
      type: "complete",
      question: null,
      interpretation: { ...INTERPRETATION, desiredOutcome: "Build a portfolio website" },
      applicableResponseKeys: ["time_available"],
    }));
    await user.click(screen.getByRole("button", { name: "Edit your spark" }));
    const goalInput = screen.getByLabelText("Edit your learning goal");
    await user.clear(goalInput);
    await user.type(goalInput, "I want to build a polished portfolio website");
    await user.click(screen.getByRole("button", { name: "Save answer" }));

    expect(await screen.findByText("Build a portfolio website")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Review answers" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).queryByText("Brand new")).not.toBeInTheDocument();
    expect(within(dialog).getByText("Weekend deep dives")).toBeInTheDocument();
  });

  it("keeps learner interpretation corrections authoritative and local", async () => {
    const user = userEvent.setup();
    const provider = createProvider();
    renderOnboarding({ questionProvider: provider });
    await completeConversation(user);
    const callCount = provider.mock.calls.length;

    await user.click(screen.getByRole("button", { name: "Edit Desired outcome" }));
    const field = screen.getByLabelText("Edit Desired outcome");
    await user.clear(field);
    await user.type(field, "Build an exact dashboard for my team");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(screen.getByText("Build an exact dashboard for my team")).toBeInTheDocument();
    expect(provider).toHaveBeenCalledTimes(callCount);
  });

  it("contains review focus, closes with Escape, and restores the trigger", async () => {
    const user = userEvent.setup();
    renderOnboarding({ questionProvider: createProvider() });
    await startConversation(user);
    await user.click(screen.getByRole("button", { name: "Review answers" }));
    const dialog = screen.getByRole("dialog", { name: "Review your answers" });
    expect(within(dialog).getByRole("button", { name: "Close answer review" })).toHaveFocus();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Review answers" })).toHaveFocus();
  });

  it("saves the authoritative onboarding snapshot before opening plan review", async () => {
    const user = userEvent.setup();
    const authenticatedAuthProvider = {
      getCurrentUser: vi.fn(async () => ({ email: "learner@example.com", first_name: "Learner" })),
      signOut: vi.fn(async () => null),
    };
    const sessionProvider = {
      load: vi.fn(async () => null),
      save: vi.fn(async (session) => ({ ...session, goalId: "goal-123", goalStatus: "ready" })),
    };
    renderOnboarding({ questionProvider: createProvider(), authProvider: authenticatedAuthProvider, sessionProvider, navigate: navigation.push });
    await completeConversation(user);
    await screen.findByText("Learner");

    const handoff = screen.getByRole("button", { name: "Let’s make your game plan" });
    await waitFor(() => expect(handoff).toBeEnabled());
    const savesBeforeHandoff = sessionProvider.save.mock.calls.length;
    await user.click(handoff);
    await waitFor(() => expect(sessionProvider.save.mock.calls.length).toBeGreaterThan(savesBeforeHandoff));
    await waitFor(() => expect(navigation.push).toHaveBeenCalledWith("/journey/review?goal=goal-123&start=1"));
  });

  it("invites an anonymous learner to sign in or create an account before handoff", async () => {
    const user = userEvent.setup();
    renderOnboarding({ questionProvider: createProvider() });
    await completeConversation(user);

    await user.click(screen.getByRole("button", { name: "Let’s make your game plan" }));

    const dialog = screen.getByRole("dialog", { name: "Create your IJE account" });
    expect(within(dialog).getByRole("button", { name: "Create account and save" })).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Already have an account? Sign in" }));
    expect(screen.getByRole("dialog", { name: "Welcome back" })).toBeInTheDocument();
  });

  it("resumes the pending game-plan handoff after account creation", async () => {
    const user = userEvent.setup();
    const sessionProvider = {
      load: vi.fn(async () => null),
      save: vi.fn(async (session) => ({ ...session, goalId: "goal-after-auth", goalStatus: "ready" })),
    };
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ email: "new@example.com", first_name: "New" }), {
      status: 201,
      headers: { "Content-Type": "application/json" },
    })));
    renderOnboarding({ questionProvider: createProvider(), sessionProvider, navigate: navigation.push });
    await completeConversation(user);
    await user.click(screen.getByRole("button", { name: "Let’s make your game plan" }));

    const dialog = screen.getByRole("dialog", { name: "Create your IJE account" });
    await user.type(within(dialog).getByLabelText("Email"), "new@example.com");
    await user.type(within(dialog).getByLabelText("Password"), "strong-passphrase");
    await user.click(within(dialog).getByRole("button", { name: "Create account and save" }));

    await waitFor(() => expect(navigation.push).toHaveBeenCalledWith("/journey/review?goal=goal-after-auth&start=1"));
    expect(sessionProvider.save).toHaveBeenCalled();
  });

  it("restores an anonymous completed conversation after a reload", async () => {
    const user = userEvent.setup();
    const provider = createProvider();
    const firstRender = renderOnboarding({ questionProvider: provider });
    await completeConversation(user);
    expect(window.sessionStorage.getItem("ije:onboarding-draft:v1")).toContain('"state":"complete"');

    firstRender.unmount();
    const providerAfterReload = vi.fn();
    renderOnboarding({ questionProvider: providerAfterReload });

    expect(await screen.findByRole("heading", { name: "Your game plan has a direction." })).toBeInTheDocument();
    expect(screen.getByText("Save this goal before the next step.")).toBeInTheDocument();
    expect(providerAfterReload).not.toHaveBeenCalled();
  });

  it("restores an authenticated learner's unfinished onboarding", async () => {
    const saved = {
      clientDraftId: "0d58fa51-373b-469c-a40f-1da706e21f00",
      goal: "I want to learn data analysis for clearer weekly reports",
      responses: [],
      state: "awaiting",
      interpretation: INTERPRETATION,
      missingFields: ["starting_point"],
      currentQuestion: QUESTIONS[0],
    };
    const authProvider = {
      getCurrentUser: vi.fn(async () => ({ email: "learner@example.com", first_name: "Learner" })),
      signOut: vi.fn(async () => null),
    };
    const sessionProvider = {
      load: vi.fn(async () => saved),
      save: vi.fn(async (session) => session),
    };

    renderOnboarding({ authProvider, sessionProvider, questionProvider: createProvider() });

    expect(await screen.findByRole("heading", { name: QUESTIONS[0].prompt })).toBeInTheDocument();
    expect(screen.getByText("Saved securely to your IJE account.")).toBeInTheDocument();
    expect(sessionProvider.load).toHaveBeenCalledOnce();
  });
});
