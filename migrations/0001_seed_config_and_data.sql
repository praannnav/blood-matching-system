-- Config defaults (6-month rule, search radius, ranker weights)
INSERT INTO config (key, value, updated_at) VALUES
  ('DONATION_COOLDOWN_MONTHS', '6', unixepoch()),
  ('MAX_DONOR_NOTIFICATIONS_PER_REQUEST', '10', unixepoch()),
  ('NOTIFICATION_RETRY_LIMIT', '3', unixepoch()),
  ('MATCH_RADIUS_KM', '50', unixepoch()),
  ('DONOR_RANK_WEIGHT_DISTANCE', '0.40', unixepoch()),
  ('DONOR_RANK_WEIGHT_COMPATIBILITY', '0.25', unixepoch()),
  ('DONOR_RANK_WEIGHT_AVAILABILITY', '0.20', unixepoch()),
  ('DONOR_RANK_WEIGHT_RESPONSE_HISTORY', '0.15', unixepoch());

-- Seed default verified hospital
INSERT INTO hospitals (id, name, address, latitude, longitude, phone, is_verified, is_active, created_at)
VALUES (
  'hosp-city-central',
  'City Central Emergency Hospital',
  '100 Victoria Road, Central District',
  12.9716,
  77.5946,
  '+91 80 2345 6789',
  1,
  1,
  unixepoch()
);

-- Seed default verified blood bank
INSERT INTO blood_banks (id, name, hospital_id, address, latitude, longitude, phone, is_verified, is_active, created_at)
VALUES (
  'bank-city-central',
  'Central Red Cross Blood Bank',
  'hosp-city-central',
  '100 Victoria Road, Ground Floor Wing A',
  12.9716,
  77.5946,
  '+91 80 2345 6780',
  1,
  1,
  unixepoch()
);

-- Seed initial stock for O+, O-, A+, B+
INSERT INTO blood_inventory (id, blood_bank_id, blood_group, component_type, total_units, reserved_units, last_updated)
VALUES
  ('inv-o-pos-whole', 'bank-city-central', 'O+', 'WHOLE_BLOOD', 4.0, 0.0, unixepoch()),
  ('inv-o-neg-whole', 'bank-city-central', 'O-', 'WHOLE_BLOOD', 2.0, 0.0, unixepoch()),
  ('inv-a-pos-whole', 'bank-city-central', 'A+', 'WHOLE_BLOOD', 5.0, 0.0, unixepoch()),
  ('inv-b-pos-whole', 'bank-city-central', 'B+', 'WHOLE_BLOOD', 3.0, 0.0, unixepoch()),
  ('inv-ab-pos-whole', 'bank-city-central', 'AB+', 'WHOLE_BLOOD', 2.0, 0.0, unixepoch());
