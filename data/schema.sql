-- Kif Net data model (SQLite / PostgreSQL compatible).
-- The app keeps its live data on the device. This file documents the schema and is the
-- target of the "SQL export" in the hidden admin panel, so exports can be loaded into any SQL database.
-- Amounts are stored in RIAL (integer). Dates are ISO-8601 UTC strings.

CREATE TABLE IF NOT EXISTS accounts (
  id               TEXT PRIMARY KEY,
  name             TEXT NOT NULL,
  type             TEXT NOT NULL DEFAULT 'کیف پول',
  opening_balance  INTEGER NOT NULL DEFAULT 0,
  card             TEXT
);

CREATE TABLE IF NOT EXISTS transactions (
  id             TEXT PRIMARY KEY,
  type           TEXT NOT NULL CHECK (type IN ('income','expense','transfer')),
  amount         INTEGER NOT NULL CHECK (amount >= 0),
  title          TEXT NOT NULL,
  category       TEXT NOT NULL,
  account_id     TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  to_account_id  TEXT,
  note           TEXT,
  occurred_at    TEXT NOT NULL,
  source         TEXT            -- '' = manual, 'sms' = imported from SMS
);
CREATE INDEX IF NOT EXISTS idx_tx_date ON transactions(occurred_at);
CREATE INDEX IF NOT EXISTS idx_tx_account ON transactions(account_id);

CREATE TABLE IF NOT EXISTS budgets (
  id          TEXT PRIMARY KEY,
  amount      INTEGER NOT NULL,
  category    TEXT,            -- empty = all expenses
  account_id  TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  month       TEXT NOT NULL    -- Jalali month key, e.g. 1405-09
);

CREATE TABLE IF NOT EXISTS obligations (
  id      TEXT PRIMARY KEY,
  title   TEXT NOT NULL,
  kind    TEXT NOT NULL,       -- قسط / چک / قبض / بدهی / سایر
  amount  INTEGER NOT NULL,
  due     TEXT NOT NULL,       -- YYYY-MM-DD (Gregorian)
  done    INTEGER NOT NULL DEFAULT 0
);
