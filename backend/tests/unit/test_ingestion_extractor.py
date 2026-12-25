import io
import pytest
import docx
from app.services.ingestion.extractor import (
    clean_extracted_text,
    extract_document_pages,
    extract_text_from_docx,
    extract_text_from_txt,
)


def test_clean_extracted_text_fixes_hyphenation_and_nulls():
    raw = "knowl-\nedge\x00   graph\n\n\n\nresearch"
    cleaned = clean_extracted_text(raw)
    assert "knowledge graph" in cleaned
    assert "\x00" not in cleaned
    assert "\n\n\n" not in cleaned


def test_extract_text_from_txt_latin1_fallback():
    pages = extract_text_from_txt("Café résumé".encode("latin-1"))
    assert len(pages) == 1
    assert "Caf" in pages[0]["text"]


def test_extract_text_from_docx_includes_tables():
    d = docx.Document()
    d.add_paragraph("Experimental Findings")
    table = d.add_table(rows=2, cols=2)
    table.cell(0, 0).text = "Model"
    table.cell(0, 1).text = "F1"
    table.cell(1, 0).text = "GraphRAG"
    table.cell(1, 1).text = "0.91"

    buf = io.BytesIO()
    d.save(buf)
    pages = extract_text_from_docx(buf.getvalue())
    assert len(pages) == 1
    assert "Experimental Findings" in pages[0]["text"]
    assert "GraphRAG | 0.91" in pages[0]["text"]


def test_corrupted_pdf_raises_clear_error():
    with pytest.raises(ValueError, match="Failed to extract text from PDF"):
        extract_document_pages("broken.pdf", b"%PDF-1.4 corrupted garbage bytes")


def test_extract_text_from_docx_preserves_reading_order_and_page_breaks():
    d = docx.Document()
    d.add_paragraph("Intro paragraph")
    table = d.add_table(rows=1, cols=2)
    table.cell(0, 0).text = "Metric"
    table.cell(0, 1).text = "Score"
    d.add_paragraph("After table")
    d.add_page_break()
    d.add_paragraph("Second page content")

    buf = io.BytesIO()
    d.save(buf)
    pages = extract_text_from_docx(buf.getvalue())
    assert len(pages) == 2
    p1 = pages[0]["text"]
    assert p1.index("Intro paragraph") < p1.index("Metric | Score") < p1.index("After table")
    assert pages[1]["page_number"] == 2
    assert "Second page content" in pages[1]["text"]


def test_extract_text_from_txt_splits_long_and_form_feed_pages():
    ff_pages = extract_text_from_txt(b"Page one body.\fPage two body.")
    assert len(ff_pages) == 2
    assert ff_pages[0]["page_number"] == 1
    assert ff_pages[1]["page_number"] == 2

    long_txt = "\n\n".join([f"Paragraph {i}: " + ("word " * 120) for i in range(12)])
    sec_pages = extract_text_from_txt(long_txt.encode("utf-8"), section_chars=1500)
    assert len(sec_pages) > 1
    assert sec_pages[0]["page_number"] == 1
    assert sec_pages[-1]["page_number"] == len(sec_pages)
