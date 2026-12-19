-- Idempotency records for shopping list writes (Idempotency-Key header); pruned after 7 days
CREATE TABLE IF NOT EXISTS shopping_list_ops (
  op_id uuid NOT NULL,
  user_id text NOT NULL,
  response jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (op_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_shopping_list_ops_created_at ON shopping_list_ops(created_at);
