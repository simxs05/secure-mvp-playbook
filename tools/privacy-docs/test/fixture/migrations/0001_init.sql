-- Fixture schema: covers the syntax the parser has to survive.
CREATE TABLE IF NOT EXISTS customers (
  id         TEXT PRIMARY KEY,
  email      TEXT NOT NULL UNIQUE, -- personal
  full_name  TEXT,
  plan       TEXT NOT NULL CHECK (plan IN ('free', 'pro')), /* commas, inside, parens */
  created_at INTEGER NOT NULL,
  PRIMARY KEY (id),
  CONSTRAINT plan_ok CHECK (length(plan) < 10)
);

create table public."orders" (
  id      uuid primary key,
  customer_id text not null references customers (id),
  amount  numeric(10, 2) not null,
  note    text default 'it''s, fine'
);

CREATE TABLE widgets (id TEXT PRIMARY KEY, label TEXT);
