---
name: design-system-sintesi
description: >-
  As-is Design System specification for Sintesi Editorial Platform (/sintesi/,
  https://ferdinandovirno.it/sintesi/). Enforce these exact CSS tokens,
  typography, editorial grid, and component patterns on all future Sintesi work.
---

# Design System — Sintesi (`/sintesi/`)

**Canonical URL**: `https://ferdinandovirno.it/sintesi/` | **Source**: `sintesi/css/style.css`

## 1. Color Palette (CSS Custom Properties)
```css
:root {
  --color-primary: #009eb8;              /* Brand petrol teal (backgrounds, borders, large display) */
  --color-primary-hover: #008197;        /* Hover & WCAG AA button fill with #FFF text (4.58:1) */
  --color-primary-text: #007a8f;         /* WCAG AA small text on light backgrounds (5.02:1) */
  --color-primary-light: rgba(0, 158, 184, 0.08);

  --color-accent: #E5A93C;               /* Warm editorial yellow (decorative accents on teal) */
  --color-accent-bright: #F5A623;
  --color-accent-text: #8F6008;          /* WCAG AA warm amber for small text on white (5.46:1) */
  --color-accent-subtle: rgba(229, 169, 60, 0.15);

  --color-bg: #FFFFFF;
  --color-bg-subtle: #F9F9F9;
  --color-bg-alt: #F4F4F4;

  --color-text: #111111;                 /* High-contrast editorial ink */
  --color-text-secondary: #4A4A4A;       /* Long-form body copy */
  --color-text-muted: #666666;           /* Metadata, labels, captions (≥5.22:1) */
  --color-border: rgba(0, 0, 0, 0.08);
  --color-border-hover: rgba(0, 0, 0, 0.22);
}
```

## 2. Typography (Adobe Typekit `lun3kno.css`)
- **Primary (`--font-primary`)**: `"neue-frutiger-world", 'Neue Frutiger World', sans-serif` — UI, body, headings.
- **Accent (`--font-accent`)**: `"calvino", 'Calvino', Georgia, serif` — italic editorial emphasis (`<em>`, subtitles, callouts, `.accent-word`).
- **Modular Scale**:
  - `--text-xs: 0.75rem` (12px) | `--text-sm: 0.84375rem` (13.5px) | `--text-base: 1rem` (16px)
  - `--text-md: 1.125rem` (18px) | `--text-lg: 1.3125rem` (21px) | `--text-xl: 1.625rem` (26px)
  - `--text-2xl: clamp(1.875rem, 4vw, 2.5rem)` | `--text-3xl: clamp(2.35rem, 5.5vw, 3.75rem)`
- **Leading**: `--leading-tight: 1.15`, `--leading-snug: 1.3`, `--leading-normal: 1.6`, `--leading-body: 1.62`, `--leading-loose: 1.8`.
- **Body Highlights**: Apply `<em>` in body `<p>` via `sintesi-copywriter` skill (bold italic Calvino, 1–2 words per `<em>`).

## 3. Layout, Spacing & Geometry
- **Spacing Scale**: `--space-2xs: 0.25rem`, `--space-xs: 0.5rem`, `--space-sm: 0.75rem`, `--space-md: 1.25rem`, `--space-lg: 2rem`, `--space-xl: 3.5rem`, `--space-2xl: clamp(4rem, 8vw, 6.5rem)`.
- **Containers**: `--container-max: 1240px`, `--reading-max: 64ch` (left-aligned editorial measure), `--header-height: 64px`, `--mobile-footer-height: 58px`.
- **Geometry**: **Sharp 0px corners (`border-radius: 0`)** across filter pills, resource add box (`168px × 168px`), modals, and cards. Active/hover micro-tilt (`rotate(-2deg)` / `rotate(-2.5deg)`).

## 4. Motion & Transitions
- `--transition-fast: 160ms cubic-bezier(0.16, 1, 0.3, 1)`
- `--transition-smooth: 280ms cubic-bezier(0.16, 1, 0.3, 1)`
- Full `prefers-reduced-motion: reduce` support on marquee and transitions.

## 5. DO / DO NOT Guardrails
- **DO** preserve Sintesi's complete brand/SEO entity separation from Ferdinando Virno's personal portfolio.
- **DO** use `--color-primary-text` / `--color-accent-text` for small text on white backgrounds.
- **DO** keep `.article-excerpt` plain regular (weight `400`, no italic/bold overrides).
- **DO** run `sintesi-copywriter` (`audit_highlights.py`) whenever adding or editing body copy.
- **DO NOT** introduce rounded pill buttons, soft shadows, or Ferd's `DM Sans` / `#3273bf` palette.
- **DO NOT** mix Ferdinando Virno's personal portfolio JSON-LD/microdata into Sintesi's `#team` cards or `Organization` members.
