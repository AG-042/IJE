import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import ThemeSelect from "./theme-select";
import { THEME_STORAGE_KEY } from "./theme-preference";

beforeEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute("data-theme");
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.removeAttribute("data-theme");
});

describe("appearance", () => {
  it("applies and restores a manual theme, then returns control to the OS", () => {
    const first = render(<ThemeSelect />);
    const appearance = screen.getByRole("combobox", { name: "Appearance" });
    expect(appearance).toHaveValue("system");

    fireEvent.change(appearance, { target: { value: "dark" } });
    expect(document.documentElement).toHaveAttribute("data-theme", "dark");
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");

    first.unmount();
    render(<ThemeSelect />);
    const restored = screen.getByRole("combobox", { name: "Appearance" });
    expect(restored).toHaveValue("dark");

    fireEvent.change(restored, { target: { value: "light" } });
    expect(document.documentElement).toHaveAttribute("data-theme", "light");
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("light");

    fireEvent.change(restored, { target: { value: "system" } });
    expect(document.documentElement).not.toHaveAttribute("data-theme");
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
  });
});
