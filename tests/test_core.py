from pathlib import Path
import pytest

from src.core import ROOT, extract_pdf_page, sha256, extract_amount_date


def test_selected_page_and_hash():
    result = extract_pdf_page(ROOT/"data/matters/matter-a/petition.pdf",1)
    assert result["page"] == 1
    assert result["sha256"] == sha256(ROOT/"data/matters/matter-a/petition.pdf")
    assert "petition" in result["text"].lower()


def test_duplicate_hash_alias():
    a=sha256(ROOT/"data/raw_pdfs/statute_contract_source_hi.pdf")
    b=sha256(ROOT/"data/raw_pdfs/statute_contract_source_hi_duplicate.pdf")
    assert a == b


def test_dynamic_amount_date_extraction():
    old=extract_pdf_page(ROOT/"data/matters/matter-a/response_v1.pdf",1)["text"]
    new=extract_pdf_page(ROOT/"data/matters/matter-a/response_v2.pdf",1)["text"]
    assert extract_amount_date(old)["amount"] == "480000"
    assert "28 March" in old
    assert "30 March" in new


def test_client_scope_marker_isolation():
    marker=(ROOT/"data/matters/matter-a/petition.pdf")
    private=(ROOT/"data/matters/matter-b/private_note.pdf")
    a=extract_pdf_page(marker,1)["text"]
    b=extract_pdf_page(private,1)["text"]
    assert "A-CEDAR-741" not in b
