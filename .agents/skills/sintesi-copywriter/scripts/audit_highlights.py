#!/usr/bin/env python3
"""Audit <em> highlights in body paragraphs of sintesi/*.html."""

from __future__ import annotations

from html.parser import HTMLParser
from pathlib import Path
import re
import sys

TARGET_CLASSES = {
    "manifesto-col",
    "about-body",
    "team-card-bio",
    "article-prose",
}


class BodyHighlightParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.container_stack: list[tuple[str, set[str]]] = []
        self.in_body_p = False
        self.in_em = False
        self.p_text: list[str] = []
        self.em_items: list[str] = []
        self.current_em: list[str] = []
        self.paragraphs: list[dict] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        attr_dict = dict(attrs)
        classes = set((attr_dict.get("class") or "").split())
        self.container_stack.append((tag, classes))

        if tag == "p" and self._inside_target_container():
            self.in_body_p = True
            self.p_text = []
            self.em_items = []
        elif tag == "em" and self.in_body_p:
            self.in_em = True
            self.current_em = []

    def handle_endtag(self, tag: str) -> None:
        if tag == "em" and self.in_em:
            self.in_em = False
            self.em_items.append("".join(self.current_em).strip())
        elif tag == "p" and self.in_body_p:
            self.in_body_p = False
            full_text = re.sub(r"\s+", " ", "".join(self.p_text)).strip()
            self.paragraphs.append({"text": full_text, "ems": self.em_items})

        if self.container_stack:
            self.container_stack.pop()

    def handle_data(self, data: str) -> None:
        if self.in_body_p:
            self.p_text.append(data)
        if self.in_em:
            self.current_em.append(data)

    def _inside_target_container(self) -> bool:
        return any(classes & TARGET_CLASSES for _, classes in self.container_stack)


def count_words(text: str) -> int:
    # Split on whitespace; strip surrounding punctuation
    tokens = [re.sub(r"^[^\wÀ-ÿ]+|[^\wÀ-ÿ]+$", "", t) for t in text.split()]
    return sum(1 for t in tokens if t)


def audit_file(path: Path) -> list[str]:
    parser = BodyHighlightParser()
    parser.feed(path.read_text(encoding="utf-8"))
    errors: list[str] = []

    for idx, p in enumerate(parser.paragraphs, start=1):
        total_words = count_words(p["text"])
        if total_words < 12:
            continue

        ems = p["ems"]
        if not ems:
            errors.append(f"{path.name} [body p #{idx}]: 0 highlights in {total_words} words.")
            continue

        em_word_total = 0
        for em in ems:
            w = count_words(em)
            em_word_total += w
            if w == 0 or w > 2:
                errors.append(
                    f"{path.name} [body p #{idx}]: <em>{em}</em> has {w} words (must be 1 or 2)."
                )

        ratio = em_word_total / total_words
        if ratio > 0.14:
            errors.append(
                f"{path.name} [body p #{idx}]: highlight density too high ({em_word_total}/{total_words} = {ratio:.1%})."
            )

    return errors


def main() -> int:
    sintesi_dir = Path(__file__).resolve().parents[4] / "sintesi"
    html_files = sorted(sintesi_dir.glob("*.html"))
    if not html_files:
        print(f"No HTML files found in {sintesi_dir}", file=sys.stderr)
        return 1

    all_errors: list[str] = []
    for html_file in html_files:
        all_errors.extend(audit_file(html_file))

    if all_errors:
        print("Highlight audit FAILED:")
        for err in all_errors:
            print(f"  - {err}")
        return 1

    print(f"Highlight audit PASSED across {len(html_files)} file(s) in sintesi/.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
