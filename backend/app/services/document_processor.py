from dataclasses import dataclass
from io import BytesIO
import re
from typing import List

from pypdf import PdfReader


SUPPORTED_EXTENSIONS = {"pdf", "txt", "md"}


class DocumentProcessingError(Exception):
    """Raised when document extraction or chunking fails."""


@dataclass
class TextChunk:
    chunk_index: int
    content: str
    token_count: int
    metadata: dict


def detect_file_type(filename: str) -> str:
    if "." not in filename:
        raise DocumentProcessingError("Filename must include an extension (.pdf, .txt, or .md).")
    ext = filename.rsplit(".", 1)[-1].lower().strip()
    if ext not in SUPPORTED_EXTENSIONS:
        raise DocumentProcessingError(
            f"Unsupported file type '.{ext}'. Supported types: PDF, TXT, Markdown (.md)."
        )
    return ext


def extract_text_from_bytes(content: bytes, file_type: str) -> tuple[str, list[dict]]:
    """Extract raw text and section/page spans from uploaded bytes."""
    if not content:
        raise DocumentProcessingError("Uploaded file is empty.")

    if file_type in ("txt", "md"):
        try:
            text = content.decode("utf-8")
        except UnicodeDecodeError:
            try:
                text = content.decode("utf-8-sig")
            except UnicodeDecodeError as exc:
                raise DocumentProcessingError("Text file is not valid UTF-8 encoded text.") from exc
        cleaned = text.strip()
        if not cleaned:
            raise DocumentProcessingError("Document contains no readable text.")
        return cleaned, [{"page": None, "text": cleaned}]

    if file_type == "pdf":
        try:
            reader = PdfReader(BytesIO(content))
            if reader.is_encrypted:
                raise DocumentProcessingError("PDF is password-protected/encrypted and cannot be indexed.")
            pages: list[dict] = []
            for idx, page in enumerate(reader.pages, start=1):
                page_text = (page.extract_text() or "").strip()
                if page_text:
                    pages.append({"page": idx, "text": page_text})
        except DocumentProcessingError:
            raise
        except Exception as exc:
            raise DocumentProcessingError(f"Failed to parse PDF document: {exc}") from exc

        if not pages:
            raise DocumentProcessingError(
                "No extractable text found in PDF (it may be a scanned image without OCR)."
            )
        full_text = "\n\n".join(p["text"] for p in pages)
        return full_text, pages

    raise DocumentProcessingError(f"Unsupported file type: {file_type}")


def estimate_tokens(text: str) -> int:
    # ~4 chars per token heuristic for English/technical prose
    return max(1, len(text) // 4)


def _make_chunk(
    chunk_index: int,
    text: str,
    page_num: int | None,
    heading: str | None,
) -> TextChunk:
    metadata: dict = {}
    if page_num is not None:
        metadata["page"] = page_num
    if heading:
        metadata["section"] = heading
    cleaned = text.strip()
    return TextChunk(
        chunk_index=chunk_index,
        content=cleaned,
        token_count=estimate_tokens(cleaned),
        metadata=metadata,
    )


def chunk_sections(
    sections: list[dict],
    chunk_size_chars: int = 900,
    overlap_chars: int = 150,
) -> List[TextChunk]:
    """Split extracted sections into overlapping paragraph-aware chunks."""
    chunks: List[TextChunk] = []

    for section in sections:
        page_num = section.get("page")
        raw = re.sub(r"\r\n?", "\n", section["text"]).strip()
        if not raw:
            continue

        paragraphs = [p.strip() for p in re.split(r"\n{2,}", raw) if p.strip()]
        current = ""
        current_heading: str | None = None

        for para in paragraphs:
            heading_match = re.match(r"^(#{1,6})\s+(.+)$", para.splitlines()[0])
            new_heading = heading_match.group(2).strip()[:120] if heading_match else None

            if new_heading and current:
                chunks.append(_make_chunk(len(chunks), current, page_num, current_heading))
                current = ""
            if new_heading:
                current_heading = new_heading

            if len(para) > chunk_size_chars:
                if current:
                    chunks.append(_make_chunk(len(chunks), current, page_num, current_heading))
                    current = ""

                start = 0
                step = max(100, chunk_size_chars - overlap_chars)
                while start < len(para):
                    slice_text = para[start : start + chunk_size_chars].strip()
                    if slice_text:
                        chunks.append(_make_chunk(len(chunks), slice_text, page_num, current_heading))
                    if start + chunk_size_chars >= len(para):
                        break
                    start += step
                continue

            candidate = f"{current}\n\n{para}".strip() if current else para
            if len(candidate) <= chunk_size_chars:
                current = candidate
            else:
                if current:
                    chunks.append(_make_chunk(len(chunks), current, page_num, current_heading))
                    overlap_tail = current[-overlap_chars:].strip() if overlap_chars > 0 else ""
                    current = f"{overlap_tail}\n\n{para}".strip() if overlap_tail else para
                else:
                    current = para

        if current.strip():
            chunks.append(_make_chunk(len(chunks), current, page_num, current_heading))

    if not chunks:
        raise DocumentProcessingError("Document produced zero usable text chunks.")

    return chunks
