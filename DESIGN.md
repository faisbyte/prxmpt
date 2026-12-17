# Design

prxmpt shows a year of someone's AI work. GitHub already owns "a grid of green squares", so prxmpt needs its own picture. It has to answer three questions at a glance: when was I active, how hard, and how long is my streak. It should also show what a commit graph can't: how much of the work was you prompting, how much was agents running, and the days the agents ran without you.

What the data allows. The server keeps per-day counts per source: prompts (long and short), agent sessions, agent active minutes, tool calls, tokens and a per-day tally of model names. It keeps no timestamps finer than the local date, so time of day is not available without changing ingest and storage.

## The idea

The year runs down the page, and scrolling moves through it. One vertical line is the year, with today at the top. Your prompts grow to the left and your agents' minutes grow to the right, one bar per day. A reading line stays still while the days pass under it, and very large figures beside it show the day it is on.

People understand the product by moving, not by reading. The landing page opens on the chart itself, and short notes attached to real days explain how to read it.

## Mapping

- **One row per day**, 7px apart for a full year. Short histories get thicker bars, so a new profile doesn't look empty.
- **Length** is the day's count on a square-root scale. Full length is twice the user's own 95th percentile, capped at their busiest day. A day above that is drawn at full length with a black cap, so one huge day can't flatten the rest.
- **Side and colour** both say which series it is: prompts left in vermilion, agent minutes right in sea green. Side alone is enough for colour-blind readers.
- **Quiet days**, under the active threshold, are grey. Empty days are just the line.
- **Streaks** thicken the line itself: black for the current streak, grey for the longest other one this year.
- **Notes** point at days worked out from the data (`yearNotes` in `src/lib/spine.ts`): today, where the current streak starts, the longest streak, the busiest day, the first day the agents worked alone, a quiet day. A note that would touch a more important one is left out.

**On its side.** Profiles also show the whole year at once, turned sideways: oldest on the left, prompts up, agent minutes down. The README badge (in weeks, so bars survive being scaled down) and the share image use this view.

## Visual language

- Character: exact, calm, direct.
- The bright moment on each page is the year. Everything else is black on white.

**Colour.** White page, black type, two inks. The inks only ever mean "you" and "agents", and are used for data and for large words that name it. Links, focus and buttons are black. Dark mode follows the system setting and has its own steps. Both pairs pass the dataviz validator for lightness, chroma, colour-blind separation and 3:1 against the page.

| Role                | Light     | Dark      |
| ------------------- | --------- | --------- |
| Page                | `#ffffff` | `#0a0a0a` |
| Raised              | `#f3f3f3` | `#1b1b1b` |
| Ink                 | `#000000` | `#ffffff` |
| Ink 2               | `#454545` | `#bdbdbd` |
| Ink 3               | `#6b6b6b` | `#949494` |
| You (prompts)       | `#e23a16` | `#ff5a36` |
| Agents (minutes)    | `#007d66` | `#1fa392` |
| Quiet (under 3 pts) | `#c9c9c9` | `#4a4a4a` |
| Longest streak      | `#8c8c8c` | `#8c8c8c` |

The tokens are in `src/styles/globals.css`. The badge, share image and browser icon can't read them, so they use copies in `src/lib/themes.ts`, and a test fails if the two differ.

**Type.** Schibsted Grotesk, at extreme sizes with tight tracking: the headline, the figures and the streak are the largest things on the page. The changing figures are tabular, so they don't jitter. Red Hat Mono is for commands, exporter ids and tokens.

**Layout.** The line sits at 58% of the column on wide screens (`--spine`) and every landing section hangs off it: what you do on the left, what prxmpt does on the right. There are no cards, shadows or rounded corners. On phones the figures become a strip pinned to the top, and its bottom edge is the reading line.

**Motion.** Scrolling is native and never hijacked. Nothing plays by itself. Clicking a day scrolls to it, at once under `prefers-reduced-motion`.

**Accessibility.** The reading line and the sideways year are both sliders: arrow keys move a day, Page Up and Page Down a week, Home and End to the ends. The year has a text summary for screen readers, and every profile has a table of the same data.

**Copy.** Plain, sentence case and specific, with no exclamation marks. "Self-reported" appears on every public surface.

## Open questions

- **Time of day.** Showing it needs hour buckets in `daily_activity`, which is an ingest and storage change. A per-day 24-slot count array would be enough, and it would still be count-only.
- **Theme toggle.** Pages follow the system theme. A manual toggle would need a stored preference and a script that runs before the page paints.
