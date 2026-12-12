# UI Tokens

Use the supplied Todoist design analysis for the dashboard's visual values and Chapter 2 for the meaning of status colors. This file contains the subset needed to build the operational screens. Figures 2.20–2.23 define their arrangement. Token names below are proposed CSS custom properties.

---

## How to Use

Define tokens once in the dashboard's shared stylesheet. Components, Leaflet controls/markers, chart legends and exported UI views consume semantic aliases. If SVG or canvas needs a resolved color, read the same CSS value at runtime. Keep numeric measurement thresholds in deployment configuration.

## Color Usage Guide

| Token | Value | Use |
|---|---|---|
| `--canvas` / `--surface` | `#fefdfc` / `#ffffff` | Warm page and white map, chart, form and table panels |
| `--canvas-peach` / `--surface-idle` | `#fff6f0` / `#f9f7f6` | Gentle note surface and inactive or hover rows |
| `--ink` / `--ink-muted` | `#25221e` / `#6f6c69` | Main text and secondary timestamps on light surfaces |
| `--line` / `--line-soft` | `#d8d7d6` / `#e4e4e4` | Panel edges and row dividers |
| `--action-accent` / `--action-lip` | `#e34432` / `#ffb399` | Reference action red and peach lower edge |
| `--action-fill` / `--on-action` | `#bb3629` / `#ffffff` | Accessible red for a solid labeled primary action |
| `--link` / `--fill-subtle` | `#0f66ae` / `#f0efef` | Underlined evidence links, focus indication and neutral controls (fill) |
| `--mint` / `--butter` / `--peach` | `#ebf5f0` / `#fff5db` / `#ffefe5` | Selected navigation, maintenance and critical washes |
| `--sage-wash` / `--sage-ink` / `--sage` | `#f0f6df` / `#4c7a45` / `#78a271` | Normal chip and marker |
| `--orange-wash` / `--orange` | `#fdf0e4` / `#e87600` | Warning chip and marker |

The one adjusted red, `--action-fill`, preserves the paper's 4.5:1 target with white labels. White on the reference red is about **4.09:1**. White on the adjusted red is **5.72:1**. Keep the source red for non-text accents. Muted ink on canvas is **5.14:1**, link blue on white **5.95:1**, and sage ink on sage wash **4.54:1**. Verify other pairings and interactive states against the actual rendered background.

## Status and Chart Aliases

| Meaning | Surface / foreground | Distinguishing treatment |
|---|---|---|
| Normal | Sage wash / sage ink | Green circle and “Normal” |
| Maintenance Alert | Butter / ink | Yellow-tinted square and full label. Outline the square in ink on a light map. |
| Warning | Orange wash / ink | Orange triangle and full label |
| Critical | Peach / ink | Red diamond or prominent red border and full label |
| Stale / Offline | Subtle fill / ink | Gray clock or disconnected icon, specific status and data age |
| Undetermined | White / ink | Dashed boundary, question symbol, explicit “Undetermined” and reason if known |
| Water level | Link blue on surface | Solid line with time and % label, gaps at invalid samples |
| Warning / Critical reference | Orange / action-accent as line colors | Distinct dashes with ink text labels. Optional 30% reference uses neutral dashes and a plain reference label. |

Keep actions and states in distinct components. A muted timestamp, a selected tab and a disabled control communicate different things even when their palette overlaps.

## Typography Utilities

| Purpose | Family, weight | Font size / line height |
|---|---|---|
| Page heading | Graphik 600 | 31 / 39.68 px, letter spacing −0.62 px |
| Stat or reading | Graphik 600 | 22 / 28.16 px |
| Section/card title | Inter 600 | 18 / 31.5 px |
| Body and form label | Inter 500 | 16 / 25.6 px |
| Small button/link | Inter 600 / 500 | 15.5 / 20.93 px |
| Table metadata and caption | Inter 500 | 14.5 / 21.75 px |
| Badge | Inter 500 | 12 / 18 px, letter spacing 0.3 px |

Use Graphik only when a licensed asset is available. Fall back to Inter then system sans-serif. Use tabular numerals for comparing values and durations. Keep full labels readable with browser text zoom.

## Spacing, Radius and Elevation

| Group | Values | Dashboard application |
|---|---|---|
| Spacing scale | 4, 8, 12, 16, 24, 32, 48 px | 4–8 between related labels, 12–16 within forms/rows, 16–24 between panels, 32 for broad gutters |
| Corners | 6, 8, 10, 15 px, full pill | 6 for chips, 8 for controls, 10 for tables and panels, 15 for feature tiles or an image frame |
| Surface depth | 1 px hairline, flat surface | Overview and detail panel edges. Reserve a short peach lower lip for the primary action if used. |
| Controls | 9 × 14 px compact padding, 8 × 13 px table action padding | Reference sizes. Use a 44 px interactive target for field controls, with larger hit area around compact icons. |
| Cards and notices | 16 × 24 px tile padding, 16 px notice padding | Summary tiles and relevant operational notices |

## Component Tokens and Invariants

- Primary button uses action fill, white text and 8 px corners. Use neutral fill with ink for a secondary action and link blue for navigation. Use a visible focus outline with separation from the control.
- Selected navigation uses mint with ink. Panels use surface, soft border and 10 px corners. Field inputs use surface with a visible boundary and persistent labels.
- Protect text from arbitrary map tiles or photos using a solid label background. A line or marker always has a matching text entry.
- Reduced-motion mode supports instant state changes. Do not flash alarms. Chart, badge and map state mappings stay in one dictionary.
- **Open:** licensed Graphik availability, font assets, final map tiles and real-device field readability. Evaluate tokens under NFR-11 before sign-off.

Visual values are adapted from the supplied Todoist analysis by getdesign.md. [Design analysis](https://getdesign.md/design-md/todoist) · [Reference license](https://getdesign.md/license)
