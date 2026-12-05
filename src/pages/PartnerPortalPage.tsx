import { CheckCircle2, Copy, KeyRound, LogOut, QrCode, RefreshCw } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { Layout } from '../components/Layout.tsx';
import { TactileButton } from '../components/TactileButton.tsx';
import { apiFetch } from '../lib/api.ts';
import { formatBangkokDateTime, formatThb } from '../shared/fx.ts';
import { StaffSession } from '../shared/types.ts';

interface HealthResp {
  ok: boolean;
  mode: 'preview' | 'production';
}

interface BranchOption {
  id: string;
  slug: string;
  name: string;
  branchName: string;
  city: string;
  area: string;
}

interface PartnerBookingItem {
  id: string;
  bookingRef: string;
  branchId: string;
  branchName: string;
  currency: string;
  amount: number;
  preferredVisitAtBkk: string;
  contactMethod: string;
  contactValue: string;
  status: string;
  confirmedRate: number | null;
  confirmedAmount: number | null;
  rateLockExpiresAt: string | null;
  createdAt: string;
  bookingSummaryText: string;
  whatsappUrl: string | null;
  lineUrl: string | null;
}

interface CouponLookupResp {
  id: string;
  code: string;
  qrToken: string;
  branchId: string;
  branchName: string;
  benefitText: string;
  commissionThb: number;
  status: string;
  expiresAt: string;
  redeemedAt: string | null;
}

export function PartnerPortalPage() {
  const [health, setHealth] = useState<HealthResp | null>(null);
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [selectedBranchId, setSelectedBranchId] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  const [bearerToken, setBearerToken] = useState<string | null>(null);
  const [session, setSession] = useState<StaffSession | null>(null);
  const [bookings, setBookings] = useState<PartnerBookingItem[]>([]);
  const [checkingSession, setCheckingSession] = useState(true);

  // Coupon redemption state
  const [codeInput, setCodeInput] = useState('');
  const [lookupResult, setLookupResult] = useState<CouponLookupResp | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [redeemResult, setRedeemResult] = useState<string | null>(null);
  const [redeemBusy, setRedeemBusy] = useState(false);

  // Booking lock form state
  const [lockingId, setLockingId] = useState<string | null>(null);
  const [lockRate, setLockRate] = useState<string>('35.00');
  const [lockAmount, setLockAmount] = useState<string>('');
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      apiFetch<HealthResp>('/api/health').catch(() => null),
      apiFetch<{ branches: BranchOption[] }>('/api/partner/branches').catch(() => ({ branches: [] })),
    ]).then(([h, br]) => {
      if (h) setHealth(h);
      setBranches(br.branches);
      if (br.branches.length > 0) {
        setSelectedBranchId(br.branches[0].id);
      }
    });

    // Check existing HttpOnly cookie session
    loadSessionAndBookings(null);
  }, []);

  async function loadSessionAndBookings(tokenOverride: string | null) {
    setCheckingSession(true);
    try {
      const [meRes, bookingsRes] = await Promise.all([
        apiFetch<{ session: StaffSession }>('/api/partner/me', { bearerToken: tokenOverride }),
        apiFetch<{ bookings: PartnerBookingItem[] }>('/api/partner/bookings', {
          bearerToken: tokenOverride,
        }),
      ]);
      setSession(meRes.session);
      setBookings(bookingsRes.bookings);
    } catch {
      setSession(null);
      setBookings([]);
    } finally {
      setCheckingSession(false);
    }
  }

  async function handlePinLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoginBusy(true);
    setLoginError(null);
    try {
      const res = await apiFetch<{ ok: boolean; token: string; session: StaffSession }>(
        '/api/partner/login',
        {
          method: 'POST',
          body: JSON.stringify({ branchId: selectedBranchId, pin: pinInput }),
        }
      );
      setBearerToken(res.token);
      setSession(res.session);
      setPinInput('');
      await loadSessionAndBookings(res.token);
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoginBusy(false);
    }
  }

  async function handleLogout() {
    await apiFetch('/api/partner/logout', { method: 'POST', bearerToken }).catch(() => {});
    setBearerToken(null);
    setSession(null);
    setBookings([]);
    setLookupResult(null);
    setRedeemResult(null);
  }

  async function handleLookupCoupon(e: React.FormEvent) {
    e.preventDefault();
    setLookupError(null);
    setRedeemResult(null);
    setLookupResult(null);
    try {
      const res = await apiFetch<CouponLookupResp>(
        `/api/partner/coupons/lookup?code=${encodeURIComponent(codeInput.trim())}`,
        { bearerToken }
      );
      setLookupResult(res);
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : 'Coupon lookup failed.');
    }
  }

  async function handleRedeemCoupon() {
    if (!lookupResult) return;
    setRedeemBusy(true);
    setLookupError(null);
    try {
      const res = await apiFetch<{
        redeemed: boolean;
        redemptionId: string;
        code: string;
        commissionRecordedThb: number;
      }>('/api/partner/coupons/redeem', {
        method: 'POST',
        bearerToken,
        body: JSON.stringify({ codeOrToken: lookupResult.code }),
      });
      setRedeemResult(
        `Redeemed ${res.code} · Fee recorded: ${formatThb(res.commissionRecordedThb)}`
      );
      setLookupResult({ ...lookupResult, status: 'redeemed' });
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : 'Unable to redeem coupon.');
    } finally {
      setRedeemBusy(false);
    }
  }

  async function handleConfirmLock(booking: PartnerBookingItem) {
    setActionMessage(null);
    try {
      await apiFetch(`/api/partner/bookings/${encodeURIComponent(booking.id)}/confirm`, {
        method: 'POST',
        bearerToken,
        body: JSON.stringify({
          confirmedRate: Number(lockRate),
          confirmedAmount: Number(lockAmount || booking.amount),
          rateLockExpiresAt: new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString(),
        }),
      });
      setLockingId(null);
      setActionMessage(`Confirmed and locked rate for ${booking.bookingRef}.`);
      await loadSessionAndBookings(bearerToken);
    } catch (err) {
      setActionMessage(err instanceof Error ? err.message : 'Failed to confirm booking.');
    }
  }

  async function handleMarkVisited(booking: PartnerBookingItem) {
    setActionMessage(null);
    try {
      const res = await apiFetch<{ commissionRecordedThb: number }>(
        `/api/partner/bookings/${encodeURIComponent(booking.id)}/visit`,
        { method: 'POST', bearerToken }
      );
      setActionMessage(
        `Marked ${booking.bookingRef} visited · Fee recorded: ${formatThb(res.commissionRecordedThb)}`
      );
      await loadSessionAndBookings(bearerToken);
    } catch (err) {
      setActionMessage(err instanceof Error ? err.message : 'Unable to mark visited.');
    }
  }

  function handleCopySummary(booking: PartnerBookingItem) {
    navigator.clipboard?.writeText(booking.bookingSummaryText).then(() => {
      setCopiedId(booking.id);
      setTimeout(() => setCopiedId(null), 2000);
    });
  }

  return (
    <Layout previewMode={health?.mode === 'preview'} hideBottomNav>
      <div className="max-w-4xl mx-auto px-4 sm:px-6 pt-6 pb-14">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-[#06483B] dark:text-[#7AE4BF]">
              Shop partner portal
            </h1>
            <p className="text-sm text-[#4C5D57] dark:text-[#B5C7C0] mt-1">
              Sign in with your branch PIN to redeem coupons, lock rates, and confirm visits.
            </p>
          </div>
          {session && (
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#06483B] dark:text-[#7AE4BF] hover:underline self-start sm:self-auto cursor-pointer"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              <span>Switch branch / Sign out</span>
            </button>
          )}
        </div>

        {checkingSession && !session ? (
          <div className="mt-6 h-48 rounded-2xl bg-[#F1EDE0] dark:bg-[#182B25] animate-pulse" />
        ) : !session ? (
          <div className="mt-6 max-w-md bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35] rounded-2xl p-6">
            <div className="flex items-center gap-2 text-[#06483B] dark:text-[#7AE4BF]">
              <KeyRound className="w-5 h-5" aria-hidden="true" />
              <h2 className="text-lg font-bold">Branch cashier sign-in</h2>
            </div>
            <p className="text-xs text-[#4C5D57] dark:text-[#B5C7C0] mt-1">
              Access is scoped strictly to the selected exchange branch.
            </p>

            <form onSubmit={handlePinLogin} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="partner-branch"
                  className="block text-xs font-medium text-[#4C5D57] dark:text-[#B5C7C0] mb-1"
                >
                  Select branch
                </label>
                <select
                  id="partner-branch"
                  required
                  value={selectedBranchId}
                  onChange={(e) => setSelectedBranchId(e.target.value)}
                  className="w-full min-h-[48px] px-3.5 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-sm font-semibold text-[#06483B] dark:text-[#F3EFE3]"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id} className="bg-white dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3]">
                      {b.name} — {b.branchName} ({b.area})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="partner-pin"
                  className="block text-xs font-medium text-[#4C5D57] dark:text-[#B5C7C0] mb-1"
                >
                  Branch cashier PIN
                </label>
                <input
                  id="partner-pin"
                  type="password"
                  inputMode="numeric"
                  required
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  placeholder="Enter branch PIN"
                  className="w-full min-h-[48px] px-3.5 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] font-mono text-base tracking-widest text-[#172722] dark:text-[#F3EFE3] placeholder:text-[#4C5D57]/60 dark:placeholder:text-[#98AEA6]"
                />
              </div>

              {health?.mode === 'preview' && (
                <p className="text-xs text-[#4C5D57] dark:text-[#B5C7C0]">
                  Preview PINs: Silom <span className="font-mono font-semibold">1111</span> · Asok{' '}
                  <span className="font-mono font-semibold">2222</span> · Patong{' '}
                  <span className="font-mono font-semibold">3333</span> · Pattaya{' '}
                  <span className="font-mono font-semibold">4444</span>
                </p>
              )}

              {loginError && (
                <p className="text-xs font-medium text-[#B42318] dark:text-[#FCA5A5]">{loginError}</p>
              )}

              <TactileButton type="submit" variant="primary" fullWidth disabled={loginBusy}>
                {loginBusy ? 'Verifying PIN…' : 'Open branch desk'}
              </TactileButton>
            </form>
          </div>
        ) : (
          <div className="mt-6 space-y-6">
            <div className="bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35] rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs text-[#4C5D57] dark:text-[#B5C7C0]">Active branch desk</p>
                <p className="font-bold text-[#06483B] dark:text-[#7AE4BF]">{session.branchName}</p>
              </div>
              <span className="text-xs font-medium text-[#4C5D57] dark:text-[#98AEA6]">
                Scoped strictly to your branch records
              </span>
            </div>

            {/* Redeem Coupon */}
            <section className="bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35] rounded-2xl p-5">
              <div className="flex items-center gap-2 text-[#06483B] dark:text-[#7AE4BF]">
                <QrCode className="w-5 h-5" aria-hidden="true" />
                <h2 className="text-lg font-bold">Redeem coupon</h2>
              </div>

              <form onSubmit={handleLookupCoupon} className="mt-4 flex flex-col sm:flex-row gap-3">
                <input
                  type="text"
                  required
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value)}
                  placeholder="Enter code (e.g. TEG-XXXX-XXXX) or QR token"
                  aria-label="Coupon code or QR token"
                  className="flex-1 min-h-[48px] px-3.5 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] font-mono text-sm uppercase text-[#172722] dark:text-[#F3EFE3] placeholder:text-[#4C5D57]/60 dark:placeholder:text-[#98AEA6]"
                />
                <TactileButton type="submit" variant="secondary">
                  Check coupon
                </TactileButton>
              </form>

              {lookupError && (
                <p className="mt-3 text-sm font-medium text-[#B42318] dark:text-[#FCA5A5]">{lookupError}</p>
              )}
              {redeemResult && (
                <p className="mt-3 text-sm font-semibold text-[#06483B] dark:text-[#7AE4BF] flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  <span>{redeemResult}</span>
                </p>
              )}

              {lookupResult && (
                <div className="mt-4 p-4 rounded-xl bg-[#FAF8F1] dark:bg-[#182B25] border border-[#E2DCCB] dark:border-[#2D4B41] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <p className="font-mono font-bold text-lg text-[#06483B] dark:text-[#7AE4BF]">
                      {lookupResult.code}
                    </p>
                    <p className="text-sm font-medium text-[#172722] dark:text-[#F3EFE3] mt-0.5">
                      {lookupResult.benefitText}
                    </p>
                    <p className="text-xs text-[#4C5D57] dark:text-[#B5C7C0] mt-1">
                      Status: <strong>{lookupResult.status}</strong> · Expires{' '}
                      {formatBangkokDateTime(lookupResult.expiresAt)}
                    </p>
                  </div>

                  <TactileButton
                    type="button"
                    variant="primary"
                    disabled={redeemBusy || lookupResult.status !== 'claimed'}
                    onClick={handleRedeemCoupon}
                  >
                    {redeemBusy
                      ? 'Confirming…'
                      : lookupResult.status === 'redeemed'
                        ? 'Already redeemed'
                        : 'Confirm redemption'}
                  </TactileButton>
                </div>
              )}
            </section>

            {/* Review Bookings & Mark Visited */}
            <section className="bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35] rounded-2xl p-5">
              <div className="flex items-center justify-between gap-3 mb-4">
                <h2 className="text-lg font-bold text-[#06483B] dark:text-[#7AE4BF]">
                  Branch bookings ({bookings.length})
                </h2>
                <button
                  type="button"
                  onClick={() => loadSessionAndBookings(bearerToken)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#06483B] dark:text-[#7AE4BF] hover:underline cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Refresh</span>
                </button>
              </div>

              {actionMessage && (
                <p className="mb-4 p-3 rounded-xl bg-[#FAF8F1] dark:bg-[#182B25] border border-[#E2DCCB] dark:border-[#2D4B41] text-sm font-medium text-[#06483B] dark:text-[#7AE4BF]">
                  {actionMessage}
                </p>
              )}

              {bookings.length === 0 ? (
                <p className="text-sm text-[#4C5D57] dark:text-[#B5C7C0]">No bookings for this branch yet.</p>
              ) : (
                <div className="divide-y divide-[#E2DCCB] dark:divide-[#243D35]">
                  {bookings.map((bk) => (
                    <div key={bk.id} className="py-4 first:pt-0 last:pb-0 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <p className="font-bold text-[#06483B] dark:text-[#7AE4BF]">
                            {bk.bookingRef} · {bk.amount.toLocaleString()} {bk.currency}
                          </p>
                          <p className="text-xs text-[#4C5D57] dark:text-[#B5C7C0] mt-0.5">
                            Visit: {bk.preferredVisitAtBkk} · Contact ({bk.contactMethod}):{' '}
                            <span className="font-mono text-[#172722] dark:text-[#F3EFE3]">{bk.contactValue}</span>
                          </p>
                          <p className="text-xs text-[#4C5D57] dark:text-[#B5C7C0] mt-0.5">
                            Status: <strong className="text-[#172722] dark:text-[#F3EFE3]">{bk.status}</strong>
                            {bk.confirmedRate != null && (
                              <> · Locked at ฿{bk.confirmedRate.toFixed(4)}</>
                            )}
                          </p>
                        </div>

                        <div className="flex flex-wrap gap-2">
                          {bk.status === 'Pending' && (
                            <TactileButton
                              type="button"
                              variant="outline"
                              onClick={() => {
                                setLockingId(lockingId === bk.id ? null : bk.id);
                                setLockAmount(String(bk.amount));
                              }}
                            >
                              Confirm &amp; lock rate
                            </TactileButton>
                          )}
                          {(bk.status === 'Pending' || bk.status === 'Confirmed') && (
                            <TactileButton
                              type="button"
                              variant="primary"
                              onClick={() => handleMarkVisited(bk)}
                            >
                              Mark visited
                            </TactileButton>
                          )}
                          <button
                            type="button"
                            onClick={() => handleCopySummary(bk)}
                            className="inline-flex items-center gap-1 min-h-[48px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-xs font-semibold text-[#06483B] dark:text-[#F3EFE3] cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{copiedId === bk.id ? 'Copied!' : 'Copy details'}</span>
                          </button>
                        </div>
                      </div>

                      {lockingId === bk.id && (
                        <div className="p-3.5 rounded-xl bg-[#FAF8F1] dark:bg-[#182B25] border border-[#E2DCCB] dark:border-[#2D4B41] flex flex-wrap items-end gap-3">
                          <div>
                            <label className="block text-xs text-[#4C5D57] dark:text-[#B5C7C0] mb-1">
                              Locked rate (THB/{bk.currency})
                            </label>
                            <input
                              type="number"
                              step="0.0001"
                              value={lockRate}
                              onChange={(e) => setLockRate(e.target.value)}
                              className="min-h-[42px] px-3 rounded-lg border border-[#D8D1BE] dark:border-[#2D4B41] bg-white dark:bg-[#12211D] font-mono text-sm text-[#172722] dark:text-[#F3EFE3] w-36"
                            />
                          </div>
                          <div>
                            <label className="block text-xs text-[#4C5D57] dark:text-[#B5C7C0] mb-1">
                              Locked amount ({bk.currency})
                            </label>
                            <input
                              type="number"
                              step="any"
                              value={lockAmount}
                              onChange={(e) => setLockAmount(e.target.value)}
                              className="min-h-[42px] px-3 rounded-lg border border-[#D8D1BE] dark:border-[#2D4B41] bg-white dark:bg-[#12211D] font-mono text-sm text-[#172722] dark:text-[#F3EFE3] w-36"
                            />
                          </div>
                          <TactileButton type="button" variant="secondary" onClick={() => handleConfirmLock(bk)}>
                            Save lock
                          </TactileButton>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </Layout>
  );
}
