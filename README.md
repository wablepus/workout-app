# Workout App

A personal strength training app (PWA) for a single user. It runs offline in Chrome on Android, the data lives only in the browser (IndexedDB), with no server, no accounts and no paid services.

## Features (stage 1, MVP)
- Profile, limitations (wrist, pelvic tilt) and locations with equipment. Available weights are computed from the plates, and the app never suggests a weight you do not have at the location.
- A database of 288 exercises with Slovak and English names, technique, sources and notes on the wrist and pelvic posture.
- Two languages of the interface, Slovak (the default) and English, switched in the settings (Viac > Vzhľad) and on the first screen. Texts sit side by side in the code as `tr('Slovak', 'English')` (`src/core/i18n.ts`); `node tools/check-i18n.mjs` lists text that would stay Slovak in English.
- A "right now" workout generator: location, body part and time (20 to 90 min or no limit), supersets, exercise swap, corrective block.
- A walkthrough of the workout before the start: one exercise at a time with a large image (start and end position), prescription, notes and technique.
- A "working out now" screen built for one hand: progress by exercise, log a set with a tap (with undo), rest timer with a large preview of the next exercise, rare actions in a menu, the screen stays on.
- Images of the day's exercises are downloaded in advance, so they work offline in the gym.
- History, a workout summary with records and a suggestion for next time (double progression).
- Backup export and import as JSON.

Nutrition module (stages N1 to N3): the app calculates a daily energy and protein target for the goal you choose (gain muscle, maintain, lose fat), with safety gates, and shows your weight trend (7-day average and a trend line). You log food at three levels of precision (saved meals, the built-in food database, a quick estimate), and every entry can be undone. The module is linked to training (meal labels before and after a workout, a post-workout card). A weekly check-in compares weight, intake and training and proposes small target changes, which are applied only with your confirmation. A short walkthrough guides a new user through the first use. All nutrition data stays on the device and is part of the backup. See `docs/13-navrh-modulu-stravovania.md` for the design.

A rotating plan and charts will come in later stages.

## Development
```sh
npm install
npm run dev        # development server
npm test           # core and backup tests (Vitest)
npm run lint       # Oxlint: React hook rules (a hook after an early return fails) and common mistakes
npm run build      # lint, type check and production build into dist/
npm run preview    # try the build locally at /workout-app/
npm run test:e2e   # browser smoke suite: builds, then runs e2e/ against the build (Playwright)
```
Note: the service worker (offline) is enabled only in the production build.

The browser smoke suite (`e2e/`, `playwright.config.ts`) runs in Playwright's own Chromium, set up as Chrome on an Android phone at 390 x 844. It needs that browser once per machine: `npx playwright install chromium --only-shell`. Three tests, each on an empty database: the first-run setup with a proposed workout (choose a weight, log a set, finish, reopen from the summary, finish again), a nutrition goal with one food from the search and the totals of the day, and a reload without a network. After a failed run, `npx playwright show-report` opens the report with a trace of each failed test.

## Data
- `data/exercises.json`: assembled by `npm run data:exercises` from `data/build/exercises/part-*.json` (validates muscles, equipment and references).
- `data/foods.usda.json`, `data/foods.off.json`: food databases for stage 3 (`npm run data:foods`). The script takes the values from the source; they are not typed by hand.
- `data/rules.json`: rule constants (sets, reps, rest, progression, nutrition).

## Deploying to GitHub Pages
The `.github/workflows/deploy.yml` workflow runs the unit tests, the build and the browser smoke suite on every push to `main` and deploys `dist/` only when all of them pass. When the smoke suite fails, its report is attached to the workflow run as the artifact `playwright-report`. In the repository, set Settings, Pages, Source to **GitHub Actions**. The app runs at `https://<name>.github.io/workout-app/`.

The repository name (`workout-app`) is part of the address and of `vite.config.ts` (`BASE`). Renaming the repository or the account changes the address, and the data on the phone does not carry over, so make a backup first (in the app: Viac, Záloha).

## Disclaimer
The app provides general training information. It is not medical or nutritional advice, it does not diagnose and does not promise to fix the wrist or posture. If you feel pain, stop exercising and see a physiotherapist or a doctor. The generator output is a suggestion.

## Sources and licenses
- Structured exercise data: [free-exercise-db](https://github.com/yuhonas/free-exercise-db) (Unlicense). Technique descriptions: 110 exercises have their own description based on the cited sources; for 178 exercises the technique is a shortened translation of the free-exercise-db instructions (the origin of the texts is not verified, probably bodybuilding.com), which is noted in the exercise sources. Rewriting these texts is an open task. Images are loaded from free-exercise-db as links and are not part of the repository.
- Foods: USDA FoodData Central, SR Legacy (public domain), and Open Food Facts (ODbL) in a separate file.
- Code and own data: for personal use, no license chosen.
