import io
import re
from typing import List, Dict, Any
from pathlib import Path
from app.core.logging import logger


def clean_extracted_text(text: str) -> str:
    """Cleans extracted text by normalizing whitespace, removing null bytes, and fixing line wraps."""
    if not text:
        return ""
    text = text.replace("\x00", "")
    text = re.sub(r"[ \t]+", " ", text)
    # Fix hyphenated words at line breaks (e.g., "knowl-\nedge" -> "knowledge")
    text = re.sub(r"(\w+)-\s*\n\s*(\w+)", r"\1\2", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def extract_text_from_pdf(file_bytes: bytes) -> List[Dict[str, Any]]:
    """Extracts text page by page from PDF using pypdf.
    Handles encrypted, corrupted, and scanned (image-only) PDFs with clear error messages.
    """
    import pypdf

    pages_data: List[Dict[str, Any]] = []
    try:
        reader = pypdf.PdfReader(io.BytesIO(file_bytes))
        if reader.is_encrypted:
            try:
                decrypted = reader.decrypt("")
            except Exception:
                decrypted = 0
            if not decrypted:
                raise ValueError("PDF is password-protected and cannot be read. Please upload an unlocked PDF.")

        total_pages = len(reader.pages)
        for idx, page in enumerate(reader.pages, start=1):
            raw_text = page.extract_text() or ""
            clean_text = clean_extracted_text(raw_text)
            if clean_text:
                pages_data.append({
                    "page_number": idx,
                    "text": clean_text,
                })

        if total_pages > 0 and not pages_data:
            raise ValueError(
                "PDF appears to be scanned or image-only (no extractable text found). OCR is required before indexing."
            )

        logger.info(f"pdf_text_extracted pages={len(pages_data)} total_pages={total_pages}")
    except ValueError:
        raise
    except Exception as e:
        logger.error(f"pdf_extraction_failed error={e}")
        raise ValueError(f"Failed to extract text from PDF: {str(e)}")
    return pages_data


def extract_text_from_docx(file_bytes: bytes) -> List[Dict[str, Any]]:
    """Extracts text from DOCX paragraphs and tables in true reading order,
    preserving page breaks when present and deduplicating merged table cells.
    """
    import docx
    from docx.oxml.ns import qn
    from docx.table import Table
    from docx.text.paragraph import Paragraph

    pages_data: List[Dict[str, Any]] = []
    try:
        doc = docx.Document(io.BytesIO(file_bytes))
        page_num = 1
        current_blocks: List[str] = []
        total_blocks = 0
        table_count = 0

        def _flush_page():
            nonlocal page_num, current_blocks
            combined = clean_extracted_text("\n\n".join(current_blocks))
            if combined:
                pages_data.append({"page_number": page_num, "text": combined})
                page_num += 1
            current_blocks = []

        for child in doc.element.body.iterchildren():
            tag = child.tag
            if tag == qn("w:p"):
                para = Paragraph(child, doc)
                text = (para.text or "").strip()
                has_page_break = bool(
                    child.xpath('.//w:br[@w:type="page"] | .//w:lastRenderedPageBreak')
                )
                if has_page_break and current_blocks:
                    _flush_page()
                if text:
                    current_blocks.append(text)
                    total_blocks += 1
            elif tag == qn("w:tbl"):
                table_count += 1
                tbl = Table(child, doc)
                for row in tbl.rows:
                    seen_tc = set()
                    cells: List[str] = []
                    for c in row.cells:
                        if id(c._tc) in seen_tc:
                            continue
                        seen_tc.add(id(c._tc))
                        cell_text = c.text.strip().replace("\n", " ")
                        if cell_text:
                            cells.append(cell_text)
                    if cells:
                        current_blocks.append(" | ".join(cells))
                        total_blocks += 1

        if current_blocks:
            _flush_page()

        logger.info(
            f"docx_text_extracted pages={len(pages_data)} blocks={total_blocks} tables={table_count}"
        )
    except Exception as e:
        logger.error(f"docx_extraction_failed error={e}")
        raise ValueError(f"Failed to extract text from DOCX: {str(e)}")
    return pages_data


def extract_text_from_txt(file_bytes: bytes, section_chars: int = 3000) -> List[Dict[str, Any]]:
    """Extracts text from plain text file with UTF-8/latin-1 fallback.
    Splits multi-page form-feed files or long documents into logical sections
    so citations reference meaningful locations instead of always Page 1.
    """
    try:
        try:
            raw_text = file_bytes.decode("utf-8")
        except UnicodeDecodeError:
            raw_text = file_bytes.decode("latin-1", errors="replace")

        if not raw_text or not raw_text.strip():
            return []

        if "\f" in raw_text:
            pages = []
            for idx, part in enumerate(raw_text.split("\f"), start=1):
                cleaned = clean_extracted_text(part)
                if cleaned:
                    pages.append({"page_number": idx, "text": cleaned})
            return pages

        cleaned_all = clean_extracted_text(raw_text)
        if not cleaned_all:
            return []
        if len(cleaned_all) <= section_chars:
            return [{"page_number": 1, "text": cleaned_all}]

        paragraphs = [p.strip() for p in cleaned_all.split("\n\n") if p.strip()]
        pages: List[Dict[str, Any]] = []
        buf: List[str] = []
        buf_len = 0
        page_num = 1
        for para in paragraphs:
            if buf and buf_len + len(para) > section_chars:
                pages.append({"page_number": page_num, "text": "\n\n".join(buf)})
                page_num += 1
                buf = []
                buf_len = 0
            buf.append(para)
            buf_len += len(para)
        if buf:
            pages.append({"page_number": page_num, "text": "\n\n".join(buf)})
        return pages
    except Exception as e:
        logger.error(f"txt_extraction_failed error={e}")
        raise ValueError(f"Failed to read TXT file: {str(e)}")


def extract_document_pages(filename: str, file_bytes: bytes) -> List[Dict[str, Any]]:
    """Dispatches extraction based on file extension."""
    ext = Path(filename).suffix.lower()
    if ext == ".pdf":
        return extract_text_from_pdf(file_bytes)
    elif ext in [".docx", ".doc"]:
        return extract_text_from_docx(file_bytes)
    elif ext in [".txt", ".md", ".json"]:
        return extract_text_from_txt(file_bytes)
    else:
        return extract_text_from_txt(file_bytes)
