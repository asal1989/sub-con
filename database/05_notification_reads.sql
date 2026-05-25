CREATE TABLE IF NOT EXISTS notification_reads (
    id VARCHAR(180) PRIMARY KEY,
    notification_id VARCHAR(160) NOT NULL,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    read_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (notification_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_notification_reads_user ON notification_reads(user_id, read_at);

ALTER TABLE notification_reads
    ALTER COLUMN id TYPE VARCHAR(180);
