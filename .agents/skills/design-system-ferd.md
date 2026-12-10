---
name: design-system-ferd
description: >-
  As-is Design System specification for Ferdinando Virno Portfolio (root /,
  ferdinandovirno.it). Enforce these exact CSS tokens, typography, sharp geometry,
  and component patterns on all future portfolio work.
---

# Design System — Ferdinando Virno Portfolio (`ferd/`, served at `/`)

**Domain**: `https://ferdinandovirno.it` | **Source**: `ferd/style.css`

## 1. Color Palette (CSS Custom Properties)
```css
:root {
  --black: #000000;      /* Primary text, borders, structural ink */
  --blue: #3273bf;       /* Primary brand link/nav accent (4.84:1 on #fff) */
  --gold: #ffc400;       /* Brand highlight fill/badge only (no gold outlines) */
  --gold-text: #8c6b00;  /* Accessible gold for text on #F5F5F7 (4.57:1) */
  --bg-color: #F5F5F7;   /* Canvas background */
}
```
- Cross-site Sintesi CTA pill in header: `#007d92` fill (hover `#008197`), `#ffffff` text, `--gold` badge with `#005868` text, compact desktop sizing (`12px`, `padding: 4px 10px`, `box-shadow: none`).

## 2. Typography
- **Font Family**: `'DM Sans', sans-serif` (local Variable Font `DM_Sans/DMSans-VariableFont_opsz,wght.ttf`, weights `100 900`, normal + italic, `font-display: swap`).
- **Hierarchy**:
  - Hero claim (`.claim`): `clamp(20px, 3.5vw, 32px)`, weight `400`, line-height `1.4`, letter-spacing `-0.01em`; `.claim-accent` in italic weight `400`.
  - Section title (`.archivio-title`): uppercase display heading.
  - Project card title (`.project-card h2/h3`): `24px` desktop (`clamp(14px, 4vw, 16px)` mobile), weight `600`.
  - Navigation (`nav a`): `14px`, weight `500` (active `900`), `text-transform: uppercase`.
  - Body / About prose: `line-height: 1.6`, clean left-aligned rhythm.

## 3. Layout, Grid & Geometry
- **Header**: Fixed `height: 60px`, `padding: 0 5%`, `rgba(255,255,255,0.95)` + `backdrop-filter: blur(10px)`.
- **Main Container (`#app-content`)**: `max-width: 1400px`, `padding: 24px 5% 60px`, centered.
- **Grids**: 2-column `.project-grid` (`min-width: 768px`), responsive `.archivio-grid` and `.manifesti-masonry`.
- **Geometry**: **Sharp rectangular strokes (`border-radius: 0`)** on cards, badges, and buttons. No soft rounded SaaS cards or drop-shadow bloat.

## 4. Motion & Transitions
- Page entrance: `fadeIn 0.5s ease-in-out` (`translateY(10px)` -> `0`).
- Interactive hover: `0.25s–0.3s ease` / `cubic-bezier(0.16, 1, 0.3, 1)`.
- Subtle scroll-reveal (`.reveal`) and card tilt (`js/interactions/tilt.js`), disabled under `prefers-reduced-motion: reduce`.

## 5. DO / DO NOT Guardrails
- **DO** use `DM Sans` exclusively and keep sharp `0px` corners on structural UI elements.
- **DO** use `--blue` (`#3273bf`) and `#1d4f8c` for header/mobile nav links (`Archivio`, `About`) active and hover states (no gold on nav items).
- **DO** keep SPA views rendered inside `#app-content` (never add nested `<main>` tags).
- **DO NOT** import external CSS/JS frameworks or Google Fonts CDNs.
- **DO NOT** use raw `--gold` (`#ffc400`) as text color on white backgrounds.
- **DO NOT** mix Sintesi typography (`Neue Frutiger World` / `Calvino`) or editorial tokens into Ferd's root CSS.
