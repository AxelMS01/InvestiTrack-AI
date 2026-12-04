import io
import unittest
import zipfile
import importlib.util

from extraction import ExtractionError, extract

DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"


def document(xml, extra=None):
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("word/document.xml", xml)
        if extra:
            archive.writestr(extra, b"unsafe")
    return buffer.getvalue()


class ExtractionTests(unittest.TestCase):
    @unittest.skipUnless(importlib.util.find_spec("pypdf"), "pypdf is not installed")
    def test_pdf_page_number(self):
        content = b"BT /F1 12 Tf 40 700 Td (LUCERO-792) Tj ET"
        objects = [b"<< /Type /Catalog /Pages 2 0 R >>",
                   b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
                   b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
                   b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
                   b"<< /Length %d >>\nstream\n" % len(content) + content + b"\nendstream"]
        pdf = bytearray(b"%PDF-1.4\n")
        offsets = []
        for index, obj in enumerate(objects, 1):
            offsets.append(len(pdf))
            pdf.extend(str(index).encode() + b" 0 obj\n" + obj + b"\nendobj\n")
        xref = len(pdf)
        pdf.extend(b"xref\n0 6\n0000000000 65535 f \n")
        for offset in offsets:
            pdf.extend(f"{offset:010} 00000 n \n".encode())
        pdf.extend(f"trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode())
        segment = extract(bytes(pdf), "application/pdf")[0]
        self.assertEqual(segment["page"], 1)
        self.assertIn("LUCERO-792", segment["text"])

    def test_utf8_segments_are_bounded_and_ordered(self):
        result = extract(("\U0001f600" * 7000).encode(), "text/plain")
        self.assertEqual([s["position"] for s in result], [0, 1, 2])
        self.assertTrue(all(len(s["text"].encode()) <= 16384 for s in result))

    def test_docx_paragraphs(self):
        xml = '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>LUCERO-792</w:t></w:r></w:p></w:body></w:document>'
        self.assertEqual(extract(document(xml), DOCX)[0]["text"], "LUCERO-792")

    def test_rejects_empty_corrupt_and_active_content(self):
        for data, kind in [(b"  ", "text/plain"), (b"\xff", "text/plain"),
                           (b"broken", DOCX), (document("<x/>", "word/vbaProject.bin"), DOCX),
                           (document('<!DOCTYPE x [<!ENTITY e "bad">]><x/>'), DOCX)]:
            with self.subTest(kind=kind, data=data[:10]), self.assertRaises(ExtractionError):
                extract(data, kind)


if __name__ == "__main__":
    unittest.main()
