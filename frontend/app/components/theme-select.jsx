"use client";

import { useSyncExternalStore } from "react";
import { CaretDownIcon, MoonIcon, SunIcon, DesktopIcon } from "./icons";
import {
  readThemePreference,
  setThemePreference,
  subscribeToThemePreference,
} from "./theme-preference";

const serverPreference = () => "system";

export default function ThemeSelect() {
  const preference = useSyncExternalStore(
    subscribeToThemePreference,
    readThemePreference,
    serverPreference,
  );
  const Icon = preference === "dark" ? MoonIcon : preference === "light" ? SunIcon : DesktopIcon;

  return (
    <label className="theme-control">
      <span className="sr-only">Appearance</span>
      <Icon size={18} weight="regular" className="theme-control-icon" aria-hidden="true" />
      <select value={preference} onChange={(event) => setThemePreference(event.target.value)}>
        <option value="system">System</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
      <CaretDownIcon size={12} weight="bold" className="theme-control-caret" aria-hidden="true" />
    </label>
  );
}
