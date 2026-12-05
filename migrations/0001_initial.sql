PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS branches (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  branch_name TEXT NOT NULL,
  city TEXT NOT NULL,
  area TEXT NOT NULL,
  address TEXT NOT NULL,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  hours_text TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  line_id TEXT NOT NULL DEFAULT '',
  whatsapp_number TEXT NOT NULL DEFAULT '',
  photo_url TEXT NOT NULL DEFAULT '',
  map_verified INTEGER NOT NULL DEFAULT 0,
  coupon_enabled INTEGER NOT NULL DEFAULT 1,
  booking_enabled INTEGER NOT NULL DEFAULT 1,
  visit_fee_thb REAL NOT NULL DEFAULT 150,
  fee_rule_with_booking TEXT NOT NULL DEFAULT 'one_physical_visit_fee' CHECK (fee_rule_with_booking IN ('one_physical_visit_fee', 'stack_both')),
  cashier_pin TEXT NOT NULL DEFAULT '',
  is_published INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS staff_assignments (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'cashier')),
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS staff_branches (
  staff_id TEXT NOT NULL,
  branch_id TEXT NOT NULL,
  PRIMARY KEY (staff_id, branch_id),
  FOREIGN KEY (staff_id) REFERENCES staff_assignments(id) ON DELETE CASCADE,
  FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS reference_rates (
  currency TEXT PRIMARY KEY CHECK (currency IN ('USD', 'EUR', 'GBP', 'BDT', 'INR')),
  rate_thb_per_unit REAL NOT NULL,
  raw_rate REAL NOT NULL,
  raw_base TEXT NOT NULL,
  provider_name TEXT NOT NULL,
  fetched_at TEXT NOT NULL,
  next_update_at TEXT NOT NULL,
  is_stale INTEGER NOT NULL DEFAULT 0,
  error_message TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS partner_quotes (
  id TEXT PRIMARY KEY,
  provider_type TEXT NOT NULL CHECK (provider_type IN ('bank', 'shop')),
  branch_id TEXT,
  provider_name TEXT NOT NULL,
  currency TEXT NOT NULL CHECK (currency IN ('USD', 'EUR', 'GBP', 'BDT', 'INR')),
  denomination_tier TEXT NOT NULL DEFAULT 'any' CHECK (denomination_tier IN ('any', 'large', 'small')),
  transfer_route TEXT NOT NULL DEFAULT 'cash_counter',
  rate_thb_per_unit REAL NOT NULL,
  fixed_fee_source REAL NOT NULL DEFAULT 0,
  percent_fee REAL NOT NULL DEFAULT 0,
  fixed_fee_thb REAL NOT NULL DEFAULT 0,
  min_amount REAL,
  max_amount REAL,
  updated_at TEXT NOT NULL,
  expires_at TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  notes TEXT NOT NULL DEFAULT '',
  FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_partner_quotes_currency ON partner_quotes(currency, is_active);
CREATE INDEX IF NOT EXISTS idx_partner_quotes_branch ON partner_quotes(branch_id);

CREATE TABLE IF NOT EXISTS offers (
  id TEXT PRIMARY KEY,
  provider_name TEXT NOT NULL,
  slug TEXT NOT NULL,
  currency TEXT NOT NULL CHECK (currency IN ('USD', 'EUR', 'GBP', 'BDT', 'INR')),
  transfer_route TEXT NOT NULL,
  rate_thb_per_unit REAL NOT NULL,
  fixed_fee_source REAL NOT NULL DEFAULT 0,
  percent_fee REAL NOT NULL DEFAULT 0,
  fixed_fee_thb REAL NOT NULL DEFAULT 0,
  min_amount REAL,
  max_amount REAL,
  delivery_speed TEXT NOT NULL DEFAULT 'Same day',
  affiliate_url TEXT NOT NULL,
  disclosure_text TEXT NOT NULL DEFAULT 'Affiliate link: Thai Exchange Guide may earn a referral fee at no extra cost to you.',
  payout_model TEXT NOT NULL DEFAULT 'fixed_thb' CHECK (payout_model IN ('fixed_thb', 'percent_of_amount')),
  commission_value REAL NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  expires_at TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  UNIQUE(slug, currency)
);

CREATE TABLE IF NOT EXISTS coupons (
  id TEXT PRIMARY KEY,
  branch_id TEXT NOT NULL,
  title TEXT NOT NULL,
  benefit_text TEXT NOT NULL,
  min_amount REAL NOT NULL DEFAULT 0,
  expires_at TEXT NOT NULL,
  commission_thb REAL NOT NULL DEFAULT 100,
  fee_rule_with_booking TEXT NOT NULL DEFAULT 'one_physical_visit_fee' CHECK (fee_rule_with_booking IN ('one_physical_visit_fee', 'stack_both')),
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS issued_coupons (
  id TEXT PRIMARY KEY,
  coupon_id TEXT NOT NULL,
  branch_id TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  qr_token TEXT NOT NULL UNIQUE,
  benefit_snapshot TEXT NOT NULL,
  commission_thb_snapshot REAL NOT NULL,
  fee_rule_snapshot TEXT NOT NULL CHECK (fee_rule_snapshot IN ('one_physical_visit_fee', 'stack_both')),
  status TEXT NOT NULL DEFAULT 'claimed' CHECK (status IN ('claimed', 'redeemed', 'expired', 'cancelled')),
  claimed_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  redeemed_at TEXT,
  redeemed_by_staff_id TEXT,
  booking_id TEXT,
  client_fingerprint TEXT NOT NULL DEFAULT '',
  FOREIGN KEY (coupon_id) REFERENCES coupons(id) ON DELETE CASCADE,
  FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE CASCADE,
  FOREIGN KEY (redeemed_by_staff_id) REFERENCES staff_assignments(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_issued_coupons_branch ON issued_coupons(branch_id, status);

CREATE TABLE IF NOT EXISTS redemptions (
  id TEXT PRIMARY KEY,
  issued_coupon_id TEXT NOT NULL UNIQUE,
  branch_id TEXT NOT NULL,
  staff_id TEXT NOT NULL DEFAULT '',
  redeemed_at TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  FOREIGN KEY (issued_coupon_id) REFERENCES issued_coupons(id) ON DELETE CASCADE,
  FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS bookings (
  id TEXT PRIMARY KEY,
  booking_ref TEXT NOT NULL UNIQUE,
  status_token TEXT NOT NULL UNIQUE,
  branch_id TEXT NOT NULL,
  currency TEXT NOT NULL CHECK (currency IN ('USD', 'EUR', 'GBP', 'BDT', 'INR')),
  amount REAL NOT NULL,
  preferred_visit_at_bkk TEXT NOT NULL,
  contact_method TEXT NOT NULL CHECK (contact_method IN ('email', 'whatsapp', 'line', 'phone')),
  contact_value TEXT NOT NULL,
  consent_to_share INTEGER NOT NULL CHECK (consent_to_share = 1),
  status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Confirmed', 'Visited', 'Cancelled', 'Expired')),
  confirmed_rate REAL,
  confirmed_amount REAL,
  rate_lock_expires_at TEXT,
  visit_fee_thb_snapshot REAL NOT NULL,
  fee_rule_snapshot TEXT NOT NULL CHECK (fee_rule_snapshot IN ('one_physical_visit_fee', 'stack_both')),
  issued_coupon_id TEXT,
  visited_at TEXT,
  visited_by_staff_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  client_request_id TEXT UNIQUE,
  FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE CASCADE,
  FOREIGN KEY (issued_coupon_id) REFERENCES issued_coupons(id) ON DELETE SET NULL,
  FOREIGN KEY (visited_by_staff_id) REFERENCES staff_assignments(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_bookings_branch_status ON bookings(branch_id, status);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  booking_id TEXT NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('email', 'line', 'whatsapp', 'manual')),
  recipient TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'sent', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT NOT NULL DEFAULT '',
  external_message_id TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  sent_at TEXT,
  FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_notifications_booking ON notifications(booking_id);

CREATE TABLE IF NOT EXISTS referrals (
  id TEXT PRIMARY KEY,
  click_id TEXT NOT NULL UNIQUE,
  offer_id TEXT NOT NULL,
  provider_name TEXT NOT NULL,
  currency TEXT NOT NULL CHECK (currency IN ('USD', 'EUR', 'GBP', 'BDT', 'INR')),
  amount REAL NOT NULL,
  destination_url TEXT NOT NULL,
  clicked_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'clicked' CHECK (status IN ('clicked', 'converted', 'rejected')),
  partner_reference TEXT UNIQUE,
  earned_commission_thb REAL NOT NULL DEFAULT 0,
  converted_at TEXT,
  reconciliation_notes TEXT NOT NULL DEFAULT '',
  FOREIGN KEY (offer_id) REFERENCES offers(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS sponsorships (
  id TEXT PRIMARY KEY,
  branch_id TEXT NOT NULL,
  placement_area TEXT NOT NULL CHECK (placement_area IN ('All', 'Bangkok', 'Sukhumvit', 'Phuket', 'Pattaya')),
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  monthly_price_thb REAL NOT NULL,
  payment_status TEXT NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending', 'paid', 'overdue')),
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS settlements (
  id TEXT PRIMARY KEY,
  partner_type TEXT NOT NULL CHECK (partner_type IN ('branch', 'online')),
  branch_id TEXT,
  partner_name TEXT NOT NULL,
  period_month_bkk TEXT NOT NULL,
  amount_paid_thb REAL NOT NULL,
  payment_reference TEXT NOT NULL,
  paid_at TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  recorded_by_staff_id TEXT,
  FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE SET NULL,
  FOREIGN KEY (recorded_by_staff_id) REFERENCES staff_assignments(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS commission_records (
  id TEXT PRIMARY KEY,
  source_type TEXT NOT NULL CHECK (source_type IN ('coupon_redemption', 'booking_visit', 'affiliate_conversion', 'sponsorship')),
  source_id TEXT NOT NULL,
  partner_type TEXT NOT NULL CHECK (partner_type IN ('branch', 'online')),
  branch_id TEXT,
  partner_name TEXT NOT NULL,
  booking_id TEXT,
  issued_coupon_id TEXT,
  referral_id TEXT,
  sponsorship_id TEXT,
  commission_thb REAL NOT NULL,
  term_snapshot_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'due' CHECK (status IN ('due', 'paid', 'waived')),
  settlement_id TEXT,
  earned_at TEXT NOT NULL,
  earned_at_bkk TEXT NOT NULL,
  earned_month_bkk TEXT NOT NULL,
  UNIQUE(source_type, source_id),
  FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE SET NULL,
  FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE SET NULL,
  FOREIGN KEY (issued_coupon_id) REFERENCES issued_coupons(id) ON DELETE SET NULL,
  FOREIGN KEY (referral_id) REFERENCES referrals(id) ON DELETE SET NULL,
  FOREIGN KEY (sponsorship_id) REFERENCES sponsorships(id) ON DELETE SET NULL,
  FOREIGN KEY (settlement_id) REFERENCES settlements(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_commission_month_partner ON commission_records(earned_month_bkk, partner_name);

CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  window_reset_at TEXT NOT NULL
);
