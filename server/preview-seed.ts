import { getBangkokDateString } from '../src/shared/fx.ts';
import { DbClient } from '../functions/lib/types.ts';

export async function seedPreviewDatabase(db: DbClient): Promise<void> {
  const existing = await db.execute(`SELECT COUNT(*) as cnt FROM branches`);
  if (Number(existing.rows[0]?.cnt || 0) > 0) {
    return;
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const nextDayIso = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();
  const nextMonthIso = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();
  const todayBkk = getBangkokDateString(now);
  const endMonthBkk = getBangkokDateString(new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000));

  const statements = [
    // Sample Branches (with branch-specific cashier PINs for /partner preview)
    {
      sql: `INSERT INTO branches (id, slug, name, branch_name, city, area, address, lat, lng, hours_text, phone, email, line_id, whatsapp_number, photo_url, map_verified, coupon_enabled, booking_enabled, visit_fee_thb, fee_rule_with_booking, cashier_pin, is_published, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, 1, 1, 1, ?, 'one_physical_visit_fee', ?, 1, ?, ?)`,
      args: [
        'branch-silom',
        'jade-siam-silom-main',
        'Jade Siam Exchange (Sample)',
        'Silom Main',
        'Bangkok',
        'Bangkok',
        '142 Silom Rd, Suriyawong, Bang Rak, Bangkok 10500',
        13.7267,
        100.5318,
        'Daily 09:00 – 20:00 ICT',
        '+66 2 000 1001',
        'jadesiam_silom',
        '+66800001001',
        '/src/assets/images/shop_silom_exchange_1796459225865.jpg',
        150,
        '1111',
        nowIso,
        nowIso,
      ],
    },
    {
      sql: `INSERT INTO branches (id, slug, name, branch_name, city, area, address, lat, lng, hours_text, phone, email, line_id, whatsapp_number, photo_url, map_verified, coupon_enabled, booking_enabled, visit_fee_thb, fee_rule_with_booking, cashier_pin, is_published, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, 1, 1, 1, ?, 'one_physical_visit_fee', ?, 1, ?, ?)`,
      args: [
        'branch-asok',
        'asok-skytrain-exchange-terminal',
        'Asok Skytrain Exchange (Sample)',
        'Terminal Corner',
        'Bangkok',
        'Sukhumvit',
        '212 Sukhumvit Rd, Khlong Toei Nuea, Watthana, Bangkok 10110',
        13.7367,
        100.5603,
        'Daily 08:30 – 21:30 ICT',
        '+66 2 000 1002',
        'asokfx_terminal',
        '+66800001002',
        '/src/assets/images/shop_asok_sukhumvit_1796459226487.jpg',
        180,
        '2222',
        nowIso,
        nowIso,
      ],
    },
    {
      sql: `INSERT INTO branches (id, slug, name, branch_name, city, area, address, lat, lng, hours_text, phone, email, line_id, whatsapp_number, photo_url, map_verified, coupon_enabled, booking_enabled, visit_fee_thb, fee_rule_with_booking, cashier_pin, is_published, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, 1, 1, 1, ?, 'one_physical_visit_fee', ?, 1, ?, ?)`,
      args: [
        'branch-phuket',
        'patong-palm-exchange-beach-road',
        'Patong Palm Exchange (Sample)',
        'Beach Road',
        'Phuket',
        'Phuket',
        '88 Thawewong Rd, Pa Tong, Kathu District, Phuket 83150',
        7.8965,
        98.2966,
        'Daily 09:30 – 22:00 ICT',
        '+66 76 000 103',
        'patongpalm_fx',
        '+66800001003',
        '/src/assets/images/shop_patong_phuket_1796459226477.jpg',
        150,
        '3333',
        nowIso,
        nowIso,
      ],
    },
    {
      sql: `INSERT INTO branches (id, slug, name, branch_name, city, area, address, lat, lng, hours_text, phone, email, line_id, whatsapp_number, photo_url, map_verified, coupon_enabled, booking_enabled, visit_fee_thb, fee_rule_with_booking, cashier_pin, is_published, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, 1, 1, 1, ?, 'one_physical_visit_fee', ?, 1, ?, ?)`,
      args: [
        'branch-pattaya',
        'central-shore-exchange-beach-road',
        'Central Shore Exchange (Sample)',
        'Beach Road Soi 9',
        'Pattaya',
        'Pattaya',
        '315 Pattaya Sai 1 Rd, Bang Lamung, Chon Buri 20150',
        12.9344,
        100.8825,
        'Daily 09:00 – 22:30 ICT',
        '+66 38 000 104',
        'centralshore_fx',
        '+66800001004',
        '/src/assets/images/shop_walking_pattaya_1796459230798.jpg',
        150,
        '4444',
        nowIso,
        nowIso,
      ],
    },

    // Sample Reference Rates (Normalized THB per 1 unit)
    ...[
      ['USD', 35.0, 1 / 35.0],
      ['EUR', 37.65, 1 / 37.65],
      ['GBP', 44.3, 1 / 44.3],
      ['BDT', 0.292, 1 / 0.292],
      ['INR', 0.415, 1 / 0.415],
    ].map(([currency, thbPerUnit, rawPerThb]) => ({
      sql: `INSERT INTO reference_rates (currency, rate_thb_per_unit, raw_rate, raw_base, provider_name, fetched_at, next_update_at, is_stale, error_message)
            VALUES (?, ?, ?, 'THB', 'Preview Sample Reference', ?, ?, 0, '')`,
      args: [currency as string, thbPerUnit as number, rawPerThb as number, nowIso, nextDayIso],
    })),

    // Sample Cash Quotes
    {
      sql: `INSERT INTO partner_quotes (id, provider_type, branch_id, provider_name, currency, denomination_tier, transfer_route, rate_thb_per_unit, fixed_fee_source, percent_fee, fixed_fee_thb, min_amount, max_amount, updated_at, expires_at, is_active, notes)
            VALUES ('q-silom-usd', 'shop', 'branch-silom', 'Jade Siam Exchange — Silom Main (Sample)', 'USD', 'any', 'cash_counter', 35.0, 0, 0, 0, 20, 10000, ?, ?, 1, 'Zero counter commission on clean notes')`,
      args: [nowIso, nextDayIso],
    },
    {
      sql: `INSERT INTO partner_quotes (id, provider_type, branch_id, provider_name, currency, denomination_tier, transfer_route, rate_thb_per_unit, fixed_fee_source, percent_fee, fixed_fee_thb, min_amount, max_amount, updated_at, expires_at, is_active, notes)
            VALUES ('q-asok-usd', 'shop', 'branch-asok', 'Asok Skytrain Exchange — Terminal Corner (Sample)', 'USD', 'large', 'cash_counter', 35.15, 0, 0, 0, 100, 15000, ?, ?, 1, '$50 and $100 bills only')`,
      args: [nowIso, nextDayIso],
    },
    {
      sql: `INSERT INTO partner_quotes (id, provider_type, branch_id, provider_name, currency, denomination_tier, transfer_route, rate_thb_per_unit, fixed_fee_source, percent_fee, fixed_fee_thb, min_amount, max_amount, updated_at, expires_at, is_active, notes)
            VALUES ('q-phuket-usd', 'shop', 'branch-phuket', 'Patong Palm Exchange — Beach Road (Sample)', 'USD', 'any', 'cash_counter', 34.75, 0, 0, 0, 20, 8000, ?, ?, 1, 'Walk-in beach rate')`,
      args: [nowIso, nextDayIso],
    },
    {
      sql: `INSERT INTO partner_quotes (id, provider_type, branch_id, provider_name, currency, denomination_tier, transfer_route, rate_thb_per_unit, fixed_fee_source, percent_fee, fixed_fee_thb, min_amount, max_amount, updated_at, expires_at, is_active, notes)
            VALUES ('q-pattaya-usd', 'shop', 'branch-pattaya', 'Central Shore Exchange — Beach Road (Sample)', 'USD', 'any', 'cash_counter', 34.8, 0, 0, 0, 20, 8000, ?, ?, 1, 'Passport required at counter')`,
      args: [nowIso, nextDayIso],
    },
    {
      sql: `INSERT INTO partner_quotes (id, provider_type, branch_id, provider_name, currency, denomination_tier, transfer_route, rate_thb_per_unit, fixed_fee_source, percent_fee, fixed_fee_thb, min_amount, max_amount, updated_at, expires_at, is_active, notes)
            VALUES ('q-bank-usd', 'bank', NULL, 'Chao Phraya Bank Counter (Sample)', 'USD', 'any', 'bank_counter', 35.0, 2, 0, 0, 20, 10000, ?, ?, 1, 'Includes $2 counter handling fee')`,
      args: [nowIso, nextDayIso],
    },
    {
      sql: `INSERT INTO partner_quotes (id, provider_type, branch_id, provider_name, currency, denomination_tier, transfer_route, rate_thb_per_unit, fixed_fee_source, percent_fee, fixed_fee_thb, min_amount, max_amount, updated_at, expires_at, is_active, notes)
            VALUES ('q-silom-eur', 'shop', 'branch-silom', 'Jade Siam Exchange — Silom Main (Sample)', 'EUR', 'any', 'cash_counter', 37.8, 0, 0, 0, 20, 10000, ?, ?, 1, 'Fee-free cash exchange')`,
      args: [nowIso, nextDayIso],
    },
    {
      sql: `INSERT INTO partner_quotes (id, provider_type, branch_id, provider_name, currency, denomination_tier, transfer_route, rate_thb_per_unit, fixed_fee_source, percent_fee, fixed_fee_thb, min_amount, max_amount, updated_at, expires_at, is_active, notes)
            VALUES ('q-bank-eur', 'bank', NULL, 'Chao Phraya Bank Counter (Sample)', 'EUR', 'any', 'bank_counter', 37.1, 2, 0, 0, 20, 10000, ?, ?, 1, 'Bank cash buying rate with €2 fee')`,
      args: [nowIso, nextDayIso],
    },
    {
      sql: `INSERT INTO partner_quotes (id, provider_type, branch_id, provider_name, currency, denomination_tier, transfer_route, rate_thb_per_unit, fixed_fee_source, percent_fee, fixed_fee_thb, min_amount, max_amount, updated_at, expires_at, is_active, notes)
            VALUES ('q-silom-gbp', 'shop', 'branch-silom', 'Jade Siam Exchange — Silom Main (Sample)', 'GBP', 'any', 'cash_counter', 44.45, 0, 0, 0, 20, 10000, ?, ?, 1, 'Polymer notes accepted')`,
      args: [nowIso, nextDayIso],
    },
    {
      sql: `INSERT INTO partner_quotes (id, provider_type, branch_id, provider_name, currency, denomination_tier, transfer_route, rate_thb_per_unit, fixed_fee_source, percent_fee, fixed_fee_thb, min_amount, max_amount, updated_at, expires_at, is_active, notes)
            VALUES ('q-bank-gbp', 'bank', NULL, 'Chao Phraya Bank Counter (Sample)', 'GBP', 'any', 'bank_counter', 43.6, 2, 0, 0, 20, 10000, ?, ?, 1, 'Bank counter rate with £2 fee')`,
      args: [nowIso, nextDayIso],
    },
    {
      sql: `INSERT INTO partner_quotes (id, provider_type, branch_id, provider_name, currency, denomination_tier, transfer_route, rate_thb_per_unit, fixed_fee_source, percent_fee, fixed_fee_thb, min_amount, max_amount, updated_at, expires_at, is_active, notes)
            VALUES ('q-asok-bdt', 'shop', 'branch-asok', 'Asok Skytrain Exchange — Terminal Corner (Sample)', 'BDT', 'any', 'cash_counter', 0.289, 0, 0, 0, 1000, 200000, ?, ?, 1, '৳1,000 and ৳500 notes')`,
      args: [nowIso, nextDayIso],
    },
    {
      sql: `INSERT INTO partner_quotes (id, provider_type, branch_id, provider_name, currency, denomination_tier, transfer_route, rate_thb_per_unit, fixed_fee_source, percent_fee, fixed_fee_thb, min_amount, max_amount, updated_at, expires_at, is_active, notes)
            VALUES ('q-bank-bdt', 'bank', NULL, 'Chao Phraya Bank Counter (Sample)', 'BDT', 'any', 'bank_counter', 0.278, 100, 0, 0, 1000, 200000, ?, ?, 1, 'Bank counter fee ৳100')`,
      args: [nowIso, nextDayIso],
    },
    {
      sql: `INSERT INTO partner_quotes (id, provider_type, branch_id, provider_name, currency, denomination_tier, transfer_route, rate_thb_per_unit, fixed_fee_source, percent_fee, fixed_fee_thb, min_amount, max_amount, updated_at, expires_at, is_active, notes)
            VALUES ('q-silom-inr', 'shop', 'branch-silom', 'Jade Siam Exchange — Silom Main (Sample)', 'INR', 'any', 'cash_counter', 0.412, 0, 0, 0, 1000, 200000, ?, ?, 1, '₹500 notes preferred')`,
      args: [nowIso, nextDayIso],
    },
    {
      sql: `INSERT INTO partner_quotes (id, provider_type, branch_id, provider_name, currency, denomination_tier, transfer_route, rate_thb_per_unit, fixed_fee_source, percent_fee, fixed_fee_thb, min_amount, max_amount, updated_at, expires_at, is_active, notes)
            VALUES ('q-bank-inr', 'bank', NULL, 'Chao Phraya Bank Counter (Sample)', 'INR', 'any', 'bank_counter', 0.395, 150, 0, 0, 1000, 200000, ?, ?, 1, 'Bank counter fee ₹150')`,
      args: [nowIso, nextDayIso],
    },

    // Sample Online Transfer Offers
    ...[
      ['off-mekong-usd', 'MekongPay Direct (Sample)', 'mekongpay-sample', 'USD', 'bank_transfer', 35.12, 1.45, 0, 0, 10, 25000, 'Minutes to Thai bank', 'https://example.com/partners/mekongpay', 220],
      ['off-siamwire-usd', 'SiamWire Online (Sample)', 'siamwire-sample', 'USD', 'debit_card', 34.95, 2.2, 0, 0, 20, 15000, 'Instant PromptPay', 'https://example.com/partners/siamwire', 180],
      ['off-mekong-eur', 'MekongPay Direct (Sample)', 'mekongpay-sample', 'EUR', 'bank_transfer', 37.85, 1.35, 0, 0, 10, 25000, 'Same day to Thai bank', 'https://example.com/partners/mekongpay', 220],
      ['off-siamwire-gbp', 'SiamWire Online (Sample)', 'siamwire-sample', 'GBP', 'bank_transfer', 44.5, 1.15, 0, 0, 10, 25000, 'Instant to Thai bank', 'https://example.com/partners/siamwire', 220],
      ['off-andaman-bdt', 'AndamanFX Remit (Sample)', 'andamanfx-sample', 'BDT', 'instant_wallet', 0.291, 150, 0, 0, 1000, 300000, '1–2 hours', 'https://example.com/partners/andamanfx', 160],
      ['off-andaman-inr', 'AndamanFX Remit (Sample)', 'andamanfx-sample', 'INR', 'bank_transfer', 0.414, 120, 0, 0, 1000, 300000, 'Same day IMPS/UPI', 'https://example.com/partners/andamanfx', 160],
    ].map(([id, providerName, slug, currency, route, rate, feeSrc, pctFee, feeThb, minAmt, maxAmt, speed, url, comm]) => ({
      sql: `INSERT INTO offers (id, provider_name, slug, currency, transfer_route, rate_thb_per_unit, fixed_fee_source, percent_fee, fixed_fee_thb, min_amount, max_amount, delivery_speed, affiliate_url, disclosure_text, payout_model, commission_value, updated_at, expires_at, is_active)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Affiliate partner link (Preview Sample): Thai Exchange Guide may earn a referral fee if you transfer.', 'fixed_thb', ?, ?, ?, 1)`,
      args: [
        id as string,
        providerName as string,
        slug as string,
        currency as string,
        route as string,
        rate as number,
        feeSrc as number,
        pctFee as number,
        feeThb as number,
        minAmt as number,
        maxAmt as number,
        speed as string,
        url as string,
        comm as number,
        nowIso,
        nextDayIso,
      ],
    })),

    // Sample Coupon Campaigns
    {
      sql: `INSERT INTO coupons (id, branch_id, title, benefit_text, min_amount, expires_at, commission_thb, fee_rule_with_booking, is_active, created_at)
            VALUES ('cp-silom', 'branch-silom', 'Priority Counter Rate Boost', '+0.10 THB per USD on exchanges of $200 or more', 200, ?, 120, 'one_physical_visit_fee', 1, ?)`,
      args: [nextMonthIso, nowIso],
    },
    {
      sql: `INSERT INTO coupons (id, branch_id, title, benefit_text, min_amount, expires_at, commission_thb, fee_rule_with_booking, is_active, created_at)
            VALUES ('cp-asok', 'branch-asok', 'BTS Asok Traveler Bonus', '+0.08 THB per USD and fast-track window', 100, ?, 140, 'one_physical_visit_fee', 1, ?)`,
      args: [nextMonthIso, nowIso],
    },
    {
      sql: `INSERT INTO coupons (id, branch_id, title, benefit_text, min_amount, expires_at, commission_thb, fee_rule_with_booking, is_active, created_at)
            VALUES ('cp-phuket', 'branch-phuket', 'Patong Beach Zero-Fee Pass', 'Guaranteed fee-free conversion at counter', 100, ?, 110, 'one_physical_visit_fee', 1, ?)`,
      args: [nextMonthIso, nowIso],
    },

    // Sample Active Sponsorship
    {
      sql: `INSERT INTO sponsorships (id, branch_id, placement_area, start_date, end_date, monthly_price_thb, payment_status, is_active, created_at)
            VALUES ('sp-asok-1', 'branch-asok', 'Sukhumvit', ?, ?, 4500, 'paid', 1, ?)`,
      args: [todayBkk, endMonthBkk, nowIso],
    },
    {
      sql: `INSERT INTO commission_records (id, source_type, source_id, partner_type, branch_id, partner_name, sponsorship_id, commission_thb, term_snapshot_json, status, earned_at, earned_at_bkk, earned_month_bkk)
            VALUES ('cm-sp-1', 'sponsorship', 'sp-asok-1', 'branch', 'branch-asok', 'Asok Skytrain Exchange (Sample) — Terminal Corner', 'sp-asok-1', 4500, '{"source":"sponsorship","placementArea":"Sukhumvit","monthlyPriceThb":4500}', 'paid', ?, ?, ?)`,
      args: [nowIso, todayBkk, todayBkk.slice(0, 7)],
    },

    // Sample Booking
    {
      sql: `INSERT INTO bookings (id, booking_ref, status_token, branch_id, currency, amount, preferred_visit_at_bkk, contact_method, contact_value, consent_to_share, status, visit_fee_thb_snapshot, fee_rule_snapshot, created_at, updated_at)
            VALUES ('bk-sample-1', 'BK-PREVIEW-1001', 'preview-status-token-1001', 'branch-silom', 'USD', 500, 'Today 15:30 ICT', 'whatsapp', '+66899990001', 1, 'Pending', 150, 'one_physical_visit_fee', ?, ?)`,
      args: [nowIso, nowIso],
    },
  ];

  await db.batch(statements, 'write');
}
