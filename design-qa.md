# Design QA — FastFlow Desktop Capture Layer

Date: 2026-07-28

## Scope

- Source visual: `C:\Users\Administrator\.codex\generated_images\019f9efa-654e-7293-8eba-d30c467320e2\call_seDp94cXUTI5c88MLmtauJas.png`
- Implementation: `D:\code\todo-kanban\snapdo-prototype-v4.html`
- Final full-view evidence: `D:\code\todo-kanban\design-qa-implementation-final-1280x720.png`
- Source/implementation comparison: `D:\code\todo-kanban\design-qa-comparison-pass3.png`
- Deformation evidence:
  - `D:\code\todo-kanban\design-qa-implementation-pass3-demo-a-1280x720.png`
  - `D:\code\todo-kanban\design-qa-implementation-pass3-demo-b-1280x720.png`
- Responsive evidence:
  - `D:\code\todo-kanban\design-qa-responsive-fixed2-720x900.png`
  - `D:\code\todo-kanban\design-qa-responsive-900x620.png`

## Comparison conditions

- Source pixels: 1487 × 1058.
- Implementation capture: 1280 × 720 at CSS viewport 1280 × 720 and density 1.
- Responsive captures: 720 × 900 and 900 × 620.
- State: light theme, 闪念箱主视图, desktop status rail enabled, voice orb open/listening.
- Focused motion state: settings preview temporarily drives synthetic audio energy to capture two distinct deformation frames.

## Fidelity surfaces

1. Composition: the desktop layer remains independent of the main FastFlow window; a full-height rail occupies the far-left edge and the compact orb defaults to the bottom-right.
2. Hierarchy: the main product stays visually dominant, while the rail and orb remain peripheral, glanceable controls with no explanatory chrome.
3. Typography: no extra labels surround the orb or rail; existing FastFlow iOS-style system font and restrained type hierarchy remain intact.
4. Color/material: the rail uses a black chassis with segmented green/amber/red energy cells; the orb uses a transparent amber-gold liquid/glass asset with internal light flow.
5. Motion: rail cells update with staggered, direction-aware motion; voice energy deforms the orb surface and internal ribbon only. No outer rings, satellites, particles, or added background panel remain.

## Interaction verification

- Double-clicking any rail region opens or closes the orb.
- `Ctrl + Alt + Space` independently opens/closes the orb even when the main popup and rail are disabled.
- `T` or right-click opens the minimal text fallback; Enter stores the content in 闪念 and Escape closes it.
- Microphone analysis and supported browser speech recognition feed the voice state; settings preview provides a deterministic prototype demonstration.
- Settings expose independent status-rail enablement, automatic listening, shortcut recording, and “呼出语音球”.
- The rail can be disabled without disabling the orb shortcut.
- At 1280 × 720, the orb and settings popup do not overlap.
- At 720 × 900 and 900 × 620, the popup reserves bottom space for the orb; no horizontal or vertical overflow was observed.
- Final script syntax check passed with `node --check fastflow-v8.js`.
- Browser verification reported no console warnings or errors in the completed implementation captures.

## Iteration log

| Pass | Severity | Finding | Resolution |
| --- | --- | --- | --- |
| 1 | P2 | A light strip remained behind the rail and weakened the reference’s dark chassis. | Added a narrow dark backing and preserved the 5 px segmented visual core. |
| 1 | P2 | Audible/synthetic input produced deformation that was too subtle. | Increased analyser sensitivity and expanded border-radius, scale, rotation, and internal-image displacement ranges. |
| 2 | P2 | The orb overlapped the wide settings popup by 8 px at 1280 × 720. | Moved the desktop orb to a 6 px right offset; measured popup right and orb left both at 1208 px. |
| 3 | P2 | The narrow popup could overlap the orb at 720 × 900. | Added an orb-open responsive reservation; rechecked 720 × 900 and 900 × 620 with zero overlap and zero overflow. |

## Intentional deviations

- The source satellite dot and any surrounding effects were removed to follow the final product direction: the orb itself is the only animated voice object.
- The source shows the layer over VS Code; the implementation keeps the same desktop-layer relationship over the existing FastFlow product rather than reproducing the source application background.

## Remaining findings

No actionable P0, P1, or P2 fidelity issues remain.

## Kanban drag follow-up

- Evidence: `D:\code\todo-kanban\design-qa-kanban-drag-final.png`
- Replaced native HTML5 drag feedback with a Pointer Events overlay, RAF-coalesced movement, direction-aware insertion thresholds, and interruptible FLIP transforms.
- Verified same-column middle insertion, cross-column movement, empty-column placement, cleanup after landing, and persistence after reload.
- Final demo order after verification: `week [4]`, `doing [5,1,2]`, `review [3]`, `done [10,11]`.
- At the 702 × 911 test viewport, the context toolbar no longer overlaps column headers or cards; document overflow remained false on both axes.
- Final browser console contained no warnings or errors.

## Final result

passed
