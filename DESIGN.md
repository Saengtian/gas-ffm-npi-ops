---
name: FFM NPI Ops
description: The andon board for FDB fan-assembly NPI programs across nine gates.
colors:
  graphite-950: "#020617"
  graphite-900: "#0f172a"
  graphite-800: "#1e293b"
  graphite-700: "#334155"
  graphite-600: "#475569"
  graphite-500: "#64748b"
  graphite-400: "#94a3b8"
  graphite-300: "#cbd5e1"
  graphite-200: "#e2e8f0"
  graphite-100: "#f1f5f9"
  graphite-50: "#f8fafc"
  paper: "#ffffff"
  signal-blue: "#2563eb"
  signal-blue-strong: "#1d4ed8"
  gate-green: "#10b981"
  gate-green-deep: "#047857"
  hold-amber: "#f59e0b"
  hold-amber-deep: "#b45309"
  blocked-red: "#f43f5e"
  blocked-red-deep: "#be123c"
  sheet-sky: "#38bdf8"
typography:
  display:
    fontFamily: "ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Helvetica Neue, Arial, sans-serif"
    fontSize: "32px"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "-0.01em"
  headline:
    fontFamily: "ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Helvetica Neue, Arial, sans-serif"
    fontSize: "24px"
    fontWeight: 700
    lineHeight: 1.33
    letterSpacing: "-0.01em"
  view:
    fontFamily: "ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Helvetica Neue, Arial, sans-serif"
    fontSize: "20px"
    fontWeight: 700
    lineHeight: 1.4
  title:
    fontFamily: "ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Helvetica Neue, Arial, sans-serif"
    fontSize: "16px"
    fontWeight: 600
    lineHeight: 1.5
  body:
    fontFamily: "ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Helvetica Neue, Arial, sans-serif"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Helvetica Neue, Arial, sans-serif"
    fontSize: "11px"
    fontWeight: 600
    lineHeight: 1.45
    letterSpacing: "0.02em"
  micro:
    fontFamily: "ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Helvetica Neue, Arial, sans-serif"
    fontSize: "11px"
    fontWeight: 700
    lineHeight: 1.4
    letterSpacing: "0.05em"
rounded:
  xs: "2px"
  sm: "4px"
  md: "6px"
  lg: "8px"
  xl: "12px"
  full: "9999px"
spacing:
  1: "4px"
  1-5: "6px"
  2: "8px"
  2-5: "10px"
  3: "12px"
  3-5: "14px"
  4: "16px"
  5: "20px"
  6: "24px"
  8: "32px"
components:
  button-primary:
    backgroundColor: "{colors.graphite-900}"
    textColor: "{colors.paper}"
    rounded: "{rounded.lg}"
    padding: "6px 12px"
    height: "32px"
  button-primary-dark:
    backgroundColor: "{colors.graphite-700}"
    textColor: "{colors.paper}"
    rounded: "{rounded.lg}"
    padding: "6px 12px"
    height: "32px"
  button-secondary:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.graphite-700}"
    rounded: "{rounded.lg}"
    padding: "6px 12px"
    height: "32px"
  nav-item-active:
    backgroundColor: "{colors.signal-blue}"
    textColor: "{colors.paper}"
    rounded: "{rounded.lg}"
    padding: "10px 12px"
  card:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.graphite-900}"
    rounded: "{rounded.lg}"
    padding: "16px"
  input:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.graphite-900}"
    rounded: "{rounded.lg}"
    padding: "6px 10px"
    height: "32px"
  status-badge:
    backgroundColor: "{colors.gate-green}"
    textColor: "{colors.gate-green-deep}"
    rounded: "{rounded.md}"
    padding: "2px 8px"
  filter-chip:
    backgroundColor: "{colors.graphite-100}"
    textColor: "{colors.graphite-600}"
    rounded: "{rounded.sm}"
    padding: "2px 8px"
---

# Design System: FFM NPI Ops

## Overview

**Creative North Star: "The Andon Board"**

FFM NPI Ops is the andon board for fan-assembly NPI programs: a dark rail holding the line's name and its live signals, a light working surface carrying the tables, and a small vocabulary of signal lights that mean something. The board is read, not browsed. Density is the point — a gate board that fits on one screen beats a gate board that scrolls beautifully.

The system is built on two materials. Graphite (slate) is the structure: rail, borders, text, dividers. White and graphite-50 are the work surface. Everything else is a signal, and signals are rationed. Green, amber, and red are never decoration; they are only ever a report about state.

Depth is tonal and near-flat. Borders do the separating, a 2xs shadow whispers under filter chips and segmented controls, and real shadow is reserved for overlays that float above the board. Nothing lifts at rest.

**Key Characteristics:**
- Permanently dark left rail in both themes; light workspace in light mode, graphite-800 in dark.
- Signal colors (green / amber / red) used only for state, never for emphasis or branding.
- 11px labels and tabular numerals; the interface is dense by design.
- Every surface token ships with its dark-mode counterpart.
- 8px corners on controls, 12px on overlays; no pills except counters and status dots.

## Colors

A graphite instrument with three signal lamps and one selection accent.

### Primary
- **Signal Blue** (#2563eb): Selection and active state only — the active nav item, the pressed segment of a filter, the current tab. It says "you are here", never "click me".
- **Signal Blue Strong** (#1d4ed8): Hover and focus reinforcement on blue elements.

### Secondary
- **Gate Green** (#10b981 / text #047857): Passing state — Approved, On Track, Active MP, Done, synced.
- **Hold Amber** (#f59e0b / text #b45309): Attention without failure — In Review, Conditional, On Hold, saving in progress.
- **Blocked Red** (#f43f5e / text #be123c): Failure and risk — Blocked, At Risk, Rejected, sync error.
- **Sheet Sky** (#38bdf8): External links to the Google Sheet and cloud affordances.

### Neutral
- **Graphite 950** (#020617): Sidebar body in light mode; the darkest frame.
- **Graphite 900** (#0f172a): Dark-mode surfaces (header, cards), primary button fill, headings.
- **Graphite 800** (#1e293b): Dark-mode page background, hover fills, dark-mode borders.
- **Graphite 200** (#e2e8f0): Light-mode borders and dividers.
- **Graphite 100** (#f1f5f9): Inactive segmented-control track, subtle fills.
- **Graphite 50** (#f8fafc): Light-mode page background, filter bar.
- **Graphite 600 / 500 / 400** (#475569 / #64748b / #94a3b8): Secondary, tertiary, and disabled text.
- **Paper** (#ffffff): Light-mode cards, inputs, header.

### Named Rules
**The Andon Rule.** A signal color appears only where a state is being reported. If removing the color would not remove information, the color does not belong.

**The One Accent Rule.** Signal Blue marks position and selection. Graphite 900 marks the one commit action per screen ("New Program"). No screen gets a second blue button competing with the active nav item.

**The Paired Rule.** Every surface, border, and text token ships with its dark counterpart in the same className (`bg-white dark:bg-slate-900`). A token without a pair is a bug.

## Typography

**Display Font:** system UI sans (ui-sans-serif, system-ui, Segoe UI, Roboto)
**Body Font:** the same stack, one family only
**Label/Mono Font:** none — numerals use `tabular-nums`, not a mono family

**Character:** A neutral system sans at small sizes, held together by weight and letter-spacing rather than size. The scale is compressed on purpose: most of the interface lives between 10px and 14px.

### Hierarchy
Adjacent named steps are at least 1.25:1 apart: 12 → 16 → 20 → 24 → 32. The 11px tier is the functional floor for labels and micro-copy, not a body-text size.

- **Display** (700, 32px, 1.25): Page-level totals and empty-state headlines. Rare.
- **Headline** (700, 24px, 1.33): Desktop view title; section openers in reports.
- **View** (700, 20px, 1.4): Mobile view title and the first heading a phone user reads.
- **Title** (600, 16px, 1.5): Card and section headers, program names, table group labels.
- **Body** (400, 12px, 1.5): Table cells, descriptions, form values. The default.
- **Label** (600, 11px, +0.02em): Buttons, filter labels, badge text.
- **Micro** (700, 11px, +0.05em, uppercase): Sidebar section headers, column group labels, counters. 11px is the floor for functional text.

### Named Rules
**The Number Rule.** Every numeric readout — counts, Cpk, FPY, percentages, revisions — carries `tabular-nums`. Numbers that shift width are unreadable in a table.

**The Two-Weight Rule.** Emphasis comes from weight (400 → 600 → 700) before size. A 12px semibold label outranks a 14px regular one.

## Layout

A fixed dark rail (264px expanded, 74px collapsed) and a flexible workspace. The workspace is a vertical stack: a 56px sticky header, a filter bar, then scrolling content. Content pages use a 16–24px gutter (`px-4 lg:px-6`) and card grids built on `gap-3` to `gap-4`.

Tables are the primary layout primitive: full-width, `text-xs`, `tabular-nums` on numeric columns, right-aligned numbers, `whitespace-nowrap` on identifiers. Rows are compact (`py-2`), separated by 1px graphite-200 borders rather than zebra striping.

Responsive behavior is a single breakpoint philosophy: the rail becomes an overlay drawer below `lg` (1024px) behind a backdrop; filter controls stack into a 2-column grid below `sm` (640px); secondary header actions hide their text labels below `sm` and keep the icon. Nothing is hidden that carries state — only labels collapse.

## Elevation & Depth

Near-flat and tonal. At rest, structure comes from 1px borders (`border-slate-200` / `dark:border-slate-800`) and background steps (white on graphite-50; graphite-900 on graphite-950). Shadows are reserved for things that genuinely float.

### Shadow Vocabulary
- **Whisper** (`shadow-2xs`): Filter chips, segmented controls, the active nav pill — enough to separate a control from its track, not enough to lift it.
- **Overlay** (`shadow-2xl`): Modals, drawers, and popovers only.

### Named Rules
**The Flat-By-Default Rule.** If an element is in the page flow, it has a border, not a shadow. Shadow means "above the board".

## Shapes

Rectilinear with softened corners. Controls use 8px (`rounded-lg`); small chips and badges use 4–6px (`rounded` / `rounded-md`); overlays use 12px (`rounded-xl`). Pills (`rounded-full`) are reserved for status dots, avatars, and numeric counters — never for buttons or cards.

Borders are 1px and always present on cards, inputs, and table containers; they are the primary shape signal. Dividers inside cards are 1px at 80% opacity. No clipped corners, no notches, no skewed geometry.

## Components

Instrument-panel precise: small, square-shouldered controls that read like switches and readouts.

### Buttons
- **Shape:** 8px radius, 32px tall, 12px horizontal padding, 11–12px semibold label.
- **Primary:** Graphite 900 fill, white text. One per screen, reserved for the commit action ("New Program").
- **Secondary:** White fill, graphite-200 border, graphite-700 text. The default for "New Task", filters, and toolbar actions.
- **Hover / Focus:** Background steps one tone (graphite-50 → graphite-100 on secondary; graphite-800 on primary). Focus uses the blue ring, not a border color change.
- **Ghost / Icon:** No fill or border until hover; 8px radius; used for header icons and row actions.

### Chips
- **Style:** 4px radius, `text-[10px]`–`text-[11px]` bold, colored fill at the 50 step with matching 200 border and 700 text.
- **State:** The segmented filter chip sits in a graphite-100 track; the selected segment is Signal Blue on white text with `shadow-2xs`.

### Cards / Containers
- **Corner Style:** 8px (`rounded-lg`); 12px only for large feature cards.
- **Background:** White / graphite-900 in dark.
- **Shadow Strategy:** None at rest (see Elevation).
- **Border:** 1px graphite-200 / graphite-800.
- **Internal Padding:** 16px default, 12px in dense table cards.

### Inputs / Fields
- **Style:** White fill, 1px graphite-200 border, 8px radius, 32px tall, 12px text.
- **Focus:** Blue ring at 2px offset, border unchanged.
- **Error / Disabled:** Rose-300 border and rose-700 helper text; disabled drops to 50% opacity and graphite-400 text.

### Navigation
- **Rail:** Always graphite-950 (graphite-900 in dark mode), 264px / 74px, white wordmark in 12px bold uppercase, 10px graphite-400 subtitle.
- **Item:** 12px medium, graphite-300 text, 8px radius, 40px tall. Active is Signal Blue fill with white text and `shadow-xs`. Hover is graphite-900.
- **Badges:** 10px bold counters, `rounded`, graphite-800 on inactive, blue-500 on active.

### Status Badge (signature)
The system's most-repeated component: a 4px-radius pill-less chip carrying one of ~18 states. Fill at the 50 step, 200 border, 700 text in light mode; 950 fill, 800 border, 300 text in dark. Always `text-[11px]` semibold, `whitespace-nowrap`. The color is the state; the word repeats it so color is never the only carrier.

## Do's and Don'ts

### Do:
- **Do** pair every surface token with its dark-mode counterpart in the same className.
- **Do** use `tabular-nums` on every numeric cell, KPI, and counter.
- **Do** keep the rail dark in both themes; it is the board's frame.
- **Do** carry state in the word as well as the color — a red badge still says "Blocked".
- **Do** use 1px borders for structure and reserve shadow for overlays.
- **Do** keep one Signal Blue selection per region; a second blue means the first one is wrong.

### Don't:
- **Don't** use gradient text, glassmorphism, purple-to-pink accents, floating 3D shapes, or hero illustrations.
- **Don't** use green, amber, or red for decoration, category identity, or emphasis.
- **Don't** introduce a second font family or a monospace face for numbers.
- **Don't** use `rounded-full` on buttons or cards.
- **Don't** lift in-flow cards with shadows at rest.
- **Don't** exceed 14px for body text in tables and dense panels.
