# Langevin Sampling Lab

An interactive, single-page visualizer for Langevin-type MCMC on 2D targets that are smooth, non-smooth or constrained. Built for the showcase at the ICERM Hot Topics workshop *AI-assisted coding for Mathematical Exploration* (Brown University, December 2026).

Open `index.html` in any browser. There is no build step and no dependency.

## What it shows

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

## Deploying on GitHub Pages

`.github/workflows/pages.yml` publishes the repository root on every push to `main`. Enable it once under **Settings → Pages → Build and deployment → Source: GitHub Actions**. (Pages on a private repository needs a paid or education GitHub plan; otherwise make the repository public.)
