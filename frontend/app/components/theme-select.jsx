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
      <ToggleGroupItem value="light" aria-label="Light">
        <SunIcon size={19} weight="regular" aria-hidden="true" />
      </ToggleGroupItem>
      <ToggleGroupItem value="dark" aria-label="Dark">
        <MoonIcon size={19} weight="regular" aria-hidden="true" />
      </ToggleGroupItem>
    </ToggleGroup>
  );
}
