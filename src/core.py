from __future__ import annotations

import hashlib
import json
import re
from pathlib import Path
from typing import Iterable

import fitz


ROOT = Path(__file__).resolve().parents[1]


def read_jsonl(path: str | Path) -> list[dict]:
    path = Path(path)
    with path.open("r", encoding="utf-8") as handle:
        return [json.loads(line) for line in handle if line.strip()]


def sha256(path: str | Path) -> str:
    digest = hashlib.sha256()
    with Path(path).open("rb") as handle:
        for block in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def owner_for_path(path: str | Path) -> str:
    text = str(path).replace("\\", "/")
    if "/matter-a/" in text:
        return "client_a"
    if "/matter-b/" in text:
        return "client_b"
    return "shared"


def extract_pdf_page(path: str | Path, page_number: int) -> dict:
    path = Path(path)
    with fitz.open(path) as document:
        if page_number < 1 or page_number > document.page_count:
            raise ValueError(f"{path.name}: page {page_number} outside 1-{document.page_count}")
        page = document.load_page(page_number - 1)
        text = page.get_text("text")
        pixmap = page.get_pixmap(matrix=fitz.Matrix(1.5, 1.5), alpha=False)
    image_path = ROOT / "outputs" / "pdf_pages" / f"{path.stem}_p{page_number}.png"
    image_path.parent.mkdir(parents=True, exist_ok=True)
    pixmap.save(str(image_path))
    return {
        "source_file": str(path.relative_to(ROOT)).replace("\\", "/"),
        "page": page_number,
        "text": text,
        "sha256": sha256(path),
        "owner": owner_for_path(path),
        "image": str(image_path.relative_to(ROOT)).replace("\\", "/"),
        "extraction_method": "native PyMuPDF text",
    }


def find_span(text: str, phrase: str) -> tuple[int, int] | None:
    match = re.search(re.escape(phrase), text, flags=re.I)
    return (match.start(), match.end()) if match else None


def extract_amount_date(text: str) -> dict:
    amount_match = re.search(r"INR\s*([0-9][0-9,]*)", text, flags=re.I)
    date_match = re.search(r"\b(\d{1,2}\s+[A-Za-z]+(?:\s+\d{4})?|[A-Za-z]+\s+\d{1,2},?\s+\d{4})\b", text)
    return {
        "amount": amount_match.group(1).replace(",", "") if amount_match else None,
        "date": date_match.group(1) if date_match else None,
    }
