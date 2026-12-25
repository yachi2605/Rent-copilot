"""Bounded, page-aware text extraction for lease PDFs. No OCR is performed."""

import time

import fitz
from fastapi import HTTPException


MAX_PDF_BYTES = 8 * 1024 * 1024
MAX_PAGES = 30
MAX_TEXT_CHARS = 90_000
MAX_CHARS_PER_CHUNK = 30_000
MAX_EXTRACTION_SECONDS = 6
MIN_TEXT_CHARS_ON_IMAGE_PAGE = 300
IMAGE_PAGE_AREA_THRESHOLD = 0.5


def extract_text_from_pdf(file_bytes: bytes) -> dict:
    if len(file_bytes) > MAX_PDF_BYTES:
        raise HTTPException(status_code=413, detail=f"PDF exceeds the {MAX_PDF_BYTES // (1024 * 1024)} MB limit. No pages analyzed.")
    started = time.monotonic()
    try:
        document = fitz.open(stream=file_bytes, filetype="pdf")
    except Exception as exc:
        raise HTTPException(status_code=422, detail="PDF cannot be read. No pages analyzed.") from exc

    try:
        total_pages = document.page_count
        if total_pages > MAX_PAGES:
            raise HTTPException(status_code=413, detail=f"PDF has {total_pages} pages; the limit is {MAX_PAGES}. No pages analyzed.")

        pages: list[tuple[int, str]] = []
        missing_pages: list[int] = []
        text_chars = 0
        for page_number in range(1, total_pages + 1):
            if time.monotonic() - started > MAX_EXTRACTION_SECONDS:
                raise HTTPException(status_code=408, detail={
                    "message": "PDF extraction timed out. No assessment was made.",
                    "processed_pages": [number for number, _ in pages],
                    "missing_pages": list(range(page_number, total_pages + 1)),
                })
            try:
                page = document[page_number - 1]
                text = page.get_text().strip()
                # A scan can have a selectable page number or header while its
                # actual clauses remain pixels. Do not count that as reviewed.
                if text and len(text) < MIN_TEXT_CHARS_ON_IMAGE_PAGE:
                    image_area = sum(
                        (fitz.Rect(image["bbox"]) & page.rect).get_area()
                        for image in page.get_image_info()
                    )
                    if image_area >= page.rect.get_area() * IMAGE_PAGE_AREA_THRESHOLD:
                        text = ""
            except Exception:
                text = ""
            if not text:
                missing_pages.append(page_number)
                continue
            labeled = f"[Page {page_number}]\n{text}"
            text_chars += len(labeled) + (2 if pages else 0)
            if text_chars > MAX_TEXT_CHARS or len(labeled) > MAX_CHARS_PER_CHUNK:
                raise HTTPException(status_code=413, detail={
                    "message": "Extracted text exceeds the review limit. No assessment was made.",
                    "processed_pages": [number for number, _ in pages],
                    "missing_pages": list(range(page_number, total_pages + 1)),
                })
            pages.append((page_number, labeled))
            if time.monotonic() - started > MAX_EXTRACTION_SECONDS:
                raise HTTPException(status_code=408, detail={
                    "message": "PDF extraction timed out. No assessment was made.",
                    "processed_pages": [number for number, _ in pages],
                    "missing_pages": list(range(page_number + 1, total_pages + 1)),
                })

        if missing_pages:
            raise HTTPException(status_code=422, detail={
                "message": "Some pages have no readable text, contain large images with little selectable text, or could not be read. No assessment was made; OCR is not available.",
                "processed_pages": [number for number, _ in pages],
                "missing_pages": missing_pages,
            })
        if not pages:
            raise HTTPException(status_code=422, detail="No readable pages found. No assessment was made.")

        chunks: list[dict] = []
        current_text: list[str] = []
        current_pages: list[int] = []
        current_size = 0
        for number, labeled in pages:
            extra = len(labeled) + (2 if current_text else 0)
            if current_text and current_size + extra > MAX_CHARS_PER_CHUNK:
                chunks.append({"text": "\n\n".join(current_text), "pages": current_pages})
                current_text, current_pages, current_size = [], [], 0
            current_text.append(labeled)
            current_pages.append(number)
            current_size += len(labeled) + (2 if current_size else 0)
        if current_text:
            chunks.append({"text": "\n\n".join(current_text), "pages": current_pages})

        return {
            "full_text": "\n\n".join(text for _, text in pages),
            "chunks": chunks,
            "total_pages": total_pages,
            "processed_pages": [number for number, _ in pages],
        }
    finally:
        document.close()
