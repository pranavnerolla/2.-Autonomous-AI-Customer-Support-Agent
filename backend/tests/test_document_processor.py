import pytest

from app.services.document_processor import (
    DocumentProcessingError,
    chunk_sections,
    detect_file_type,
    extract_text_from_bytes,
)


def test_detect_file_type_valid_and_invalid():
    assert detect_file_type("guide.pdf") == "pdf"
    assert detect_file_type("NOTES.MD") == "md"
    assert detect_file_type("faq.txt") == "txt"

    with pytest.raises(DocumentProcessingError):
        detect_file_type("noextension")

    with pytest.raises(DocumentProcessingError):
        detect_file_type("payload.exe")


def test_extract_and_chunk_markdown_with_sections():
    md = (
        "# Billing Policy\n\n"
        "Monthly plans renew on the first day of each billing cycle. "
        "Customers can upgrade or downgrade inside Settings.\n\n"
        "## Refund Window\n\n"
        "Self-serve plans include a 14-day full refund guarantee from initial purchase."
    ).encode("utf-8")

    raw_text, sections = extract_text_from_bytes(md, "md")
    assert "14-day full refund guarantee" in raw_text
    chunks = chunk_sections(sections, chunk_size_chars=180, overlap_chars=30)
    assert len(chunks) >= 2
    assert chunks[0].metadata.get("section") == "Billing Policy"
    assert any(c.metadata.get("section") == "Refund Window" for c in chunks)


def test_extract_rejects_empty_or_corrupt_files():
    with pytest.raises(DocumentProcessingError):
        extract_text_from_bytes(b"", "txt")

    with pytest.raises(DocumentProcessingError):
        extract_text_from_bytes(b"   \n\t  ", "md")

    with pytest.raises(DocumentProcessingError):
        extract_text_from_bytes(b"not a valid pdf binary", "pdf")
