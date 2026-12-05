import {
  evaluateAndRankQuotes,
  getBangkokDateString,
  getBangkokMonthString,
  sanitizeExternalUrl,
} from '../../src/shared/fx.ts';
import {
  BookingSlipPublic,
  BookingStatus,
  BranchPublic,
  ContactMethod,
  DenominationTier,
  OnlineOffer,
  PartnerQuote,
  SUPPORTED_CURRENCIES,
  SupportedCurrency,
} from '../../src/shared/types.ts';
import {
  ADMIN_COOKIE_NAME,
  authenticateAdmin,
  authenticatePartner,
  buildCookieHeader,
  canAccessBranch,
  clearCookieHeader,
  constantTimeEqual,
  getSigningSecret,
  hashPasswordPbkdf2,
  PARTNER_COOKIE_NAME,
  signSessionToken,
  verifyAdminPassword,
} from './auth.ts';
import { getOrRefreshReferenceRates } from './fx-provider.ts';
import { buildBookingContactPackage } from './notifications.ts';
import { uploadShopImageToR2 } from './r2-upload.ts';
import { checkRateLimit, getClientIdentifier } from './rate-limit.ts';
import { DbClient, Env, RuntimeOptions } from './types.ts';

function json(data: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

function errorJson(message: string, status = 400): Response {
  return json({ error: message }, status);
}

async function readBody<T = Record<string, unknown>>(request: Request): Promise<T | null> {
  try {
    return (await request.json()) as T;
  } catch {
    return null;
  }
}

function parseCurrency(val: string | null | undefined): SupportedCurrency {
  const upper = String(val || 'USD').toUpperCase();
  return (SUPPORTED_CURRENCIES as readonly string[]).includes(upper)
    ? (upper as SupportedCurrency)
    : 'USD';
}

function generateCouponCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let part1 = '';
  let part2 = '';
  for (let i = 0; i < 4; i++) part1 += chars[bytes[i] % chars.length];
  for (let i = 4; i < 8; i++) part2 += chars[bytes[i] % chars.length];
  return `TEG-${part1}-${part2}`;
}

function generateToken(byteLength = 24): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

function csvCell(value: string | number): string {
  const str = String(value ?? '');
  const safe = /^[=+\-@]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function mapQuoteRow(r: Record<string, unknown>): PartnerQuote {
  return {
    id: String(r.id),
    providerType: String(r.provider_type) as 'bank' | 'shop',
    branchId: r.branch_id ? String(r.branch_id) : null,
    branchSlug: r.branch_slug ? String(r.branch_slug) : null,
    providerName: String(r.provider_name),
    currency: String(r.currency) as SupportedCurrency,
    denominationTier: String(r.denomination_tier || 'any') as DenominationTier,
    transferRoute: String(r.transfer_route || 'cash_counter'),
    rateThbPerUnit: Number(r.rate_thb_per_unit),
    fixedFeeSource: Number(r.fixed_fee_source || 0),
    percentFee: Number(r.percent_fee || 0),
    fixedFeeThb: Number(r.fixed_fee_thb || 0),
    minAmount: r.min_amount != null ? Number(r.min_amount) : null,
    maxAmount: r.max_amount != null ? Number(r.max_amount) : null,
    updatedAt: String(r.updated_at),
    expiresAt: r.expires_at ? String(r.expires_at) : null,
    isActive: Number(r.is_active) === 1,
    notes: String(r.notes || ''),
  };
}

function mapOfferRow(r: Record<string, unknown>): OnlineOffer {
  return {
    id: String(r.id),
    providerName: String(r.provider_name),
    slug: String(r.slug),
    currency: String(r.currency) as SupportedCurrency,
    transferRoute: String(r.transfer_route),
    rateThbPerUnit: Number(r.rate_thb_per_unit),
    fixedFeeSource: Number(r.fixed_fee_source || 0),
    percentFee: Number(r.percent_fee || 0),
    fixedFeeThb: Number(r.fixed_fee_thb || 0),
    minAmount: r.min_amount != null ? Number(r.min_amount) : null,
    maxAmount: r.max_amount != null ? Number(r.max_amount) : null,
    deliverySpeed: String(r.delivery_speed || 'Same day'),
    affiliateUrl: String(r.affiliate_url),
    disclosureText: String(r.disclosure_text),
    payoutModel: String(r.payout_model || 'fixed_thb') as 'fixed_thb' | 'percent_of_amount',
    commissionValue: Number(r.commission_value || 0),
    updatedAt: String(r.updated_at),
    expiresAt: r.expires_at ? String(r.expires_at) : null,
    isActive: Number(r.is_active) === 1,
  };
}

async function fetchPublishedBranches(db: DbClient, areaFilter?: string): Promise<BranchPublic[]> {
  const todayBkk = getBangkokDateString();
  const branchSql =
    areaFilter && areaFilter !== 'All'
      ? `SELECT * FROM branches WHERE is_published = 1 AND (lower(area) = lower(?) OR lower(city) = lower(?)) ORDER BY name ASC`
      : `SELECT * FROM branches WHERE is_published = 1 ORDER BY name ASC`;
  const branchArgs = areaFilter && areaFilter !== 'All' ? [areaFilter, areaFilter] : [];

  const [branchRes, quoteRes, couponRes, sponsorRes] = await Promise.all([
    db.execute({ sql: branchSql, args: branchArgs }),
    db.execute(
      `SELECT q.*, b.slug as branch_slug FROM partner_quotes q LEFT JOIN branches b ON b.id = q.branch_id WHERE q.is_active = 1 AND q.branch_id IS NOT NULL`
    ),
    db.execute({
      sql: `SELECT * FROM coupons WHERE is_active = 1 AND expires_at > ?`,
      args: [new Date().toISOString()],
    }),
    db.execute({
      sql: `SELECT branch_id, placement_area FROM sponsorships WHERE is_active = 1 AND start_date <= ? AND end_date >= ?`,
      args: [todayBkk, todayBkk],
    }),
  ]);

  const quotesByBranch = new Map<string, PartnerQuote[]>();
  for (const row of quoteRes.rows) {
    const q = mapQuoteRow(row);
    if (q.branchId) {
      const list = quotesByBranch.get(q.branchId) || [];
      list.push(q);
      quotesByBranch.set(q.branchId, list);
    }
  }

  const couponByBranch = new Map<string, BranchPublic['activeCoupon']>();
  for (const row of couponRes.rows) {
    const bId = String(row.branch_id);
    if (!couponByBranch.has(bId)) {
      couponByBranch.set(bId, {
        id: String(row.id),
        title: String(row.title),
        benefitText: String(row.benefit_text),
        minAmount: Number(row.min_amount || 0),
        expiresAt: String(row.expires_at),
      });
    }
  }

  const sponsoredMap = new Map<string, string>();
  for (const row of sponsorRes.rows) {
    const bId = String(row.branch_id);
    const placement = String(row.placement_area);
    if (
      !areaFilter ||
      areaFilter === 'All' ||
      placement === 'All' ||
      placement.toLowerCase() === areaFilter.toLowerCase()
    ) {
      sponsoredMap.set(bId, placement);
    }
  }

  return branchRes.rows.map((r) => {
    const id = String(r.id);
    return {
      id,
      slug: String(r.slug),
      name: String(r.name),
      branchName: String(r.branch_name),
      city: String(r.city),
      area: String(r.area),
      address: String(r.address),
      lat: Number(r.lat),
      lng: Number(r.lng),
      hoursText: String(r.hours_text),
      phone: String(r.phone || ''),
      lineId: String(r.line_id || ''),
      whatsappNumber: String(r.whatsapp_number || ''),
      photoUrl: String(r.photo_url || ''),
      mapVerified: Number(r.map_verified) === 1,
      couponEnabled: Number(r.coupon_enabled) === 1,
      bookingEnabled: Number(r.booking_enabled) === 1,
      updatedAt: String(r.updated_at),
      isSponsored: sponsoredMap.has(id),
      sponsorshipArea: sponsoredMap.get(id),
      activeCoupon: Number(r.coupon_enabled) === 1 ? couponByBranch.get(id) || null : null,
      quotes: quotesByBranch.get(id) || [],
    };
  });
}

function buildBookingSlip(row: Record<string, unknown>): BookingSlipPublic {
  const status = String(row.status) as BookingStatus;
  const confirmedRate = row.confirmed_rate != null ? Number(row.confirmed_rate) : null;
  const confirmedAmount = row.confirmed_amount != null ? Number(row.confirmed_amount) : null;
  const rateLockExpiresAt = row.rate_lock_expires_at ? String(row.rate_lock_expires_at) : null;
  const isRateLocked =
    (status === 'Confirmed' || status === 'Visited') &&
    confirmedRate != null &&
    confirmedAmount != null &&
    rateLockExpiresAt != null &&
    Date.parse(rateLockExpiresAt) > Date.now();

  const branchName = `${String(row.branch_name)} — ${String(row.branch_sub)}`;
  const branchPhone = String(row.branch_phone || '');
  const branchLineId = String(row.branch_line_id || '');
  const branchWhatsapp = String(row.branch_whatsapp || '');

  const contactPkg = buildBookingContactPackage({
    bookingRef: String(row.booking_ref),
    branchName,
    branchPhone,
    branchLineId,
    branchWhatsapp,
    currency: String(row.currency),
    amount: Number(row.amount),
    preferredVisitAtBkk: String(row.preferred_visit_at_bkk),
  });

  return {
    bookingRef: String(row.booking_ref),
    statusToken: String(row.status_token),
    branchId: String(row.branch_id),
    branchName,
    branchSlug: String(row.branch_slug),
    branchAddress: String(row.branch_address),
    branchLat: Number(row.branch_lat),
    branchLng: Number(row.branch_lng),
    branchPhone,
    branchWhatsapp,
    branchLineId,
    currency: String(row.currency) as SupportedCurrency,
    amount: Number(row.amount),
    preferredVisitAtBkk: String(row.preferred_visit_at_bkk),
    status,
    confirmedRate,
    confirmedAmount,
    rateLockExpiresAt,
    isRateLocked,
    createdAt: String(row.created_at),
    bookingSummaryText: contactPkg.bookingSummaryText,
    manualContactLinks: {
      whatsappUrl: contactPkg.whatsappUrl,
      lineUrl: contactPkg.lineUrl,
    },
  };
}

export async function runSchemaSync(db: DbClient): Promise<void> {
  const statements = [
    `CREATE TABLE IF NOT EXISTS branches (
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
      fee_rule_with_booking TEXT NOT NULL DEFAULT 'one_physical_visit_fee',
      cashier_pin TEXT NOT NULL DEFAULT '',
      is_published INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS reference_rates (
      currency TEXT PRIMARY KEY,
      rate_thb_per_unit REAL NOT NULL,
      raw_rate REAL NOT NULL,
      raw_base TEXT NOT NULL,
      provider_name TEXT NOT NULL,
      fetched_at TEXT NOT NULL,
      next_update_at TEXT NOT NULL,
      is_stale INTEGER NOT NULL DEFAULT 0,
      error_message TEXT NOT NULL DEFAULT ''
    )`,
    `CREATE TABLE IF NOT EXISTS partner_quotes (
      id TEXT PRIMARY KEY,
      provider_type TEXT NOT NULL,
      branch_id TEXT,
      provider_name TEXT NOT NULL,
      currency TEXT NOT NULL,
      denomination_tier TEXT NOT NULL DEFAULT 'any',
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
      notes TEXT NOT NULL DEFAULT ''
    )`,
    `CREATE INDEX IF NOT EXISTS idx_partner_quotes_currency ON partner_quotes(currency, is_active)`,
    `CREATE INDEX IF NOT EXISTS idx_partner_quotes_branch ON partner_quotes(branch_id)`,
    `CREATE TABLE IF NOT EXISTS offers (
      id TEXT PRIMARY KEY,
      provider_name TEXT NOT NULL,
      slug TEXT NOT NULL,
      currency TEXT NOT NULL,
      transfer_route TEXT NOT NULL,
      rate_thb_per_unit REAL NOT NULL,
      fixed_fee_source REAL NOT NULL DEFAULT 0,
      percent_fee REAL NOT NULL DEFAULT 0,
      fixed_fee_thb REAL NOT NULL DEFAULT 0,
      min_amount REAL,
      max_amount REAL,
      delivery_speed TEXT NOT NULL DEFAULT 'Same day',
      affiliate_url TEXT NOT NULL,
      disclosure_text TEXT NOT NULL,
      payout_model TEXT NOT NULL DEFAULT 'fixed_thb',
      commission_value REAL NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      expires_at TEXT,
      is_active INTEGER NOT NULL DEFAULT 1
    )`,
    `CREATE TABLE IF NOT EXISTS coupons (
      id TEXT PRIMARY KEY,
      branch_id TEXT NOT NULL,
      title TEXT NOT NULL,
      benefit_text TEXT NOT NULL,
      min_amount REAL NOT NULL DEFAULT 0,
      expires_at TEXT NOT NULL,
      commission_thb REAL NOT NULL DEFAULT 100,
      fee_rule_with_booking TEXT NOT NULL DEFAULT 'one_physical_visit_fee',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS issued_coupons (
      id TEXT PRIMARY KEY,
      coupon_id TEXT NOT NULL,
      branch_id TEXT NOT NULL,
      code TEXT NOT NULL UNIQUE,
      qr_token TEXT NOT NULL UNIQUE,
      benefit_snapshot TEXT NOT NULL,
      commission_thb_snapshot REAL NOT NULL,
      fee_rule_snapshot TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'claimed',
      claimed_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      redeemed_at TEXT,
      redeemed_by_staff_id TEXT,
      booking_id TEXT,
      client_fingerprint TEXT NOT NULL DEFAULT ''
    )`,
    `CREATE INDEX IF NOT EXISTS idx_issued_coupons_branch ON issued_coupons(branch_id, status)`,
    `CREATE TABLE IF NOT EXISTS redemptions (
      id TEXT PRIMARY KEY,
      issued_coupon_id TEXT NOT NULL UNIQUE,
      branch_id TEXT NOT NULL,
      staff_id TEXT NOT NULL DEFAULT '',
      redeemed_at TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT ''
    )`,
    `CREATE TABLE IF NOT EXISTS bookings (
      id TEXT PRIMARY KEY,
      booking_ref TEXT NOT NULL UNIQUE,
      status_token TEXT NOT NULL UNIQUE,
      branch_id TEXT NOT NULL,
      currency TEXT NOT NULL,
      amount REAL NOT NULL,
      preferred_visit_at_bkk TEXT NOT NULL,
      contact_method TEXT NOT NULL,
      contact_value TEXT NOT NULL,
      consent_to_share INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'Pending',
      confirmed_rate REAL,
      confirmed_amount REAL,
      rate_lock_expires_at TEXT,
      visit_fee_thb_snapshot REAL NOT NULL,
      fee_rule_snapshot TEXT NOT NULL,
      issued_coupon_id TEXT,
      visited_at TEXT,
      visited_by_staff_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      client_request_id TEXT UNIQUE
    )`,
    `CREATE INDEX IF NOT EXISTS idx_bookings_branch_status ON bookings(branch_id, status)`,
    `CREATE TABLE IF NOT EXISTS referrals (
      id TEXT PRIMARY KEY,
      click_id TEXT NOT NULL UNIQUE,
      offer_id TEXT NOT NULL,
      provider_name TEXT NOT NULL,
      currency TEXT NOT NULL,
      amount REAL NOT NULL,
      destination_url TEXT NOT NULL,
      clicked_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'clicked',
      partner_reference TEXT UNIQUE,
      earned_commission_thb REAL NOT NULL DEFAULT 0,
      converted_at TEXT,
      reconciliation_notes TEXT NOT NULL DEFAULT ''
    )`,
    `CREATE TABLE IF NOT EXISTS sponsorships (
      id TEXT PRIMARY KEY,
      branch_id TEXT NOT NULL,
      placement_area TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      monthly_price_thb REAL NOT NULL,
      payment_status TEXT NOT NULL DEFAULT 'pending',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS settlements (
      id TEXT PRIMARY KEY,
      partner_type TEXT NOT NULL,
      branch_id TEXT,
      partner_name TEXT NOT NULL,
      period_month_bkk TEXT NOT NULL,
      amount_paid_thb REAL NOT NULL,
      payment_reference TEXT NOT NULL,
      paid_at TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      recorded_by_staff_id TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS commission_records (
      id TEXT PRIMARY KEY,
      source_type TEXT NOT NULL,
      source_id TEXT NOT NULL,
      partner_type TEXT NOT NULL,
      branch_id TEXT,
      partner_name TEXT NOT NULL,
      booking_id TEXT,
      issued_coupon_id TEXT,
      referral_id TEXT,
      sponsorship_id TEXT,
      commission_thb REAL NOT NULL,
      term_snapshot_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'due',
      settlement_id TEXT,
      earned_at TEXT NOT NULL,
      earned_at_bkk TEXT NOT NULL,
      earned_month_bkk TEXT NOT NULL,
      UNIQUE(source_type, source_id)
    )`,
    `CREATE INDEX IF NOT EXISTS idx_commission_month_partner ON commission_records(earned_month_bkk, partner_name)`,
    `CREATE TABLE IF NOT EXISTS rate_limits (
      key TEXT PRIMARY KEY,
      count INTEGER NOT NULL,
      window_reset_at TEXT NOT NULL
    )`,
  ];

  await db.batch(
    statements.map((sql) => ({ sql })),
    'write'
  );

  try {
    await db.execute(`ALTER TABLE branches ADD COLUMN cashier_pin TEXT NOT NULL DEFAULT ''`);
  } catch {
    // Column already exists
  }
}

const verifiedDbClients = new WeakSet<DbClient>();

async function ensureSchemaInitialized(db: DbClient): Promise<void> {
  if (verifiedDbClients.has(db)) return;

  try {
    await db.execute(`SELECT cashier_pin FROM branches LIMIT 1`);
    await db.execute(`SELECT 1 FROM app_settings LIMIT 1`);
    verifiedDbClients.add(db);
  } catch {
    await runSchemaSync(db);
    verifiedDbClients.add(db);
  }
}

export async function handleApiRequest(
  request: Request,
  env: Env,
  db: DbClient | null,
  options: RuntimeOptions = {}
): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const response = await routeApiRequest(request, env, db, options, url, path);

  if (path === '/api/admin' || path.startsWith('/api/admin/')) {
    const headers = new Headers(response.headers);
    headers.set('X-Robots-Tag', 'noindex, nofollow');
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  }
  return response;
}

async function routeApiRequest(
  request: Request,
  env: Env,
  db: DbClient | null,
  options: RuntimeOptions,
  url: URL,
  path: string
): Promise<Response> {
  const method = request.method.toUpperCase();
  const isPreview = Boolean(options.isLocalPreview);
  const fetchFn = options.fetchFn || fetch;

  if (method === 'GET' && path === '/api/health') {
    return json({
      ok: Boolean(db),
      mode: isPreview ? 'preview' : 'production',
      dbConnected: Boolean(db),
      hasFxKey: Boolean(env.FX_API_KEY),
      hasR2Upload: Boolean(env.IMAGES_BUCKET && env.R2_PUBLIC_URL),
      hasAdminPassword: Boolean(env.ADMIN_PASSWORD),
    });
  }

  if (!db) {
    return errorJson(
      'Database connection is not configured yet. Configure TURSO_DATABASE_URL and TURSO_AUTH_TOKEN.',
      503
    );
  }

  await ensureSchemaInitialized(db);

  // ==================== PUBLIC TRAVELER ENDPOINTS ====================

  if (method === 'GET' && path === '/api/home') {
    const currency = parseCurrency(url.searchParams.get('currency'));
    const amountRaw = Number(url.searchParams.get('amount') || '100');
    const amount = Number.isFinite(amountRaw) && amountRaw > 0 ? amountRaw : 100;
    const denomination = (url.searchParams.get('denomination') || 'any') as DenominationTier;

    const [{ rates: referenceRates, staleReason }, quotesRes, offersRes, branches] =
      await Promise.all([
        getOrRefreshReferenceRates(db, env, false, fetchFn),
        db.execute(
          `SELECT q.*, b.slug as branch_slug FROM partner_quotes q LEFT JOIN branches b ON b.id = q.branch_id WHERE q.is_active = 1 AND (b.id IS NULL OR b.is_published = 1)`
        ),
        db.execute(`SELECT * FROM offers WHERE is_active = 1`),
        fetchPublishedBranches(db),
      ]);

    const allCashQuotes = quotesRes.rows.map(mapQuoteRow);
    const allOnlineOffers = offersRes.rows.map(mapOfferRow);

    const rankedCash = evaluateAndRankQuotes(allCashQuotes, {
      currency,
      amount,
      denomination,
    });
    const rankedOnline = evaluateAndRankQuotes(allOnlineOffers, {
      currency,
      amount,
    });

    const selectedReferenceRate = referenceRates.find((r) => r.currency === currency) || null;
    const sponsoredBranches = branches.filter((b) => b.isSponsored);

    return json({
      previewMode: isPreview,
      currency,
      amount,
      denomination,
      referenceRates,
      selectedReferenceRate,
      referenceStaleReason: staleReason,
      cashQuotes: rankedCash,
      onlineOffers: rankedOnline,
      sponsoredBranches,
      publishedBranchCount: branches.length,
    });
  }

  if (method === 'GET' && path === '/api/shops') {
    const area = url.searchParams.get('area') || 'All';
    const currency = parseCurrency(url.searchParams.get('currency'));
    const branches = await fetchPublishedBranches(db, area);
    return json({
      previewMode: isPreview,
      area,
      currency,
      branches,
    });
  }

  const shopSlugMatch = path.match(/^\/api\/shops\/([^/]+)$/);
  if (method === 'GET' && shopSlugMatch) {
    const slug = decodeURIComponent(shopSlugMatch[1]);
    const branches = await fetchPublishedBranches(db);
    const branch = branches.find((b) => b.slug === slug);
    if (!branch) {
      return errorJson('Branch not found.', 404);
    }
    return json({ previewMode: isPreview, branch });
  }

  if (method === 'GET' && path === '/api/online') {
    const currency = parseCurrency(url.searchParams.get('currency'));
    const amountRaw = Number(url.searchParams.get('amount') || '100');
    const amount = Number.isFinite(amountRaw) && amountRaw > 0 ? amountRaw : 100;

    const offersRes = await db.execute(`SELECT * FROM offers WHERE is_active = 1`);
    const offers = offersRes.rows.map(mapOfferRow);
    const ranked = evaluateAndRankQuotes(offers, { currency, amount });

    return json({
      previewMode: isPreview,
      currency,
      amount,
      offers: ranked,
    });
  }

  if (method === 'POST' && path === '/api/coupons/claim') {
    const clientIp = getClientIdentifier(request);
    const limit = await checkRateLimit(db, `claim:${clientIp}`, 12, 300);
    if (!limit.allowed) {
      return errorJson(`Too many coupon requests. Please wait ${limit.retryAfterSeconds}s.`, 429);
    }

    const body = await readBody<{ branchId?: string; couponId?: string }>(request);
    if (!body?.branchId) {
      return errorJson('branchId is required.');
    }

    const nowIso = new Date().toISOString();
    const branchRes = await db.execute({
      sql: `SELECT id, name, branch_name, coupon_enabled, is_published FROM branches WHERE id = ? LIMIT 1`,
      args: [body.branchId],
    });
    if (branchRes.rows.length === 0 || Number(branchRes.rows[0].is_published) !== 1) {
      return errorJson('Exchange branch not found.', 404);
    }
    const branch = branchRes.rows[0];
    if (Number(branch.coupon_enabled) !== 1) {
      return errorJson('Coupons are not enabled for this branch.', 400);
    }

    const couponSql = body.couponId
      ? `SELECT * FROM coupons WHERE id = ? AND branch_id = ? AND is_active = 1 AND expires_at > ? LIMIT 1`
      : `SELECT * FROM coupons WHERE branch_id = ? AND is_active = 1 AND expires_at > ? ORDER BY created_at DESC LIMIT 1`;
    const couponArgs = body.couponId
      ? [body.couponId, body.branchId, nowIso]
      : [body.branchId, nowIso];
    const couponRes = await db.execute({ sql: couponSql, args: couponArgs });

    if (couponRes.rows.length === 0) {
      return errorJson('No active coupon is available for this branch.', 404);
    }

    const coupon = couponRes.rows[0];
    const issuedId = crypto.randomUUID();
    const code = generateCouponCode();
    const qrToken = generateToken(16);

    await db.execute({
      sql: `INSERT INTO issued_coupons (id, coupon_id, branch_id, code, qr_token, benefit_snapshot, commission_thb_snapshot, fee_rule_snapshot, status, claimed_at, expires_at, client_fingerprint)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'claimed', ?, ?, ?)`,
      args: [
        issuedId,
        String(coupon.id),
        String(branch.id),
        code,
        qrToken,
        String(coupon.benefit_text),
        Number(coupon.commission_thb),
        String(coupon.fee_rule_with_booking || 'one_physical_visit_fee'),
        nowIso,
        String(coupon.expires_at),
        clientIp,
      ],
    });

    return json(
      {
        id: issuedId,
        code,
        qrToken,
        branchId: String(branch.id),
        branchName: `${String(branch.name)} — ${String(branch.branch_name)}`,
        benefitText: String(coupon.benefit_text),
        status: 'claimed',
        claimedAt: nowIso,
        expiresAt: String(coupon.expires_at),
        redeemedAt: null,
      },
      201
    );
  }

  const couponStatusMatch = path.match(/^\/api\/coupons\/status\/([^/]+)$/);
  if (method === 'GET' && couponStatusMatch) {
    const token = decodeURIComponent(couponStatusMatch[1]);
    const res = await db.execute({
      sql: `SELECT ic.id, ic.code, ic.qr_token, ic.branch_id, ic.benefit_snapshot, ic.status, ic.claimed_at, ic.expires_at, ic.redeemed_at,
                   b.name as branch_name, b.branch_name as branch_sub
            FROM issued_coupons ic
            JOIN branches b ON b.id = ic.branch_id
            WHERE ic.qr_token = ? OR ic.code = ? LIMIT 1`,
      args: [token, token],
    });
    if (res.rows.length === 0) {
      return errorJson('Coupon not found.', 404);
    }
    const r = res.rows[0];
    return json({
      id: String(r.id),
      code: String(r.code),
      qrToken: String(r.qr_token),
      branchId: String(r.branch_id),
      branchName: `${String(r.branch_name)} — ${String(r.branch_sub)}`,
      benefitText: String(r.benefit_snapshot),
      status: String(r.status),
      claimedAt: String(r.claimed_at),
      expiresAt: String(r.expires_at),
      redeemedAt: r.redeemed_at ? String(r.redeemed_at) : null,
    });
  }

  if (method === 'POST' && path === '/api/bookings') {
    const clientIp = getClientIdentifier(request);
    const limit = await checkRateLimit(db, `booking:${clientIp}`, 8, 300);
    if (!limit.allowed) {
      return errorJson(`Too many booking submissions. Please wait ${limit.retryAfterSeconds}s.`, 429);
    }

    const body = await readBody<{
      branchId?: string;
      currency?: string;
      amount?: number;
      preferredVisitAtBkk?: string;
      contactMethod?: ContactMethod;
      contactValue?: string;
      consentToShare?: boolean;
      clientRequestId?: string;
      issuedCouponCode?: string;
    }>(request);

    if (!body?.branchId || !body.currency || !body.amount || !body.preferredVisitAtBkk) {
      return errorJson('Branch, currency, amount, and preferred visit time are required.');
    }
    if (!['email', 'whatsapp', 'line', 'phone'].includes(String(body.contactMethod))) {
      return errorJson('Valid contact method is required.');
    }
    if (!body.contactValue || body.contactValue.trim().length < 3) {
      return errorJson('Contact details are required.');
    }
    if (body.consentToShare !== true) {
      return errorJson('Consent to share contact details with the selected shop is required.');
    }

    const currency = parseCurrency(body.currency);
    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      return errorJson('Amount must be greater than zero.');
    }

    if (body.clientRequestId) {
      const existingBooking = await db.execute({
        sql: `SELECT b.*, br.name as branch_name, br.branch_name as branch_sub, br.slug as branch_slug, br.address as branch_address,
                     br.lat as branch_lat, br.lng as branch_lng, br.phone as branch_phone,
                     br.line_id as branch_line_id, br.whatsapp_number as branch_whatsapp
              FROM bookings b JOIN branches br ON br.id = b.branch_id
              WHERE b.client_request_id = ? LIMIT 1`,
        args: [body.clientRequestId],
      });
      if (existingBooking.rows.length > 0) {
        return json(buildBookingSlip(existingBooking.rows[0]), 200);
      }
    }

    const branchRes = await db.execute({
      sql: `SELECT * FROM branches WHERE id = ? AND is_published = 1 LIMIT 1`,
      args: [body.branchId],
    });
    if (branchRes.rows.length === 0) {
      return errorJson('Branch not found.', 404);
    }
    const branch = branchRes.rows[0];
    if (Number(branch.booking_enabled) !== 1) {
      return errorJson('Rate booking is not enabled for this branch.', 400);
    }

    let linkedIssuedCouponId: string | null = null;
    if (body.issuedCouponCode?.trim()) {
      const icRes = await db.execute({
        sql: `SELECT id FROM issued_coupons WHERE code = ? AND branch_id = ? LIMIT 1`,
        args: [body.issuedCouponCode.trim().toUpperCase(), String(branch.id)],
      });
      if (icRes.rows.length > 0) {
        linkedIssuedCouponId = String(icRes.rows[0].id);
      }
    }

    const bookingId = crypto.randomUUID();
    const bookingRef = `BK-${getBangkokDateString().replace(/-/g, '')}-${generateToken(3).toUpperCase()}`;
    const statusToken = generateToken(24);
    const nowIso = new Date().toISOString();

    await db.execute({
      sql: `INSERT INTO bookings (
              id, booking_ref, status_token, branch_id, currency, amount, preferred_visit_at_bkk,
              contact_method, contact_value, consent_to_share, status, visit_fee_thb_snapshot,
              fee_rule_snapshot, issued_coupon_id, created_at, updated_at, client_request_id
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'Pending', ?, ?, ?, ?, ?, ?)`,
      args: [
        bookingId,
        bookingRef,
        statusToken,
        String(branch.id),
        currency,
        amount,
        body.preferredVisitAtBkk.trim().slice(0, 64),
        String(body.contactMethod),
        body.contactValue.trim().slice(0, 120),
        Number(branch.visit_fee_thb || 150),
        String(branch.fee_rule_with_booking || 'one_physical_visit_fee'),
        linkedIssuedCouponId,
        nowIso,
        nowIso,
        body.clientRequestId || null,
      ],
    });

    if (linkedIssuedCouponId) {
      await db.execute({
        sql: `UPDATE issued_coupons SET booking_id = ? WHERE id = ?`,
        args: [bookingId, linkedIssuedCouponId],
      });
    }

    const savedRes = await db.execute({
      sql: `SELECT b.*, br.name as branch_name, br.branch_name as branch_sub, br.slug as branch_slug, br.address as branch_address,
                   br.lat as branch_lat, br.lng as branch_lng, br.phone as branch_phone,
                   br.line_id as branch_line_id, br.whatsapp_number as branch_whatsapp
            FROM bookings b JOIN branches br ON br.id = b.branch_id WHERE b.id = ? LIMIT 1`,
      args: [bookingId],
    });

    return json(buildBookingSlip(savedRes.rows[0]), 201);
  }

  const bookingStatusMatch = path.match(/^\/api\/bookings\/status\/([^/]+)$/);
  if (method === 'GET' && bookingStatusMatch) {
    const token = decodeURIComponent(bookingStatusMatch[1]);
    const res = await db.execute({
      sql: `SELECT b.*, br.name as branch_name, br.branch_name as branch_sub, br.slug as branch_slug, br.address as branch_address,
                   br.lat as branch_lat, br.lng as branch_lng, br.phone as branch_phone,
                   br.line_id as branch_line_id, br.whatsapp_number as branch_whatsapp
            FROM bookings b JOIN branches br ON br.id = b.branch_id
            WHERE b.status_token = ? LIMIT 1`,
      args: [token],
    });
    if (res.rows.length === 0) {
      return errorJson('Booking not found.', 404);
    }
    return json(buildBookingSlip(res.rows[0]));
  }

  if (method === 'POST' && path === '/api/referrals/click') {
    const body = await readBody<{ offerId?: string; currency?: string; amount?: number }>(request);
    if (!body?.offerId) {
      return errorJson('offerId is required.');
    }

    const offerRes = await db.execute({
      sql: `SELECT * FROM offers WHERE id = ? AND is_active = 1 LIMIT 1`,
      args: [body.offerId],
    });
    if (offerRes.rows.length === 0) {
      return errorJson('Online transfer offer not found.', 404);
    }

    const offer = offerRes.rows[0];
    const safeUrl = sanitizeExternalUrl(String(offer.affiliate_url));
    if (!safeUrl) {
      return errorJson('Destination URL is invalid.', 400);
    }

    const id = crypto.randomUUID();
    const clickId = `CLK-${generateToken(8).toUpperCase()}`;
    const nowIso = new Date().toISOString();
    const amount = Number(body.amount) > 0 ? Number(body.amount) : 100;

    await db.execute({
      sql: `INSERT INTO referrals (id, click_id, offer_id, provider_name, currency, amount, destination_url, clicked_at, status, earned_commission_thb)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'clicked', 0)`,
      args: [
        id,
        clickId,
        String(offer.id),
        String(offer.provider_name),
        parseCurrency(body.currency || String(offer.currency)),
        amount,
        safeUrl,
        nowIso,
      ],
    });

    return json({ clickId, destinationUrl: safeUrl }, 201);
  }

  // ==================== PARTNER CASHIER AUTH & ENDPOINTS ====================

  if (method === 'GET' && path === '/api/partner/branches') {
    const res = await db.execute(
      `SELECT id, slug, name, branch_name, city, area FROM branches WHERE is_published = 1 ORDER BY name ASC`
    );
    return json({
      branches: res.rows.map((r) => ({
        id: String(r.id),
        slug: String(r.slug),
        name: String(r.name),
        branchName: String(r.branch_name),
        city: String(r.city),
        area: String(r.area),
      })),
    });
  }

  if (method === 'POST' && path === '/api/partner/login') {
    const clientIp = getClientIdentifier(request);
    const limit = await checkRateLimit(db, `partner-login:${clientIp}`, 15, 300);
    if (!limit.allowed) {
      return errorJson(`Too many login attempts. Try again in ${limit.retryAfterSeconds}s.`, 429);
    }

    const body = await readBody<{ branchId?: string; pin?: string }>(request);
    if (!body?.branchId || !body.pin) {
      return errorJson('Select a branch and enter your cashier PIN.');
    }

    const branchRes = await db.execute({
      sql: `SELECT id, name, branch_name, cashier_pin, is_published FROM branches WHERE id = ? LIMIT 1`,
      args: [body.branchId],
    });
    if (branchRes.rows.length === 0) {
      return errorJson('Selected branch was not found.', 404);
    }

    const branch = branchRes.rows[0];
    const storedPin = String(branch.cashier_pin || '').trim();
    if (!storedPin) {
      return errorJson('Cashier PIN has not been set for this branch yet. Ask the owner to set it in /admin.', 403);
    }

    if (!constantTimeEqual(body.pin.trim(), storedPin)) {
      return errorJson('Incorrect cashier PIN for this branch.', 401);
    }

    const secret = getSigningSecret(env, options);
    if (!secret) {
      return errorJson('Server signing secret (ADMIN_PASSWORD) is not configured.', 503);
    }

    const fullBranchName = `${String(branch.name)} — ${String(branch.branch_name)}`;
    const token = await signSessionToken(
      {
        role: 'cashier',
        branchId: String(branch.id),
        branchName: fullBranchName,
        displayName: `${String(branch.branch_name)} Cashier`,
      },
      secret
    );

    return json(
      {
        ok: true,
        token,
        session: {
          role: 'cashier',
          branchId: String(branch.id),
          branchName: fullBranchName,
          displayName: `${String(branch.branch_name)} Cashier`,
        },
      },
      200,
      { 'Set-Cookie': buildCookieHeader(PARTNER_COOKIE_NAME, token) }
    );
  }

  if (method === 'POST' && path === '/api/partner/logout') {
    return json({ ok: true }, 200, { 'Set-Cookie': clearCookieHeader(PARTNER_COOKIE_NAME) });
  }

  if (path.startsWith('/api/partner/')) {
    const auth = await authenticatePartner(request, env, options);
    if (!auth.ok) {
      return errorJson(auth.error, auth.status);
    }
    const { session } = auth;
    const assignedBranchId = session.branchId!;

    if (method === 'GET' && path === '/api/partner/me') {
      const branchRes = await db.execute({
        sql: `SELECT id, slug, name, branch_name, city, area, phone, whatsapp_number, line_id FROM branches WHERE id = ? LIMIT 1`,
        args: [assignedBranchId],
      });
      return json({
        session,
        branch: branchRes.rows[0]
          ? {
              id: String(branchRes.rows[0].id),
              slug: String(branchRes.rows[0].slug),
              name: String(branchRes.rows[0].name),
              branchName: String(branchRes.rows[0].branch_name),
              city: String(branchRes.rows[0].city),
              area: String(branchRes.rows[0].area),
            }
          : null,
      });
    }

    if (method === 'GET' && path === '/api/partner/coupons/lookup') {
      const codeOrToken = (url.searchParams.get('code') || '').trim();
      if (!codeOrToken) {
        return errorJson('Coupon code or QR token is required.');
      }

      const res = await db.execute({
        sql: `SELECT ic.*, b.name as branch_name, b.branch_name as branch_sub
              FROM issued_coupons ic JOIN branches b ON b.id = ic.branch_id
              WHERE upper(ic.code) = upper(?) OR ic.qr_token = ? LIMIT 1`,
        args: [codeOrToken, codeOrToken],
      });

      if (res.rows.length === 0) {
        return errorJson('Coupon not found.', 404);
      }

      const row = res.rows[0];
      if (!canAccessBranch(session, String(row.branch_id))) {
        return errorJson('Access denied: this coupon belongs to another branch.', 403);
      }

      return json({
        id: String(row.id),
        code: String(row.code),
        qrToken: String(row.qr_token),
        branchId: String(row.branch_id),
        branchName: `${String(row.branch_name)} — ${String(row.branch_sub)}`,
        benefitText: String(row.benefit_snapshot),
        commissionThb: Number(row.commission_thb_snapshot),
        feeRule: String(row.fee_rule_snapshot),
        status: String(row.status),
        claimedAt: String(row.claimed_at),
        expiresAt: String(row.expires_at),
        redeemedAt: row.redeemed_at ? String(row.redeemed_at) : null,
      });
    }

    if (method === 'POST' && path === '/api/partner/coupons/redeem') {
      const body = await readBody<{ codeOrToken?: string; notes?: string }>(request);
      const codeOrToken = body?.codeOrToken?.trim();
      if (!codeOrToken) {
        return errorJson('codeOrToken is required.');
      }

      const lookupRes = await db.execute({
        sql: `SELECT ic.*, b.name as branch_name, b.branch_name as branch_sub
              FROM issued_coupons ic JOIN branches b ON b.id = ic.branch_id
              WHERE upper(ic.code) = upper(?) OR ic.qr_token = ? LIMIT 1`,
        args: [codeOrToken, codeOrToken],
      });

      if (lookupRes.rows.length === 0) {
        return errorJson('Coupon not found.', 404);
      }

      const coupon = lookupRes.rows[0];
      const branchId = String(coupon.branch_id);
      if (!canAccessBranch(session, branchId)) {
        return errorJson('Access denied: you cannot redeem coupons for another branch.', 403);
      }

      const now = new Date();
      const nowIso = now.toISOString();
      if (Date.parse(String(coupon.expires_at)) <= now.getTime()) {
        return errorJson('This coupon has expired.', 409);
      }
      if (String(coupon.status) !== 'claimed') {
        return errorJson(`Coupon has already been ${String(coupon.status)}.`, 409);
      }

      const staffIdentifier = `cashier:${assignedBranchId}`;
      const atomicUpdate = await db.execute({
        sql: `UPDATE issued_coupons
              SET status = 'redeemed', redeemed_at = ?, redeemed_by_staff_id = NULL
              WHERE id = ? AND branch_id = ? AND status = 'claimed' AND expires_at > ?`,
        args: [nowIso, String(coupon.id), branchId, nowIso],
      });

      if (atomicUpdate.rowsAffected !== 1) {
        return errorJson('Coupon was already redeemed or expired.', 409);
      }

      const redemptionId = crypto.randomUUID();
      await db.execute({
        sql: `INSERT INTO redemptions (id, issued_coupon_id, branch_id, staff_id, redeemed_at, notes)
              VALUES (?, ?, ?, ?, ?, ?)`,
        args: [
          redemptionId,
          String(coupon.id),
          branchId,
          staffIdentifier,
          nowIso,
          (body?.notes || '').slice(0, 200),
        ],
      });

      let skipCommissionBecauseVisitRecorded = false;
      const feeRule = String(coupon.fee_rule_snapshot || 'one_physical_visit_fee');
      if (feeRule === 'one_physical_visit_fee') {
        const linkedVisit = await db.execute({
          sql: `SELECT cr.id FROM commission_records cr
                JOIN bookings b ON b.id = cr.booking_id
                WHERE cr.source_type = 'booking_visit' AND (b.issued_coupon_id = ? OR b.id = ?)
                LIMIT 1`,
          args: [String(coupon.id), coupon.booking_id ? String(coupon.booking_id) : ''],
        });
        if (linkedVisit.rows.length > 0) {
          skipCommissionBecauseVisitRecorded = true;
        }
      }

      let commissionRecordedThb = 0;
      const commissionThb = Number(coupon.commission_thb_snapshot || 0);
      if (!skipCommissionBecauseVisitRecorded && commissionThb > 0) {
        const partnerName = `${String(coupon.branch_name)} — ${String(coupon.branch_sub)}`;
        const monthBkk = getBangkokMonthString(now);
        const dateBkk = getBangkokDateString(now);
        await db.execute({
          sql: `INSERT OR IGNORE INTO commission_records (
                  id, source_type, source_id, partner_type, branch_id, partner_name,
                  booking_id, issued_coupon_id, commission_thb, term_snapshot_json,
                  status, earned_at, earned_at_bkk, earned_month_bkk
                ) VALUES (?, 'coupon_redemption', ?, 'branch', ?, ?, ?, ?, ?, ?, 'due', ?, ?, ?)`,
          args: [
            crypto.randomUUID(),
            String(coupon.id),
            branchId,
            partnerName,
            coupon.booking_id ? String(coupon.booking_id) : null,
            String(coupon.id),
            commissionThb,
            JSON.stringify({
              source: 'coupon_redemption',
              couponId: String(coupon.coupon_id),
              code: String(coupon.code),
              benefit: String(coupon.benefit_snapshot),
              feeRule,
              commissionThb,
            }),
            nowIso,
            dateBkk,
            monthBkk,
          ],
        });
        commissionRecordedThb = commissionThb;
      }

      return json({
        redeemed: true,
        redemptionId,
        issuedCouponId: String(coupon.id),
        code: String(coupon.code),
        commissionRecordedThb,
        feeRuleApplied: skipCommissionBecauseVisitRecorded ? 'covered_by_visit_fee' : 'coupon_fee_recorded',
      });
    }

    if (method === 'GET' && path === '/api/partner/bookings') {
      const res = await db.execute({
        sql: `SELECT b.*, br.name as branch_name, br.branch_name as branch_sub, br.phone as branch_phone,
                     br.whatsapp_number as branch_whatsapp, br.line_id as branch_line_id
              FROM bookings b
              JOIN branches br ON br.id = b.branch_id
              WHERE b.branch_id = ?
              ORDER BY b.created_at DESC LIMIT 100`,
        args: [assignedBranchId],
      });

      return json({
        bookings: res.rows.map((r) => {
          const bName = `${String(r.branch_name)} — ${String(r.branch_sub)}`;
          const contactPkg = buildBookingContactPackage({
            bookingRef: String(r.booking_ref),
            branchName: bName,
            branchPhone: String(r.branch_phone || ''),
            branchLineId: String(r.branch_line_id || ''),
            branchWhatsapp: String(r.branch_whatsapp || ''),
            currency: String(r.currency),
            amount: Number(r.amount),
            preferredVisitAtBkk: String(r.preferred_visit_at_bkk),
            contactMethod: String(r.contact_method),
            contactValue: String(r.contact_value),
          });
          return {
            id: String(r.id),
            bookingRef: String(r.booking_ref),
            branchId: String(r.branch_id),
            branchName: bName,
            currency: String(r.currency),
            amount: Number(r.amount),
            preferredVisitAtBkk: String(r.preferred_visit_at_bkk),
            contactMethod: String(r.contact_method),
            contactValue: String(r.contact_value),
            status: String(r.status),
            confirmedRate: r.confirmed_rate != null ? Number(r.confirmed_rate) : null,
            confirmedAmount: r.confirmed_amount != null ? Number(r.confirmed_amount) : null,
            rateLockExpiresAt: r.rate_lock_expires_at ? String(r.rate_lock_expires_at) : null,
            createdAt: String(r.created_at),
            bookingSummaryText: contactPkg.bookingSummaryText,
            whatsappUrl: contactPkg.whatsappUrl,
            lineUrl: contactPkg.lineUrl,
          };
        }),
      });
    }

    const partnerBookingActionMatch = path.match(/^\/api\/partner\/bookings\/([^/]+)\/(confirm|visit|cancel)$/);
    if (method === 'POST' && partnerBookingActionMatch) {
      const bookingId = decodeURIComponent(partnerBookingActionMatch[1]);
      const action = partnerBookingActionMatch[2];
      return handleBookingStateTransition(db, bookingId, action, request, session.branchId);
    }

    return errorJson('Partner endpoint not found.', 404);
  }

  // ==================== ADMIN AUTH & ENDPOINTS ====================

  if (method === 'GET' && path === '/api/admin/auth-status') {
    const hasEnvPassword = Boolean(env.ADMIN_PASSWORD && env.ADMIN_PASSWORD.trim().length > 0);
    let hasBootstrappedPassword = false;
    if (!hasEnvPassword && isPreview) {
      try {
        const res = await db.execute({
          sql: `SELECT value FROM app_settings WHERE key = 'admin_password_hash' LIMIT 1`,
          args: [],
        });
        hasBootstrappedPassword = res.rows.length > 0;
      } catch {
        hasBootstrappedPassword = false;
      }
    }
    const sessionCheck = await authenticateAdmin(request, env, options);
    return json({
      hasEnvPassword,
      hasBootstrappedPassword,
      canBootstrap: isPreview && !hasEnvPassword && !hasBootstrappedPassword,
      hasR2Upload: Boolean(env.IMAGES_BUCKET && env.R2_PUBLIC_URL),
      authenticated: sessionCheck.ok,
    });
  }

  if (method === 'POST' && path === '/api/admin/bootstrap') {
    if (!isPreview || (env.ADMIN_PASSWORD && env.ADMIN_PASSWORD.trim().length > 0)) {
      return errorJson('Admin bootstrap is disabled.', 403);
    }
    const body = await readBody<{ password?: string }>(request);
    if (!body?.password || body.password.trim().length < 6) {
      return errorJson('Choose an admin password of at least 6 characters.');
    }
    const existing = await db.execute({
      sql: `SELECT value FROM app_settings WHERE key = 'admin_password_hash' LIMIT 1`,
      args: [],
    });
    if (existing.rows.length > 0) {
      return errorJson('Admin password has already been claimed.', 409);
    }
    const hashed = await hashPasswordPbkdf2(body.password.trim());
    await db.execute({
      sql: `INSERT INTO app_settings (key, value, updated_at) VALUES ('admin_password_hash', ?, ?)`,
      args: [hashed, new Date().toISOString()],
    });
    const secret = getSigningSecret(env, options)!;
    const token = await signSessionToken(
      { role: 'admin', branchId: null, branchName: null, displayName: 'Owner Admin' },
      secret
    );
    return json(
      { ok: true, token },
      201,
      { 'Set-Cookie': buildCookieHeader(ADMIN_COOKIE_NAME, token) }
    );
  }

  if (method === 'POST' && path === '/api/admin/login') {
    const clientIp = getClientIdentifier(request);
    const limit = await checkRateLimit(db, `admin-login:${clientIp}`, 12, 300);
    if (!limit.allowed) {
      return errorJson(`Too many login attempts. Wait ${limit.retryAfterSeconds}s.`, 429);
    }

    const body = await readBody<{ password?: string }>(request);
    if (!body?.password) {
      return errorJson('Password is required.');
    }

    const verify = await verifyAdminPassword(body.password, env, db, options);
    if (!verify.ok) {
      return errorJson(verify.error, verify.status);
    }

    const secret = getSigningSecret(env, options);
    if (!secret) {
      return errorJson('ADMIN_PASSWORD is not configured.', 503);
    }

    const token = await signSessionToken(
      { role: 'admin', branchId: null, branchName: null, displayName: 'Owner Admin' },
      secret
    );

    return json(
      { ok: true, token },
      200,
      { 'Set-Cookie': buildCookieHeader(ADMIN_COOKIE_NAME, token) }
    );
  }

  if (method === 'POST' && path === '/api/admin/logout') {
    return json({ ok: true }, 200, { 'Set-Cookie': clearCookieHeader(ADMIN_COOKIE_NAME) });
  }

  if (path.startsWith('/api/admin/')) {
    const auth = await authenticateAdmin(request, env, options);
    if (!auth.ok) {
      return errorJson(auth.error, auth.status);
    }

    if (method === 'POST' && path === '/api/admin/db-sync') {
      await runSchemaSync(db);
      return json({ ok: true, message: 'Turso database schema verified and synced.' });
    }

    if (method === 'POST' && path === '/api/admin/upload') {
      const uploadRes = await uploadShopImageToR2(request, env);
      if (!uploadRes.ok) {
        return errorJson(uploadRes.error, uploadRes.status);
      }
      return json(uploadRes);
    }

    if (method === 'GET' && path === '/api/admin/overview') {
      const monthBkk = getBangkokMonthString();
      const [
        branchesRes,
        ratesRes,
        quotesRes,
        offersRes,
        couponsRes,
        redemptionsRes,
        bookingsRes,
        referralsRes,
        sponsorshipsRes,
        settlementsRes,
        commDueRes,
      ] = await Promise.all([
        db.execute(`SELECT * FROM branches ORDER BY created_at DESC`),
        db.execute(`SELECT * FROM reference_rates ORDER BY currency ASC`),
        db.execute(`SELECT * FROM partner_quotes ORDER BY updated_at DESC`),
        db.execute(`SELECT * FROM offers ORDER BY provider_name ASC, currency ASC`),
        db.execute(
          `SELECT c.*, b.name as branch_name, b.branch_name as branch_sub,
                  (SELECT COUNT(*) FROM issued_coupons ic WHERE ic.coupon_id = c.id) as claimed_count,
                  (SELECT COUNT(*) FROM issued_coupons ic WHERE ic.coupon_id = c.id AND ic.status = 'redeemed') as redeemed_count
           FROM coupons c JOIN branches b ON b.id = c.branch_id ORDER BY c.created_at DESC`
        ),
        db.execute(
          `SELECT r.*, ic.code, ic.benefit_snapshot, ic.commission_thb_snapshot, b.name as branch_name, b.branch_name as branch_sub
           FROM redemptions r
           JOIN issued_coupons ic ON ic.id = r.issued_coupon_id
           JOIN branches b ON b.id = r.branch_id
           ORDER BY r.redeemed_at DESC LIMIT 50`
        ),
        db.execute(
          `SELECT b.*, br.name as branch_name, br.branch_name as branch_sub, br.phone as branch_phone,
                  br.whatsapp_number as branch_whatsapp, br.line_id as branch_line_id
           FROM bookings b JOIN branches br ON br.id = b.branch_id ORDER BY b.created_at DESC LIMIT 100`
        ),
        db.execute(`SELECT * FROM referrals ORDER BY clicked_at DESC LIMIT 100`),
        db.execute(
          `SELECT s.*, b.name as branch_name, b.branch_name as branch_sub FROM sponsorships s JOIN branches b ON b.id = s.branch_id ORDER BY s.start_date DESC`
        ),
        db.execute(`SELECT * FROM settlements ORDER BY paid_at DESC LIMIT 100`),
        db.execute({
          sql: `SELECT COALESCE(SUM(commission_thb), 0) as total_due FROM commission_records WHERE earned_month_bkk = ? AND status = 'due'`,
          args: [monthBkk],
        }),
      ]);

      const branches = branchesRes.rows.map((r) => ({
        id: String(r.id),
        slug: String(r.slug),
        name: String(r.name),
        branchName: String(r.branch_name),
        city: String(r.city),
        area: String(r.area),
        address: String(r.address),
        lat: Number(r.lat),
        lng: Number(r.lng),
        hoursText: String(r.hours_text),
        phone: String(r.phone || ''),
        lineId: String(r.line_id || ''),
        whatsappNumber: String(r.whatsapp_number || ''),
        photoUrl: String(r.photo_url || ''),
        mapVerified: Number(r.map_verified) === 1,
        couponEnabled: Number(r.coupon_enabled) === 1,
        bookingEnabled: Number(r.booking_enabled) === 1,
        visitFeeThb: Number(r.visit_fee_thb || 150),
        feeRuleWithBooking: String(r.fee_rule_with_booking || 'one_physical_visit_fee'),
        cashierPin: String(r.cashier_pin || ''),
        isPublished: Number(r.is_published) === 1,
        updatedAt: String(r.updated_at),
      }));

      const bookings = bookingsRes.rows.map((r) => {
        const branchLabel = `${String(r.branch_name)} — ${String(r.branch_sub)}`;
        const contactPkg = buildBookingContactPackage({
          bookingRef: String(r.booking_ref),
          branchName: branchLabel,
          branchPhone: String(r.branch_phone || ''),
          branchLineId: String(r.branch_line_id || ''),
          branchWhatsapp: String(r.branch_whatsapp || ''),
          currency: String(r.currency),
          amount: Number(r.amount),
          preferredVisitAtBkk: String(r.preferred_visit_at_bkk),
          contactMethod: String(r.contact_method),
          contactValue: String(r.contact_value),
        });
        return {
          id: String(r.id),
          bookingRef: String(r.booking_ref),
          branchId: String(r.branch_id),
          branchLabel,
          currency: String(r.currency),
          amount: Number(r.amount),
          preferredVisitAtBkk: String(r.preferred_visit_at_bkk),
          contactMethod: String(r.contact_method),
          contactValue: String(r.contact_value),
          status: String(r.status),
          confirmedRate: r.confirmed_rate != null ? Number(r.confirmed_rate) : null,
          confirmedAmount: r.confirmed_amount != null ? Number(r.confirmed_amount) : null,
          rateLockExpiresAt: r.rate_lock_expires_at ? String(r.rate_lock_expires_at) : null,
          createdAt: String(r.created_at),
          bookingSummaryText: contactPkg.bookingSummaryText,
          whatsappUrl: contactPkg.whatsappUrl,
          lineUrl: contactPkg.lineUrl,
        };
      });

      const redemptions = redemptionsRes.rows.map((r) => ({
        id: String(r.id),
        code: String(r.code),
        branchLabel: `${String(r.branch_name)} — ${String(r.branch_sub)}`,
        benefitText: String(r.benefit_snapshot),
        commissionThb: Number(r.commission_thb_snapshot || 0),
        redeemedAt: String(r.redeemed_at),
      }));

      const referrals = referralsRes.rows.map((r) => ({
        id: String(r.id),
        clickId: String(r.click_id),
        offerId: String(r.offer_id),
        providerName: String(r.provider_name),
        currency: String(r.currency),
        amount: Number(r.amount),
        clickedAt: String(r.clicked_at),
        status: String(r.status),
        partnerReference: r.partner_reference ? String(r.partner_reference) : null,
        earnedCommissionThb: Number(r.earned_commission_thb || 0),
        convertedAt: r.converted_at ? String(r.converted_at) : null,
        reconciliationNotes: String(r.reconciliation_notes || ''),
      }));

      const coupons = couponsRes.rows.map((r) => ({
        id: String(r.id),
        branchId: String(r.branch_id),
        branchLabel: `${String(r.branch_name)} — ${String(r.branch_sub)}`,
        title: String(r.title),
        benefitText: String(r.benefit_text),
        minAmount: Number(r.min_amount || 0),
        expiresAt: String(r.expires_at),
        commissionThb: Number(r.commission_thb),
        feeRuleWithBooking: String(r.fee_rule_with_booking),
        isActive: Number(r.is_active) === 1,
        claimedCount: Number(r.claimed_count || 0),
        redeemedCount: Number(r.redeemed_count || 0),
      }));

      const kpis = {
        activeShops: branches.filter((b) => b.isPublished).length,
        activeCoupons: coupons.filter((c) => c.isActive).length,
        totalRedemptions: redemptions.length,
        pendingBookings: bookings.filter((b) => b.status === 'Pending').length,
        affiliateClicks: referrals.length,
        monthlyCommissionDueThb: Number(commDueRes.rows[0]?.total_due || 0),
      };

      const activity = [
        ...bookings.slice(0, 5).map((b) => ({
          id: `bk-${b.id}`,
          type: 'booking',
          title: `Booking ${b.bookingRef} (${b.amount} ${b.currency})`,
          subtitle: `${b.branchLabel} · ${b.status}`,
          at: b.createdAt,
        })),
        ...redemptions.slice(0, 5).map((r) => ({
          id: `rd-${r.id}`,
          type: 'redemption',
          title: `Coupon ${r.code} redeemed`,
          subtitle: `${r.branchLabel} · ฿${r.commissionThb}`,
          at: r.redeemedAt,
        })),
        ...referrals.slice(0, 5).map((rf) => ({
          id: `rf-${rf.id}`,
          type: 'referral',
          title: `Affiliate click: ${rf.providerName}`,
          subtitle: `${rf.amount} ${rf.currency} · ${rf.status}`,
          at: rf.clickedAt,
        })),
      ]
        .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
        .slice(0, 10);

      return json({
        previewMode: isPreview,
        kpis,
        activity,
        branches,
        referenceRates: ratesRes.rows,
        quotes: quotesRes.rows.map(mapQuoteRow),
        offers: offersRes.rows.map(mapOfferRow),
        coupons,
        redemptions,
        bookings,
        referrals,
        sponsorships: sponsorshipsRes.rows.map((r) => ({
          id: String(r.id),
          branchId: String(r.branch_id),
          branchLabel: `${String(r.branch_name)} — ${String(r.branch_sub)}`,
          placementArea: String(r.placement_area),
          startDate: String(r.start_date),
          endDate: String(r.end_date),
          monthlyPriceThb: Number(r.monthly_price_thb),
          paymentStatus: String(r.payment_status),
          isActive: Number(r.is_active) === 1,
        })),
        settlements: settlementsRes.rows,
      });
    }

    if (method === 'POST' && path === '/api/admin/branches') {
      const body = await readBody<Record<string, unknown>>(request);
      if (!body?.name || !body.branchName || !body.area || !body.address || !body.hoursText) {
        return errorJson('Name, branchName, area, address, and hoursText are required.');
      }
      const lat = Number(body.lat);
      const lng = Number(body.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        return errorJson('Valid latitude and longitude coordinates are required.');
      }

      const id = crypto.randomUUID();
      const baseSlug = slugify(String(body.slug || `${body.name}-${body.branchName}`));
      const slug = `${baseSlug}-${id.slice(0, 4)}`;
      const nowIso = new Date().toISOString();
      const area = String(body.area).trim();
      const city = String(body.city || (area === 'Sukhumvit' ? 'Bangkok' : area)).trim();

      await db.execute({
        sql: `INSERT INTO branches (
                id, slug, name, branch_name, city, area, address, lat, lng, hours_text,
                phone, email, line_id, whatsapp_number, photo_url, map_verified,
                coupon_enabled, booking_enabled, visit_fee_thb, fee_rule_with_booking,
                cashier_pin, is_published, created_at, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          id,
          slug,
          String(body.name).trim(),
          String(body.branchName).trim(),
          city,
          area,
          String(body.address).trim(),
          lat,
          lng,
          String(body.hoursText).trim(),
          String(body.phone || '').trim(),
          String(body.lineId || '').trim(),
          String(body.whatsappNumber || '').trim(),
          String(body.photoUrl || '').trim(),
          body.mapVerified ? 1 : 0,
          body.couponEnabled !== false ? 1 : 0,
          body.bookingEnabled !== false ? 1 : 0,
          Number(body.visitFeeThb ?? 150),
          body.feeRuleWithBooking === 'stack_both' ? 'stack_both' : 'one_physical_visit_fee',
          String(body.cashierPin || '').trim(),
          body.isPublished ? 1 : 0,
          nowIso,
          nowIso,
        ],
      });

      return json({ id, slug }, 201);
    }

    const branchMatch = path.match(/^\/api\/admin\/branches\/([^/]+)$/);
    if (method === 'PUT' && branchMatch) {
      const id = decodeURIComponent(branchMatch[1]);
      const body = await readBody<Record<string, unknown>>(request);
      if (!body) return errorJson('Invalid request body.');
      const nowIso = new Date().toISOString();

      await db.execute({
        sql: `UPDATE branches SET
                name = COALESCE(?, name),
                branch_name = COALESCE(?, branch_name),
                city = COALESCE(?, city),
                area = COALESCE(?, area),
                address = COALESCE(?, address),
                lat = COALESCE(?, lat),
                lng = COALESCE(?, lng),
                hours_text = COALESCE(?, hours_text),
                phone = COALESCE(?, phone),
                line_id = COALESCE(?, line_id),
                whatsapp_number = COALESCE(?, whatsapp_number),
                photo_url = COALESCE(?, photo_url),
                map_verified = COALESCE(?, map_verified),
                coupon_enabled = COALESCE(?, coupon_enabled),
                booking_enabled = COALESCE(?, booking_enabled),
                visit_fee_thb = COALESCE(?, visit_fee_thb),
                fee_rule_with_booking = COALESCE(?, fee_rule_with_booking),
                cashier_pin = COALESCE(?, cashier_pin),
                is_published = COALESCE(?, is_published),
                updated_at = ?
              WHERE id = ?`,
        args: [
          body.name != null ? String(body.name) : null,
          body.branchName != null ? String(body.branchName) : null,
          body.city != null ? String(body.city) : null,
          body.area != null ? String(body.area) : null,
          body.address != null ? String(body.address) : null,
          body.lat != null ? Number(body.lat) : null,
          body.lng != null ? Number(body.lng) : null,
          body.hoursText != null ? String(body.hoursText) : null,
          body.phone != null ? String(body.phone) : null,
          body.lineId != null ? String(body.lineId) : null,
          body.whatsappNumber != null ? String(body.whatsappNumber) : null,
          body.photoUrl != null ? String(body.photoUrl) : null,
          body.mapVerified != null ? (body.mapVerified ? 1 : 0) : null,
          body.couponEnabled != null ? (body.couponEnabled ? 1 : 0) : null,
          body.bookingEnabled != null ? (body.bookingEnabled ? 1 : 0) : null,
          body.visitFeeThb != null ? Number(body.visitFeeThb) : null,
          body.feeRuleWithBooking != null ? String(body.feeRuleWithBooking) : null,
          body.cashierPin != null ? String(body.cashierPin).trim() : null,
          body.isPublished != null ? (body.isPublished ? 1 : 0) : null,
          nowIso,
          id,
        ],
      });

      return json({ ok: true });
    }

    if (method === 'DELETE' && branchMatch) {
      const id = decodeURIComponent(branchMatch[1]);
      await db.execute({ sql: `DELETE FROM branches WHERE id = ?`, args: [id] });
      return json({ ok: true });
    }

    if (method === 'POST' && path === '/api/admin/reference-rates/refresh') {
      const result = await getOrRefreshReferenceRates(db, env, true, fetchFn);
      return json(result);
    }

    if (method === 'POST' && path === '/api/admin/quotes') {
      const body = await readBody<Record<string, unknown>>(request);
      if (!body?.providerName || !body.currency || !body.rateThbPerUnit) {
        return errorJson('providerName, currency, and rateThbPerUnit are required.');
      }
      const rate = Number(body.rateThbPerUnit);
      if (!Number.isFinite(rate) || rate <= 0) {
        return errorJson('rateThbPerUnit must be a positive number.');
      }
      const id = crypto.randomUUID();
      const nowIso = new Date().toISOString();

      await db.execute({
        sql: `INSERT INTO partner_quotes (
                id, provider_type, branch_id, provider_name, currency, denomination_tier,
                transfer_route, rate_thb_per_unit, fixed_fee_source, percent_fee, fixed_fee_thb,
                min_amount, max_amount, updated_at, expires_at, is_active, notes
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
        args: [
          id,
          body.providerType === 'bank' ? 'bank' : 'shop',
          body.branchId ? String(body.branchId) : null,
          String(body.providerName).trim(),
          parseCurrency(String(body.currency)),
          String(body.denominationTier || 'any'),
          String(body.transferRoute || (body.providerType === 'bank' ? 'bank_counter' : 'cash_counter')),
          rate,
          Number(body.fixedFeeSource || 0),
          Number(body.percentFee || 0),
          Number(body.fixedFeeThb || 0),
          body.minAmount != null && body.minAmount !== '' ? Number(body.minAmount) : null,
          body.maxAmount != null && body.maxAmount !== '' ? Number(body.maxAmount) : null,
          nowIso,
          body.expiresAt ? String(body.expiresAt) : null,
          String(body.notes || ''),
        ],
      });

      return json({ id }, 201);
    }

    const quoteMatch = path.match(/^\/api\/admin\/quotes\/([^/]+)$/);
    if (method === 'PUT' && quoteMatch) {
      const id = decodeURIComponent(quoteMatch[1]);
      const body = await readBody<Record<string, unknown>>(request);
      if (!body) return errorJson('Invalid body.');

      await db.execute({
        sql: `UPDATE partner_quotes SET
                rate_thb_per_unit = COALESCE(?, rate_thb_per_unit),
                fixed_fee_source = COALESCE(?, fixed_fee_source),
                percent_fee = COALESCE(?, percent_fee),
                fixed_fee_thb = COALESCE(?, fixed_fee_thb),
                is_active = COALESCE(?, is_active),
                notes = COALESCE(?, notes),
                updated_at = ?
              WHERE id = ?`,
        args: [
          body.rateThbPerUnit != null ? Number(body.rateThbPerUnit) : null,
          body.fixedFeeSource != null ? Number(body.fixedFeeSource) : null,
          body.percentFee != null ? Number(body.percentFee) : null,
          body.fixedFeeThb != null ? Number(body.fixedFeeThb) : null,
          body.isActive != null ? (body.isActive ? 1 : 0) : null,
          body.notes != null ? String(body.notes) : null,
          new Date().toISOString(),
          id,
        ],
      });
      return json({ ok: true });
    }

    if (method === 'DELETE' && quoteMatch) {
      const id = decodeURIComponent(quoteMatch[1]);
      await db.execute({ sql: `DELETE FROM partner_quotes WHERE id = ?`, args: [id] });
      return json({ ok: true });
    }

    if (method === 'POST' && path === '/api/admin/offers') {
      const body = await readBody<Record<string, unknown>>(request);
      if (!body?.providerName || !body.currency || !body.rateThbPerUnit || !body.affiliateUrl) {
        return errorJson('providerName, currency, rateThbPerUnit, and affiliateUrl are required.');
      }
      const safeUrl = sanitizeExternalUrl(String(body.affiliateUrl));
      if (!safeUrl) {
        return errorJson('affiliateUrl must be a valid https:// or http:// URL.');
      }

      const id = crypto.randomUUID();
      const nowIso = new Date().toISOString();
      const currency = parseCurrency(String(body.currency));
      const slug = `${slugify(String(body.slug || body.providerName))}-${id.slice(0, 4)}`;

      await db.execute({
        sql: `INSERT INTO offers (
                id, provider_name, slug, currency, transfer_route, rate_thb_per_unit,
                fixed_fee_source, percent_fee, fixed_fee_thb, min_amount, max_amount,
                delivery_speed, affiliate_url, disclosure_text, payout_model, commission_value,
                updated_at, expires_at, is_active
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        args: [
          id,
          String(body.providerName).trim(),
          slug,
          currency,
          String(body.transferRoute || 'bank_transfer'),
          Number(body.rateThbPerUnit),
          Number(body.fixedFeeSource || 0),
          Number(body.percentFee || 0),
          Number(body.fixedFeeThb || 0),
          body.minAmount != null && body.minAmount !== '' ? Number(body.minAmount) : null,
          body.maxAmount != null && body.maxAmount !== '' ? Number(body.maxAmount) : null,
          String(body.deliverySpeed || 'Same day'),
          safeUrl,
          String(
            body.disclosureText ||
              'Affiliate link: Thai Exchange Guide may earn a partner commission at no extra cost to you.'
          ),
          body.payoutModel === 'percent_of_amount' ? 'percent_of_amount' : 'fixed_thb',
          Number(body.commissionValue || 0),
          nowIso,
          body.expiresAt ? String(body.expiresAt) : null,
        ],
      });

      return json({ id }, 201);
    }

    const offerMatch = path.match(/^\/api\/admin\/offers\/([^/]+)$/);
    if (method === 'PUT' && offerMatch) {
      const id = decodeURIComponent(offerMatch[1]);
      const body = await readBody<Record<string, unknown>>(request);
      if (!body) return errorJson('Invalid body.');

      const safeUrl = body.affiliateUrl ? sanitizeExternalUrl(String(body.affiliateUrl)) : null;
      if (body.affiliateUrl && !safeUrl) {
        return errorJson('Invalid affiliateUrl.');
      }

      await db.execute({
        sql: `UPDATE offers SET
                provider_name = COALESCE(?, provider_name),
                rate_thb_per_unit = COALESCE(?, rate_thb_per_unit),
                fixed_fee_source = COALESCE(?, fixed_fee_source),
                percent_fee = COALESCE(?, percent_fee),
                fixed_fee_thb = COALESCE(?, fixed_fee_thb),
                affiliate_url = COALESCE(?, affiliate_url),
                commission_value = COALESCE(?, commission_value),
                is_active = COALESCE(?, is_active),
                updated_at = ?
              WHERE id = ?`,
        args: [
          body.providerName != null ? String(body.providerName) : null,
          body.rateThbPerUnit != null ? Number(body.rateThbPerUnit) : null,
          body.fixedFeeSource != null ? Number(body.fixedFeeSource) : null,
          body.percentFee != null ? Number(body.percentFee) : null,
          body.fixedFeeThb != null ? Number(body.fixedFeeThb) : null,
          safeUrl,
          body.commissionValue != null ? Number(body.commissionValue) : null,
          body.isActive != null ? (body.isActive ? 1 : 0) : null,
          new Date().toISOString(),
          id,
        ],
      });
      return json({ ok: true });
    }

    if (method === 'DELETE' && offerMatch) {
      const id = decodeURIComponent(offerMatch[1]);
      await db.execute({ sql: `DELETE FROM offers WHERE id = ?`, args: [id] });
      return json({ ok: true });
    }

    if (method === 'POST' && path === '/api/admin/coupons') {
      const body = await readBody<Record<string, unknown>>(request);
      if (!body?.branchId || !body.title || !body.benefitText || !body.expiresAt) {
        return errorJson('branchId, title, benefitText, and expiresAt are required.');
      }
      const id = crypto.randomUUID();
      await db.execute({
        sql: `INSERT INTO coupons (id, branch_id, title, benefit_text, min_amount, expires_at, commission_thb, fee_rule_with_booking, is_active, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
        args: [
          id,
          String(body.branchId),
          String(body.title).trim(),
          String(body.benefitText).trim(),
          Number(body.minAmount || 0),
          String(body.expiresAt),
          Number(body.commissionThb ?? 100),
          body.feeRuleWithBooking === 'stack_both' ? 'stack_both' : 'one_physical_visit_fee',
          new Date().toISOString(),
        ],
      });
      return json({ id }, 201);
    }

    const couponAdminMatch = path.match(/^\/api\/admin\/coupons\/([^/]+)$/);
    if (method === 'PUT' && couponAdminMatch) {
      const id = decodeURIComponent(couponAdminMatch[1]);
      const body = await readBody<{ isActive?: boolean }>(request);
      await db.execute({
        sql: `UPDATE coupons SET is_active = COALESCE(?, is_active) WHERE id = ?`,
        args: [body?.isActive != null ? (body.isActive ? 1 : 0) : null, id],
      });
      return json({ ok: true });
    }

    const adminBookingActionMatch = path.match(/^\/api\/admin\/bookings\/([^/]+)\/(confirm|visit|cancel)$/);
    if (method === 'POST' && adminBookingActionMatch) {
      const bookingId = decodeURIComponent(adminBookingActionMatch[1]);
      const action = adminBookingActionMatch[2];
      return handleBookingStateTransition(db, bookingId, action, request, null);
    }

    const referralReconcileMatch = path.match(/^\/api\/admin\/referrals\/([^/]+)\/reconcile$/);
    if (method === 'POST' && referralReconcileMatch) {
      const referralId = decodeURIComponent(referralReconcileMatch[1]);
      const body = await readBody<{
        partnerReference?: string;
        earnedCommissionThb?: number;
        status?: 'converted' | 'rejected';
        notes?: string;
      }>(request);

      if (!body?.partnerReference || !body.partnerReference.trim()) {
        return errorJson('A unique partnerReference is required to reconcile.');
      }

      const refRes = await db.execute({
        sql: `SELECT * FROM referrals WHERE id = ? LIMIT 1`,
        args: [referralId],
      });
      if (refRes.rows.length === 0) return errorJson('Referral record not found.', 404);
      const refRow = refRes.rows[0];

      const dupCheck = await db.execute({
        sql: `SELECT id FROM referrals WHERE partner_reference = ? AND id != ? LIMIT 1`,
        args: [body.partnerReference.trim(), referralId],
      });
      if (dupCheck.rows.length > 0) {
        return errorJson('That partnerReference has already been reconciled to another referral.', 409);
      }

      const status = body.status === 'rejected' ? 'rejected' : 'converted';
      const commissionThb = status === 'converted' ? Math.max(0, Number(body.earnedCommissionThb || 0)) : 0;
      const now = new Date();
      const nowIso = now.toISOString();

      await db.execute({
        sql: `UPDATE referrals SET status = ?, partner_reference = ?, earned_commission_thb = ?, converted_at = ?, reconciliation_notes = ? WHERE id = ?`,
        args: [
          status,
          body.partnerReference.trim(),
          commissionThb,
          nowIso,
          (body.notes || '').slice(0, 240),
          referralId,
        ],
      });

      if (status === 'converted' && commissionThb > 0) {
        await db.execute({
          sql: `INSERT OR IGNORE INTO commission_records (
                  id, source_type, source_id, partner_type, branch_id, partner_name,
                  referral_id, commission_thb, term_snapshot_json, status,
                  earned_at, earned_at_bkk, earned_month_bkk
                ) VALUES (?, 'affiliate_conversion', ?, 'online', NULL, ?, ?, ?, ?, 'due', ?, ?, ?)`,
          args: [
            crypto.randomUUID(),
            referralId,
            String(refRow.provider_name),
            referralId,
            commissionThb,
            JSON.stringify({
              source: 'affiliate_conversion',
              clickId: String(refRow.click_id),
              partnerReference: body.partnerReference.trim(),
              commissionThb,
            }),
            nowIso,
            getBangkokDateString(now),
            getBangkokMonthString(now),
          ],
        });
      }

      return json({ ok: true, status, earnedCommissionThb: commissionThb });
    }

    if (method === 'POST' && path === '/api/admin/sponsorships') {
      const body = await readBody<{
        branchId?: string;
        placementArea?: string;
        startDate?: string;
        endDate?: string;
        monthlyPriceThb?: number;
        paymentStatus?: 'pending' | 'paid' | 'overdue';
      }>(request);

      if (!body?.branchId || !body.placementArea || !body.startDate || !body.endDate) {
        return errorJson('branchId, placementArea, startDate, and endDate are required.');
      }

      const branchRes = await db.execute({
        sql: `SELECT id, name, branch_name FROM branches WHERE id = ? LIMIT 1`,
        args: [body.branchId],
      });
      if (branchRes.rows.length === 0) return errorJson('Branch not found.', 404);
      const br = branchRes.rows[0];

      const id = crypto.randomUUID();
      const price = Math.max(0, Number(body.monthlyPriceThb ?? 3500));
      const payStatus = ['pending', 'paid', 'overdue'].includes(String(body.paymentStatus))
        ? String(body.paymentStatus)
        : 'pending';
      const now = new Date();
      const nowIso = now.toISOString();

      await db.execute({
        sql: `INSERT INTO sponsorships (id, branch_id, placement_area, start_date, end_date, monthly_price_thb, payment_status, is_active, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`,
        args: [
          id,
          body.branchId,
          body.placementArea,
          body.startDate,
          body.endDate,
          price,
          payStatus,
          nowIso,
        ],
      });

      if (price > 0) {
        const monthBkk = body.startDate.slice(0, 7);
        await db.execute({
          sql: `INSERT OR IGNORE INTO commission_records (
                  id, source_type, source_id, partner_type, branch_id, partner_name,
                  sponsorship_id, commission_thb, term_snapshot_json, status,
                  earned_at, earned_at_bkk, earned_month_bkk
                ) VALUES (?, 'sponsorship', ?, 'branch', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [
            crypto.randomUUID(),
            id,
            body.branchId,
            `${String(br.name)} — ${String(br.branch_name)}`,
            id,
            price,
            JSON.stringify({
              source: 'sponsorship',
              placementArea: body.placementArea,
              startDate: body.startDate,
              endDate: body.endDate,
              monthlyPriceThb: price,
            }),
            payStatus === 'paid' ? 'paid' : 'due',
            nowIso,
            body.startDate,
            monthBkk,
          ],
        });
      }

      return json({ id }, 201);
    }

    const sponsorMatch = path.match(/^\/api\/admin\/sponsorships\/([^/]+)$/);
    if (method === 'PUT' && sponsorMatch) {
      const id = decodeURIComponent(sponsorMatch[1]);
      const body = await readBody<{ paymentStatus?: string; isActive?: boolean }>(request);
      await db.execute({
        sql: `UPDATE sponsorships SET
                payment_status = COALESCE(?, payment_status),
                is_active = COALESCE(?, is_active)
              WHERE id = ?`,
        args: [
          body?.paymentStatus || null,
          body?.isActive != null ? (body.isActive ? 1 : 0) : null,
          id,
        ],
      });
      if (body?.paymentStatus === 'paid') {
        await db.execute({
          sql: `UPDATE commission_records SET status = 'paid' WHERE sponsorship_id = ?`,
          args: [id],
        });
      } else if (body?.paymentStatus === 'pending') {
        await db.execute({
          sql: `UPDATE commission_records SET status = 'due' WHERE sponsorship_id = ?`,
          args: [id],
        });
      }
      return json({ ok: true });
    }

    if (method === 'DELETE' && sponsorMatch) {
      const id = decodeURIComponent(sponsorMatch[1]);
      await db.execute({ sql: `DELETE FROM sponsorships WHERE id = ?`, args: [id] });
      return json({ ok: true });
    }

    if (method === 'POST' && path === '/api/admin/settlements') {
      const body = await readBody<{
        partnerType?: 'branch' | 'online';
        branchId?: string | null;
        partnerName?: string;
        periodMonthBkk?: string;
        amountPaidThb?: number;
        paymentReference?: string;
        notes?: string;
      }>(request);

      if (!body?.partnerName || !body.periodMonthBkk || !body.amountPaidThb || !body.paymentReference) {
        return errorJson('partnerName, periodMonthBkk, amountPaidThb, and paymentReference are required.');
      }

      const id = crypto.randomUUID();
      const nowIso = new Date().toISOString();

      await db.execute({
        sql: `INSERT INTO settlements (id, partner_type, branch_id, partner_name, period_month_bkk, amount_paid_thb, payment_reference, paid_at, notes, recorded_by_staff_id)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
        args: [
          id,
          body.partnerType === 'online' ? 'online' : 'branch',
          body.branchId || null,
          body.partnerName.trim(),
          body.periodMonthBkk.trim(),
          Number(body.amountPaidThb),
          body.paymentReference.trim(),
          nowIso,
          (body.notes || '').slice(0, 240),
        ],
      });

      await db.execute({
        sql: `UPDATE commission_records SET status = 'paid', settlement_id = ?
              WHERE partner_name = ? AND earned_month_bkk = ? AND status = 'due'`,
        args: [id, body.partnerName.trim(), body.periodMonthBkk.trim()],
      });

      return json({ id }, 201);
    }

    if (method === 'GET' && path === '/api/admin/reports/monthly') {
      const month = url.searchParams.get('month') || getBangkokMonthString();
      const format = url.searchParams.get('format') || 'json';

      const [
        branchesRes,
        offersRes,
        issuedCouponsRes,
        bookingsRes,
        referralsRes,
        sponsorshipsRes,
        commissionsRes,
        settlementsRes,
      ] = await Promise.all([
        db.execute(`SELECT id, name, branch_name FROM branches`),
        db.execute(`SELECT DISTINCT provider_name FROM offers`),
        db.execute(`SELECT branch_id, status, claimed_at, redeemed_at FROM issued_coupons`),
        db.execute(`SELECT branch_id, status, created_at, visited_at FROM bookings`),
        db.execute(`SELECT provider_name, status, clicked_at, converted_at FROM referrals`),
        db.execute(`SELECT branch_id, start_date, monthly_price_thb FROM sponsorships WHERE is_active = 1`),
        db.execute({ sql: `SELECT * FROM commission_records WHERE earned_month_bkk = ?`, args: [month] }),
        db.execute({ sql: `SELECT * FROM settlements WHERE period_month_bkk = ?`, args: [month] }),
      ]);

      interface ReportRow {
        partnerName: string;
        partnerType: 'branch' | 'online';
        branchId: string | null;
        couponsClaimed: number;
        couponsRedeemed: number;
        bookingsCount: number;
        completedVisits: number;
        affiliateClicks: number;
        confirmedConversions: number;
        sponsorshipChargesThb: number;
        commissionDueThb: number;
        amountPaidThb: number;
      }

      const map = new Map<string, ReportRow>();
      const branchIdToName = new Map<string, string>();

      const ensurePartner = (name: string, type: 'branch' | 'online', branchId: string | null) => {
        if (!map.has(name)) {
          map.set(name, {
            partnerName: name,
            partnerType: type,
            branchId,
            couponsClaimed: 0,
            couponsRedeemed: 0,
            bookingsCount: 0,
            completedVisits: 0,
            affiliateClicks: 0,
            confirmedConversions: 0,
            sponsorshipChargesThb: 0,
            commissionDueThb: 0,
            amountPaidThb: 0,
          });
        }
        return map.get(name)!;
      };

      for (const b of branchesRes.rows) {
        const name = `${String(b.name)} — ${String(b.branch_name)}`;
        branchIdToName.set(String(b.id), name);
        ensurePartner(name, 'branch', String(b.id));
      }

      for (const o of offersRes.rows) {
        ensurePartner(String(o.provider_name), 'online', null);
      }

      for (const ic of issuedCouponsRes.rows) {
        const name = branchIdToName.get(String(ic.branch_id));
        if (!name) continue;
        const row = ensurePartner(name, 'branch', String(ic.branch_id));
        if (getBangkokMonthString(new Date(String(ic.claimed_at))) === month) {
          row.couponsClaimed += 1;
        }
        if (ic.redeemed_at && getBangkokMonthString(new Date(String(ic.redeemed_at))) === month) {
          row.couponsRedeemed += 1;
        }
      }

      for (const bk of bookingsRes.rows) {
        const name = branchIdToName.get(String(bk.branch_id));
        if (!name) continue;
        const row = ensurePartner(name, 'branch', String(bk.branch_id));
        if (getBangkokMonthString(new Date(String(bk.created_at))) === month) {
          row.bookingsCount += 1;
        }
        if (bk.status === 'Visited' && bk.visited_at && getBangkokMonthString(new Date(String(bk.visited_at))) === month) {
          row.completedVisits += 1;
        }
      }

      for (const rf of referralsRes.rows) {
        const row = ensurePartner(String(rf.provider_name), 'online', null);
        if (getBangkokMonthString(new Date(String(rf.clicked_at))) === month) {
          row.affiliateClicks += 1;
        }
        if (rf.status === 'converted' && rf.converted_at && getBangkokMonthString(new Date(String(rf.converted_at))) === month) {
          row.confirmedConversions += 1;
        }
      }

      for (const sp of sponsorshipsRes.rows) {
        if (String(sp.start_date).slice(0, 7) === month) {
          const name = branchIdToName.get(String(sp.branch_id));
          if (!name) continue;
          const row = ensurePartner(name, 'branch', String(sp.branch_id));
          row.sponsorshipChargesThb += Number(sp.monthly_price_thb || 0);
        }
      }

      for (const cm of commissionsRes.rows) {
        const pName = String(cm.partner_name);
        const pType = String(cm.partner_type) === 'online' ? 'online' : 'branch';
        const row = ensurePartner(pName, pType, cm.branch_id ? String(cm.branch_id) : null);
        if (String(cm.status) === 'due') {
          row.commissionDueThb += Number(cm.commission_thb || 0);
        }
      }

      for (const st of settlementsRes.rows) {
        const pName = String(st.partner_name);
        const pType = String(st.partner_type) === 'online' ? 'online' : 'branch';
        const row = ensurePartner(pName, pType, st.branch_id ? String(st.branch_id) : null);
        row.amountPaidThb += Number(st.amount_paid_thb || 0);
      }

      const rows = Array.from(map.values()).sort((a, b) => a.partnerName.localeCompare(b.partnerName));

      if (format === 'csv') {
        const headers = [
          'Month (Asia/Bangkok)',
          'Partner',
          'Type',
          'Coupons Claimed',
          'Coupons Redeemed',
          'Bookings',
          'Completed Visits',
          'Affiliate Clicks',
          'Confirmed Conversions',
          'Sponsorship Charges (THB)',
          'Commission Due (THB)',
          'Amount Paid (THB)',
        ];
        const lines = [
          headers.map(csvCell).join(','),
          ...rows.map((r) =>
            [
              month,
              r.partnerName,
              r.partnerType,
              r.couponsClaimed,
              r.couponsRedeemed,
              r.bookingsCount,
              r.completedVisits,
              r.affiliateClicks,
              r.confirmedConversions,
              r.sponsorshipChargesThb,
              r.commissionDueThb,
              r.amountPaidThb,
            ]
              .map(csvCell)
              .join(',')
          ),
        ];

        return new Response(lines.join('\n'), {
          status: 200,
          headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': `attachment; filename="thaiexchangeguide-report-${month}.csv"`,
          },
        });
      }

      return json({ month, rows });
    }

    return errorJson('Admin endpoint not found.', 404);
  }

  return errorJson('API endpoint not found.', 404);
}

async function handleBookingStateTransition(
  db: DbClient,
  bookingId: string,
  action: string,
  request: Request,
  scopedBranchId: string | null
): Promise<Response> {
  const bookingRes = await db.execute({
    sql: `SELECT b.*, br.name as branch_name, br.branch_name as branch_sub
          FROM bookings b JOIN branches br ON br.id = b.branch_id
          WHERE b.id = ? LIMIT 1`,
    args: [bookingId],
  });
  if (bookingRes.rows.length === 0) {
    return errorJson('Booking not found.', 404);
  }
  const booking = bookingRes.rows[0];
  const branchId = String(booking.branch_id);

  if (scopedBranchId && branchId !== scopedBranchId) {
    return errorJson('Access denied: booking belongs to another branch.', 403);
  }

  if (action === 'confirm') {
    const body = await readBody<{
      confirmedRate?: number;
      confirmedAmount?: number;
      rateLockExpiresAt?: string;
    }>(request);
    const rate = Number(body?.confirmedRate);
    const amount = Number(body?.confirmedAmount ?? booking.amount);
    const lockExpires = body?.rateLockExpiresAt || new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString();

    if (!Number.isFinite(rate) || rate <= 0 || !Number.isFinite(amount) || amount <= 0) {
      return errorJson('Confirmed rate and amount must be positive numbers.');
    }

    await db.execute({
      sql: `UPDATE bookings SET status = 'Confirmed', confirmed_rate = ?, confirmed_amount = ?, rate_lock_expires_at = ?, updated_at = ? WHERE id = ?`,
      args: [rate, amount, lockExpires, new Date().toISOString(), bookingId],
    });
    return json({ ok: true, status: 'Confirmed', confirmedRate: rate, confirmedAmount: amount, rateLockExpiresAt: lockExpires });
  }

  if (action === 'visit') {
    if (String(booking.status) === 'Cancelled' || String(booking.status) === 'Expired') {
      return errorJson(`Cannot mark a ${String(booking.status)} booking as visited.`, 409);
    }

    const now = new Date();
    const nowIso = now.toISOString();

    const upd = await db.execute({
      sql: `UPDATE bookings SET status = 'Visited', visited_at = ?, visited_by_staff_id = NULL, updated_at = ?
            WHERE id = ? AND status IN ('Pending', 'Confirmed')`,
      args: [nowIso, nowIso, bookingId],
    });
    if (upd.rowsAffected !== 1) {
      return errorJson('Booking was already marked visited.', 409);
    }

    const feeRule = String(booking.fee_rule_snapshot || 'one_physical_visit_fee');
    let skipBecauseCouponRecorded = false;
    if (feeRule === 'one_physical_visit_fee' && booking.issued_coupon_id) {
      const couponComm = await db.execute({
        sql: `SELECT id FROM commission_records WHERE source_type = 'coupon_redemption' AND issued_coupon_id = ? LIMIT 1`,
        args: [String(booking.issued_coupon_id)],
      });
      if (couponComm.rows.length > 0) {
        skipBecauseCouponRecorded = true;
      }
    }

    const visitFee = Number(booking.visit_fee_thb_snapshot || 0);
    let commissionRecordedThb = 0;
    if (!skipBecauseCouponRecorded && visitFee > 0) {
      const partnerName = `${String(booking.branch_name)} — ${String(booking.branch_sub)}`;
      await db.execute({
        sql: `INSERT OR IGNORE INTO commission_records (
                id, source_type, source_id, partner_type, branch_id, partner_name,
                booking_id, issued_coupon_id, commission_thb, term_snapshot_json,
                status, earned_at, earned_at_bkk, earned_month_bkk
              ) VALUES (?, 'booking_visit', ?, 'branch', ?, ?, ?, ?, ?, ?, 'due', ?, ?, ?)`,
        args: [
          crypto.randomUUID(),
          bookingId,
          branchId,
          partnerName,
          bookingId,
          booking.issued_coupon_id ? String(booking.issued_coupon_id) : null,
          visitFee,
          JSON.stringify({
            source: 'booking_visit',
            bookingRef: String(booking.booking_ref),
            currency: String(booking.currency),
            amount: Number(booking.amount),
            feeRule,
            visitFeeThb: visitFee,
          }),
          nowIso,
          getBangkokDateString(now),
          getBangkokMonthString(now),
        ],
      });
      commissionRecordedThb = visitFee;
    }

    return json({
      ok: true,
      status: 'Visited',
      commissionRecordedThb,
      feeRuleApplied: skipBecauseCouponRecorded ? 'covered_by_coupon_fee' : 'visit_fee_recorded',
    });
  }

  if (action === 'cancel') {
    await db.execute({
      sql: `UPDATE bookings SET status = 'Cancelled', updated_at = ? WHERE id = ?`,
      args: [new Date().toISOString(), bookingId],
    });
    return json({ ok: true, status: 'Cancelled' });
  }

  return errorJson('Unknown booking action.', 400);
}
