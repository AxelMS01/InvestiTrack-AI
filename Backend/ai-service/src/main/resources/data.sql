INSERT INTO knowledge_entries (category, title, keywords, content, updated_by, updated_at)
VALUES
('DOCUMENT_SUBMISSION', 'Uploading a research protocol', 'research protocol, upload, document, submission',
 'Open Documents > Upload, choose RESEARCH_PROTOCOL, enter a logical name, select the file, set its classification, then submit. The system scans, extracts and indexes the upload asynchronously; link it to a project after its status becomes AVAILABLE.',
 'system-seed', now()),
('DOCUMENT_SUBMISSION', 'Adding project evidence', 'evidence, activity, milestone, upload',
 'Upload the file from Documents > Upload using document type EVIDENCE. Once the document is AVAILABLE, link it to the relevant activity or milestone using the project record. Keep the logical name descriptive; the original file name is retained as metadata.',
 'system-seed', now()),
('DOCUMENT_SUBMISSION', 'Submitting the final report', 'final report, final_report, submission',
 'Upload the final document with type FINAL_REPORT and the correct project context. After processing completes, select it in the project final-report section and submit it for review.',
 'system-seed', now()),
('DOCUMENT_SUBMISSION', 'Registering a publication', 'publication, article, thesis, upload',
 'Upload an article, conference paper or thesis as type PUBLICATION. Retain accurate logical_name, original_file_name and classification metadata, then associate the available document with the project publication record.',
 'system-seed', now()),
('DOCUMENT_SUBMISSION', 'Other document uploads', 'other, file formats, classification, document',
 'For documents not covered by another type, select OTHER. Supported formats are .pdf, .docx, .xlsx, .pptx, .png, .jpg, .jpeg and .gif. Set the document classification appropriate to its contents before submitting.',
 'system-seed', now())
ON CONFLICT (title) DO NOTHING;
