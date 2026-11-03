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
