# Design

prxmpt shows a year of someone's AI work. GitHub already owns "a grid of green squares", so prxmpt needs its own picture. That picture has to answer three questions at a glance: when was I active, how hard, and how long is my streak. It should also show what a commit graph can't: how much of the work was you prompting and how much was agents running, and the days the agents ran without you.

What the data allows. The server keeps per-day counts per source: prompts (long and short), agent sessions, agent active minutes, tool calls, tokens and a per-day tally of model names. It keeps no timestamps finer than the local date, so time of day is not available without changing ingest and storage. This design does not use it (see "Open questions").

## Three concepts

### 1. Track

**Idea.** A year is a recording. Each day is one vertical slice of a mirrored waveform, like an audio editor's view of a song. Above the centre line is you (prompts). Below it are your agents (active minutes). Reading left to right is reading the year.

**References.** Audio waveforms in editors and on music sites, seismograph and ECG strips, loop regions in a DAW timeline, a tape counter.

**Mapping.**

- x: one slice per day, oldest on the left, today on the right. On phones the year wraps into four rows of about three months, like the sides of a record.
- Height above the line: prompts that day, on a square-root scale. Full height is twice the user's own 95th percentile, capped at their busiest day. A day above that is drawn at full height with a small cap mark, so one huge day can't flatten the rest of the year.
- Height below the line: agent active minutes, on the same kind of scale with its own reference.
- Colour: cobalt for you, amber for agents. Colour is the second cue, because position (above or below) already says which is which. That keeps the chart readable for colour-blind people.
- Days under the active threshold are drawn in a neutral grey. Empty days are just the centre line.
- Days with agent work and no prompts show bars below the line only. They are easy to see and are also counted in a stat.
- Streaks: a heavy rule under the waveform spans the current streak, with its length at the end. The longest streak in the window gets a lighter rule.
- A playhead (a thin vertical line with a small triangle) marks the selected day. It starts on today. This is the one signature detail, and it appears on the profile, the landing page, the badge and the share image.

**Badge.** A wide strip, the shape READMEs already hold. It shows the handle and streak on top and the waveform in the middle, binned to weeks so each bar stays a few pixels wide at small sizes. A playhead sits at the right edge, with a two-item key and "Self-reported" below.

### 2. Rings

**Idea.** A year as a growth ring or a record label. There are 365 spokes around a circle. Each spoke grows inward for your prompts and outward for agent minutes. Streaks are arcs on the outer rim.

**References.** Tree rings, a vinyl label, the rings in fitness apps, radial data art.

**Mapping.** The angle is the day (January at the top, clockwise). The length of the inner spoke is prompts and the outer spoke is agent minutes. Arcs on the rim are streaks. The current streak is a bright arc ending at the "now" tick.

**Badge.** A square medallion with the ring, the streak number in the centre and the handle under it.

**Why not.** Radial charts are hard to compare across the year, because December and June face different ways. Labels fight the curve. A square badge also sits awkwardly in a README.

### 3. Receipt

**Idea.** A year printed like a long till receipt or terminal output. Each week is one line: a date, seven block glyphs for the days, and totals. The streak prints as a stamped line at the bottom.

**References.** Thermal receipts, `spark` and other terminal sparklines, punch cards, dot-matrix printouts.

**Mapping.** Glyph height (`▁▂▃▄▅▆▇█`) is day intensity. A second column of glyphs is agent minutes. The totals column has prompts and minutes. Streak lines are drawn with box characters.

**Badge.** A short receipt stub: the last 12 weeks as glyph rows and a streak line, set in a mono stack.

**Why not.** It reads well, but it is a list, not a picture. It falls back on rows of seven days again, which is close to the grid it is meant to replace. Mono glyph rendering also differs between platforms, which hurts the badge.

## Choice: Track

Track answers the three questions in the order people ask them. Left to right is time, so "when" is immediate. Height is intensity. The rule under the waveform is the streak. Splitting you and agents above and below one line shows something a commit graph cannot, and the agent-only days stand out without needing a legend. The wide strip fits a README, a share card and a phone that wraps it into rows. Every year makes a different shape, a bit like a song's waveform, which gives people a reason to post it.

## Visual language

**Direction.**

- Product: a public page and badge that show how much one person prompts and runs agents over a year.
- Character: exact, warm in the data, quiet everywhere else.
- World: audio tools and the readout panel of studio hardware, with an enclosure-grey surface, two signal colours and a counter.
- Moments: the track on the profile and the landing hero, and the badge and share card that repeat it.
- Signature: the playhead.

**Colour.** One cool grey ramp for the chrome and two signal colours, used only for data. Both pairs pass the dataviz validator for lightness, chroma, colour-blind separation and 3:1 against the surface.

| Role                | Light     | Dark      |
| ------------------- | --------- | --------- |
| Page                | `#eef0f3` | `#101215` |
| Surface             | `#ffffff` | `#181b20` |
| Raised              | `#e4e7eb` | `#22262c` |
| Ink                 | `#16181d` | `#eceef2` |
| Ink 2               | `#474c56` | `#b4b9c3` |
| Ink 3               | `#5f6571` | `#8f95a1` |
| You (prompts)       | `#3155d6` | `#6d89f2` |
| Agents (minutes)    | `#b26a00` | `#d4841a` |
| Quiet (under 3 pts) | `#b9bec6` | `#454b54` |

Buttons are ink on surface, not coloured. Cobalt also serves as the focus ring and link colour, because it is the brand: the person.

**Type.** Archivo throughout, using its width axis. Headlines and big figures are set wide (width 112 to 125, weight 500 to 600). Body text is at normal width, weight 400 to 500. Geist Mono is kept only for exporter ids (`claude-code`), tokens and code. The scale runs 12, 14, 16, 20, 28, 40 and 56 px. There are no caps labels and no italics.

**Layout.**

```
Profile, desktop
┌──────────────────────────────────────────────────────────┐
│ prxmpt                                    Make your own   │
│                                                          │
│ (avatar) Ada Lovelace  @ada                              │
│ 14-day streak   214 active days   23 days agents alone   │
│                                                          │
│  you  ▁▃▅▂▇▃▁ ▂▅▇█▅▃▂▁ ▃▅▂ ▁▂▃▅▇▅▃▂▁▂▃▅▇▆▅▃      ▲      │
│  ─────────────────────────────────────────────────┼──── │
│ agent ▔▀▀▔ ▀█▀▀▔  ▔▀▀█▀▔ ▀▀▔ ▔▀█▀▀▔▔▀▀█▀▀▔▀▀█▀▀▔▔  │      │
│        ━━━━━ longest 41            ━━━━━━━━ 14 days      │
│  Jan     Mar      May      Jul      Sep     Nov          │
│                                                          │
│ Tue 10 Mar 2026: 12 prompts, 48 agent min, 3 sessions    │
│                                                          │
│ Models               │ Sources                           │
│ ███████ opus  1,204  │ claude-code  ████████  365 days   │
│ ███ sonnet      410  │                                   │
└──────────────────────────────────────────────────────────┘

Profile, phone: the track wraps into four rows, and the stats sit in a 2×2 grid.
```

Content is left-aligned. Pages share one column with a 1120 px maximum width. Settings uses a narrow sub-navigation (Setup, Tokens, Sources) that becomes a row of tabs on phones.

**Motion.** There is one moment: the track plays in from left to right on first paint (a clip that opens over 700 ms). Everything else is a colour change on hover and focus. With `prefers-reduced-motion` the track is simply there.

**Copy.** Plain, sentence case and specific. There are no exclamation marks, no caps eyebrows and no middle-dot meta strings. The two series are called "you" and "agents" everywhere, and "Self-reported" appears on every public surface.

## Review against the brief

- Not a recoloured grid: there are no squares, no weekday rows and no green.
- Avoided defaults: no cream and serif, no near-black with an acid accent, no newspaper rules, no identical card grid, no caps labels and no arrow-suffixed links. The data hues come from the audio world (signal blue, VU-meter amber), not from a trend.
- One bold element per page: the track. Everything around it uses the grey ramp.

## Open questions

- **Time of day.** Showing it needs hour buckets in `daily_activity`, which is an ingest and storage change. The brief rules out changing ingest, so it is left out. A per-day 24-slot count array would be enough, and it would still be count-only.
- **Theme toggle.** Pages follow the system theme. A manual toggle would need a stored preference and a script that runs before the page paints.
- **Badge binning.** The badge bins to weeks so it stays legible when GitHub scales it down. Daily bars are possible if you prefer them.
