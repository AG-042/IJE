import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import GoalOnboarding from "./goal-onboarding";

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
    key: "learning_rhythm",
    prompt: "What kind of rhythm fits your life?",
    hint: "Pick a starting pace.",
    options: [
      { value: "daily_moments", label: "15–20 min a day" },
      { value: "weekend_focus", label: "Weekend deep dives" },
    ],
  },
];

function createProvider() {
  return vi.fn(async ({ goal, responses }) => {
    const question = QUESTIONS[responses.length];
    return question
      ? { type: "question", question }
      : { type: "complete", summary: { goal, responses } };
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
  it("validates the goal and exposes a friendly loading state", async () => {
    const user = userEvent.setup();
    let resolveRequest;
    const provider = vi.fn(
      () =>
        new Promise((resolve) => {
          resolveRequest = resolve;
        }),
    );

    render(<GoalOnboarding questionProvider={provider} />);
    await user.click(screen.getByRole("button", { name: "That’s the spark" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Tell us what you’re curious to learn");

    await user.type(screen.getByLabelText("Your learning goal"), "I want to learn Python for useful automation");
    await user.click(screen.getByRole("button", { name: "That’s the spark" }));

    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Finding the next useful question…" })).toBeInTheDocument();

    resolveRequest({ type: "question", question: QUESTIONS[0] });
    expect(await screen.findByRole("heading", { name: QUESTIONS[0].prompt })).toHaveFocus();
  });

  it("completes a minimal flow with quick-select answers and a clear summary", async () => {
    const user = userEvent.setup();
    const provider = createProvider();
    render(<GoalOnboarding questionProvider={provider} />);

    const completion = await completeConversation(user);

    expect(completion).toHaveFocus();
    expect(screen.getByText("Brand new")).toBeInTheDocument();
    expect(screen.getByText("Weekend deep dives")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Let’s make your game plan" })).toBeInTheDocument();
    expect(provider.mock.calls.at(-1)[0].responses.map((response) => response.questionKey)).toEqual([
      "starting_point",
      "learning_rhythm",
    ]);
  });

  it("supports a custom answer instead of a quick choice", async () => {
    const user = userEvent.setup();
    const provider = createProvider();
    render(<GoalOnboarding questionProvider={provider} />);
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
    });
  });

  it("reviews and edits a previous response without losing other answers", async () => {
    const user = userEvent.setup();
    render(<GoalOnboarding questionProvider={createProvider()} />);
    await completeConversation(user);

    await user.click(screen.getByRole("button", { name: "Review answers" }));
    const dialog = screen.getByRole("dialog", { name: "Review your answers" });
    expect(within(dialog).getByRole("button", { name: "Close answer review" })).toHaveFocus();

    const startingArticle = within(dialog).getByText("Brand new").closest("article");
    await user.click(within(startingArticle).getByRole("button", { name: "Edit answer" }));
    await user.click(screen.getByRole("radio", { name: "I have some experience" }));
    await user.click(screen.getByRole("button", { name: "Save answer" }));

    expect(screen.getByText("I have some experience")).toBeInTheDocument();
    expect(screen.getByText("Weekend deep dives")).toBeInTheDocument();
  });

  it("preserves a selected answer through failure and retry without duplication", async () => {
    const user = userEvent.setup();
    let answerAttempts = 0;
    const provider = vi.fn(async ({ responses }) => {
      if (responses.length === 0) return { type: "question", question: QUESTIONS[0] };
      answerAttempts += 1;
      if (answerAttempts === 1) throw new Error("Temporary failure");
      return { type: "question", question: QUESTIONS[1] };
    });

    render(<GoalOnboarding questionProvider={provider} />);
    await startConversation(user);
    await user.click(screen.getByRole("radio", { name: "Brand new" }));
    await user.click(screen.getByRole("button", { name: "Keep going" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Your answer is still right here");
    expect(screen.getByRole("radio", { name: "Brand new" })).toBeChecked();

    await user.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByRole("heading", { name: QUESTIONS[1].prompt });
    expect(provider.mock.calls.at(-1)[0].responses).toHaveLength(1);
  });

  it("ends with an honest handoff while game-plan generation is not implemented", async () => {
    const user = userEvent.setup();
    render(<GoalOnboarding questionProvider={createProvider()} />);
    await completeConversation(user);

    await user.click(screen.getByRole("button", { name: "Let’s make your game plan" }));
    expect(screen.getByRole("status")).toHaveTextContent("Game-plan generation is the next stage");
    expect(screen.getByRole("button", { name: "Direction ready" })).toBeDisabled();
  });

  it("contains review focus, closes with Escape, and restores the trigger", async () => {
    const user = userEvent.setup();
    render(<GoalOnboarding questionProvider={createProvider()} />);
    await startConversation(user);
    await user.click(screen.getByRole("button", { name: "Review answers" }));
    const dialog = screen.getByRole("dialog", { name: "Review your answers" });
    await user.tab({ shift: true });
    expect(within(dialog).getByRole("button", { name: "Looks good" })).toHaveFocus();
    await user.tab();
    expect(within(dialog).getByRole("button", { name: "Close answer review" })).toHaveFocus();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Review answers" })).toHaveFocus();
  });

  it("keeps an unfinished custom answer when an earlier response is edited", async () => {
    const user = userEvent.setup();
    const provider = createProvider();
    render(<GoalOnboarding questionProvider={provider} />);
    await startConversation(user);
    await user.click(screen.getByRole("radio", { name: "Brand new" }));
    await user.click(screen.getByRole("button", { name: "Keep going" }));
    await screen.findByRole("heading", { name: QUESTIONS[1].prompt });
    await user.click(screen.getByRole("button", { name: "Say it your way" }));
    await user.type(screen.getByRole("textbox"), "Two hours on Sundays");
    await user.click(screen.getByRole("button", { name: "Review answers" }));
    const dialog = screen.getByRole("dialog");
    const previous = within(dialog).getByText("Brand new").closest("article");
    await user.click(within(previous).getByRole("button", { name: "Edit answer" }));
    await user.click(screen.getByRole("radio", { name: "I have some experience" }));
    await user.click(screen.getByRole("button", { name: "Save answer" }));
    expect(screen.getByRole("textbox")).toHaveValue("Two hours on Sundays");
    await user.click(screen.getByRole("button", { name: "Keep going" }));
    await screen.findByRole("heading", { name: "Your game plan has a direction." });
    expect(provider.mock.calls.at(-1)[0].responses.map(({ answer }) => answer)).toEqual([
      "I have some experience", "Two hours on Sundays",
    ]);
  });
});
