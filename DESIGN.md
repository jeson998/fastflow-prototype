# Design System: FastFlow (formerly SnapDo / Flowline)

## 1. Visual Theme & Atmosphere

FastFlow is a desktop-first workspace built for **small teams** combining **always-accessible desktop summon/auto-hide**, **structured task orchestration**, and **small-team finance & ledger management**. It should feel like a quiet editorial instrument for directing attention, not a conventional project-management dashboard. The interface is calm at rest and precise in motion, combining the restraint of a well-made notebook with the immediacy of a command palette.

- **Atmosphere:** quiet, tactile, editorial, focused, intelligent
- **Density:** 4/10 — daily-app clarity with generous breathing room
- **Variance:** 7/10 — asymmetric composition with a stable information spine
- **Motion:** 5/10 — restrained spring motion that communicates information flow
- **Primary metaphor:** an information runway. Thoughts arrive, gain structure, then flow into tasks, team work, or financial records.
- **Progressive disclosure:** each screen presents one primary decision. Metadata, filters, editing controls, and relationships appear only when an item is selected or a command is invoked.
- **Viewing distance:** laptop at 50–80 cm; primary text must remain comfortable in a floating window around 1100 × 720 px.

The interface must never resemble a generic admin dashboard. Avoid card walls, four equal KPI boxes, permanent filter bars, and dense toolbars. Use negative space, hairline dividers, typographic scale, and contextual inspectors instead of containers around every object.

## 2. Color Palette & Roles

- **Warm Canvas** (`#F2EFE7`) — application background; a quiet paper tone, never pure white
- **Raised Paper** (`#FBFAF6`) — focused workspace, command field, dialogs, and selected sheets
- **Charcoal Ink** (`#191A16`) — primary text and icon strokes; never pure black
- **Graphite Text** (`#55564F`) — supporting copy and inactive navigation
- **Faded Annotation** (`#898A82`) — timestamps, shortcuts, counts, and secondary metadata
- **Pencil Rule** (`#D8D4C9`) — structural dividers and input boundaries
- **Soft Rule** (`#E7E3DA`) — low-priority separators and hover regions
- **Terracotta Signal** (`#C65338`) — the single accent; primary action, active route, focus ring, urgent state, and information-flow marker
- **Signal Wash** (`#F3DED6`) — low-saturation accent background for selection and active context

Use the accent on no more than 8% of the visible interface. Status must not depend on color alone: always pair the signal with text, icon, position, or line treatment. Income, completion, and success states should use neutral ink plus explicit labels rather than introducing extra decorative hues.

## 3. Typography Rules

- **Display and navigation:** `Satoshi`, `"Noto Sans SC"`, sans-serif — confident, compact, slightly tightened tracking
- **Body and controls:** `Satoshi`, `"Noto Sans SC"`, sans-serif — relaxed line height and high Chinese readability
- **Metadata and numeric values:** `"Geist Mono"`, `"JetBrains Mono"`, monospace — timestamps, amounts, counters, keyboard shortcuts, and IDs
- **Page title:** 30–38 px, weight 600, letter spacing `-0.035em`
- **Section title:** 18–22 px, weight 600, letter spacing `-0.02em`
- **Body:** 14–16 px, weight 400–500, line height 1.6
- **Metadata:** 11–12 px, weight 500, letter spacing `0.03em`
- **Chinese body lines:** keep content width below 34 full-width characters where possible

Do not use Inter, Roboto, Arial, generic serif fonts, or oversized marketing typography. Hierarchy comes from rhythm, weight, alignment, and whitespace rather than loud scale alone.

## 4. Core Composition

The desktop app uses three spatial zones, but only one zone carries visual dominance:

1. **Flow Spine — 88 px**
   - A narrow left rail showing the product mark, the four capabilities in order, and settings at the bottom.
   - Capability order is always: 闪念 → 待办 → 看板 → 账本.
   - The active capability is indicated by a terracotta line, clear label, and stronger ink. Avoid filled pill navigation.
   - Disabled capabilities remain absent from the spine.

2. **Focus Canvas — fluid**
   - Contains one calm page title, one contextual sentence, the global capture field, and the current working list or board.
   - The capture field is the visual anchor and behaves like a command line for natural-language input.
   - Lists use editorial rows separated by rules, not individual floating cards.
   - Empty space is intentional and should reveal the window background.

3. **Context Inspector — 320 px, hidden by default**
   - Slides in only after an item is selected.
   - Contains complete content, relationships, editable fields, and destructive actions.
   - Related objects appear as a compact flow map: source → current object → destination.
   - Closing the inspector returns the Focus Canvas to full width.

Secondary views—overview, calendar, activity, archived items, filters, bulk actions—live behind one command menu. They are never permanent top-level navigation.

## 5. Component Stylings

### Global Capture Field

- A wide horizontal composition rather than a boxed search bar.
- 1 px bottom rule, 18–20 px input text, no heavy border or glow.
- Leading mode glyph, natural-language placeholder, and a compact keyboard hint aligned to the far edge.
- As the input is parsed, recognized project, person, date, priority, amount, or destination appears on a second line as quiet text tokens.
- `Enter` commits to the current capability; `Shift + Enter` captures a flash note from anywhere.

### Editorial Rows

- 56–76 px minimum height depending on content.
- Left-aligned content with a small mono timestamp or sequence marker.
- Metadata is revealed on row hover or keyboard focus; persistent metadata is limited to two items.
- Selection uses Signal Wash plus a 2 px Terracotta Signal rule.
- Completion changes text treatment and state label; it must not reduce contrast below readability.

### Kanban

- A horizontal working surface with four columns: Backlog, 本周待办, 进行中, 已完成.
- Columns are separated by vertical hairlines and whitespace, not card containers.
- Cards resemble clipped paper slips with restrained 6–8 px radii, no colored left borders.
- Each column header shows title, count, and one add action. Filters remain in the command menu.
- The backlog may collapse into a slim vertical drawer when space is constrained.

### Ledger

- Financial data is presented as a typographic ledger, not a finance dashboard.
- The monthly balance is one large mono number with income and expense as two supporting lines.
- Transactions are grouped by date and separated with rules.
- Amount alignment is tabular and right-aligned.
- Editing opens in the Context Inspector; deletion requires a confirm step and offers undo.

### Buttons

- Primary button: Terracotta Signal fill, Raised Paper label, 8 px radius.
- Secondary button: transparent, Charcoal Ink text, 1 px Pencil Rule.
- Quiet action: text or icon only; background appears on hover.
- Active press translates down by 1 px. No scale bounce, outer glow, or gradient.
- Every icon-only button includes a visible tooltip and accessible label.

### Inputs

- Label above input; helper text or error below.
- Default treatment is a bottom rule or low-contrast paper field.
- Focus uses a 2 px Terracotta Signal ring or rule.
- Errors use explicit inline text and an icon; never color alone.

### Dialogs and Menus

- Use dialogs only for irreversible confirmation or focused creation.
- Command menu is centered but vertically biased toward the upper third.
- Contextual menus originate from the action that opened them.
- Corners remain 10–14 px; avoid oversized 24–40 px rounded containers.

### Loading, Empty, and Error States

- Loading uses layout-matched skeleton lines with a subtle left-to-right paper sheen.
- Empty states are small composed instructions showing the next valid action; no decorative emoji.
- Runtime recovery must explain what happened and present one clear recovery action.

## 6. Interaction & Motion

- Default motion uses spring-like easing approximating `cubic-bezier(.22, .8, .28, 1)`.
- Inspector entrance: 220 ms transform and opacity.
- List reveal: 20–30 ms stagger per row, capped at 200 ms.
- Mode transitions: preserve the capture field position while the content plane crossfades and shifts 8 px.
- Moving a flash note into another capability animates a short terracotta trace from the selected item toward the Flow Spine destination.
- Dragging a task uses a paper-lift shadow and a precise insertion rule.
- Buttons and rows respond within 150–220 ms.
- Animate only `transform` and `opacity`; fixed grain may be used at under 2% opacity.
- Respect `prefers-reduced-motion`; all information must remain understandable without animation.
- Avoid perpetual decorative motion. Only the active sync indicator may use a slow, subtle pulse.

## 7. Responsive Rules

- **Above 1024 px:** Flow Spine + Focus Canvas; Context Inspector overlays or occupies 320 px when open.
- **768–1023 px:** Flow Spine reduces to 64 px and labels move to tooltips; inspector overlays the canvas.
- **Below 768 px:** navigation becomes a compact bottom flow bar; canvas is single-column; inspector becomes a full-height sheet.
- No horizontal page scrolling. Kanban alone may use an intentional contained horizontal scroller.
- Touch targets are at least 44 × 44 px.
- Typography uses `clamp()` and never drops body copy below 14 px.
- Focus order follows visual order, and every primary workflow is keyboard accessible.

## 8. Functional Principles

- Capture first, structure later.
- Keep one dominant action per screen.
- Preserve object continuity: a flash note converted to a task or bill keeps a visible source link.
- Switching capabilities changes the destination context but not the capture behavior.
- Disabled capabilities remove navigation, commands, search results, and conversion actions without deleting data.
- Todo and Kanban represent the same task objects; completion and movement remain synchronized.
- Search spans notes, tasks, projects, comments, tags, and bills, grouped by object type.
- Destructive actions require confirmation where appropriate and expose undo.
- Settings use progressive sections; feature toggles appear as a simple ordered capability list, not a grid of promotional cards.

## 9. Anti-Patterns — Never Do

- No visual reference to the existing SnapDo prototype.
- No purple, blue-neon, pink, or multicolor gradients.
- No pure black or pure white.
- No emoji used as icons or decoration.
- No Inter, Roboto, Arial, or serif typography.
- No card wall, equal KPI grid, or three-column feature layout.
- No permanent dense filter toolbar.
- No filled pill navigation for the four core capabilities.
- No colored left-border cards.
- No glassmorphism, neon glow, oversized blur, or floating translucent blobs.
- No huge corner radii, excessive shadows, or elevation without hierarchy.
- No generic admin-dashboard sidebar.
- No fabricated analytics or meaningless round-number statistics.
- No AI copywriting clichés or English filler labels where concise Chinese copy is clearer.
- No overlapping text and graphics.
- No motion that changes layout dimensions or blocks interaction.

## 10. Visual Ownership & Convergence

There is **one** product visual source of truth: this file (`DESIGN.md`) plus `@fastflow/ui` (`packages/ui`).

- **Single product frontend:** `apps/web` (React 19 + TypeScript + `@fastflow/ui`) is the sole product frontend consuming `DESIGN.md` tokens. All new screens, components, and accent decisions go into `apps/web` and `packages/ui`.
- **Windows desktop shell (`apps/desktop`, Tauri 2):** Default interaction model is **persistent edge mini Dock + global shortcut summon + blur auto-hide**. Phase 1 will unify the Rust dual-window dock shell (preserved for reference on `exp/tapnow-dock-shell`) directly with `@fastflow/web` so desktop and web share one visual system and one codebase.
- **Retired prototype & frozen skins (`archive/prototype-v8/`):** Legacy `snapdo-prototype-v4.html`, `fastflow-v8.js`, `fastflow-v8.css`, `fastflow-todoist-theme.css`, and `stitch-taskflow.css` are archived for interaction reference only and have exited the product mainline. Do not add product views, a second accent system, or a competing type ramp there.
- **Frozen clients:** `apps/chrome-extension`, `apps/utools`, and `apps/mobile` (macOS / iPadOS) are frozen until Windows desktop + Web are stable.
- Desktop teal/green host colors and legacy Inter/black leftovers are migration residue and must not be copied forward.

