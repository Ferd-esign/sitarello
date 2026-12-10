---
name: wcag-accessibility
description: >-
  Mandatory WCAG 2.1 Level AA accessibility rules, contrast thresholds, keyboard
  navigation standards, and pre-commit checks enforced across both Ferdinando Virno
  Portfolio (ferd/) and Sintesi (sintesi/).
---

# WCAG 2.1 Level AA Guardrails (Ferd & Sintesi)

Apply these rules on **every** HTML, CSS, and JS change across both properties.

## 1. Color Contrast Thresholds (WCAG 1.4.3 & 1.4.11)
- **Normal text (< 18pt / < 14pt bold)**: minimum **4.5:1** contrast ratio.
- **Large text (≥ 18pt or ≥ 14pt bold) & UI borders/icons**: minimum **3.0:1** contrast ratio.
- **Ferd approved text tokens on `#F5F5F7`**:
  - `--black` (`#000000`): 19.29:1
  - `--blue` (`#3273bf`): 4.44:1 (brand accent)
  - `--gold-text` (`#8c6b00`): 4.57:1 — **DO NOT** use `--gold` (`#ffc400`) for text or outlines; use `--gold` only for fills/badges (with `#005868` text = 5.07:1).
- **Sintesi approved text tokens on `#ffffff` / `#F9F9F9` / `#F4F4F4`**:
  - `--color-text` (`#111111`): 18.9:1
  - `--color-text-secondary` (`#4A4A4A`): 8.86:1
  - `--color-text-muted` (`#666666`): ≥ 5.22:1
  - `--color-primary-text` (`#007a8f`): 5.02:1 (use for small primary text on light bg)
  - `--color-primary-hover` (`#008197`): 4.58:1 (use as button bg with `#FFFFFF` text)
  - `--color-accent-text` (`#8F6008`): 5.46:1 — **DO NOT** use `--color-accent` (`#E5A93C`, 2.08:1) for text on light bg.

## 2. Semantics, Landmarks & Headings (WCAG 1.3.1 & 2.4.1)
- Include a focusable `.skip-link` as the first element inside `<body>` targeting `<main>`.
- Exactly **one** `<main>` landmark per page (never nest `<main>` inside SPA views).
- Label every `<nav>` with a unique `aria-label` (e.g., `"Navigazione principale"`, `"Navigazione mobile"`).
- Strict heading order: one `<h1>` per page/view; never skip heading levels (`h1` -> `h2` -> `h3`).

## 3. Keyboard Navigation & Focus Visibility (WCAG 2.1.1 & 2.4.7)
- Never remove focus outlines without providing a visible `:focus-visible` indicator (`outline: 2px solid ...; outline-offset: 3px;`).
- Prefer native `<button type="button">` and `<a href>`. If a `<div>` card is clickable, it MUST have `role="button"`, `tabindex="0"`, `aria-label`, and `Enter`/`Space` `keydown` handling.
- Drawers and modals MUST manage `aria-expanded`, `aria-hidden`, `role="dialog"`, `aria-modal="true"`, and close on `Escape`.

## 4. Media, Icons & Motion (WCAG 1.1.1 & 2.3.3)
- Every `<img>` requires descriptive `alt` (or `alt=""` if purely decorative).
- Every icon-only button or link MUST have `aria-label`; decorative SVGs MUST have `aria-hidden="true"`.
- Always preserve `@media (prefers-reduced-motion: reduce)` disabling non-essential animations/transitions.

## 5. Pre-Commit Checklist
1. Verify contrast ≥ 4.5:1 for all new text/background pairs.
2. Tab through all new controls: visible focus ring, logical order, `Enter`/`Space`/`Escape` work.
3. Confirm heading hierarchy (`h1` -> `h2` -> `h3`), single `<main>`, and all `alt`/`aria-label` attributes.
4. Confirm zero visual regressions and reduced-motion compliance.
