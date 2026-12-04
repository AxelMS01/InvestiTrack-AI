CREATE TABLE IF NOT EXISTS knowledge_entries (
    id BIGSERIAL PRIMARY KEY,
    category VARCHAR(60) NOT NULL,
    title VARCHAR(200) NOT NULL UNIQUE,
    keywords VARCHAR(400),
    content TEXT NOT NULL,
    updated_by VARCHAR(80),
    updated_at TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_knowledge_category ON knowledge_entries (category);

CREATE TABLE IF NOT EXISTS ai_conversations (
    id UUID PRIMARY KEY,
    owner_id VARCHAR(200) NOT NULL,
    title VARCHAR(200) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ai_conversations_owner ON ai_conversations (owner_id, updated_at DESC);
CREATE TABLE IF NOT EXISTS ai_messages (
    id UUID PRIMARY KEY,
    conversation_id UUID NOT NULL REFERENCES ai_conversations(id) ON DELETE CASCADE,
    role VARCHAR(20) NOT NULL,
    content TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ai_messages_conversation ON ai_messages (conversation_id, created_at);
CREATE TABLE IF NOT EXISTS ai_source_references (
    id UUID PRIMARY KEY,
    message_id UUID NOT NULL REFERENCES ai_messages(id) ON DELETE CASCADE,
    conversation_id UUID NOT NULL REFERENCES ai_conversations(id) ON DELETE CASCADE,
    document_id UUID NOT NULL,
    source_title VARCHAR(500) NOT NULL,
    excerpt TEXT NOT NULL,
    document_version INTEGER NOT NULL
);
ALTER TABLE ai_source_references ADD COLUMN IF NOT EXISTS page INTEGER;
ALTER TABLE ai_source_references ADD COLUMN IF NOT EXISTS section TEXT;
ALTER TABLE ai_source_references ADD COLUMN IF NOT EXISTS access_version BIGINT;

CREATE TABLE IF NOT EXISTS ai_document_index_jobs (
    document_id UUID NOT NULL,
    document_version INTEGER NOT NULL,
    extraction_id UUID NOT NULL,
    indexed_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (document_id, document_version, extraction_id)
);
CREATE TABLE IF NOT EXISTS ai_document_chunks (
    document_id UUID NOT NULL,
    document_version INTEGER NOT NULL,
    extraction_id UUID NOT NULL,
    position INTEGER NOT NULL,
    page INTEGER,
    section TEXT,
    content TEXT NOT NULL,
    search_vector tsvector GENERATED ALWAYS AS (to_tsvector('simple', content)) STORED,
    PRIMARY KEY (document_id, document_version, extraction_id, position)
);
CREATE INDEX IF NOT EXISTS idx_ai_document_chunks_search ON ai_document_chunks USING GIN(search_vector);
