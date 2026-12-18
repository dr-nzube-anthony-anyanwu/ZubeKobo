-- Store only the SHA-256 digest of the random session capability.
CREATE TABLE demo_session (
    id uuid PRIMARY KEY,
    token_hash bytea NOT NULL UNIQUE CHECK (octet_length(token_hash) = 32),
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at timestamptz NOT NULL,
    revoked_at timestamptz,
    CONSTRAINT session_lifetime CHECK (
        isfinite(created_at) AND isfinite(expires_at)
        AND expires_at = created_at + interval '30 minutes'
    ),
    CONSTRAINT session_revocation CHECK (
        revoked_at IS NULL OR (isfinite(revoked_at) AND revoked_at >= created_at)
    )
);

CREATE INDEX demo_session_expiry ON demo_session (expires_at);
