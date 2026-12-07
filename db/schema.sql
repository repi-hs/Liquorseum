BEGIN;
CREATE SEQUENCE IF NOT EXISTS test_item_number;
CREATE TABLE IF NOT EXISTS app_users (
  id uuid PRIMARY KEY,
  username varchar(100) UNIQUE NOT NULL,
  password_hash text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  is_admin boolean NOT NULL DEFAULT false
);
CREATE TABLE IF NOT EXISTS app_sessions (
  token_hash char(64) PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS app_sessions_expiration ON app_sessions(expires_at);
CREATE TABLE IF NOT EXISTS login_attempts (
  username_hash char(64) PRIMARY KEY,
  failures integer NOT NULL DEFAULT 0,
  window_started timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS signup_attempts (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  attempts integer NOT NULL CHECK (attempts BETWEEN 1 AND 10),
  window_started timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS signup_ip_attempts (
  client_ip_hash char(64) PRIMARY KEY,
  attempts integer NOT NULL CHECK (attempts BETWEEN 1 AND 10),
  window_started timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS signup_ip_attempts_window ON signup_ip_attempts(window_started);
CREATE TABLE IF NOT EXISTS catalog_items (
  id uuid PRIMARY KEY,
  sort_order bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  name varchar(100) NOT NULL,
  company varchar(100) NOT NULL,
  alcohol_content numeric(7,4) NOT NULL CHECK (alcohol_content BETWEEN 0 AND 100),
  volume integer CHECK (volume > 0),
  remarks varchar(255) NOT NULL DEFAULT '',
  category varchar(100) NOT NULL,
  production_method varchar(100) NOT NULL,
  geographical_classification varchar(100) NOT NULL,
  bottle_material varchar(50) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS catalog_items_category_order ON catalog_items(category, sort_order DESC);
CREATE TABLE IF NOT EXISTS item_photos (
  id uuid PRIMARY KEY,
  item_id uuid NOT NULL REFERENCES catalog_items(id) ON DELETE CASCADE,
  position integer NOT NULL,
  original_key text NOT NULL UNIQUE,
  thumbnail_key text NOT NULL UNIQUE,
  detail_key text NOT NULL UNIQUE,
  original_type text NOT NULL,
  UNIQUE(item_id, position)
);
CREATE TABLE IF NOT EXISTS user_collections (
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  item_id uuid NOT NULL REFERENCES catalog_items(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, item_id)
);
CREATE INDEX IF NOT EXISTS user_collections_item ON user_collections(item_id);
CREATE TABLE IF NOT EXISTS user_wishes (
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  item_id uuid NOT NULL REFERENCES catalog_items(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, item_id)
);
CREATE INDEX IF NOT EXISTS user_wishes_item ON user_wishes(item_id);
CREATE INDEX IF NOT EXISTS user_wishes_recent ON user_wishes(user_id, created_at DESC, item_id DESC);
CREATE TABLE IF NOT EXISTS correction_requests (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  item_id uuid REFERENCES catalog_items(id) ON DELETE SET NULL,
  item_name varchar(100) NOT NULL,
  field text NOT NULL CHECK (field IN ('name','category','productionMethod','geographicalClassification',
    'company','alcoholContent','bottleMaterial','volume','remarks')),
  original_value varchar(255) NOT NULL,
  proposed_value varchar(255) NOT NULL CHECK (length(proposed_value) > 0),
  reason varchar(1000) NOT NULL CHECK (length(reason) > 0),
  evidence_url varchar(2048),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','applied','rejected')),
  review_note varchar(1000),
  reviewed_by uuid REFERENCES app_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  CHECK ((status = 'pending') = (reviewed_at IS NULL)),
  CHECK (status <> 'rejected' OR (review_note IS NOT NULL AND length(review_note) > 0))
);
ALTER TABLE correction_requests ADD COLUMN IF NOT EXISTS applied_value varchar(255)
  CHECK (applied_value IS NULL OR status = 'applied');
CREATE UNIQUE INDEX IF NOT EXISTS correction_requests_pending_field
  ON correction_requests(user_id,item_id,field) WHERE status='pending' AND item_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS correction_requests_owner_recent ON correction_requests(user_id,created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS correction_requests_status_recent ON correction_requests(status,created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS correction_requests_item ON correction_requests(item_id);
CREATE TABLE IF NOT EXISTS addition_requests (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  name varchar(100) NOT NULL CHECK (length(trim(name)) > 0),
  description varchar(1000) NOT NULL CHECK (length(trim(description)) > 0),
  evidence_url varchar(2048),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  item_id uuid REFERENCES catalog_items(id) ON DELETE SET NULL,
  review_note varchar(1000),
  reviewed_by uuid REFERENCES app_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  CHECK ((status = 'pending') = (reviewed_at IS NULL)),
  CHECK (item_id IS NULL OR status = 'approved'),
  CHECK (status <> 'rejected' OR (review_note IS NOT NULL AND length(trim(review_note)) > 0))
);
CREATE INDEX IF NOT EXISTS addition_requests_owner_recent ON addition_requests(user_id,created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS addition_requests_status_recent ON addition_requests(status,created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS addition_requests_item ON addition_requests(item_id) WHERE item_id IS NOT NULL;
COMMIT;
