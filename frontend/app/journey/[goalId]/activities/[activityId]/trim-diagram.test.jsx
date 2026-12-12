import { describe, expect, it } from "vitest";
import { isFiveSecondTrim } from "./trim-diagram";

describe("task illustration", () => {
  it("shows the diagram when it matches the actual trim task, even without photo feedback", () => {
    expect(isFiveSecondTrim({ title: "Trim your clip", objective: "", instructions: "Cut the first second from a five-second video.", exercises: [] })).toBe(true);
  });
  it("does not reuse the CapCut diagram for a different duration or a non-video task", () => {
    expect(isFiveSecondTrim({ title: "Trim your clip", objective: "", instructions: "Cut the first second from a 30-second video.", exercises: [] })).toBe(false);
    expect(isFiveSecondTrim({ title: "Trim the page", objective: "", instructions: "Read a five-second passage; cut the first second.", exercises: [] })).toBe(false);
  });
});
