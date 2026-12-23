# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

An adult beginner-to-intermediate lifter who trains 2 to 4 times a week, at home with minimal equipment and in a gym. They use an Android phone, often one-handed between sets or right after a workout, and log food several times a day.

Today the app has one user (its owner). The owner intends to open it to the public later (confirmed 2026-12-22), so first-run clarity and first impression matter, and the app should eventually hold its own next to other fitness apps.

## Product Purpose

The app tells the person what to train today and how much to eat, and records what they actually did. Success means the person keeps training and logging for months without friction, and every change the app suggests (the next weight, a new daily target) is a proposal the person confirms.

## Positioning

- Rule-based and sourced: sets, reps, rest, energy and protein come from documented rules with cited sources; practice is labelled as practice and nothing is invented.
- Private and offline: no account and no server; data stays in the browser and a backup is a file.
- Training and nutrition in one place: the app knows when and what was trained, labels meals around workouts and uses training data in the weekly check-in.
- Physical limitations (wrist load, pelvic tilt) shape which exercises are offered.

## Operating Context

- Gym floor and home; the phone in one hand, at arm's length, in bright gym light or in the evening at home.
- Very short interactions: a set is logged with one tap, a repeated meal with two or three, the weekly check-in takes about a minute.
- Installed as a PWA on the Android home screen. The interface has two languages: Slovak (the default, informal) and English. The language is a choice of the device, switched in Viac > Vzhľad and on the first screen of the first run.

## Capabilities and Constraints

- React PWA hosted on GitHub Pages; IndexedDB storage; works offline.
- Workout generator with rule-based progression, set logging with a rest timer, history and progress per exercise.
- Nutrition module: daily energy and protein target by goal with safety gates, weight trend, food logging at three levels of precision, a weekly check-in that changes the target only after confirmation.
- Numbers always carry a unit; decimal comma; thousands separated by a space.
- Undecided: the product name ("Workout App" is a working title).
- Undecided: public release. The exercise images and data (free-exercise-db) and the food data (USDA SR Legacy, Open Food Facts) were accepted for private use; their licences must be reviewed before the app is opened to the public.
- Open before a public release: the exercise pictures are borrowed gym photography, which the brand commitments below reject. They need to be replaced by own drawings or photos. Until then they stay as they are: in colour (the user rejected a greyscale treatment) and large (large pictures were asked for by the user).

## Brand Commitments

- Calm, neutral tone: no guilt, no pressure, no gamification (rewards, confetti, streaks for food, competition).
- Speed with one hand: primary actions in thumb reach, large targets.
- Numbers lead: nothing may distract from weights, repetitions, kilocalories and grams.
- Readability in the gym: no small or low-contrast text.
- It must not look like the typical fitness app (dark ground with neon, aggressive slogans, bodybuilder imagery).
- The name is a working title; the identity must not depend on it.

## Evidence on Hand

- Exercise library with images linked from free-exercise-db; 556 foods with Slovak names (`data/foods.usda.json`, `data/foods.off.json`); the English texts of the exercises and the English names of the foods are separate files (`data/i18n/`); rules with sources in `data/rules.json`.
- The research and design documents live in `docs/`, which is not published because it contains personal data.
- There are no testimonials, user numbers, press or benchmarks. Do not fabricate any.

## Product Principles

1. The app proposes, the person decides.
2. Invent nothing: sourced numbers, practice labelled as practice.
3. A rough entry beats an empty day, and the week matters more than the day.
4. Everything can be undone.
5. One next step per screen.

## Accessibility & Inclusion

Touch targets of at least 48 px, text scaling up to 130 %, WCAG AA contrast as the goal, visible keyboard focus. The nutrition module has safety gates (under 18, pregnancy or breastfeeding, a history of eating disorders, low BMI) that hide numbers or goals.
