# ICERM showcase apps

Interactive browser apps built for the ICERM Hot Topics workshop *AI-assisted coding for Mathematical Exploration* (Brown University, December 2026). Every app is static and runs entirely in the browser. All but one are a single HTML page with no build step and no dependency; the Interactive Calculus Laboratory is a compiled build (see its section below).

| Path | App |
|---|---|
| `index.html` | Home page linking the apps |
| `langevin/index.html` | Langevin Sampling Lab |
| `hyperbolic/index.html` | Hyperbolic Tiling Painter |
| `poincare/index.html` | Poincaré Disk Geodesic Explorer |
| `sudoku/index.html` | Sudoku, Classic side (one app with Mirror Sudoku) |
| `random-walk-maze/index.html` | Random Walk Maze |
| `sliding-puzzle/index.html` | Sliding Puzzle (pictures in `sliding-puzzle/paintings/`, `photos/`, `thumbs/`) |
| `sudoku/mirror/index.html` | Sudoku, Mirror side (one app with Sudoku); `mirror-sudoku/` redirects here |
| `sudoku/manifest.webmanifest`, `sudoku/sw.js`, `sudoku/icons/` | Makes the Sudoku app installable and playable offline |
| `handout/index.html` | One-page printable handout with QR codes for the Random Walk Maze and Mirror Sudoku |
| `slides/index.html` | Showcase slide deck, "From prompt to app" |
| `calculus-lab/` | Interactive Calculus Laboratory (compiled build: `index.html` plus `assets/`) |

## Langevin Sampling Lab

`langevin/index.html` puts five Langevin dynamics from N. Yao, P. Ali, X. Tao and L. Zhu, *Accelerating Langevin Monte Carlo Sampling: A Large Deviations Analysis* ([arXiv:2503.19066](https://arxiv.org/abs/2503.19066)), side by side on two-coefficient versions of the paper's Bayesian regression models. Plain JavaScript and Canvas, no dependencies; `langevin/wdbc.js` holds the breast cancer data set.

Every dynamics is discretized with plain Euler–Maruyama, as in Section 4 of the paper:

| Dynamics | Update (ξ, ξ′ ~ N(0, I)) |
|---|---|
| Overdamped (1.2) | θ ← θ − η∇U(θ) + √(2η) ξ |
| Underdamped (1.4) | θ ← θ + ηr, r ← r − η(γr + ∇U(θ)) + √(2γη) ξ |
| Non-reversible (1.5) | θ ← θ − η(I + J)∇U(θ) + √(2η) ξ, J = a[[0, 1], [−1, 0]] |
| High-order (1.15) | θ ← θ + ηp, p ← p + η(γr − ∇U(θ)), r ← r − η(γp + αr) + √(2αη) ξ |
| Hessian-free high-resolution (1.17) | θ ← θ + η(r − β∇U(θ)) + √(2βη) ξ, r ← r − η(αr + ∇U(θ)) + √(2αη) ξ′ |

Targets: Bayesian linear regression (n = 20, ill-conditioned), Bayesian logistic regression on synthetic data drawn with the paper's recipe (n = 40), and Bayesian logistic regression on the breast cancer data (intercept + mean radius, all 569 cases), with prior precision λ selectable. Each panel shows the particles over the exact posterior density with its own step size and friction sliders and the paper's acceleration condition for that dynamics; a chart tracks the total-variation distance from the empirical measure π_k to the posterior.

Breast cancer data: W. H. Wolberg, O. L. Mangasarian, N. Street and W. Street, UCI Machine Learning Repository, [doi:10.24432/C5DW2B](https://doi.org/10.24432/C5DW2B), CC BY 4.0 (copy as distributed with scikit-learn).

## Hyperbolic Tiling Painter

`hyperbolic/index.html` is a second app: the regular tiling {p,q} of the Poincaré disk for any p, q in 3–12 with (p − 2)(q − 2) > 4. Same rules: one HTML file, plain JavaScript and Canvas, no dependencies.

- The tiles come from the fundamental triangle with angles π/p, π/q, π/2 (two sides on rays from the centre, the third on a circle orthogonal to the unit circle). Its reflections make the central p-gon, and reflections across tile edges (circle inversions) give the rest, found by breadth-first search up to a depth limit, skipping tiles under about a pixel. "Auto" depth goes as deep as needed to reach the rim.
- Tiles are computed once in model coordinates. Each frame applies the view's Möbius map to the vertices and draws every edge as the geodesic arc through its endpoints. When the view centre crosses into another tile, that tile's symmetry is absorbed into the model frame, so you can glide forever without regenerating tiles.
- Drag glides the tiling (a hyperbolic translation, z ↦ (z − a)/(1 − āz) up to conjugation), Shift-drag rotates, click paints. Symmetric paint colors the whole orbit of a tile under the symmetries of the centre tile (p rotations, plus p reflections).
- Buttons: Reset view, Random coloring, Checkerboard (tiles when q is even; the 2p triangles of each tile when q is odd, since then the tiles cannot be two-colored), Clear colors, Export PNG. "Animate" drifts along a hyperbolic translation in the direction of your last drag.

## Poincaré Disk Geodesic Explorer

`poincare/index.html` lets you place points in the Poincaré disk and draws the hyperbolic geodesic through them. Same rules: one HTML file, plain JavaScript and Canvas, no dependencies.

- **Geodesic mode (2 points).** The drawn curve is the classical construction: the circle through A, B and A* = A/|A|², or the straight line when A, B and the centre are collinear. Live checks then measure that curve: whether it is a diameter (and, independently, whether the true geodesic computed with the Möbius map T(z) = (z − A)/(1 − Āz) lies on the chord AB), the angle at which it crosses the rim (90° up to round-off), agreement with the Möbius ideal endpoints, and that the arc's hyperbolic length, integrated numerically, equals the distance formula while the straight chord is longer.
- **Triangle mode (3 points).** Angles measured by moving each vertex to the centre (the map is conformal), angle sum, side lengths, and area π − (α + β + γ). The area is also integrated directly with Green's theorem, ω = 2(x dy − y dx)/(1 − x² − y²), and the angles are compared with the hyperbolic law of cosines.
- Dragging anywhere moves the nearest point (without jumping to the cursor), and it snaps onto the centre or onto the diameter through another point. Once all points are placed, a click moves the nearest one. Shift-drag, or the "Dragging empty space" setting, glides everything by a hyperbolic translation (same speed wherever you grab), and the measurements do not change. "Run 16,000 random checks" repeats the checks on random pairs, pairs on random diameters, and random triangles.

## Sudoku

`sudoku/index.html` is a Sudoku game in three sizes (4×4, 6×6 and 9×9) that works on phones as well as desktops. Same rules: one HTML file, plain JavaScript, no dependencies.

Sudoku and Mirror Sudoku (below) are one app with one card on the home page. The New game sheet asks "Which Sudoku?" (Classic or Mirror) first; picking the other one opens that page with its New game sheet and carries the play style along (`#new&coach=0|1`, removed from the address once read). Each side keeps its own saved game and best times. The home card opens whichever side was played last (`localStorage` key `icerm-sudoku-game`).

**Install and offline.** The Sudoku app is an installable web app. `sudoku/manifest.webmanifest` (name, icons, `start_url ./?source=app`, scope `sudoku/`) and the service worker `sudoku/sw.js` cover both sides; the worker caches both pages and the icons and answers network first, falling back to the cache, so a new version shows whenever there is a connection and both games still open offline. A download button in the header ("Install" on wide screens), a link on the New game sheet and a row under Settings call the browser's install prompt where there is one (Chrome, Edge, Android); elsewhere they explain the steps (Share › Add to Home Screen on iPhone and iPad, File › Add to Dock in Safari on a Mac). They hide when the app is already running installed. Opening the installed app goes to the side played last. Mirror Sudoku moved to `sudoku/mirror/` so one scope covers both pages; `mirror-sudoku/index.html` redirects old links and QR codes.

- **Generator.** A random complete grid comes from depth-first search (branch on the cell with the fewest candidates, digits in random order). Clues are then removed in pairs symmetric under a half turn, and a removal is kept only if an exact solver still finds exactly one solution and the level's techniques still solve the puzzle.
- **Grading.** A human-style solver applies the easiest technique that makes progress: tier 1 naked and hidden singles; tier 2 locked candidates (pointing and claiming), naked and hidden pairs; tier 3 naked and hidden triples, X-wing and swordfish. On 9×9, Easy (37–40 clues) and Medium (30–32 clues) need singles only, Hard needs tier 2 at least once, Expert needs tier 3. Generation runs in short slices so the page stays responsive. An Expert puzzle takes about 0.1 s (median) to 0.5 s (90th percentile) on a laptop, a few times longer on a phone; after 9 s the generator settles for the hardest puzzle it has found.
- **Sizes (version 9).** The New game sheet offers 1–4 (4×4, 2×2 boxes), 1–6 (6×6, 2×3 boxes) and 1–9 (9×9). The same engine runs on all three: the size sets the units (rows, columns, boxes), the peers and the digit mask. Levels follow what the grader finds: no 4×4 puzzle needs more than singles, so 4×4 has Easy (8 clues) and Medium (4–6 clues); 6×6 has Easy (18–20), Medium (12–14) and Hard (needs tier 2, found in about 1 in 600 tries, a few hundred milliseconds); Expert would need tier 3, which only about 1 in 4,000 random 6×6 puzzles do, so 6×6 has no Expert. Brute force confirms the page's numbers: 288 completed 4×4 grids, 28,200,960 completed 6×6 grids, and no 3-clue 4×4 puzzle with a unique solution. Best times are kept per size (9×9 keeps the keys of earlier versions, so old records stay), and saved games remember their size.
- **Play.** Tap a cell, then a number. Notes mode pencils in candidates; placing a digit can remove it from the notes in its row, column and box. Undo, erase, wrong digits in red, same-digit highlighting, and hints that name the technique (naked or hidden single). Keyboard: digits, Shift+digit for notes, arrows, Backspace, Z, H, N, P.
- **Hearts and hints.** Three hearts above the board; a wrong digit breaks one, and so does each hint (undo does not mend them). With all three broken the game is over, with Try again (same puzzle, fresh hearts), New game and Show the solution (missing or wrong cells filled in purple). Hints per puzzle: Easy 0, Medium 1, Hard 2, Expert 2. A hint is not offered while a wrong digit is on the board, or on the last heart.
- **Celebration.** Solving a puzzle sets off six confetti pops over the board and a confetti shower down the screen for about three seconds (a canvas overlay with time-based physics), the grid ripples green, and the Solved card pops in. Android phones also get a short vibration. Skipped when the system asks for reduced motion.
- **Game over.** When the last heart breaks, the grid fades to grey and the six halves of the broken hearts float down over it with a few soft drops, drawn under the game-over card, which rises with how many digits you got right. Also skipped under reduced motion.
- **Challenge or Coach.** The New game sheet (shown first on a first visit) asks how you want to play: Challenge (the level's hints, each costing a heart, and best times) or Coach (unlimited free hints, no best time). The choice applies when a game starts or restarts, and the sheet is a full-page overlay so it fits sideways phones.
- **Coach.** The ∞ Coach button beside the hearts switches Coach during a game: unlimited hints that don't cost a heart, at every level; the Hint button then shows ∞ instead of the hints left. Wrong digits still break hearts, a game played with the coach doesn't set a best time, and Coach stays on for new games until it is tapped again (key `C` on a keyboard).
- **Phones.** The board, tools and number pad are sized to fit one screen (`100dvh`), with `touch-action: manipulation` against double-tap zoom, no text inputs (so no focus zoom), no pull-to-refresh, and safe-area padding. Landscape screens put the pad beside the board. The game and settings are saved in `localStorage`, and the timer pauses when the page is hidden.

## Random Walk Maze

`random-walk-maze/index.html` is a puzzle game about overdamped Langevin dynamics, made for phones as well as desktops. Same rules: one HTML file, plain JavaScript and Canvas, no dependencies.

- **Dynamics.** 400 particles leave a source and follow X ← X + ηF(X) + √(2ηT) ξ (Euler–Maruyama, η = 0.01) on a 9 × 12 board, with F = −∇U. U is a tilt plus bumps a(1 − d²/r²)²; the player's hills and wells are bumps with a = ±2.5, r = 1.8. In the Whirlpool level the well's drift is −(I + wJ)∇U, the non-reversible perturbation. Walls reflect (a reflected Euler step, one coordinate at a time), goal squares absorb, pits remove.
- **Scoring.** The score is the fraction of particles in the goal at t_max, an estimate of P(τ_goal < min(τ_pit, t_max)). Each particle draws its Gaussian kicks from its own generator seeded by (level seed, particle index), so with common random numbers the same design always gets the same score; the result also shows a 95% Wilson interval. A setting switches to fresh noise on every run.
- **Chance map.** The Map button shows u(x, t_max), the chance that a particle starting at x reaches the goal in time. u solves the backward Kolmogorov equation ∂u/∂t = TΔu + F·∇u (u = 1 on the goal, 0 on pits, no flux through walls), discretized as a Markov chain on 9 × 9 points per square (central rates T/h² ± F/(2h), upwind where those would be negative) and stepped explicitly in a Web Worker, so it updates after every placement without blocking taps. u at the source is the predicted score. During a run a dashed marker follows u(source, t), and the result card compares the prediction with the particles. Against 16,000 simulated particles per design, the prediction is within 2 points on every level, and over time as well as at the end.
- **Levels.** Eight levels, each about one idea: shielding a hole, a windbreak against a crosswind, a sticky well (metastability), climbing uphill on noise alone, hills that funnel, a well that pulls particles into a side pocket, a cold landscape where dips trap a near-gradient descent, and a whirlpool calmed by a baffle. Star thresholds were set from simulations: the empty board fails every level, and a search over placements (greedy, then single-piece moves) gave the three-star scores.
- **Phones.** The board, meter and toolbar fit one screen (`100dvh`); taps place and pick up pieces, with `touch-action: manipulation` and no text inputs. Designs, best scores and settings are saved in `localStorage`.

## Sliding Puzzle

`sliding-puzzle/index.html` is the 15-puzzle in 3×3, 4×4 and 5×5, for phones and desktops. One HTML file, plain JavaScript and Canvas, no dependencies; the pictures are JPEGs beside it.

- **Tiles.** Numbers, or a picture cut into tiles. Six famous public-domain paintings from The Metropolitan Museum of Art's Open Access images, cropped square to 960 px in `paintings/` (Hokusai's Great Wave; Van Gogh's Self-Portrait with a Straw Hat, Wheat Field with Cypresses and Irises; Monet's Bridge over a Pond of Water Lilies; Leutze's Washington Crossing the Delaware), two photos in `photos/`, 120 px thumbnails in `thumbs/`, and three pictures drawn by code on the page (the Mandelbrot Seahorse Valley, a fractal tree, Professor Owl). "Use my photo" crops a picture from the device to a square in the browser and keeps it in `localStorage`; it is never uploaded.
- **Solvability.** Counting the blank as tile n², a position is a permutation of the n² squares. The status line shows the fewest swaps that sort it (n² minus the number of cycles) and the blank's taxicab distance from its home corner. A slide changes both by one, so their parities stay equal; positions where they differ can't be solved, and every position where they match can (Johnson and Story, 1879). "Swap two" swaps any two tiles to show the parity flip.
- **Hints.** 3×3: IDA* with Manhattan distance plus linear conflicts (optimal). 4×4: IDA* with the maximum of an additive 5-5-5 pattern database heuristic and the same databases on the transposed position (optimal). The three databases (524,160 entries each) are built in a Web Worker by 0-1 breadth-first search over the 5,765,760 placements of five tiles and the blank, a few seconds the first time. A search that runs past 6 s falls back to the staged solver. 5×5: staged, not optimal. It places the top row, then the left column, one or two tiles at a time by breadth-first search over (tile positions, blank) with finished cells locked, until a 3×3 corner is left, which is solved optimally. In tests, 4×4 optimal solves of random positions took 0.2 s on average (worst 2.8 s of 25), and 5×5 hints a few milliseconds (about 180 moves). "Play it" animates the rest of the solution.
- **Saved.** The current game, best time and fewest moves per size (unaided solves only) and your photos are kept in `localStorage`.

## Mirror Sudoku

`sudoku/mirror/index.html` (formerly `mirror-sudoku/`, which now redirects there) is an original Sudoku variant played with symmetry, in three sizes: digits 1–4 (4×4), 1–6 (6×6) or 1–9 (9×9). Same rules as the other apps: one HTML file, plain JavaScript, no dependencies, and it works on phones.

- **Rules.** Every row, column and outlined region holds each digit once (the regions are tetrominoes on 4×4, hexominoes on 6×6 and nonominoes on 9×9). Regions of the same color are twins: one is the image of the other under an isometry τ of the grid (a rotation or reflection of the square followed by a slide), and a cell and its image hold the same digit. Chips under the grid name each twin map with an F and its image; tapping a chip animates it (a ghost turns about the fixed point of the rotation, or flips over the mirror line in 3D and slides along it). Tapping a cell outlines its twin.
- **Layouts (6×6).** Twin regions use the 20 hexominoes with no symmetry, so the shapes fix τ. Twin cells may not share a row or column, so a mirror twin is always a glide reflection. An exhaustive search over all placements of two twin pairs (with the rest cut into hexominoes in every possible way) showed that a quarter-turn or diagonal-flip pair can only coexist with another pair in staircase layouts whose grid is unique up to renaming digits, and that a left–right mirror pair never coexists with an up–down mirror pair. So layouts have two or three pairs of half turns and mirrors, or a single quarter-turn or diagonal pair. Each layout is generated in the browser: random twin placements, backtracking to cut the rest into hexominoes, and an exact solver to check a filled grid exists. The page also counts the filled grids of the current layout.
- **Layouts (4×4 and 9×9).** Twin regions are shapes without symmetry, so the shapes fix the twin map: on 4×4 that is only the L tetromino, on 9×9 the 185 compact nonominoes (fitting in a 4×4 square, no holes) out of 1,196 without symmetry. On 4×4 an exhaustive search of all 117 tetromino cuts showed that L twins can be filled only as half turns (one or two pairs); layouts are generated in the browser. In about 9,600 generated 4×4 puzzles none needed twin logic, so 4×4 has no Hard level. On 9×9 a random cut with two twin pairs can be filled only about one time in ten (a plain jigsaw about five times in six: irregular regions create leftover cells whose digits must match, and the twin equalities usually clash with them), too rarely to search on a phone. So `sudoku/mirror/tools/search-9x9-layouts.js` (Node, uses the page's own engine) searched beforehand, and the page carries a library of 222 layouts covering all 28 combinations of the seven turns and flips; each game turns or flips the board at random and finds a fresh filled grid.
- **Puzzles.** The exact solver treats a twin pair as one unknown in two cells. At most one cell of each twin pair is a clue; clues are removed in random order while the solution stays unique and the level's techniques still solve it. Easy (6 / 9 / 30 clues on 4×4 / 6×6 / 9×9) and Medium (fewest clues) need copying between twins and singles; Hard needs twin logic (a cell keeps only the digits its twin also allows) at least once. Twins let puzzles go below the usual minimum: 4×4 Medium has 3 or 4 clues (ordinary 4×4 Sudoku needs at least 4), and 9×9 Hard usually 10–14 (ordinary 9×9 needs at least 17).
- **Play.** Tap a cell, tap a number; by default the digit (or note) is copied into the twin cell. Notes, undo, erase, conflict marking, hints that explain the step (copy, single, twin single), pause, best times per size and level, and a saved game in `localStorage`.
- **Hearts and hints (version 2).** As in Sudoku: three hearts above the board; a wrong digit (always shown red) or a hint breaks one, drawn as a grey split heart, and undo does not mend it. Three broken hearts end the game with Try again, New game or Show the solution (filled-in digits in purple). Hints per puzzle: Easy none, Medium 1, Hard 2. A hint is refused on the last heart, and while a wrong digit is on the board it points to that digit for free. Phone layout as in Sudoku: one screen (`100dvh`), no double-tap zoom, landscape puts the controls beside the board.
- **Celebration (version 3).** The same confetti pops and shower as Sudoku when a puzzle is solved.
- **Game over (version 5).** The same gentle game-over animation and encouraging card as Sudoku.
- **Coach (version 6).** The same ∞ Coach button as Sudoku: unlimited hints that don't cost a heart, and no best time for a coached game.
- **Challenge or Coach (version 7).** As in Sudoku, the New game sheet asks how you want to play before the size and level.
- **One app with Sudoku (version 8).** The New game sheet starts with "Which Sudoku?", Classic or Mirror, as described in the Sudoku section. Since version 10 its Classic button reads "boxes · 4×4 to 9×9", as Classic now has the same three sizes.

## Interactive Calculus Laboratory

`calculus-lab/` holds the production build of *Math in Motion: Interactive Calculus Laboratory* (all six phases). Unlike the other apps it is a compiled React and TypeScript app built with Vite. The source is kept in a separate project, and this folder is its `dist/` output, with relative asset paths and hash routing so it works under `/ICERM/calculus-lab/`. To update it, rebuild there with `npm run build` and replace this folder's contents with the new `dist/`.

- **Labs.** Every Calculus I, II and III topic: functions review, limits and continuity, derivatives, related rates and linear approximation, applications of derivatives, integration, integration techniques, applications of integration (volumes, arc length, surface area, work, centres of mass), differential equations, parametric equations and polar coordinates, sequences and series, vectors and the geometry of space, vector-valued functions, functions of several variables, partial derivatives and the gradient, maxima, minima and Lagrange multipliers, multiple integrals, and vector calculus (line and surface integrals, Green's, Stokes' and the divergence theorem). Each lab has Learn, Visualize, Practice and a timed Challenge.
- **Problems.** Problems are generated from seeded templates (240 problem types, five difficulty levels plus an adaptive mode), so a link with a seed rebuilds the same problem. Each comes with hints, a step-by-step solution at two explanation levels, and common mistakes.
- **Checking.** Answers are typed as text or LaTeX, or with the MathLive editor. They are parsed into the app's own expression tree, with no `eval`. Equivalence is decided by simplification, then an exact rational-function identity, then sampling on the problem's domain; the feedback says when only sampling agreed. Antiderivatives are checked by differentiating them. DNE, ±∞ and "diverges" are real answers, as are solution sets, unions of intervals, multiple-choice verdicts such as *converges conditionally*, vectors of expressions, sets of points and potential functions (accepted up to a constant).
- **Graphs.** Interactive SVG graphs (tangent and secant with h → 0, Riemann sums with n → ∞, ε–δ window, slope fields, parametric and polar curves, partial sums and Taylor polynomials), 3D solids of revolution, three.js views of surfaces, quadrics, space curves with their TNB frame, solids for triple integrals and vector fields with curves, surfaces and normals, plus contour maps and a draggable divergence and circulation probe. Anything that would give away the answer starts hidden and is labelled *(reveals the answer)*. Every visualization has a fullscreen button.
- **Tested.** Its test suite generates 18 000 problems (1000 per lab) and checks that each answer is accepted in text and TeX form and that no listed mistake is accepted; the last run had no failures. Some limit, FTC, L'Hôpital, series, two-variable limit, vector-function, Lagrange and conservative-field problems are validated numerically only.
- **Instructor mode.** Build worksheets, quizzes and exams from any mix of topics, focus areas and difficulty levels, in up to six versions where question *n* has the same topic, level and problem type in every version. Each set has an answer key and worked solutions, prints (or saves as PDF) through the browser, exports to LaTeX, can be saved, and is shared by a link that rebuilds the same questions from a seed. A presentation mode shows one question at a time in large type, revealing hints, solution steps and the answer on a key press.
- **Statistics.** Accuracy, mastery and streak, plus time to first answers, use of hints and solutions, a 14-day activity chart, the weakest problem types, and a review list of incorrect answers with links to try the same problem again.
- **Classroom mode (no server).**
  - A teacher turns a set into an assignment link: version by name or fixed, answer checking as students go, hints, score and solutions after hand-in, due date.
  - Students enter a name, work on one page, and hand in a results code.
  - The teacher pastes the codes into a gradebook. It checks every answer again and shows per-student, per-question and per-type results, with CSV export.
  - Codes carry answers, not scores, and have a checksum against copying mistakes. They are not signed, so they are not tamper-proof or proof of identity, and the app says so.
- **Moving data.** Settings exports everything as a JSON file or a compressed transfer code (or a link when short). Import validates every item and offers merge or replace.
- **Accessibility.** An axe-core audit on 16 pages in light and dark themes finds no WCAG 2.1 A or AA violations. A skip link, keyboard access to wide formulas and Enter-to-check are included. No manual screen-reader test has been done.
- Progress, saved problems, problem sets, assignments, gradebooks and settings stay in `localStorage` under the key `mim-calculus-lab`.

## Handout and slides

For the Sunday showcase (December 13, 2026). Images and QR codes live in `assets/showcase/`.

- `handout/index.html` is one US Letter page with QR codes for the Random Walk Maze and Mirror Sudoku and a smaller one for the home page. Print it from the browser (the "Print or save as PDF" button) at 100% scale with background graphics on.
- `slides/index.html` is an 8-slide HTML deck (1600 × 900, scaled to the window). Arrow keys, Space or a click move between slides, F toggles full screen, N shows speaker notes, and `#3` in the address opens slide 3. Printing it gives one slide per page.
- The QR codes are static SVG files made offline with [segno](https://pypi.org/project/segno/) (error correction M), so the pages call no outside service. Each encodes the full `https://pervezali1.github.io/ICERM/...` address.

## Deploying on GitHub Pages

The site is served from the repository root of the default branch, so every merge into it updates the site.

Set it up once under **Settings → Pages → Build and deployment**: Source **Deploy from a branch**, branch `claude/project-thread-6wsyj4`, folder `/ (root)`. The site is then at https://pervezali1.github.io/ICERM/.

(`.github/workflows/pages.yml` is an alternative that deploys with GitHub Actions on pushes to `main`; it is unused while Pages deploys from the branch above.)
