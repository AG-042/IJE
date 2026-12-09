import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import DashboardFrame from "./dashboard-frame";

const navigation = vi.hoisted(() => ({ pathname: "/dashboard", replace: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => navigation.pathname, useRouter: () => navigation }));
vi.mock("../onboarding/auth-dialog", () => ({ default: ({ open, onAuthenticated }) => open ? <button onClick={() => onAuthenticated({ first_name: "Alex" })}>Finish sign in</button> : null }));
const signedIn = () => ({ getCurrentUser: vi.fn(async () => ({ first_name: "Alex" })), signOut: vi.fn(async () => {}) });

describe("DashboardFrame", () => {
  beforeEach(() => { navigation.pathname = "/dashboard"; vi.clearAllMocks(); });
  it("keeps onboarding outside the dashboard", () => {
    navigation.pathname = "/onboarding";
    const authProvider = signedIn();
    render(<DashboardFrame authProvider={authProvider}><h1>Conversation</h1></DashboardFrame>);
    expect(screen.getByRole("heading", { name: "Conversation" })).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Workspace navigation" })).not.toBeInTheDocument();
    expect(authProvider.getCurrentUser).not.toHaveBeenCalled();
  });
  it("shows the correct current section on an activity", async () => {
    navigation.pathname = "/journey/goal/activities/activity";
    render(<DashboardFrame authProvider={signedIn()}><h1>Activity content</h1></DashboardFrame>);
    await screen.findByRole("heading", { name: "Activity content" });
    expect(screen.getByRole("link", { name: "My journeys" })).toHaveAttribute("aria-current", "location");
    expect(screen.getByRole("navigation", { name: "Breadcrumb" })).toHaveTextContent("Activity workspace");
    const brand = screen.getByRole("link", { name: "IJE dashboard" });
    expect(brand).toHaveAttribute("href", "/dashboard");
    expect(brand.querySelector('img[alt=""]')).toHaveAttribute("src", "/icon.png");
    expect(screen.getByRole("link", { name: "Skip to content" })).toHaveAttribute("href", "#workspace-content");
  });
  it("opens mobile navigation and restores focus on Escape", async () => {
    const user = userEvent.setup();
    render(<DashboardFrame authProvider={signedIn()}><h1>Overview content</h1></DashboardFrame>);
    await screen.findByRole("heading", { name: "Overview content" });
    const trigger = screen.getByRole("button", { name: "Open navigation" });
    await user.click(trigger);
    const dialog = screen.getByRole("dialog", { name: "Your workspace" });
    expect(within(dialog).getByRole("link", { name: "Overview" })).toHaveAttribute("aria-current", "page");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
  });
  it("gates saved content until sign in completes without changing the route", async () => {
    const user = userEvent.setup();
    navigation.pathname = "/journey/review";
    render(<DashboardFrame authProvider={{ getCurrentUser: vi.fn(async () => null) }}><h1>Saved plan</h1></DashboardFrame>);
    await user.click(await screen.findByRole("button", { name: "Sign in to your space" }));
    expect(screen.queryByRole("heading", { name: "Saved plan" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Finish sign in" }));
    expect(await screen.findByRole("heading", { name: "Saved plan" })).toBeInTheDocument();
    expect(navigation.replace).not.toHaveBeenCalled();
  });
  it("recovers from a failed session check and signs out", async () => {
    const authProvider = signedIn();
    authProvider.getCurrentUser.mockRejectedValueOnce(new Error("Offline"));
    render(<DashboardFrame authProvider={authProvider}><h1>Overview content</h1></DashboardFrame>);
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    await screen.findByRole("heading", { name: "Overview content" });
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith("/"));
  });
});
