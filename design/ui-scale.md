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

## The look of every staff page (2026-12-23, chosen by the owner from four pictures: "Тоон блок, цайвар жагсаалт")

Where it lives: `rise-look.css`, loaded last, with `rise-look.js` (`RISE_SUM`, the figures block). `rise-ui.css` underneath holds sizes and older rules. `work.css`, `side-chat.css`, `rise-sb.js`, `rise-push.js` repeat the values, because work.html and the student page do not load the two. The student's own pages have `student-look.css` (after `student.css`), the sign-in page `login-look.css` (after `staff.css`).

The owner's words: white on white is not readable; colours must not look machine-made; the logo is purple, pink, blue and light blue; no gradients. Refused: one colour per section (brown, teal, green, red), and navy bars on every page head and window ("patchy").

- Surfaces: page --lk-page > sheet --lk-sheet > white rows and cards with a thin --lk-line. No card inside a card.
- One navy block a page, holding the page's real figures and, when there is a series, its bars (the last or chosen one light purple). Nothing else is navy except the menu, the chosen view tab, the goal chart, the podium, the clock and the payment card.
- Page head: plain large title (32 px, 28 on phones), the page's one main button as a purple pill beside it. The description is hidden on phones.
- Two kinds of tabs: views are pills with a navy chosen one, filters are pills with a white chosen one and a thin line. Never two purple rows.
- One purple --lk-acc for the main button, the chosen row (solid, white text) and progress.
- State labels are neutral pills with a 7 px coloured dot; colour is never the only sign. Green done or paid, pink not yet, red late or missing, blues and purple the steps between.
- People: the staff photo (`data-staff-face`), not a coloured letter. Clients have no photo and keep initials.
- Windows and forms: white, a plain title, a round light close button, filled fields (--lk-fill) that turn white with a purple line while typed in, groups split by a thin line, the purple save pill always in view at the bottom. Long forms fill the screen on a phone. On a computer a client's details and form open beside the list.
- Fields are 44 px or more, 16 px text on phones (no zoom on iPhone), label 14 px semibold above the field.
- On phones a table of people is a list of rows, not a sideways scroll.
- Money: "18.6 сая₮" when short, never M or K. Goal chart axis "сая" / "мян".
- Charts: clients #5646ee, enrolments #d23c86 (checked for colour-blind separation), funnel and heat map one purple ramp. Days ahead dashed, zero a thin line.
- Text keeps at least 4.5:1 contrast.
- Award stars (`manager-stars.js`, 2026-12-24): own drawing, ten flat facets in two tones per colour, no gradient; four in a row with the year's count under each, beside the name on a wide card and under it on a narrow one.
