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
    """Extracts text from DOCX paragraphs and tables using python-docx."""
    import docx

    pages_data: List[Dict[str, Any]] = []
    try:
        doc = docx.Document(io.BytesIO(file_bytes))
        blocks: List[str] = []
        for para in doc.paragraphs:
            if para.text and para.text.strip():
                blocks.append(para.text.strip())

        # Include table rows so experimental metrics/results aren't lost
        for table in doc.tables:
            for row in table.rows:
                cells = [c.text.strip().replace("\n", " ") for c in row.cells]
                if any(cells):
                    blocks.append(" | ".join(cells))

        combined = clean_extracted_text("\n\n".join(blocks))
        if combined:
            pages_data.append({
                "page_number": 1,
                "text": combined,
            })
        logger.info(f"docx_text_extracted blocks={len(blocks)} tables={len(doc.tables)}")
    except Exception as e:
        logger.error(f"docx_extraction_failed error={e}")
        raise ValueError(f"Failed to extract text from DOCX: {str(e)}")
    return pages_data


def extract_text_from_txt(file_bytes: bytes) -> List[Dict[str, Any]]:
    """Extracts text from plain text file with UTF-8/latin-1 fallback."""
    try:
        try:
            raw_text = file_bytes.decode("utf-8")
        except UnicodeDecodeError:
            raw_text = file_bytes.decode("latin-1", errors="replace")
        clean_text = clean_extracted_text(raw_text)
        return [{"page_number": 1, "text": clean_text}] if clean_text else []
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
