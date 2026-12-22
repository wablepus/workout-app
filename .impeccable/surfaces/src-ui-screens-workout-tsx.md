---
version: 1
slug: "src-ui-screens-workout-tsx"
primary_target: "src/ui/screens/Workout.tsx"
related_targets: ["src/index.css","src/ui/kit.tsx"]
---

# Surface brief: the whole app, led by the workout screen

- **Scope:** every screen of the app (redesign of the visual world), the workout screen first.
- **Mode:** Operate.
- **Audience:** an adult lifter between sets, phone in one hand, at arm's length, in a gym or at home.
- **Job:** see the next set with its numbers, correct them with one tap, log the set with the thumb, rest.
- **Constraints:** calm tone, no gamification, numbers lead, readable at the largest text size, light and dark theme, offline, no font download (system type).
- **Open decisions:** plate picture for a barbell (the app has no plate inventory for barbells yet), product name.

## Direction contract

**THESIS:** The sets of an exercise are one table and the numbers of a set are the largest thing on the screen. Saturated colour is spent only on plates, so colour always means load. It refuses the fitness-app default: gradient hero cards, progress rings, neon accents on black.

**OWN-WORLD:** Chalk-grey ground (#f3f4f2), white cards lifted by a soft shadow, charcoal (#1d1f22) for the top bar, the main button, every selected option and every done mark, a darker chalk (#e9eae6) for value boxes and secondary buttons. Plates in the IWF colour code (red, blue, yellow, green, white, plain steel). System sans with tabular numerals, radii of 12 and 16 px, drawn line icons with a 2 px stroke.

**STORY:** The person sees which set is next with last time's numbers already filled in, changes weight or reps with a single tap, logs the set with the thumb and gets the rest countdown in the same place.

**FIRST VIEWPORT:** Dark top bar (exercise n of m, clock, Plán and Ukončiť, one progress segment per exercise). A card with the picture, the name and the target of the exercise. The set table: done sets with a filled mark, the current set in a tinted block with two outlined value boxes, - / + under each, the loaded dumbbell drawn in plate colours and the load in words; the sets to come. The reserve chips. Docked at the bottom: the rest strip and the main button "Séria hotová" with what will be logged.

**FORM:** A set table with a docked action panel. seed: none (pinned), by the user's words: "pacia sa mi 3 a 4, skus mi dat este nejakych par navrhov ktore budu kombinacia tychto dvoch", "farby sa mi ale pacia z 3", "5b".

**FINISH:** "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
