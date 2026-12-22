CREATE TYPE tx_type AS ENUM ('income','expense');
CREATE TYPE cat_type AS ENUM ('income','expense','both');

CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE categories (
  id SERIAL PRIMARY KEY,
  user_id INT REFERENCES users(id) ON DELETE CASCADE, -- NULL = kategori bawaan
  name VARCHAR(60) NOT NULL,
  type cat_type NOT NULL DEFAULT 'both',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_categories_user ON categories(user_id);

CREATE TABLE transactions (
  id SERIAL PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category_id INT NOT NULL REFERENCES categories(id),
  type tx_type NOT NULL,
  amount NUMERIC(15,2) NOT NULL CHECK (amount > 0),
  transaction_date DATE NOT NULL,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_tx_user_date ON transactions(user_id, transaction_date);

INSERT INTO categories (user_id, name, type) VALUES
 (NULL,'Gaji','income'),(NULL,'Bonus','income'),
 (NULL,'Makan & Minum','expense'),(NULL,'Transportasi','expense'),
 (NULL,'Tagihan','expense'),(NULL,'Belanja','expense'),(NULL,'Lainnya','both');
