---
name: Workout App
description: Charcoal on chalk for every control. Colour has four meanings only - a plate is load, orange and teal are calories and protein, green is done, and a dark tint of the top bar is the area (Tréning navy, Strava dark green).
colors:
  ground: "#f3f4f2"
  surface: "#ffffff"
  well: "#e9eae6"
  well-press: "#d9dbd6"
  line: "#d9dbd6"
  edge: "#7c8187"
  ink: "#1d1f22"
  muted: "#565b61"
  coal: "#1d1f22"
  coal-press: "#3a3d42"
  on-coal: "#ffffff"
  band: "#1d1f22"
  on-band: "#ffffff"
  on-band-muted: "#c4c7ca"
  warn-soft: "#fbf1cf"
  warn-ink: "#5f4300"
  warn-line: "#dcc06a"
  warn-solid: "#7a5600"
  on-warn: "#ffffff"
  danger-soft: "#fbe7e4"
  danger-ink: "#96190f"
  danger-line: "#e8b4ad"
  danger: "#b3261e"
  danger-press: "#941f18"
  plate-red: "#d6362b"
  plate-blue: "#1f5fbf"
  plate-yellow: "#f2c318"
  plate-green: "#2f9a4b"
  plate-white: "#f7f7f5"
  steel: "#aab0b6"
  kcal: "#d9661f"
  protein: "#168f8a"
  done: "#16845a"
  on-done: "#ffffff"
  area-training: "#18244a"
  area-food: "#12332a"
typography:
  display:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "2.25rem"
    fontWeight: 700
    lineHeight: "2.75rem"
    fontFeature: "tnum"
  headline:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "1.875rem"
    fontWeight: 700
    lineHeight: 1
    fontFeature: "tnum"
  value:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "2rem"
    fontWeight: 700
    lineHeight: 1
    fontFeature: "tnum"
  page-title:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: 1.25
  title:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.25
  heading:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.375
  body:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
    fontFeature: "tnum"
  label:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: 1.43
  caption:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.33
rounded:
  plate: "3px"
  md: "0.375rem"
  lg: "0.5rem"
  xl: "0.75rem"
  2xl: "1rem"
  full: "9999px"
spacing:
  xs: "0.375rem"
  sm: "0.5rem"
  md: "0.75rem"
  lg: "1rem"
  xl: "1.5rem"
components:
  button-primary:
    backgroundColor: "{colors.coal}"
    textColor: "{colors.on-coal}"
    typography: "{typography.heading}"
    rounded: "{rounded.xl}"
    padding: "0 1rem"
    height: "3rem"
  button-primary-active:
    backgroundColor: "{colors.coal-press}"
  button-primary-disabled:
    backgroundColor: "{colors.well}"
    textColor: "{colors.muted}"
  button-secondary:
    backgroundColor: "{colors.well}"
    textColor: "{colors.ink}"
    rounded: "{rounded.xl}"
    padding: "0 1rem"
    height: "3rem"
  button-secondary-active:
    backgroundColor: "{colors.well-press}"
  button-ghost:
    textColor: "{colors.ink}"
    rounded: "{rounded.xl}"
    padding: "0 1rem"
    height: "3rem"
  button-ghost-active:
    backgroundColor: "{colors.well-press}"
  button-danger:
    backgroundColor: "{colors.danger}"
    textColor: "#ffffff"
    rounded: "{rounded.xl}"
    padding: "0 1rem"
    height: "3rem"
  button-danger-active:
    backgroundColor: "{colors.danger-press}"
  button-danger-ghost:
    textColor: "{colors.danger-ink}"
    rounded: "{rounded.xl}"
    height: "3rem"
  button-danger-ghost-active:
    backgroundColor: "{colors.danger-soft}"
  chip:
    backgroundColor: "{colors.well}"
    textColor: "{colors.ink}"
    typography: "{typography.heading}"
    rounded: "{rounded.xl}"
    padding: "0 1rem"
    height: "3rem"
  chip-selected:
    backgroundColor: "{colors.coal}"
    textColor: "{colors.on-coal}"
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.2xl}"
    padding: "1rem"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.xl}"
    padding: "0.5rem 0.75rem"
  value-box:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.value}"
    rounded: "{rounded.xl}"
    height: "3.5rem"
  value-cell-done:
    backgroundColor: "{colors.well}"
    textColor: "{colors.ink}"
    typography: "{typography.title}"
    rounded: "{rounded.lg}"
    height: "2.5rem"
  done-mark:
    backgroundColor: "{colors.coal}"
    textColor: "{colors.on-coal}"
    rounded: "{rounded.full}"
    size: "2rem"
  band:
    backgroundColor: "{colors.band}"
    textColor: "{colors.on-band}"
    typography: "{typography.title}"
  sheet:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.2xl}"
    padding: "1rem"
  notice-warn:
    backgroundColor: "{colors.warn-soft}"
    textColor: "{colors.warn-ink}"
    typography: "{typography.label}"
    rounded: "{rounded.xl}"
    padding: "0.75rem"
  notice-danger:
    backgroundColor: "{colors.danger-soft}"
    textColor: "{colors.danger-ink}"
    rounded: "{rounded.xl}"
    padding: "0.75rem"
  nav-tab-active:
    backgroundColor: "{colors.coal}"
    textColor: "{colors.on-coal}"
    rounded: "{rounded.full}"
    height: "2rem"
    width: "3.5rem"
  snackbar:
    backgroundColor: "{colors.coal}"
    textColor: "{colors.on-coal}"
    typography: "{typography.label}"
    rounded: "{rounded.xl}"
---

# Design System: Workout App

## Overview

**Creative North Star: "Chalk and Iron"**

The app is read between sets: an adult with the phone in one hand, at arm's length, in gym light or at home in the evening. Everything that can be tapped or read is charcoal on a chalk-grey ground, and the numbers of the current set are the largest thing on the screen. Colour is rare and always says something: the plates of a loaded dumbbell, the two numbers of the day, a done mark, and the dark tint that tells Tréning from Strava.

The structure is a table with a docked action panel, not a feed of cards. The sets of an exercise are rows of one table; the current set is a tinted block with two outlined value boxes and a - / + pair under each; the main button and the rest countdown stay docked at the bottom, in thumb reach. Home screens use headed sections under a hairline and keep the card for what needs a decision now.

The system refuses the fitness-app default: gradient hero cards, progress rings, neon accents on black, glass and blur. Selection, completion and the main action share one sign (a coal fill), and state colour is limited to amber for warnings and red for destructive actions. The values below are the light theme; the dark theme redefines the same role names under the class `.dark` on the root element (the theme setting offers system, light and dark, and the stored default is system), so no component carries a theme variant for colour.

**Key Characteristics:**
- Charcoal on chalk for every control; one coal fill means main action, selected or done.
- Colour only where it has one of its four meanings: plates (IWF colour code), the two numbers of the day, a done mark, the tint of an area; amber and red only for warning and destructive state.
- Numbers lead: bold tabular numerals, the largest type on each screen.
- Touch targets of at least 3rem (48 px at the default text size); all sizes are rem-based and scale with the text size setting (1, 1.15, 1.3).
- System sans, no font download; authored line icons on a 24 px grid.
- One authored motion moment (the mark of a just-logged set) plus the rising sheet.

## Colors

A neutral chalk-and-charcoal palette of roles, with five plate colours and two state families; components name roles only and `src/index.css` holds the light and the dark value of each.

### Primary
- **Coal** (`coal` #1d1f22, pressed `coal-press` #3a3d42, text on it `on-coal` #ffffff): the main button, the selected chip, the on state of a switch, the pill of the current tab, the position marks of a wizard and the snackbar. In the dark theme the role inverts to a chalk fill (#f1f2ef) with charcoal text. On the screens of an area the role takes the tint of the area (see Areas below); done marks are not coal any more, they have their own role (Done).
- **Band** (`band` #1d1f22, `on-band` #ffffff, `on-band-muted` #c4c7ca): the top bar of every screen. In the dark theme it is #08090a, darker than the page, so it stays a bar. Inside it the class `.on-band` repoints ink, muted, well, line, edge, coal and the focus ring at light values, so the shared buttons work there unchanged.

### Neutral
- **Chalk Ground** (`ground` #f3f4f2): the page.
- **Surface** (`surface` #ffffff): cards, sheets, the bottom panel, the tab bar, inputs, the value boxes of the current set.
- **Well** (`well` #e9eae6, pressed `well-press` #d9dbd6): secondary buttons, unselected chips, the value cells of done sets, the tint of the current set row, the track of a bar, an info notice.
- **Line** (`line` #d9dbd6): dividers and the hairline above a section; decoration only.
- **Edge** (`edge` #7c8187): the outline of a control (inputs, the empty mark of a set, the off switch, an open day), chosen for 3:1 on the surface; also the underline of a text action.
- **Ink** (`ink` #1d1f22) and **Muted** (`muted` #565b61): primary text and secondary text or placeholders.

### Tertiary: load
- **Plate Red** (`plate-red` #d6362b): 25 kg and 2,5 kg.
- **Plate Blue** (`plate-blue` #1f5fbf): 20 kg and 2 kg.
- **Plate Yellow** (`plate-yellow` #f2c318): 15 kg and 1,5 kg.
- **Plate Green** (`plate-green` #2f9a4b): 10 kg and 1 kg.
- **Plate White** (`plate-white` #f7f7f5): 5 kg and 0,5 kg.
- **Calories** (`kcal` #d9661f; #ff9d57 on the band and in the dark theme) and **Protein** (`protein` #168f8a; #4fd6cb on the band and in the dark theme): the two numbers of the day. The colour sits on the bar of the gauge and on a small dot at the label or at the value in a meal row, never on the text of the number.
- **Done** (`done` #16845a with `on-done` #ffffff; #3fbf8a with dark text in the dark theme, #5fd6a0 on the band): a done mark. A logged set in the set table, a day with a workout or with food in the week strip, the filled part of the progress segments of a workout, a finished step of the first steps. White on it is above 4.5:1, so the date in a done day stays readable.
- **Areas** (`area-training` #18244a, `area-food` #12332a; in the dark theme #0b1230 and #081f18): on the Tréning screens (proposal, workout, summary) and on the Strava screens (day, setup, weight) the band and the coal fill take a dark tint of the area, so the top bar, the main button and the current tab share one colour. Dnes, História and Viac stay charcoal: Dnes is an overview of both areas. A sheet of the food area keeps its tint when it opens from Dnes. In the dark theme the coal fill is light, so only the band is tinted. The status bar of the phone follows the band. Code: `src/app/area.ts`, classes `area-training` and `area-food` in `src/index.css`.
- **Steel** (`steel` #aab0b6): the bar and any plate outside the code (for example 1,25 kg).

The mapping lives in `src/core/plates.ts` and follows the IWF table of discs (https://iwf.sport/weightlifting_/equipment/). Plate colours are the same in both themes.

### State
- **Warning amber** (`warn-soft` #fbf1cf, `warn-ink` #5f4300, `warn-line` #dcc06a, `warn-solid` #7a5600, `on-warn` #ffffff): safety notes (wrist load), warning notices, the update banner. Soft fill with ink text at rest; the solid fill marks an opened warning chip.
- **Destructive red** (`danger` #b3261e, pressed `danger-press` #941f18, `danger-soft` #fbe7e4, `danger-ink` #96190f, `danger-line` #e8b4ad): the full red button appears only in the confirm step of a destructive action; the first step is quiet red text.

### Named Rules
**The Four Meanings Rule.** Colour in the interface means one of four things and nothing else: a drawn plate is load (IWF code), orange and teal are calories and protein, green is done, and the dark tint of the band and of the coal fill is the area (navy Tréning, dark green Strava). A coloured part that says none of these is a defect. One meaning has one colour everywhere. Photos of exercises are content, not interface, and keep their own colours. The user chose this from picture proposals (variant 8b); before it, colour was kept for plates alone.

**The One Fill Rule.** Main action and selected option share the coal fill (charcoal, or the tint of the area on its screens). A screen has one filled action; everything next to it is a well or an underlined text action. A done mark is green, so it is never mistaken for something to press.

**The Role Rule.** Components use role names only. The light and dark values live in `src/index.css`; there are no theme variants for colour in components.

## Typography

**Body and Display Font:** the system sans stack (system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif). No font is downloaded; this was the user's choice. Character comes from weight and size, not from a face: bold tabular numerals against regular text.

Tabular numerals are set on the whole body, so values in a column and a running clock never jump. Body text wraps with `text-wrap: pretty`, headings with `text-wrap: balance`. Every size is in rem and the root font size follows the text size setting (16 px times 1, 1.15 or 1.3), so type, targets, radii and spacing scale together.

### Hierarchy
- **Display** (700, 2.25rem, line-height 2.75rem): the day's energy and protein on the nutrition screens; the weekly averages use the same style at 1.5rem.
- **Headline** (700, 1.875rem, line-height 1): the rest countdown.
- **Value** (700, 2rem, line-height 1, unit at 0.58em in medium weight and muted): the weight and repetitions of the current set. The size shrinks by container width when a long value would not fit its box.
- **Page title** (600, 1.25rem, line-height 1.25): the title on the band, one clear step above section headings.
- **Title** (600, 1.125rem, line-height 1.25): the title of a sheet; also the values of done sets.
- **Heading** (600, 1rem, line-height 1.375): the title of a card or section, the same everywhere; also button and chip labels.
- **Body** (400, 1rem, line-height 1.5): running text and list labels.
- **Label** (500 to 600, 0.875rem, muted): field labels, column heads of the set table, hints under a value.
- **Caption** (400, 0.75rem): tab labels, weekday letters, small badges, the note under a done set. Nothing a person has to read to act is smaller than 0.875rem.

### Named Rules
**The Numbers Lead Rule.** On any screen the largest and heaviest text is a number with its unit. Nothing set in words outranks it.

## Layout

One centred column (max width 36rem, 48rem for wide pages) with 1rem side padding and 0.75rem between blocks; the app is a phone layout and uses no breakpoints. A screen is a band on top, content, and a fixed layer at the bottom: the tab bar (five equal tabs, 4rem tall) or, in a workout, the action panel (rest strip above a 4rem main button with a 4rem secondary button beside it); on the nutrition day and on the workout proposal a docked bar with the screen's main action sits above the tab bar. The main action of a screen is never below the fold: it is in the content of the first screen or in a dock. Content keeps a 7rem bottom padding so nothing hides behind the fixed layer, and both fixed layers add the safe-area inset.

Home screens are sections, not card stacks: a section has a heading and a hairline above it (1.5rem margin, 1rem padding above the heading); rows run edge to edge with hairlines between them. A card is kept for what needs a decision now. The set table is a grid of a narrow index column (1.5rem), one or two value columns and a mark column (2rem), with 0.5rem gutters; long content wraps or steps down instead of being cut, so every layout holds at the 1.3 text size on a 390 px phone.

## Elevation & Depth

Nearly flat. Depth is tonal first (ground, surface, well), and one soft shadow lifts cards in the light theme. In the dark theme the card shadow is none and a 1 px outline (`card-edge` #33363b) takes its place; in the light theme that outline is transparent. The dark value of the shadow token is a shadow of nothing (`0 0 #0000`), never the keyword `none`: the token is one part of a composed box-shadow, and `none` there drops the outline together with the shadow.

**Shadow Vocabulary**
- **Card** (`0 1px 2px rgb(20 23 28 / 0.06), 0 4px 14px rgb(20 23 28 / 0.05)`): cards and the set table, light theme only.
- **Floating** (`shadow-float`, token `--float-shadow`: `0 2px 6px rgb(20 23 28 / 0.12), 0 8px 24px rgb(20 23 28 / 0.18)` in light, a black shadow in dark): the snackbar, the one thing that hovers over scrolling content. Actions never float over content; they are docked in a bar. The second floating thing is the storage alert: a danger notice at the top of the viewport, above a sheet and its scrim, for a storage failure that no screen reported. It stays until it is closed.
- **Scrim** (black at 50 %): behind a sheet.

Fixed layers (tab bar, action panel) are separated by a hairline, not a shadow.

## Shapes

Rounded rectangles in two main steps: 0.75rem (12 px at the default text size) for controls, inputs, chips, notices and value boxes, and 1rem (16 px) for cards, the set table and the top corners of a sheet. Smaller steps are local: 0.5rem for the value cells of done sets, 0.375rem for the superset badge, 3 px for a drawn plate. Full rounding is for marks and tracks: the done mark, switches, day circles, the tab pill, bars and progress segments.

Outlines are inset rings: 1 px in `line` for quiet structure and decoration, 1 px in `edge` for anything that can be tapped and is not filled with coal (unselected chips, - / + buttons), 2 px in `edge` for an off switch, 2 px in `coal` for the value boxes of the current set. No card has a bar down one side.

Icons are authored SVG paths on a 24 px grid with a 2 px stroke and round caps and joins, drawn in the current text colour (`src/ui/icons.tsx`; the tab bar and list rows use the same construction). Each icon is decoration: the control carries a text or an accessible name.

## Components

### Buttons
One shape, five roles. Radius 0.75rem, semibold label, minimum height 3rem (sizes: 3rem, 3rem, 3.5rem, 4rem), colour transitions only.
- **Primary:** coal fill, on-coal text; pressed coal-press. One per screen.
- **Secondary:** well fill, ink text; pressed well-press.
- **Ghost (text action):** ink text with a 1 px underline in edge, offset 4 px; pressed well-press. The underline is what says "this can be tapped", because actions and text share one ink.
- **Danger:** red fill, white text; only as the confirm step. **Danger ghost:** danger-ink text, pressed danger-soft; the first step, set apart from other actions by a hairline.
- **Disabled (all):** a readable muted label on a flat well, never reduced opacity.
- **Focus:** a 2 px outline with 2 px offset in ink, white on the band.
- **Icon button:** a 3rem square with a 24 px icon, pressed well-press.

### Chips
A 3rem-high chip with a 0.75rem radius and a semibold label. Unselected: well fill, ink text, 1 px edge ring. Selected: coal fill, on-coal text, coal ring. Choice groups are radio groups with a visible muted label above and wrap to more rows at large text. A choice whose options need a sentence each is a column of radio rows instead: the selected row has a well fill, a 2 px coal ring and a filled dot. Note chips open a text below; a warning chip is warn-soft with warn-ink at rest and warn-solid with on-warn when open.

### Cards
Surface fill, 1rem radius, 1rem padding, the card shadow in light and the card-edge outline in dark. Card titles use the heading style. Notices are flatter relatives: 0.75rem radius, 0.75rem padding, label-size text, a 1 px ring, in info (well), warn or danger tones.

### Inputs
Surface fill, 1 px edge border, 0.75rem radius, body-size text (never smaller, so the phone does not zoom), muted placeholder, ink caret. The stepper pairs two 3rem well buttons (minus, plus) around a centred bold value; at a limit the button is a muted sign on a flat well and says so to assistive technology. A number outside its range stays in the field with a note that names the range; it is never silently replaced.

### Switch
A 3.5rem by 2rem track. Off: surface with a 2 px edge ring and a small edge-coloured knob. On: coal with a large on-coal knob. The difference is readable without colour. In a settings row the whole row (minimum 3rem) is the target.

### Navigation
- **Band:** the charcoal top bar with the page title (title style), a 3rem back button and optional actions; sticky in a workout, where it also carries one progress segment per exercise (0.375rem bars; the current one is ringed).
- **Board:** on Dnes and Strava the band grows and carries what leads the screen: on Dnes the next workout (or the one in progress, or the one done today) with its main button, on Strava the day switcher and the two numbers of the day with their gauges. It is the same band (class `on-band`), so buttons, gauges and notices are the shared components in the colours of the bar; the main button is the white fill there. The first block under a board starts without a hairline: the edge of the board is the divider. Other screens keep the plain band.
- **Tab bar:** five tabs on the surface with a hairline above (Dnes, Tréning, Strava, História, Viac; "Viac" carries a neutral menu mark because it holds the library, the settings and the data). The current tab has its icon in a coal pill (3.5rem by 2rem) and a bold ink label; the others are muted. A small ink dot on the icon marks a workout in progress.
- **List row:** a 3.5rem row with an optional icon, a medium-weight label, a muted value under it and a chevron; pressed well. Lists (history, exercises, weigh-ins, the hub) are rows with hairlines, not feeds of cards.
- **Chevrons:** a right chevron means the row goes somewhere else (another screen or a sheet); a down chevron, turning up when open, means the row expands in place.

### Sheet
A bottom sheet over a 50 % black scrim: surface fill, 1rem top corners, 1rem padding, at most 88 % of the viewport height, a title and an underlined "Zavrieť". It rises 1.5rem while fading in over 200 ms. Every overlay (sheet, exercise walkthrough, picture viewer) is rendered next to the app root and switches the page under it off, so keyboard focus and a screen reader stay inside. A sheet whose content changes while the person taps (adding food) has a fixed height with an inner scroll and its confirm button docked at the bottom, so nothing moves under the finger.

### Snackbar
A coal bar with on-coal text, 0.75rem radius and the floating shadow, with one underlined action. The undo action is always worded "Vrátiť" and stays for 15 s; "Späť" is kept for navigation. In a workout the same message is the first line of the rest strip, with the undo right after the text and away from the rest buttons, so there is never a second layer above the main button. After an undo the same place says for a few seconds what was taken back ("Séria 2 vrátená", "Vrátené: Banán"). Inside a superset the panel has one more line in the place of the rest strip: what comes right away ("Hneď A2" in bold, "bez prestávky" muted after it). It stays until the next set is logged; the confirmation of the set is then a snackbar above the panel and does not repeat it. An error is not a snackbar: it is a danger notice with a close control that stays until it is closed. Stored data that cannot be reached at all gets a whole screen instead (a heading, what to do, a warn notice against clearing the site data, one reload button): it never says the data are safe, because the app cannot know that.

### Signature: the set table
The sets of one exercise as a single table on a card surface. Column heads in the label style. Done sets: a muted index, values in well cells (0.5rem radius, title style), a filled coal mark with a check; the row is a button that edits the set. The current set: a well-tinted block, a bold index, values in surface boxes with a 2 px coal ring (minimum 3.5rem, value style), a pair of - / + buttons under each value (3rem, press and hold repeats), an empty mark. Sets to come: a muted index, the word "čaká" and an empty mark. Warm-up sets, until the first set of the exercise is logged: the first rows, with the letter R (W in English) where a set has its number, plain values without a well cell and without a mark (they cannot be tapped and nothing is stored), and one muted caption under them ("rozcvička, do záznamu sa nepočíta"); before a work weight is chosen the row is one sentence in ink. An empty mark is a place to be filled, not a button: an unfilled ring in the divider colour (`ring-line`; on the tint of the current set the edge colour at 45 %, where the divider would vanish), never a filled disc and never the full outline of a control.

### Signature: the plates
Under the current set, a loaded dumbbell is drawn end to end: a steel bar, and each plate as a rounded rectangle in its code colour, taller and thicker with weight (30 to 44 px high, 10 to 16 px wide), with a thin ink outline at 25 % so white, yellow and steel plates keep their shape. The picture is as wide as the value columns above it (at most 18rem): the grip takes the room the plates leave. A line under it says the same in words, the words muted and the numbers in ink with their unit ("Kotúče na každú stranu: 2,5 + 1,25 kg"), and the picture is hidden from screen readers. In the weight picker the plates of one side appear as small marks at 36 % height.

### Week strip
Monday to Sunday in seven equal cells: a filled coal circle is a done day, a ringed circle is an open day, a bare date is the future, a 2 px coal outline with a bold weekday is today, and a small ink dot under a day marks the second fact. A legend under the strip names every mark that appears in it: the filled circle, the ring and the dot.

### Motion
One authored moment: the mark of a just-logged set settles in (scale 0.6 to 1 with a fade, 220 ms, cubic-bezier(0.16, 1, 0.3, 1)). The sheet rises with the same curve in 200 ms. Everything else is a short state transition on colour (and the switch knob and the disclosure chevron). With reduced motion requested, all animation and transition durations collapse.

## Do's and Don'ts

### Do:
- **Do** use role names (`bg-coal`, `text-muted`, `ring-edge`) and keep every light and dark value in `src/index.css`.
- **Do** keep each colour for its one meaning: plates by the IWF code in `src/core/plates.ts` (anything outside the code in steel), orange and teal for calories and protein, green for done, the area tints for the band and the coal fill. Use the role names (`bg-kcal`, `bg-protein`, `bg-done`), never a new hue.
- **Do not** colour the text of a number or a label: colour sits on bars, dots, marks and fills, the text stays ink or muted.
- **Do** give a screen one coal-filled action and make the rest secondary (well) or an underlined text action.
- **Do** keep every touch target at least 3rem (48 px at the default text size) and every size in rem, so it follows the text size setting up to 1.3.
- **Do** set numbers bold with tabular numerals and always with their unit.
- **Do** show state without relying on colour: a fill against an outline, a larger knob, a check, a bold label.
- **Do** draw new icons as a single path on the 24 px grid with a 2 px stroke and round ends, and give the control a text or an accessible name.
- **Do** show disabled controls as a muted label on a flat well, and say next to a disabled confirm button what is missing.
- **Do** show exercise photos in their own colours, everywhere. The Four Meanings Rule limits the colours of the interface, not of the content; a monochrome treatment of the pictures was tried and rejected by the user.
- **Do** word texts so they do not depend on the reader's gender, and keep one word for one thing ("Vrátiť" for undo, "Prestávka" for rest, "Dnes" for the home tab, "(voliteľné)" for optional).
- **Do** let the app speak about itself in the third person ("aplikácia navrhne", "Načítava sa…", "Návrh: +200 kcal"), never in the first.
- **Do** write every text in both languages at the place it is used: `tr('Zapísať', 'Log')` (`src/core/i18n.ts`). The Slovak text is the original; the English one is its own sentence, not a word-for-word copy. `node tools/check-i18n.mjs` finds Slovak text that would stay in the English interface.
- **Do** keep the English voice like the Slovak one: calm and plain, second person, the app in the third person ("the app suggests"), sentence case, no exclamation marks, British spelling, and one word for one thing ("Undo" for Vrátiť, "Log" for Zapísať, "Rest" for Prestávka, "set", "reps", "reserve", "Today", "Workout", "Food", "(optional)").
- **Do** let numbers and dates follow the language: a decimal comma and "3 100" in Slovak, a decimal point and "3,100" in English; "st 23. 12." in Slovak, "Wed 23 Dec" in English. Units stay the same.
- **Do** give every screen a heading structure and name its fixed panels as regions; the workout screen starts with a skip link to the logging panel.
- **Do** make every action reversible: finishing a workout can be taken back the same day ("Pokračovať v tréningu" on the summary and in the history).
- **Do** use amber only for warnings and red only for destructive actions, with the full red button only in the confirm step.

### Don't:
- **Don't** use colour for anything but load and state: no coloured categories, accents, charts or highlights.
- **Don't** put a bar down one side of a card.
- **Don't** use gradients, glass or blur.
- **Don't** add eyebrow labels above headings.
- **Don't** write `dark:` variants for colour in components.
- **Don't** use glyphs or emoji as icons.
- **Don't** use reduced opacity for disabled controls or small, low-contrast text.
- **Don't** float a button over scrolling content, and don't let a sheet change height while it is being tapped.
- **Don't** let a destructive action run on the first tap when it would lose records; ask once and name what is lost.
- **Don't** add rewards, confetti, streaks, progress rings or neon on black; the tone stays calm.
- **Don't** add motion beyond the set mark, the sheet and short state transitions, and always respect reduced motion.
- **Don't** download a font; the system sans stack is the typeface.
