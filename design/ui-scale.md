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

## Colour reference (2026-12-23, owner sent a finance dashboard picture and named the logo's colours)

The owner's words: colours must not look machine-made; the logo is purple, pink, blue and light blue; no gradients. An earlier set with one colour per section (brown, teal, green, red) was refused.

- Surfaces: page --ui-page #e8e7f4, window body --ui-under #f3f2fb, white cards with a --ui-edge #dedcec line. Navy --navy #1e2132 is the desktop menu, the page heads and the window heads.
- One purple --acc #5646ee for everything a person can press or has chosen: main button, chosen tab, active menu item, progress, income bars. Purple text is --acc-text, a light purple area is --acc-bg.
- Pink --logo-pink, blue --logo-blue and light blue --sky only tell kinds apart (client states, the three goal rows, chart series), always flat. Green means done or paid, --bad means late, missing or remove. No other hue.
- No decorative gradients. The remaining CSS gradient functions only draw flat shapes (rings, grid lines).
- Windows (every `<dialog>`): navy head with a white close button (it stays in view while a long form scrolls) > light body > white cards > fields. A long form is split into `<section class="form-part" data-part="person|course|state|pay|time|note|history"><h3>`, each with its own small purple icon.
- Fields: white, 1 px --ui-field-line (3:1 against white and the page), 44 px high, 16 px text on phones (no zoom on iPhone), label 14 px semibold 6 px above its field, 14 px between fields.
- Buttons: main is filled purple, other actions are outlined, removing is outlined red.
- Client state is a soft label everywhere: new #e3f4fc/#0b5c80, contacted #e4ecff/#1d4fd0, interested #eeecfe/#4a3be0, enrolled #dcf5e8/#0d6b41, lost #fce7f1/#a01c5c.
- Charts: clients #5646ee, enrolments #d23c86 (checked for colour-blind separation), funnel and heat map one purple ramp.
- work.html, the student page's shared pop-ups and the chat do not load rise-ui.css; they repeat these values in work.css, rise-sb.js, rise-push.js and side-chat.css.
