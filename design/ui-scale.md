# THE RISE — one UI scale (2026-12-19)

Problem: 49 stylesheets layered on each other gave the staff dashboards ~40 different font sizes (6 px to 64 px), 40+ corner radii, 9 font weights and 4 font families (Inter in three copies, plus Segoe UI on Windows where -apple-system is missing). Some parts looked huge (AI greeting 34 px, podium number 64 px), others tiny (9–10 px labels, 6 px logout text).

Compared with: Apple HIG text styles (macOS body 13, headline 13 semibold, title 22–26; iOS body 17, footnote 13, caption 12/11), Linear, Stripe and Vercel dashboards — all use one font, a short fixed type scale (6–9 steps), 13–14 px body text, 11–12 px minimum and 2–4 corner radii.

Rule now (rise-ui.css, loaded last on every staff page):
- Type (raised 2026-12-22): 11 badge · 12 caption · 13 footnote · 14 body and callout · 15 headline · 17 · 20 · 24 page title · 28 home greeting · 40 hero number. Nothing below 11 px.
- Weights: 400 · 500 · 600 · 700 (550/650/450/300/900 removed).
- Radius: 6 · 10 · 14 · 20 · 24 · 28 · round.
- One font: SF on Apple devices, Inter (variable, all weights) elsewhere.
- Every section title 24 px / 600; small labels above titles 12 px, sentence case (no ALL CAPS).

New CSS must use the tokens in rise-ui.css (--fs-*, --r-*) instead of new pixel values.

## Telling things apart (2026-12-22, owner: "everything is white")

- Three levels: grey page (--ui-page) > white card with a hairline (--ui-hair) > tinted block (--ui-panel), table heads --ui-head.
- One colour per figure everywhere: income green (--c-income), tasks blue (--c-tasks), registrations orange (--c-people).
- Status colour: green on pace, orange behind, red far behind, grey nothing yet. Never colour alone: the amount still missing is written out.
- Goal chart: past bar in the figure's colour, chosen day full strength, days ahead dashed, zero a thin line; axis says "сая" / "мян".
- Text on a light surface keeps at least 4.5:1 contrast: --ui-secondary, --ui-tertiary.
- Menu: each section has its own colour, the open one is filled with it.

## Colour reference (2026-12-23, owner: "find a reference and work the colours out from it")

Reference: monday CRM and its public Vibe tokens (npm `monday-ui-style`). Taken from it: a solid colour heads every group, a state is a filled label, white cards stand on a tinted surface, fields have a visible line.

- One colour per section, the same in the menu, page head, main button and window head: clients #0b7a86, classes and lessons #4a55c4, today and tasks #0a66d6, goal and targets #147a39, students and certificates #a85300, files #2f6299, time sheet #6741b8, notifications #c9302c, leaders' actions #0f766e.
- Windows (every `<dialog>`): coloured head with a white close button (it stays in view while a long form scrolls) > tinted body --ui-under > white cards > fields. A long form is split into `<section class="form-part" data-part="person|course|state|pay|time|note|history"><h3>`, each with its own icon and colour.
- Fields: white, 1 px --ui-field-line (3:1 against white and the grey page), 44 px high, 16 px text on phones (no zoom on iPhone), label 14 px semibold 6 px above its field, 14 px between fields.
- Buttons: save is filled green #00804a, other actions are outlined blue, removing is outlined red. The chosen tab is filled blue.
- Client state is a filled label everywhere (list, table, board column, the select in the form): new #a25a00, contacted #0a66d6, interested #0b7a86, enrolled #00804a, lost #c9304a.
