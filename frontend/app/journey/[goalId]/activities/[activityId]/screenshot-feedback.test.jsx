import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import ScreenshotFeedback from "./screenshot-feedback";

afterEach(() => vi.unstubAllGlobals());

it("requires consent, then displays real returned feedback and offers another attempt", async () => {
  const reviewed = { number: 1, status: "reviewed", observation: "The timeline is visible.", next_action: "Play the clip to check the cut." };
  const fetcher = vi.fn()
    .mockResolvedValueOnce({ ok: true, json: async () => ({ attempts: [], remaining: 3 }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ attempts: [reviewed], remaining: 2 }) });
  vi.stubGlobal("fetch", fetcher);
  const user = userEvent.setup();
  render(<ScreenshotFeedback goalId="goal-1" activityId="activity-1" />);
  const file = new File(["test"], "timeline.png", { type: "image/png" });
  await user.upload(await screen.findByLabelText("CapCut timeline screenshot"), file);
  expect(screen.getByRole("button", { name: "Get feedback" })).toBeDisabled();
  await user.click(screen.getByRole("checkbox", { name: /I agree to send this screenshot/ }));
  await user.click(screen.getByRole("button", { name: "Get feedback" }));
  expect(await screen.findByText("The timeline is visible.")).toBeInTheDocument();
  expect(screen.getByText("Play the clip to check the cut.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Submit another screenshot" })).toBeDisabled();
  expect(fetcher.mock.calls[1][1]).toMatchObject({ method: "POST", body: file, headers: { "X-IJE-Review-Consent": "1" } });
});
