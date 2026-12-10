import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import LessonCoach from "./lesson-coach";

const initial = {
  known: {}, history: [], closed: false, ai_help: false, path: [],
  card: { question: "What did you build the site with?", choices: ["Plain HTML/CSS"] },
};
const answered = {
  ...initial,
  card: { ...initial.card, explanation: "A database keeps information an app needs later." },
  history: [{
    id: "turn-1", learner: "What is a database?",
    coach: { explanation: "A database keeps information an app needs later." },
  }],
};
const json = data => ({ ok: true, json: async () => data });

it("answers a learner question, keeps the current step, and resumes it from saved history", async () => {
  const fetcher = vi.fn()
    .mockResolvedValueOnce(json(initial))
    .mockResolvedValueOnce(json(answered))
    .mockResolvedValueOnce(json(answered));
  const user = userEvent.setup();
  const view = render(<LessonCoach goalId="goal" activityId="activity" client={fetcher} />);
  expect(await screen.findByText(initial.card.question)).toBeVisible();
  await user.type(screen.getByRole("textbox", { name: "Reply or ask a question" }), "What is a database?");
  await user.click(screen.getByRole("button", { name: "Send reply" }));
  expect((await screen.findAllByText(answered.card.explanation)).some(el => el.closest("[aria-live]"))).toBe(true);
  expect(screen.getByText(initial.card.question)).toBeVisible();
  expect(JSON.parse(fetcher.mock.calls[1][1].body)).toMatchObject({ message: "What is a database?", request_id: expect.any(String) });
  view.unmount();
  render(<LessonCoach goalId="goal" activityId="activity" client={fetcher} />);
  expect(await screen.findByText("Earlier conversation (1)")).toBeVisible();
  expect(screen.getByText(initial.card.question)).toBeVisible();
});
