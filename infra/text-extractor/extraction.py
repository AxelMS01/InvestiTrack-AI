"""Bounded, passive extraction into the document-service segment contract."""

import io
import re
import zipfile
from xml.etree import ElementTree

MAX_INPUT = 50 * 1024 * 1024
MAX_EXPANDED = 100 * 1024 * 1024
MAX_TEXT = 12 * 1024 * 1024
SEGMENT_CHARS = 3000  # at most 12,000 bytes in UTF-8
WORD_NS = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"


class ExtractionError(ValueError):
    pass


def extract(data, kind):
    if not data or len(data) > MAX_INPUT:
        raise ExtractionError("INVALID_SIZE")
    try:
        if kind == "application/pdf":
            from pypdf import PdfReader
            reader = PdfReader(io.BytesIO(data), strict=True)
            if reader.is_encrypted or len(reader.pages) > 2000:
                raise ExtractionError("PROTECTED_OR_TOO_MANY_PAGES")
            parts = ((page.extract_text() or "", {"page": i + 1})
                     for i, page in enumerate(reader.pages))
        elif kind == "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
            parts = [(docx_text(data), {"section": "Documento"})]
        elif kind == "text/plain":
            parts = [(data.decode("utf-8-sig"), {"section": "Texto"})]
        else:
            raise ExtractionError("UNSUPPORTED_FORMAT")
        segments = []
        total = 0
        for content, location in parts:
            content = content.strip()
            total += len(content.encode("utf-8"))
            if total > MAX_TEXT:
                raise ExtractionError("TEXT_TOO_LARGE")
            for start in range(0, len(content), SEGMENT_CHARS):
                chunk = content[start:start + SEGMENT_CHARS]
                if not chunk.strip():
                    continue
                segments.append({"position": len(segments), **location,
                                 "text": chunk})
        if not segments:
            raise ExtractionError("EMPTY_TEXT")
        return segments
    except ExtractionError:
        raise
    except Exception as exc:
        raise ExtractionError("INVALID_DOCUMENT") from exc


def docx_text(data):
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        entries = archive.infolist()
        if len(entries) > 2000 or sum(e.file_size for e in entries) > MAX_EXPANDED:
            raise ExtractionError("EXPANDED_SIZE")
        if any(e.filename.startswith("/") or ".." in e.filename.split("/") or
               e.filename.lower().endswith("vbaproject.bin") for e in entries):
            raise ExtractionError("UNSAFE_CONTAINER")
        info = archive.getinfo("word/document.xml")
        if info.file_size > MAX_TEXT * 4:
            raise ExtractionError("EXPANDED_SIZE")
        xml = archive.read(info).decode("utf-8-sig")
        if re.search(r"<!\s*(DOCTYPE|ENTITY)", xml, re.IGNORECASE):
            raise ExtractionError("UNSAFE_XML")
        root = ElementTree.fromstring(xml)
        paragraphs = []
        for paragraph in root.iter(WORD_NS + "p"):
            paragraphs.append("".join(node.text or "" for node in paragraph.iter(WORD_NS + "t")))
        return "\n".join(paragraphs)
