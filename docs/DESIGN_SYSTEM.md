# IJE — Creative Playground

IJE feels curious, warm, and capable. Use expressive details around a clear task, with calm spacing and readable type. The companion supports a moment; it never covers controls or floats persistently.

## Foundation

- Navy `#182744`: primary text and actions; Soft White `#F8F9FB`: canvas.
- Seal Blue `#475663`: supporting copy and companion body.
- Crimson Pink `#D94D73`: decorative accents, progress, and focus. Pale Pink `#FBEAF0`: selected surfaces.
- Derived dark pink `#A62D50`: readable pink text and selected-control indicators.
- Bricolage Grotesque: expressive headings, moderate tracking, comfortable line height. DM Sans: interface and body text.
- Keep desktop content bounded. Use a centered goal card, 12–22px corner radii, light borders, and restrained shadows. Preserve visible button labels on mobile.

## Icons and controls

Use [Phosphor React](https://github.com/phosphor-icons/react), exported through `frontend/app/components/icons.js`. Use regular 16–20px icons for actions and duotone 20–24px icons for concept illustrations. Keep decorative SVGs hidden from assistive technology; label icon-only buttons. Avoid Unicode arrows or symbols as interface icons.

Use [Radix Dialog](https://www.radix-ui.com/primitives/docs/components/dialog) for answer review: portaled overlay and sheet, a title and description, Escape dismissal, focus containment, and focus restoration. Retain native radio inputs for quick selections and their keyboard behavior.

## Conversation

Show one prompt at a time, a subtle three-stage progress indicator, quick choices, and a custom answer. Earlier responses remain editable without replacing an unfinished answer. The final summary exposes edits and a clear next action. The current provider is deterministic and answers are not saved to an account.

The SVG companion appears in the goal-card heading and conversational prompts. Thinking motion runs only during loading; all animations respect reduced-motion preferences.

## Post-onboarding workspace

`/dashboard`, `/journeys`, plan review, journey overview, and activity pages share a persistent workspace frame. Desktop uses a white sidebar and a quiet breadcrumb bar; mobile uses a labeled menu button and a focus-contained, Escape-dismissible Radix drawer. Public landing and onboarding stay outside the frame.

The overview prioritizes the most recently accessed unfinished journey, then unfinished ideas. Counts reflect saved activity completions, never artificial streaks or inferred time spent. The library exposes every goal with search and status filters. Navigation only advertises working destinations; new goals remain available without overwriting older journeys.

Use the existing Phosphor icons, pale-pink feature cards, a soft-white canvas, compact readable headings, and companion illustrations at meaningful moments. Keep lesson content on white reading surfaces and use the same contextual navigation for loading and error states. Entry transitions last 240ms, card interactions 180ms, and all movement is disabled for reduced motion. Visible focus, skip navigation, live status feedback, real sign-in recovery, and non-destructive progress actions are part of the shared experience.
