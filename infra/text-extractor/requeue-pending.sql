-- Operator-only: psql -v document_id=<UUID> -f requeue-pending.sql
-- Requires the corresponding durable consumer queues to exist before replay.
-- Completed, failed, infected, replaced and deleted versions are never reset.
UPDATE outbox_event AS o
SET published_at = NULL, next_attempt_at = NULL
FROM document AS d
JOIN document_version AS v ON v.document_id=d.id AND v.version_number=d.current_version_number
JOIN document_processing_job AS j ON j.document_version_id=v.id
WHERE d.id=:'document_id'::uuid AND o.aggregate_id=d.id
  AND d.status='AVAILABLE' AND v.scan_status='CLEAN' AND j.status='PENDING'
  AND ((j.job_type='TEXT_EXTRACTION' AND v.extraction_status='PENDING'
        AND o.event_type='DocumentScanPassed' AND o.payload->'data'->>'extractionJobId'=j.id::text)
    OR (j.job_type='AI_INDEX' AND v.extraction_status='SUCCEEDED' AND v.indexing_status='PENDING'
        AND o.event_type='DocumentTextExtracted' AND o.payload->'data'->>'jobId'=j.id::text));
