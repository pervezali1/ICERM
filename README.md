# ICERM showcase apps

Interactive browser apps built for the ICERM Hot Topics workshop *AI-assisted coding for Mathematical Exploration* (Brown University, December 2026). Each app is one HTML file with no build step and no dependency.

| Path | App |
|---|---|
| `index.html` | Home page linking the apps |
| `langevin/index.html` | Langevin Sampling Lab |
| `hyperbolic/index.html` | Hyperbolic Tiling Painter |
| `poincare/index.html` | Poincaré Disk Geodesic Explorer |

## Langevin Sampling Lab

An interactive, single-page visualizer for Langevin-type MCMC on 2D targets that are smooth, non-smooth or constrained. Built for the showcase at the ICERM Hot Topics workshop *AI-assisted coding for Mathematical Exploration* (Brown University, December 2026).

Open `langevin/index.html` in any browser.

### What it shows

Targets have the form π(x) ∝ exp(−f(x) − g(x)), with f smooth and g non-smooth or the indicator of a convex set.

**Targets:** truncated Gaussian on the unit disk, uniform on a square, Laplace (ℓ1), Bayesian lasso posterior, a Gaussian with a TV-type prior |x₁ − x₂|, a correlated Gaussian, a banana, and a two-mode Gaussian mixture.

**Samplers**, run side by side on the same particles (and, optionally, the same noise):

| Sampler | Update |
|---|---|
| ULA | x ← x − h(∇f + ∂g)(x) + √(2h) ξ |
| MALA | ULA proposal + Metropolis–Hastings correction |
| MYULA | x ← x − h∇f(x) − (h/λ)(x − prox_{λg}(x)) + √(2h) ξ |
| MYMALA | MALA on the Moreau–Yosida potential f + g^λ |
| Prox / projected LA | x ← prox_{hg}(x − h∇f(x) + √(2h) ξ), i.e. projected Langevin when g is an indicator |

Each panel shows the particle cloud over the exact density, one traced chain, and the x₁ marginal (samples vs exact). A shared chart tracks the total-variation distance between each sampler's post-burn-in histogram and the exact target.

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

## Deploying on GitHub Pages

The site is served from the repository root of the default branch, so every merge into it updates the site.

Set it up once under **Settings → Pages → Build and deployment**: Source **Deploy from a branch**, branch `claude/project-thread-6wsyj4`, folder `/ (root)`. The site is then at https://pervezali1.github.io/ICERM/.

(`.github/workflows/pages.yml` is an alternative that deploys with GitHub Actions on pushes to `main`; it is unused while Pages deploys from the branch above.)
