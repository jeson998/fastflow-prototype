# SnapDo Obsidian Atelier — Stitch Product Brief

## Product

SnapDo is a desktop quick-capture and personal work coordination tool. It is invoked above whatever the user is currently doing, records information immediately, and lets that information flow between four independently enabled capabilities:

1. Flash Notes
2. Todo
3. Kanban
4. Ledger

The design must be a floating desktop application instrument, not a full-screen web dashboard.

## Core behavior

- A persistent command capture field creates content in the current capability.
- It recognizes `#project`, `@member`, `!priority`, `^date`, amounts, and slash commands.
- `Tab` changes the creation destination.
- Global search covers notes, tasks, projects, comments, and transactions.
- Notes can become tasks, board cards, or transactions and keep source links.
- Todo and Kanban share task state bidirectionally.
- Kanban supports Backlog, This Week, In Progress, and Done.
- Ledger supports personal and project scopes, income/expense, categories, sources, and monthly totals.
- Settings controls shortcuts, capability enablement, projects, members, notifications, appearance, sync, import/export, demo reset, and clearing data.
- More Views contains Overview, Calendar, and Recent Activity.
- Item details open in an internal right inspector.
- The shell can resize; Board and Settings use a wider footprint.

## Required demo content

- Chinese interface and realistic Chinese data.
- AI customer-service project with jeson, 阿伟, 小林, and Sara.
- Flash notes in inbox, linked, converted, and archived states.
- Todo groups for overdue, today, undated, and completed.
- Kanban cards with due dates, subtasks, comments, assignees, and priorities.
- Ledger rows including server renewal, lunch, coffee, API usage, equipment, and a client payment.

## Experience priorities

1. Immediate visual authority when the shell appears.
2. Fast capture without navigating away.
3. Clear hierarchy with moderate information density.
4. Progressive disclosure; no page should feel packed with controls.
5. Strong, consistent identity across all four capabilities.
6. Responsive shell, touch-safe narrow layout, and visible keyboard focus.
7. Short, weighty spring motion and no distracting continuous animation.

## Design direction

Use the complete design system in `DESIGN.md`: Obsidian Atelier, graphite metal and smoked glass, warm ivory typography, one burnished signal accent, command-led asymmetric composition, vertical mode index, editorial lists, structural Kanban lanes, large mono ledger readings, and internal inspectors.

Do not reference or imitate any existing SnapDo UI. Create the screen from this functional brief and design philosophy only.

