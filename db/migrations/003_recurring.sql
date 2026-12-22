CREATE TYPE rec_freq AS ENUM ('monthly','weekly');
CREATE TABLE recurring (
  id SERIAL PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category_id INT NOT NULL REFERENCES categories(id),
  type tx_type NOT NULL,
  amount NUMERIC(15,2) NOT NULL CHECK (amount > 0),
  note TEXT,
  frequency rec_freq NOT NULL,
  day INT NOT NULL CHECK (day BETWEEN 1 AND 31),
  next_date DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_recurring_user ON recurring(user_id, next_date);
