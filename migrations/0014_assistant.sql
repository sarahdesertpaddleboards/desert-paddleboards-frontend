-- The assistant connector (/mcp): lets an admin's own Claude or ChatGPT use the
-- staff tool, website content and bookings. See docs/assistant-connector.md.
-- Codes and tokens are stored only as SHA-256 hashes, like login links.

-- AI apps that have introduced themselves (OAuth dynamic client registration).
CREATE TABLE oauth_clients (
  id             TEXT PRIMARY KEY,
  name           TEXT NOT NULL,
  redirect_uris  TEXT NOT NULL,                    -- JSON array
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- One-time codes handed back to the app after the admin presses Allow.
CREATE TABLE oauth_codes (
  code_hash       TEXT PRIMARY KEY,
  client_id       TEXT NOT NULL,
  client_name     TEXT,
  staff_id        TEXT NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  redirect_uri    TEXT NOT NULL,
  code_challenge  TEXT NOT NULL,                   -- PKCE, S256 only
  resource        TEXT NOT NULL,
  expires_at      TEXT NOT NULL,
  used_at         TEXT
);

-- One row per connected assistant. Admin rights are re-checked on every call,
-- so deactivating someone or removing "admin" cuts their assistant off at once.
CREATE TABLE oauth_grants (
  id                  TEXT PRIMARY KEY,
  client_id           TEXT NOT NULL,
  client_name         TEXT,
  staff_id            TEXT NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  code_hash           TEXT NOT NULL,
  resource            TEXT NOT NULL,
  access_hash         TEXT NOT NULL UNIQUE,
  access_expires_at   TEXT NOT NULL,
  refresh_hash        TEXT NOT NULL UNIQUE,
  refresh_expires_at  TEXT NOT NULL,
  prev_refresh_hash   TEXT,                        -- last one, still good for a minute
  prev_refresh_until  TEXT,
  revoked_at          TEXT,
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  last_used_at        TEXT
);
CREATE INDEX idx_oauth_grants_prev ON oauth_grants(prev_refresh_hash);
CREATE INDEX idx_oauth_grants_code ON oauth_grants(code_hash);
CREATE INDEX idx_oauth_grants_staff ON oauth_grants(staff_id);

-- "Show it first, then do it": anything that messages people, changes a price
-- or takes something away needs a second call with the code from the preview.
CREATE TABLE assistant_approvals (
  code_hash   TEXT PRIMARY KEY,
  staff_id    TEXT NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  tool        TEXT NOT NULL,
  args_hash   TEXT NOT NULL,                       -- the exact request that was shown
  expires_at  TEXT NOT NULL,
  used_at     TEXT
);

-- What assistants changed, and for whom (never message text or guest details).
CREATE TABLE assistant_log (
  id          TEXT PRIMARY KEY,
  staff_id    TEXT REFERENCES staff(id) ON DELETE SET NULL,
  client_name TEXT,
  tool        TEXT NOT NULL,
  summary     TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_assistant_log_created ON assistant_log(created_at);
