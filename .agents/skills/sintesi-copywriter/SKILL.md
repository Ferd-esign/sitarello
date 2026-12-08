---
name: sintesi-copywriter
description: >-
  Automatic copywriter and typographic highlight system for the Sintesi site
  (sintesi/ only). Use automatically whenever writing, editing, importing, or
  reviewing body copy in sintesi/ (Manifesto, Mission, Redazione bios, Articoli,
  Zine, and future editorial pages) to apply balanced bold-italic <em>
  highlights following editorial copywriting rules.
---

# Sintesi Copywriter — Automatic Body Highlight System

This skill governs **only** the `sintesi/` site (never the root portfolio).
Every body paragraph in `sintesi/` must use balanced `<em>...</em>` highlights
that render in Sintesi's **bold italic** accent style (`--font-accent` / Calvino,
`font-weight: 700`, `font-style: italic`).

## Where This Skill Applies

- **Target body containers**:
  - `.manifesto-col p`
  - `.about-body p` / `.about-paragraph`
  - `.team-card-bio p`
  - `.article-prose p`
  - Any future editorial `<p>` body blocks inside `sintesi/`
- **Excluded elements** (do NOT add `<em>` highlights here):
  - `.article-excerpt` (card summaries on `index.html` intentionally reset `em` in CSS)
  - Headings (`h1`–`h6`), subtitles, blockquotes, metadata, labels, and buttons

## Copywriting Rules for `<em>` Highlights

1. **1 Word or Max 1 Pair (1–2 words per `<em>`)**:
   - Highlight **a single word** (e.g. `<em>ricerca</em>`, `<em>libbàni</em>`, `<em>essenzialità</em>`)
     OR **at most one 2-word pair** when the two words form a single indivisible concept
     (e.g. `<em>design responsabile</em>`, `<em>pensiero critico</em>`, `<em>impatto sociale</em>`,
     `<em>responsabilità civile</em>`, `<em>pubblica utilità</em>`).
   - **Never** wrap 3 or more words, full clauses, or long proper names/titles in `<em>`.
   - Keep trailing punctuation (`.`, `,`, `:`, `;`) outside `<em>`.

2. **Balanced Density (Neither Too Many Nor Too Few)**:
   - **Short bios / short paragraphs (15–30 words)**: **1 highlight** (1–2 words).
   - **Standard paragraphs (31–65 words)**: **1–2 highlights** (1 every ~25–40 words).
   - **Long paragraphs (66+ words)**: **2–3 highlights** (1 every ~30–40 words).
   - Target **3%–10%** highlighted words per paragraph (never `0` highlights in a substantive
     body paragraph of 15+ words, and never exceed ~12%).
   - **Spacing**: Never place two `<em>` tags back-to-back or in the same short clause;
     distribute them across the paragraph for natural scannability.

3. **Editorial Selection Criteria**:
   - Choose **conceptual anchors**: thesis terms, design principles, cultural/social concepts,
     or narrative turning points that allow a reader to scan the page and grasp the core idea.
   - Avoid highlighting generic verbs, filler words, dates, cities, or long project titles.

## Workflow

1. When creating or updating any body `<p>` in `sintesi/*.html`, apply `<em>...</em>`
   according to the rules above.
2. Run the audit script to verify every body paragraph in `sintesi/`:
   ```bash
   python3 .agents/skills/sintesi-copywriter/scripts/audit_highlights.py
   ```
3. Fix any reported violations (0 highlights, 3+ words in `<em>`, or excessive density)
   before finishing.
