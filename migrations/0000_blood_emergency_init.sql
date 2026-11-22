-- ================================================================
-- Blood Emergency Matching Platform — D1 Initial Schema
-- ================================================================

CREATE TABLE users (
  id TEXT PRIMARY KEY NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('PATIENT','DONOR','HOSPITAL_STAFF','BLOOD_BANK_STAFF','ADMIN')),
  full_name TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  is_verified INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_users_role ON users(role);

CREATE TABLE hospitals (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  address TEXT NOT NULL,
  latitude REAL NOT NULL,
  longitude REAL NOT NULL,
  phone TEXT NOT NULL,
  is_verified INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);

CREATE TABLE blood_banks (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  hospital_id TEXT REFERENCES hospitals(id),
  address TEXT NOT NULL,
  latitude REAL NOT NULL,
  longitude REAL NOT NULL,
  phone TEXT NOT NULL,
  is_verified INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);

CREATE TABLE donor_profiles (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id),
  blood_group TEXT NOT NULL CHECK(blood_group IN ('A+','A-','B+','B-','AB+','AB-','O+','O-')),
  is_available INTEGER NOT NULL DEFAULT 1,
  latitude REAL,
  longitude REAL,
  location_updated INTEGER,
  whatsapp_number TEXT,
  push_subscription TEXT,
  response_history_score REAL NOT NULL DEFAULT 0.5,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_donor_blood ON donor_profiles(blood_group);
CREATE INDEX idx_donor_avail ON donor_profiles(is_available);

CREATE TABLE blood_inventory (
  id TEXT PRIMARY KEY NOT NULL,
  blood_bank_id TEXT NOT NULL REFERENCES blood_banks(id),
  blood_group TEXT NOT NULL CHECK(blood_group IN ('A+','A-','B+','B-','AB+','AB-','O+','O-')),
  component_type TEXT NOT NULL CHECK(component_type IN ('WHOLE_BLOOD','RED_CELLS','PLASMA','PLATELETS','CRYOPRECIPITATE')),
  total_units REAL NOT NULL DEFAULT 0,
  reserved_units REAL NOT NULL DEFAULT 0,
  expiry_date INTEGER,
  last_updated INTEGER NOT NULL,
  updated_by TEXT REFERENCES users(id)
);
CREATE UNIQUE INDEX inv_bank_blood_component ON blood_inventory(blood_bank_id, blood_group, component_type);

CREATE TABLE blood_requests (
  id TEXT PRIMARY KEY NOT NULL,
  requester_id TEXT NOT NULL REFERENCES users(id),
  patient_name TEXT,
  blood_group TEXT NOT NULL,
  component_type TEXT NOT NULL,
  required_units REAL NOT NULL,
  urgency TEXT NOT NULL CHECK(urgency IN ('EMERGENCY','URGENT','ROUTINE')),
  hospital_id TEXT NOT NULL REFERENCES hospitals(id),
  required_by INTEGER,
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK(status IN ('PENDING','VERIFIED','INVENTORY_CHECKING','PARTIALLY_FULFILLED','FULFILLED','DONOR_MATCHING','CANCELLED','EXPIRED')),
  inventory_units REAL NOT NULL DEFAULT 0,
  donor_units_required REAL NOT NULL DEFAULT 0,
  verified_by TEXT REFERENCES users(id),
  verified_at INTEGER,
  notes TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_requests_status ON blood_requests(status);
CREATE INDEX idx_requests_blood ON blood_requests(blood_group);

CREATE TABLE inventory_reservations (
  id TEXT PRIMARY KEY NOT NULL,
  request_id TEXT NOT NULL REFERENCES blood_requests(id),
  inventory_id TEXT NOT NULL REFERENCES blood_inventory(id),
  reserved_units REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE'
    CHECK(status IN ('ACTIVE','CONSUMED','RELEASED','EXPIRED')),
  reserved_at INTEGER NOT NULL,
  consumed_at INTEGER,
  released_at INTEGER
);
CREATE INDEX idx_res_request ON inventory_reservations(request_id);

CREATE TABLE donations (
  id TEXT PRIMARY KEY NOT NULL,
  donor_id TEXT NOT NULL REFERENCES donor_profiles(id),
  donation_date INTEGER NOT NULL,
  blood_group TEXT NOT NULL,
  units_donated REAL NOT NULL DEFAULT 1.0,
  hospital_id TEXT REFERENCES hospitals(id),
  blood_bank_id TEXT REFERENCES blood_banks(id),
  request_id TEXT REFERENCES blood_requests(id),
  status TEXT NOT NULL DEFAULT 'COMPLETED'
    CHECK(status IN ('COMPLETED','CANCELLED','PENDING')),
  notes TEXT,
  recorded_by TEXT REFERENCES users(id),
  createdAt INTEGER NOT NULL
);
CREATE INDEX idx_donations_donor ON donations(donor_id);
CREATE INDEX idx_donations_date ON donations(donation_date);

CREATE TABLE donor_matches (
  id TEXT PRIMARY KEY NOT NULL,
  request_id TEXT NOT NULL REFERENCES blood_requests(id),
  donor_id TEXT NOT NULL REFERENCES donor_profiles(id),
  distance_km REAL,
  compatibility_score REAL,
  rank_score REAL,
  status TEXT NOT NULL DEFAULT 'NOTIFIED'
    CHECK(status IN ('NOTIFIED','ACCEPTED','REJECTED','EXPIRED','DONATED')),
  notified_at INTEGER,
  responded_at INTEGER,
  donation_id TEXT REFERENCES donations(id),
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_matches_request ON donor_matches(request_id);
CREATE INDEX idx_matches_donor ON donor_matches(donor_id);

CREATE TABLE notifications (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT REFERENCES users(id),
  match_id TEXT REFERENCES donor_matches(id),
  request_id TEXT REFERENCES blood_requests(id),
  channel TEXT NOT NULL CHECK(channel IN ('WEB_PUSH','WHATSAPP','EMAIL')),
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK(status IN ('PENDING','SENT','DELIVERED','FAILED','RETRYING')),
  payload TEXT,
  sent_at INTEGER,
  delivered_at INTEGER,
  retry_count INTEGER NOT NULL DEFAULT 0,
  error_msg TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE audit_logs (
  id TEXT PRIMARY KEY NOT NULL,
  actor_id TEXT REFERENCES users(id),
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  details TEXT,
  ip_address TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE config (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL,
  updated_by TEXT REFERENCES users(id),
  updated_at INTEGER NOT NULL
);
