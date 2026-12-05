import { createClient } from '@libsql/client';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { handleApiRequest } from '../functions/lib/api-router.ts';
import { hashPasswordPbkdf2, sha256Hex } from '../functions/lib/auth.ts';
import { fetchFromFxProvider } from '../functions/lib/fx-provider.ts';
import { DbClient, Env } from '../functions/lib/types.ts';
import { seedPreviewDatabase } from '../server/preview-seed.ts';
import {
  buildGoogleMapsDirectionsUrl,
  calculateCustomerPayout,
  evaluateAndRankQuotes,
  normalizeRateToThbPerUnit,
} from '../src/shared/fx.ts';
import { PartnerQuote } from '../src/shared/types.ts';

async function createTestDb(): Promise<DbClient> {
  const client = createClient({ url: 'file::memory:' });
  const migrationSql = fs.readFileSync(
    path.resolve(process.cwd(), 'migrations/0001_initial.sql'),
    'utf8'
  );
  await client.executeMultiple(migrationSql);
  const db: DbClient = {
    execute: async (stmt) => {
      const res = await client.execute(stmt as Parameters<typeof client.execute>[0]);
      return {
        rows: res.rows as unknown as Record<string, unknown>[],
        rowsAffected: res.rowsAffected,
      };
    },
    batch: async (stmts, mode = 'write') => {
      const results = await client.batch(stmts, mode);
      return results.map((res) => ({
        rows: res.rows as unknown as Record<string, unknown>[],
        rowsAffected: res.rowsAffected,
      }));
    },
  };
  await seedPreviewDatabase(db);
  return db;
}

const TEST_ENV: Env = {
  ADMIN_PASSWORD: 'test-owner-password-123',
  FX_API_KEY: 'test-fx-key',
  R2_PUBLIC_URL: 'https://img.thaiexchangeguide.com/',
};

function extractCookieValue(setCookieHeader: string | null): string {
  assert.ok(setCookieHeader, 'Expected Set-Cookie header');
  return setCookieHeader.split(';')[0];
}

test('FX normalization inverts ExchangeRate-API THB quotes and compares 3,430 vs 3,500 THB cleanly', async () => {
  const thbPerUsd = normalizeRateToThbPerUnit(0.0285714286, 'THB', 'USD');
  assert.ok(Math.abs(thbPerUsd - 35) < 0.001);

  const mockFxFetch: typeof fetch = async (input) => {
    const url = String(input);
    assert.ok(url.startsWith('https://v6.exchangerate-api.com/v6/test-fx-key/latest/THB'));
    return new Response(
      JSON.stringify({
        result: 'success',
        time_last_update_unix: 1700000000,
        time_next_update_unix: 1700086400,
        conversion_rates: {
          USD: 0.0285714286,
          EUR: 0.0265,
          GBP: 0.0225,
          BDT: 3.42,
          INR: 2.41,
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  const fetched = await fetchFromFxProvider(TEST_ENV, mockFxFetch);
  assert.equal(fetched.ok, true);
  if (fetched.ok) {
    assert.equal(fetched.providerName, 'ExchangeRate-API');
    assert.ok(Math.abs(normalizeRateToThbPerUnit(fetched.rates.USD, 'THB', 'USD') - 35) < 0.01);
  }

  const withFee = calculateCustomerPayout({
    budget: 100,
    rateThbPerUnit: 35,
    fixedFeeSource: 2,
  });
  assert.equal(withFee.thbReceived, 3430);

  const feeFree = calculateCustomerPayout({
    budget: 100,
    rateThbPerUnit: 35,
    fixedFeeSource: 0,
  });
  assert.equal(feeFree.thbReceived, 3500);

  const nowIso = new Date().toISOString();
  const quotes: PartnerQuote[] = [
    {
      id: 'q-fee',
      providerType: 'bank',
      branchId: null,
      providerName: 'Bank Counter',
      currency: 'USD',
      denominationTier: 'any',
      transferRoute: 'bank_counter',
      rateThbPerUnit: 35,
      fixedFeeSource: 2,
      percentFee: 0,
      fixedFeeThb: 0,
      minAmount: null,
      maxAmount: null,
      updatedAt: nowIso,
      expiresAt: null,
      isActive: true,
      notes: '',
    },
    {
      id: 'q-free',
      providerType: 'shop',
      branchId: 'b1',
      providerName: 'Fee-Free Shop',
      currency: 'USD',
      denominationTier: 'any',
      transferRoute: 'cash_counter',
      rateThbPerUnit: 35,
      fixedFeeSource: 0,
      percentFee: 0,
      fixedFeeThb: 0,
      minAmount: null,
      maxAmount: null,
      updatedAt: nowIso,
      expiresAt: null,
      isActive: true,
      notes: '',
    },
    {
      id: 'q-stale',
      providerType: 'shop',
      branchId: 'b2',
      providerName: 'Stale Shop',
      currency: 'USD',
      denominationTier: 'any',
      transferRoute: 'cash_counter',
      rateThbPerUnit: 39,
      fixedFeeSource: 0,
      percentFee: 0,
      fixedFeeThb: 0,
      minAmount: null,
      maxAmount: null,
      updatedAt: '2020-01-01T00:00:00.000Z',
      expiresAt: '2020-01-02T00:00:00.000Z',
      isActive: true,
      notes: '',
    },
  ];

  const ranked = evaluateAndRankQuotes(quotes, { currency: 'USD', amount: 100 });
  assert.equal(ranked[0].item.providerName, 'Fee-Free Shop');
  assert.equal(ranked[0].isBestRate, true);
  assert.equal(ranked[0].thbReceived, 3500);
  assert.equal(ranked[0].comparisonDiffThb, 70);
  assert.equal(ranked[0].comparisonTargetName, 'Bank Counter');

  const staleEntry = ranked.find((r) => r.item.id === 'q-stale');
  assert.equal(staleEntry?.isBestRate, false);
  assert.equal(staleEntry?.isStale, true);
});

test('Visitor without GPS can filter branches by city/area and generate Google Maps directions', async () => {
  const db = await createTestDb();
  const res = await handleApiRequest(
    new Request('http://localhost/api/shops?area=Bangkok&currency=USD'),
    TEST_ENV,
    db,
    { isLocalPreview: true }
  );
  assert.equal(res.status, 200);
  const data = (await res.json()) as {
    branches: Array<{ name: string; lat: number; lng: number; address: string }>;
  };
  assert.ok(data.branches.length >= 1);
  const directions = buildGoogleMapsDirectionsUrl(
    data.branches[0].lat,
    data.branches[0].lng,
    data.branches[0].address
  );
  assert.ok(directions.startsWith('https://www.google.com/maps/dir/?api=1&destination='));
});

test('Admin authentication sets HttpOnly; Secure; SameSite=Strict cookie and blocks unauthorized requests', async () => {
  const db = await createTestDb();

  // Bad password -> 401
  const badLogin = await handleApiRequest(
    new Request('http://localhost/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'wrong-password' }),
    }),
    TEST_ENV,
    db
  );
  assert.equal(badLogin.status, 401);

  // Missing ADMIN_PASSWORD in production -> 503
  const prodMissingEnv = await handleApiRequest(
    new Request('http://localhost/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'anything' }),
    }),
    {},
    db,
    { isLocalPreview: false }
  );
  assert.equal(prodMissingEnv.status, 503);

  // Valid login
  const goodLogin = await handleApiRequest(
    new Request('http://localhost/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: TEST_ENV.ADMIN_PASSWORD }),
    }),
    TEST_ENV,
    db
  );
  assert.equal(goodLogin.status, 200);
  const setCookie = goodLogin.headers.get('Set-Cookie');
  assert.ok(setCookie?.includes('HttpOnly'));
  assert.ok(setCookie?.includes('Secure'));
  assert.ok(setCookie?.includes('SameSite=Strict'));

  const cookiePair = extractCookieValue(setCookie);
  const overviewRes = await handleApiRequest(
    new Request('http://localhost/api/admin/overview', {
      headers: { Cookie: cookiePair },
    }),
    TEST_ENV,
    db
  );
  assert.equal(overviewRes.status, 200);

  // Unauthenticated admin read fails closed
  const unauthRes = await handleApiRequest(
    new Request('http://localhost/api/admin/overview'),
    TEST_ENV,
    db
  );
  assert.equal(unauthRes.status, 401);
});

test('R2 upload enforces < 70 KB limit, stores immutable WebP under shops/, and returns R2_PUBLIC_URL', async () => {
  const db = await createTestDb();

  const loginRes = await handleApiRequest(
    new Request('http://localhost/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: TEST_ENV.ADMIN_PASSWORD }),
    }),
    TEST_ENV,
    db
  );
  const adminCookie = extractCookieValue(loginRes.headers.get('Set-Cookie'));

  const putCalls: Array<{
    key: string;
    byteLength: number;
    contentType?: string;
    cacheControl?: string;
  }> = [];

  const r2Env: Env = {
    ...TEST_ENV,
    IMAGES_BUCKET: {
      put: async (key, value, options) => {
        const len = value instanceof ArrayBuffer ? value.byteLength : 0;
        putCalls.push({
          key,
          byteLength: len,
          contentType: options?.httpMetadata?.contentType,
          cacheControl: options?.httpMetadata?.cacheControl,
        });
      },
    },
  };

  // Without IMAGES_BUCKET binding -> 503
  const missingBucketForm = new FormData();
  missingBucketForm.append('file', new File([new Uint8Array(20000)], 'shop.webp', { type: 'image/webp' }));
  const noBucketRes = await handleApiRequest(
    new Request('http://localhost/api/admin/upload', {
      method: 'POST',
      headers: { Cookie: adminCookie },
      body: missingBucketForm,
    }),
    TEST_ENV,
    db
  );
  assert.equal(noBucketRes.status, 503);

  // Reject payload > 70 KB (71,680 bytes)
  const oversized = new FormData();
  oversized.append('file', new File([new Uint8Array(72000)], 'big.webp', { type: 'image/webp' }));
  const rejectRes = await handleApiRequest(
    new Request('http://localhost/api/admin/upload', {
      method: 'POST',
      headers: { Cookie: adminCookie },
      body: oversized,
    }),
    r2Env,
    db
  );
  assert.equal(rejectRes.status, 400);

  // Accept valid < 70 KB WebP upload -> R2 put with immutable cache headers
  const validForm = new FormData();
  validForm.append('file', new File([new Uint8Array(45000)], 'shop.webp', { type: 'image/webp' }));

  const okRes = await handleApiRequest(
    new Request('http://localhost/api/admin/upload', {
      method: 'POST',
      headers: { Cookie: adminCookie },
      body: validForm,
    }),
    r2Env,
    db
  );
  assert.equal(okRes.status, 200);
  const uploadJson = (await okRes.json()) as { url: string; key: string; bytes: number };
  assert.match(uploadJson.key, /^shops\/\d+-[0-9a-f]+\.webp$/);
  assert.equal(uploadJson.url, `https://img.thaiexchangeguide.com/${uploadJson.key}`);
  assert.equal(uploadJson.bytes, 45000);
  assert.equal(putCalls.length, 1);
  assert.equal(putCalls[0].contentType, 'image/webp');
  assert.equal(putCalls[0].cacheControl, 'public, max-age=31536000, immutable');
  assert.equal(putCalls[0].byteLength, 45000);
});

test('Two simultaneous coupon redemption attempts by branch cashier produce exactly one redemption', async () => {
  const db = await createTestDb();
  const claimRes = await handleApiRequest(
    new Request('http://localhost/api/coupons/claim', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ branchId: 'branch-silom' }),
    }),
    TEST_ENV,
    db
  );
  assert.equal(claimRes.status, 201);
  const claimed = (await claimRes.json()) as { code: string; id: string };

  // Sign in as Silom cashier (PIN 1111)
  const partnerLogin = await handleApiRequest(
    new Request('http://localhost/api/partner/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ branchId: 'branch-silom', pin: '1111' }),
    }),
    TEST_ENV,
    db
  );
  assert.equal(partnerLogin.status, 200);
  const silomCookie = extractCookieValue(partnerLogin.headers.get('Set-Cookie'));

  const redeemReq = () =>
    handleApiRequest(
      new Request('http://localhost/api/partner/coupons/redeem', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: silomCookie,
        },
        body: JSON.stringify({ codeOrToken: claimed.code }),
      }),
      TEST_ENV,
      db
    );

  const [r1, r2] = await Promise.all([redeemReq(), redeemReq()]);
  const statuses = [r1.status, r2.status].sort();
  assert.deepEqual(statuses, [200, 409]);

  const redemptions = await db.execute({
    sql: `SELECT COUNT(*) as cnt FROM redemptions WHERE issued_coupon_id = ?`,
    args: [claimed.id],
  });
  assert.equal(Number(redemptions.rows[0].cnt), 1);

  const commissions = await db.execute({
    sql: `SELECT COUNT(*) as cnt FROM commission_records WHERE issued_coupon_id = ?`,
    args: [claimed.id],
  });
  assert.equal(Number(commissions.rows[0].cnt), 1);
});

test('Booking creation returns zero-cost WhatsApp and LINE deep links without external API dependencies', async () => {
  const db = await createTestDb();

  const createRes = await handleApiRequest(
    new Request('http://localhost/api/bookings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        branchId: 'branch-silom',
        currency: 'USD',
        amount: 300,
        preferredVisitAtBkk: 'Tomorrow 14:00 ICT',
        contactMethod: 'whatsapp',
        contactValue: '+66812345678',
        consentToShare: true,
      }),
    }),
    TEST_ENV,
    db
  );
  assert.equal(createRes.status, 201);
  const slip = (await createRes.json()) as {
    bookingRef: string;
    bookingSummaryText: string;
    manualContactLinks: { whatsappUrl: string | null; lineUrl: string | null };
  };

  assert.ok(slip.bookingSummaryText.includes(slip.bookingRef));
  assert.ok(slip.manualContactLinks.whatsappUrl?.startsWith('https://wa.me/66800001001?text='));
  assert.equal(slip.manualContactLinks.lineUrl, 'https://line.me/ti/p/~jadesiam_silom');
});

test('Branch PIN portal enforces strict branch isolation and rejects invalid PINs', async () => {
  const db = await createTestDb();
  const claimRes = await handleApiRequest(
    new Request('http://localhost/api/coupons/claim', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ branchId: 'branch-silom' }),
    }),
    TEST_ENV,
    db
  );
  const claimed = (await claimRes.json()) as { code: string };

  // Wrong PIN fails
  const badPin = await handleApiRequest(
    new Request('http://localhost/api/partner/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ branchId: 'branch-asok', pin: '9999' }),
    }),
    TEST_ENV,
    db
  );
  assert.equal(badPin.status, 401);

  // Sign in as Asok cashier (PIN 2222)
  const asokLogin = await handleApiRequest(
    new Request('http://localhost/api/partner/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ branchId: 'branch-asok', pin: '2222' }),
    }),
    TEST_ENV,
    db
  );
  assert.equal(asokLogin.status, 200);
  const asokCookie = extractCookieValue(asokLogin.headers.get('Set-Cookie'));

  // Asok cashier tries to look up Silom's coupon -> 403
  const lookupRes = await handleApiRequest(
    new Request(`http://localhost/api/partner/coupons/lookup?code=${claimed.code}`, {
      headers: { Cookie: asokCookie },
    }),
    TEST_ENV,
    db
  );
  assert.equal(lookupRes.status, 403);

  // Asok cashier tries to redeem Silom's coupon -> 403
  const redeemRes = await handleApiRequest(
    new Request('http://localhost/api/partner/coupons/redeem', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: asokCookie,
      },
      body: JSON.stringify({ codeOrToken: claimed.code }),
    }),
    TEST_ENV,
    db
  );
  assert.equal(redeemRes.status, 403);

  // Asok cashier lists bookings: must not contain Silom's booking
  const bookingsRes = await handleApiRequest(
    new Request('http://localhost/api/partner/bookings', {
      headers: { Cookie: asokCookie },
    }),
    TEST_ENV,
    db
  );
  assert.equal(bookingsRes.status, 200);
  const bookingsData = (await bookingsRes.json()) as { bookings: Array<{ branchId: string }> };
  assert.equal(
    bookingsData.bookings.some((b) => b.branchId === 'branch-silom'),
    false
  );
});

test('Empty database auto-initializes schema on first API request without throwing no such table: branches', async () => {
  const rawClient = createClient({ url: 'file::memory:' });
  const emptyDb: DbClient = {
    execute: async (stmt) => {
      const res = await rawClient.execute(stmt as Parameters<typeof rawClient.execute>[0]);
      return {
        rows: res.rows as unknown as Record<string, unknown>[],
        rowsAffected: res.rowsAffected,
      };
    },
    batch: async (stmts, mode = 'write') => {
      const results = await rawClient.batch(stmts, mode);
      return results.map((res) => ({
        rows: res.rows as unknown as Record<string, unknown>[],
        rowsAffected: res.rowsAffected,
      }));
    },
  };

  const homeRes = await handleApiRequest(
    new Request('http://localhost/api/home?currency=USD&amount=100'),
    {},
    emptyDb
  );
  assert.equal(homeRes.status, 200);

  const shopsRes = await handleApiRequest(
    new Request('http://localhost/api/shops?area=All'),
    {},
    emptyDb
  );
  assert.equal(shopsRes.status, 200);
  const shopsJson = (await shopsRes.json()) as { branches: unknown[] };
  assert.deepEqual(shopsJson.branches, []);
});

test('Hashed ADMIN_PASSWORD (sha256: and pbkdf2:) authenticates cleanly and /api/admin/* sets noindex headers', async () => {
  const db = await createTestDb();
  const rawSecret = 'thai-guide-secret-2026!';
  const shaHash = await sha256Hex(rawSecret);
  const shaEnv: Env = { ADMIN_PASSWORD: `sha256:${shaHash}` };

  const loginShaRes = await handleApiRequest(
    new Request('http://localhost/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: rawSecret }),
    }),
    shaEnv,
    db
  );
  assert.equal(loginShaRes.status, 200);
  assert.equal(loginShaRes.headers.get('X-Robots-Tag'), 'noindex, nofollow');

  const pbkdfHash = await hashPasswordPbkdf2(rawSecret);
  const pbkdfEnv: Env = { ADMIN_PASSWORD: `pbkdf2:${pbkdfHash}` };

  const loginPbkdfRes = await handleApiRequest(
    new Request('http://localhost/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: rawSecret }),
    }),
    pbkdfEnv,
    db
  );
  assert.equal(loginPbkdfRes.status, 200);
  assert.equal(loginPbkdfRes.headers.get('X-Robots-Tag'), 'noindex, nofollow');

  const badLogin = await handleApiRequest(
    new Request('http://localhost/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'wrong' }),
    }),
    shaEnv,
    db
  );
  assert.equal(badLogin.status, 401);
  assert.equal(badLogin.headers.get('X-Robots-Tag'), 'noindex, nofollow');
});


