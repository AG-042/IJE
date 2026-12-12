"use client";

// shadcn/ui New York Toggle Group, adapted to IJE's CSS tokens and the
// standalone Radix primitive so the existing app does not need Tailwind.
import * as ToggleGroupPrimitive from "@radix-ui/react-toggle-group";

export function ToggleGroup({ className = "", ...props }) {
  return <ToggleGroupPrimitive.Root data-slot="toggle-group" className={`ui-toggle-group ${className}`.trim()} {...props} />;
}

export function ToggleGroupItem({ className = "", ...props }) {
  return <ToggleGroupPrimitive.Item data-slot="toggle-group-item" className={`ui-toggle-group-item ${className}`.trim()} {...props} />;
}
