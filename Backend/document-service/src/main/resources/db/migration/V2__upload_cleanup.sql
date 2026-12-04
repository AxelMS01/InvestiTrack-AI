alter table upload_session add column temporary_cleaned_at timestamptz;
create index upload_cleanup_pending on upload_session(expires_at) where temporary_cleaned_at is null;
