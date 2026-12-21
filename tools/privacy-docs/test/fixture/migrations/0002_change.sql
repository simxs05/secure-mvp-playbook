ALTER TABLE customers ADD COLUMN phone TEXT;
ALTER TABLE customers ADD COLUMN last_ip TEXT;
alter table public.orders add column if not exists shipping_address text, add constraint amount_pos check (amount > 0);
ALTER TABLE customers DROP COLUMN full_name;
ALTER TABLE widgets RENAME COLUMN label TO name;
