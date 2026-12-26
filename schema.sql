CREATE TABLE IF NOT EXISTS batches (
 id bigserial PRIMARY KEY, observed_at timestamptz DEFAULT clock_timestamp(),
 source text NOT NULL, metrics jsonb NOT NULL, findings jsonb NOT NULL
);
CREATE TABLE IF NOT EXISTS events (
 batch_id bigint REFERENCES batches ON DELETE CASCADE,
 trace text NOT NULL, service text NOT NULL, status smallint CHECK(status BETWEEN 100 AND 599),
 latency_ms integer CHECK(latency_ms>=0), message text NOT NULL,
 PRIMARY KEY(batch_id,trace,service)
);
CREATE INDEX IF NOT EXISTS events_service_status ON events(service,status,batch_id DESC);
CREATE INDEX IF NOT EXISTS events_trace ON events(trace);
CREATE INDEX IF NOT EXISTS batches_incidents ON batches(id DESC) WHERE findings <> '[]'::jsonb;
