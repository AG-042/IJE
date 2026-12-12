"use client";

import { useSyncExternalStore } from "react";
import { MoonIcon, SunIcon } from "./icons";
import { ToggleGroup, ToggleGroupItem } from "./ui/toggle-group";
import { readThemePreference, setThemePreference, subscribeToThemePreference } from "./theme-preference";

export default function ThemeSelect() {
  const preference = useSyncExternalStore(subscribeToThemePreference, readThemePreference, () => "light");

  return (
    <ToggleGroup className="theme-switch" aria-label="Appearance" type="single" value={preference}
      onValueChange={(next) => { if (next) setThemePreference(next); }}>
      <ToggleGroupItem value="light">
        <SunIcon size={14} weight="regular" aria-hidden="true" />Light
      </ToggleGroupItem>
      <ToggleGroupItem value="dark">
        <MoonIcon size={14} weight="regular" aria-hidden="true" />Dark
      </ToggleGroupItem>
    </ToggleGroup>
  );
}
