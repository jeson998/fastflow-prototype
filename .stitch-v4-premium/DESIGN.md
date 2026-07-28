# Design System: SnapDo Obsidian Atelier

## 1. Visual Theme & Atmosphere

SnapDo is a premium desktop quick-capture instrument that appears above the user's current work. It should feel like a precisely machined object: quiet, focused, weighty, and fast.

- Density: 6/10 — balanced daily-tool density, never sparse and never crowded.
- Variance: 7/10 — asymmetric command-led composition with deliberate offsets.
- Motion: 6/10 — short, weighty spring transitions with restrained choreography.
- Material reference: smoked graphite glass, anodized dark metal, warm paper labels, and one burnished signal color.
- The application remains a floating desktop workspace, not a full-screen SaaS dashboard.
- The surrounding desktop context is dimmed and defocused so the SnapDo instrument has immediate presence.

## 2. Color Palette & Roles

- **Obsidian Shell** (#171816) — outer application body and deepest surface.
- **Graphite Plane** (#22231F) — primary content surface and raised working regions.
- **Warm Carbon** (#2B2C27) — selected rows, hover states, inspectors, contextual panels.
- **Ivory Ink** (#F2EEE5) — primary headings and active content.
- **Stone Text** (#B0ACA2) — secondary descriptions and inactive navigation.
- **Ash Metadata** (#77766F) — timestamps, keyboard hints, tertiary information.
- **Metal Hairline** (#3B3C36) — structural dividers and inner edge refraction.
- **Burnished Signal** (#D16A49) — the only accent; active mode, primary action, focus ring, urgent state, and flow animation.

Rules:

- Never use pure black or pure white.
- Never use purple, blue neon, rainbow, or iridescent gradients.
- Never introduce a second decorative accent.
- Use opacity, line weight, typography, icons, signs, and labels instead of relying on multiple colors.
- Shadows are tinted warm charcoal, never generic black.

## 3. Typography Rules

- **Display and UI headings:** Geist, Satoshi, or General Sans; weights 560–720; tight tracking from -0.02em to -0.045em.
- **Body and controls:** Geist or Satoshi; weights 420–620; relaxed line-height between 1.45 and 1.6.
- **Metadata and numbers:** JetBrains Mono or Geist Mono; tabular figures; compact but legible.
- Minimum regular UI text is 13px on desktop and 14px on touch layouts.
- Primary screen title is 28–36px, controlled rather than oversized.
- Small technical labels use 10–11px mono with +0.1em tracking.
- No serif fonts and no Inter.
- Avoid all-caps except short technical labels under 16 characters.

## 4. Component Stylings

### Floating shell

- Default desktop footprint around 980 × 660px, expanding to 1120 × 720px for Kanban and Settings.
- Outer radius 22px with a 1px translucent metal edge.
- Use one deep, soft shadow and a subtle inner top highlight to suggest machined glass.
- Apply an extremely subtle fixed grain texture at 1–2% opacity.
- No large glowing halo.

### Command capture

- The capture field is the dominant first element, not a small toolbar input.
- Height 68–76px with large 17–19px input text.
- Brand mark is a custom geometric monogram, not a lightning bolt and not a gradient square.
- Context tokens for project, person, priority, date, and destination appear only after input begins.
- Keyboard hints are compact mono keycaps, never decorative pills.

### Navigation

- Use a narrow vertical mode index with four capabilities in fixed order:
  01 Flash Notes, 02 Todo, 03 Board, 04 Ledger.
- Active mode is signaled by a short burnished line, ivory text, and subtle warm-carbon background.
- Settings and More stay visually separated at the bottom.
- Do not use a generic horizontal segmented control.

### Lists

- Prefer editorial rows with hairline dividers over card stacks.
- Show only title, one line of context, and a restrained trailing status.
- Row actions appear on hover, focus, or selection.
- Selected rows use a low-contrast warm-carbon plane and a 2px signal marker.

### Kanban

- Columns are structural lanes separated by hairlines, not four white cards.
- Cards use graphite-on-graphite tonal separation and tight inner radii around 10–12px.
- Each card shows title, due date, task progress, comment count, and one compact assignee mark.
- Drag state uses slight rotation, elevation, and opacity only.
- Backlog is a collapsible rail or drawer, never a permanently wide fifth column.

### Ledger

- Use a large mono balance as the primary instrument reading.
- Income and expense remain understandable through plus/minus signs, labels, and placement; do not add green and red decorative colors.
- Transactions are editorial rows with category glyph, description, source, and right-aligned tabular amount.

### Inspectors and settings

- Item details open in a right inspector inside the shell.
- Inspector width is 340–380px; it does not obscure the primary title.
- Settings use a vertical category index and one focused group at a time.
- Destructive actions sit behind a second disclosure step.

### Buttons and controls

- Primary button: burnished signal fill, ivory label, 9–10px radius.
- Secondary button: transparent or warm-carbon surface with visible hairline.
- Icon buttons: 36–40px desktop, 44px touch target on narrow screens.
- Active press moves 1px downward and scales to 0.985.
- No neon glow, no excessive pill shapes, no emoji icons.

## 5. Layout Principles

- Grid-first composition: 72px mode rail + flexible workspace + optional inspector.
- Command capture is a full-width header within the shell.
- Main content uses a maximum readable line length and deliberate negative space.
- Progressive disclosure is mandatory: advanced filters, batch actions, detail fields, and secondary views appear only on request.
- Lists and boards should occupy most of the usable height; avoid empty decorative headers.
- Do not create three equal summary cards or generic bento grids.
- Every element occupies a clean spatial zone; no text overlaps.
- Floating elements keep at least 20px from shell edges.

## 6. Responsive Rules

- At widths below 820px, the vertical mode rail becomes a compact bottom mode dock.
- At widths below 680px, the inspector becomes a full content overlay inside the shell.
- Kanban remains horizontally contained inside the workspace; the page itself never gains horizontal overflow.
- Multi-column settings collapse to a horizontal category strip plus one content column.
- Typography scales with clamp(), and touch controls remain at least 44px.
- The floating shell uses 12px outer viewport clearance on phone-sized screens.

## 7. Motion & Interaction

- Default spring feel: stiffness 100, damping 20.
- Entering views: 180–260ms opacity plus 8–12px translate.
- Inspector: 260–340ms spring slide with a subtle content fade.
- Mode changes: active marker glides; content cascades in groups, not every row independently.
- Flow conversion: a small burnished signal trace travels from the source row toward the target mode.
- Hover feedback uses color, opacity, border, or a maximum 2px lift.
- Animate only transform and opacity for primary motion.
- Decorative infinite animation is banned; only active synchronization or loading states may loop.
- Respect prefers-reduced-motion.

## 8. Product Voice

- Chinese copy is direct, calm, and specific.
- Use realistic names, projects, amounts, dates, and comments.
- Avoid exclamation marks, marketing language, and AI clichés.
- Status messages describe exactly what changed and whether it synchronized.

## 9. Anti-Patterns (Banned)

- No purple or blue AI gradients.
- No lightning-bolt logo.
- No white glass card floating over a blurred IDE.
- No generic full-screen sidebar dashboard.
- No horizontal segmented navigation for the four core modes.
- No Inter, generic serif fonts, pure black, or pure white.
- No emoji icons.
- No neon outer glow.
- No excessive gradient text.
- No 3-column equal card rows.
- No generic white cards with border and shadow everywhere.
- No giant empty header areas.
- No decorative perpetual motion.
- No overlapping text or clipped controls.
- No placeholder names, round fake metrics, or filler copy.

