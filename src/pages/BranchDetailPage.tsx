import { ArrowLeft, CalendarClock, CheckCircle2, MapPin, Navigation, Ticket } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { BranchPhoto } from '../components/BranchPhoto.tsx';
import { Layout } from '../components/Layout.tsx';
import { QrCodeBox } from '../components/QrCodeBox.tsx';
import { TactileButton } from '../components/TactileButton.tsx';
import { apiFetch } from '../lib/api.ts';
import { buildGoogleMapsDirectionsUrl, formatBangkokDateTime } from '../shared/fx.ts';
import {
  BookingSlipPublic,
  BranchPublic,
  ContactMethod,
  IssuedCouponPublic,
  SUPPORTED_CURRENCIES,
  SupportedCurrency,
} from '../shared/types.ts';

export function BranchDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const [branch, setBranch] = useState<BranchPublic | null>(null);
  const [previewMode, setPreviewMode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Coupon state
  const [claimedCoupon, setClaimedCoupon] = useState<IssuedCouponPublic | null>(null);
  const [couponBusy, setCouponBusy] = useState(false);
  const [couponError, setCouponError] = useState<string | null>(null);

  // Booking form state
  const [bookCurrency, setBookCurrency] = useState<SupportedCurrency>('USD');
  const [bookAmount, setBookAmount] = useState<string>('500');
  const [preferredVisitAtBkk, setPreferredVisitAtBkk] = useState<string>('Today 15:00 ICT');
  const [contactMethod, setContactMethod] = useState<ContactMethod>('whatsapp');
  const [contactValue, setContactValue] = useState<string>('');
  const [consentToShare, setConsentToShare] = useState<boolean>(false);
  const [bookingBusy, setBookingBusy] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [bookingSlip, setBookingSlip] = useState<BookingSlipPublic | null>(null);
  const [copiedBooking, setCopiedBooking] = useState(false);
  const [clientRequestId] = useState<string>(() => crypto.randomUUID());

  useEffect(() => {
    if (!slug) return;
    let active = true;
    setLoading(true);
    setError(null);
    apiFetch<{ previewMode: boolean; branch: BranchPublic }>(`/api/shops/${encodeURIComponent(slug)}`)
      .then((res) => {
        if (active) {
          setBranch(res.branch);
          setPreviewMode(res.previewMode);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load branch.');
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [slug]);

  async function handleClaimCoupon() {
    if (!branch) return;
    setCouponBusy(true);
    setCouponError(null);
    try {
      const issued = await apiFetch<IssuedCouponPublic>('/api/coupons/claim', {
        method: 'POST',
        body: JSON.stringify({
          branchId: branch.id,
          couponId: branch.activeCoupon?.id,
        }),
      });
      setClaimedCoupon(issued);
    } catch (err) {
      setCouponError(err instanceof Error ? err.message : 'Could not claim coupon.');
    } finally {
      setCouponBusy(false);
    }
  }

  async function handleBookSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!branch) return;
    setBookingBusy(true);
    setBookingError(null);
    try {
      const slip = await apiFetch<BookingSlipPublic>('/api/bookings', {
        method: 'POST',
        body: JSON.stringify({
          branchId: branch.id,
          currency: bookCurrency,
          amount: Number(bookAmount),
          preferredVisitAtBkk,
          contactMethod,
          contactValue,
          consentToShare,
          clientRequestId,
          issuedCouponCode: claimedCoupon?.code,
        }),
      });
      setBookingSlip(slip);
    } catch (err) {
      setBookingError(err instanceof Error ? err.message : 'Unable to save booking.');
    } finally {
      setBookingBusy(false);
    }
  }

  function handleCopyBookingDetails() {
    if (!bookingSlip) return;
    navigator.clipboard?.writeText(bookingSlip.bookingSummaryText).then(() => {
      setCopiedBooking(true);
      setTimeout(() => setCopiedBooking(false), 2000);
    });
  }

  if (loading) {
    return (
      <Layout>
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
          <div className="h-72 rounded-2xl bg-[#F1EDE0] dark:bg-[#182B25] animate-pulse" />
        </div>
      </Layout>
    );
  }

  if (error || !branch) {
    return (
      <Layout previewMode={previewMode}>
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12">
          <p className="text-lg font-bold text-[#06483B] dark:text-[#7AE4BF]">Branch not found</p>
          <p className="text-sm text-[#4C5D57] dark:text-[#B5C7C0] mt-1">
            {error || 'This exchange branch is unavailable.'}
          </p>
          <Link
            to="/shops"
            className="inline-block mt-4 text-sm font-semibold text-[#06483B] dark:text-[#7AE4BF] underline"
          >
            Back to nearby shops
          </Link>
        </div>
      </Layout>
    );
  }

  const directionsUrl = buildGoogleMapsDirectionsUrl(branch.lat, branch.lng, branch.address);

  return (
    <Layout previewMode={previewMode}>
      <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-5 pb-12">
        <Link
          to="/shops"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#4C5D57] dark:text-[#B5C7C0] hover:text-[#06483B] dark:hover:text-[#7AE4BF] mb-4"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Back to nearby shops</span>
        </Link>

        {/* Desktop: Shop photo beside location panel; Mobile: Stacked */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-6 rounded-2xl overflow-hidden border border-[#E2DCCB] dark:border-[#243D35] bg-[#EAE5D3] dark:bg-[#182B25] min-h-[240px]">
            <BranchPhoto
              src={branch.photoUrl}
              alt={`${branch.name} — ${branch.branchName}`}
              title={branch.name}
              area={`${branch.area}, ${branch.city}`}
              className="w-full h-full min-h-[240px] max-h-[420px]"
            />
          </div>

          <div className="lg:col-span-6 bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35] rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-5">
            <div>
              <p className="text-xs font-medium text-[#4C5D57] dark:text-[#B5C7C0]">
                {branch.area}, {branch.city} · {branch.mapVerified ? 'Verified map pin' : 'Address listed'}
              </p>
              <h1 className="text-2xl sm:text-3xl font-bold text-[#06483B] dark:text-[#7AE4BF] mt-1">
                {branch.name}
              </h1>
              <p className="text-base font-medium text-[#172722] dark:text-[#F3EFE3]">
                {branch.branchName}
              </p>

              <dl className="mt-5 space-y-3 text-sm border-t border-[#E2DCCB] dark:border-[#243D35] pt-4">
                <div>
                  <dt className="text-xs text-[#4C5D57] dark:text-[#98AEA6]">Address</dt>
                  <dd className="font-medium text-[#172722] dark:text-[#F3EFE3] mt-0.5 flex items-start gap-2">
                    <MapPin
                      className="w-4 h-4 mt-0.5 shrink-0 text-[#06483B] dark:text-[#7AE4BF]"
                      aria-hidden="true"
                    />
                    <span>{branch.address}</span>
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[#4C5D57] dark:text-[#98AEA6]">Opening hours</dt>
                  <dd className="font-medium text-[#172722] dark:text-[#F3EFE3] mt-0.5">
                    {branch.hoursText}
                  </dd>
                </div>
                {branch.phone && (
                  <div>
                    <dt className="text-xs text-[#4C5D57] dark:text-[#98AEA6]">Desk telephone</dt>
                    <dd className="font-mono text-sm text-[#172722] dark:text-[#F3EFE3] mt-0.5">
                      {branch.phone}
                    </dd>
                  </div>
                )}
              </dl>
            </div>

            <div>
              <a
                href={directionsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="tactile-btn w-full inline-flex items-center justify-center gap-2 min-h-[48px] px-5 rounded-xl bg-[#FFC653] text-[#172722] border border-[#E5AD3B] border-b-[3px] border-b-[#C88E1A] font-semibold text-sm hover:bg-[#FFD06E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#06483B] dark:focus-visible:ring-[#7AE4BF]"
              >
                <Navigation className="w-4 h-4" aria-hidden="true" />
                <span>Directions in Google Maps</span>
              </a>
            </div>
          </div>
        </div>

        {/* Available Rates */}
        <section className="mt-8 bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35] rounded-2xl p-5 sm:p-6">
          <h2 className="text-lg font-bold text-[#06483B] dark:text-[#7AE4BF]">
            Available branch cash rates
          </h2>
          {branch.quotes.length === 0 ? (
            <p className="text-sm text-[#4C5D57] dark:text-[#B5C7C0] mt-2">
              No branch rates are currently published.
            </p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#E2DCCB] dark:border-[#243D35] text-xs text-[#4C5D57] dark:text-[#B5C7C0]">
                    <th className="py-2.5 pr-4 font-medium">Currency</th>
                    <th className="py-2.5 pr-4 font-medium">Buying Rate (THB)</th>
                    <th className="py-2.5 pr-4 font-medium">Notes / Denomination</th>
                    <th className="py-2.5 font-medium text-right">Updated</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2DCCB] dark:divide-[#243D35]">
                  {branch.quotes.map((q) => (
                    <tr key={q.id}>
                      <td className="py-3 pr-4 font-bold text-[#06483B] dark:text-[#7AE4BF]">
                        {q.currency}
                      </td>
                      <td className="py-3 pr-4 font-mono font-semibold tabular-nums text-[#172722] dark:text-[#F3EFE3]">
                        ฿{q.rateThbPerUnit.toFixed(q.currency === 'BDT' || q.currency === 'INR' ? 4 : 2)}
                      </td>
                      <td className="py-3 pr-4 text-[#4C5D57] dark:text-[#B5C7C0]">
                        {q.notes || (q.denominationTier === 'large' ? '$50 / $100 bills' : 'Standard notes')}
                      </td>
                      <td className="py-3 text-right text-xs text-[#4C5D57] dark:text-[#98AEA6] tabular-nums">
                        {formatBangkokDateTime(q.updatedAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Actions Grid: Claim Coupon + Book Rate */}
        <div className="mt-8 grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Coupon Card */}
          {branch.couponEnabled && (
            <section className="bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35] rounded-2xl p-5 sm:p-6">
              <div className="flex items-center gap-2 text-[#06483B] dark:text-[#7AE4BF]">
                <Ticket className="w-5 h-5" aria-hidden="true" />
                <h2 className="text-lg font-bold">Counter coupon</h2>
              </div>

              {claimedCoupon ? (
                <div className="mt-4 space-y-4">
                  <p className="text-sm font-medium text-[#06483B] dark:text-[#7AE4BF]">
                    Show this code or QR at {branch.name} before it expires:
                  </p>
                  <div className="flex flex-col sm:flex-row items-center gap-4 p-4 rounded-xl bg-[#FAF8F1] dark:bg-[#182B25] border border-[#E2DCCB] dark:border-[#2D4B41]">
                    <QrCodeBox value={claimedCoupon.qrToken} size={140} />
                    <div>
                      <p className="text-xs text-[#4C5D57] dark:text-[#B5C7C0]">Coupon code</p>
                      <p
                        data-testid="claimed-coupon-code"
                        className="text-2xl font-mono font-bold tracking-wider text-[#06483B] dark:text-[#7AE4BF] mt-0.5"
                      >
                        {claimedCoupon.code}
                      </p>
                      <p className="text-sm font-medium text-[#172722] dark:text-[#F3EFE3] mt-2">
                        {claimedCoupon.benefitText}
                      </p>
                      <p className="text-xs text-[#4C5D57] dark:text-[#98AEA6] mt-1">
                        Expires {formatBangkokDateTime(claimedCoupon.expiresAt)}
                      </p>
                    </div>
                  </div>
                </div>
              ) : branch.activeCoupon ? (
                <div className="mt-3">
                  <p className="font-semibold text-[#172722] dark:text-[#F3EFE3]">
                    {branch.activeCoupon.title}
                  </p>
                  <p className="text-sm text-[#4C5D57] dark:text-[#B5C7C0] mt-1">
                    {branch.activeCoupon.benefitText}
                  </p>
                  <p className="text-xs text-[#4C5D57] dark:text-[#98AEA6] mt-2">
                    No account needed · Valid until {formatBangkokDateTime(branch.activeCoupon.expiresAt)}
                  </p>
                  {couponError && (
                    <p className="text-xs text-[#B42318] dark:text-[#FCA5A5] mt-2">{couponError}</p>
                  )}
                  <div className="mt-4">
                    <TactileButton
                      type="button"
                      variant="secondary"
                      disabled={couponBusy}
                      onClick={handleClaimCoupon}
                    >
                      {couponBusy ? 'Generating code…' : 'Claim coupon'}
                    </TactileButton>
                  </div>
                </div>
              ) : (
                <p className="mt-3 text-sm text-[#4C5D57] dark:text-[#B5C7C0]">
                  No active coupon campaign is available for this branch right now.
                </p>
              )}
            </section>
          )}

          {/* Book Rate Card */}
          {branch.bookingEnabled && (
            <section className="bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35] rounded-2xl p-5 sm:p-6">
              <div className="flex items-center gap-2 text-[#06483B] dark:text-[#7AE4BF]">
                <CalendarClock className="w-5 h-5" aria-hidden="true" />
                <h2 className="text-lg font-bold">Book rate &amp; visit time</h2>
              </div>

              {bookingSlip ? (
                <div className="mt-4 space-y-4">
                  <div className="flex items-start gap-2.5 text-[#06483B] dark:text-[#7AE4BF]">
                    <CheckCircle2 className="w-5 h-5 mt-0.5 shrink-0" aria-hidden="true" />
                    <div>
                      <p className="font-bold text-base">
                        Booking slip saved · {bookingSlip.bookingRef}
                      </p>
                      <p className="text-xs text-[#4C5D57] dark:text-[#B5C7C0] mt-0.5">
                        Status: {bookingSlip.status}
                        {bookingSlip.isRateLocked ? ' · Rate locked' : ' · Rate locks once branch confirms'}
                      </p>
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-[#FAF8F1] dark:bg-[#182B25] border border-[#E2DCCB] dark:border-[#2D4B41] text-sm space-y-1.5 text-[#172722] dark:text-[#F3EFE3]">
                    <p>
                      <span className="text-[#4C5D57] dark:text-[#B5C7C0]">Exchange:</span>{' '}
                      <strong className="tabular-nums">
                        {bookingSlip.amount.toLocaleString()} {bookingSlip.currency}
                      </strong>
                    </p>
                    <p>
                      <span className="text-[#4C5D57] dark:text-[#B5C7C0]">Preferred visit (ICT):</span>{' '}
                      <strong>{bookingSlip.preferredVisitAtBkk}</strong>
                    </p>
                    <p>
                      <span className="text-[#4C5D57] dark:text-[#B5C7C0]">Private status link:</span>{' '}
                      <Link
                        to={`/booking/${bookingSlip.statusToken}`}
                        className="font-semibold text-[#06483B] dark:text-[#7AE4BF] underline"
                      >
                        Track booking status
                      </Link>
                    </p>
                  </div>

                  <div className="pt-1 space-y-2.5">
                    <p className="text-xs font-medium text-[#4C5D57] dark:text-[#B5C7C0]">
                      Send your booking directly to {branch.name}:
                    </p>
                    <div className="flex flex-wrap gap-2.5">
                      {bookingSlip.manualContactLinks.whatsappUrl && (
                        <a
                          href={bookingSlip.manualContactLinks.whatsappUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="tactile-btn inline-flex items-center justify-center min-h-[44px] px-4 rounded-xl bg-[#06483B] dark:bg-[#0D6250] text-[#FAF8F1] border border-[#053A30] border-b-[3px] border-b-[#02241E] text-xs font-semibold"
                        >
                          Send via WhatsApp
                        </a>
                      )}
                      {bookingSlip.manualContactLinks.lineUrl && (
                        <a
                          href={bookingSlip.manualContactLinks.lineUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="tactile-btn inline-flex items-center justify-center min-h-[44px] px-4 rounded-xl bg-[#FFC653] text-[#172722] border border-[#E5AD3B] border-b-[3px] border-b-[#C88E1A] text-xs font-semibold"
                        >
                          Open LINE Chat
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={handleCopyBookingDetails}
                        className="tactile-btn inline-flex items-center justify-center min-h-[44px] px-4 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] border-b-[3px] border-b-[#C2B9A1] dark:border-b-[#1E352E] bg-[#FAF8F1] dark:bg-[#182B25] text-xs font-semibold text-[#06483B] dark:text-[#F3EFE3] cursor-pointer"
                      >
                        {copiedBooking ? 'Copied!' : 'Copy Booking Details'}
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleBookSubmit} className="mt-4 space-y-3.5">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="book-currency"
                        className="block text-xs font-medium text-[#4C5D57] dark:text-[#B5C7C0] mb-1"
                      >
                        Currency
                      </label>
                      <select
                        id="book-currency"
                        value={bookCurrency}
                        onChange={(e) => setBookCurrency(e.target.value as SupportedCurrency)}
                        className="w-full min-h-[44px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-sm font-semibold text-[#172722] dark:text-[#F3EFE3]"
                      >
                        {SUPPORTED_CURRENCIES.map((c) => (
                          <option key={c} value={c} className="bg-white dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3]">
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="book-amount"
                        className="block text-xs font-medium text-[#4C5D57] dark:text-[#B5C7C0] mb-1"
                      >
                        Amount
                      </label>
                      <input
                        id="book-amount"
                        type="number"
                        min="1"
                        step="any"
                        required
                        value={bookAmount}
                        onChange={(e) => setBookAmount(e.target.value)}
                        className="w-full min-h-[44px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-sm font-semibold tabular-nums text-[#172722] dark:text-[#F3EFE3]"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="book-time"
                      className="block text-xs font-medium text-[#4C5D57] dark:text-[#B5C7C0] mb-1"
                    >
                      Preferred visit time (Asia/Bangkok)
                    </label>
                    <input
                      id="book-time"
                      type="text"
                      required
                      value={preferredVisitAtBkk}
                      onChange={(e) => setPreferredVisitAtBkk(e.target.value)}
                      placeholder="e.g. Today 15:30 ICT"
                      className="w-full min-h-[44px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-sm text-[#172722] dark:text-[#F3EFE3] placeholder:text-[#4C5D57]/60 dark:placeholder:text-[#98AEA6]"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="book-method"
                        className="block text-xs font-medium text-[#4C5D57] dark:text-[#B5C7C0] mb-1"
                      >
                        Contact method
                      </label>
                      <select
                        id="book-method"
                        value={contactMethod}
                        onChange={(e) => setContactMethod(e.target.value as ContactMethod)}
                        className="w-full min-h-[44px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-sm text-[#172722] dark:text-[#F3EFE3]"
                      >
                        <option value="whatsapp" className="bg-white dark:bg-[#182B25]">WhatsApp</option>
                        <option value="line" className="bg-white dark:bg-[#182B25]">LINE ID</option>
                        <option value="email" className="bg-white dark:bg-[#182B25]">Email</option>
                        <option value="phone" className="bg-white dark:bg-[#182B25]">Thai / Int&apos;l Phone</option>
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="book-contact"
                        className="block text-xs font-medium text-[#4C5D57] dark:text-[#B5C7C0] mb-1"
                      >
                        Contact details
                      </label>
                      <input
                        id="book-contact"
                        type="text"
                        required
                        value={contactValue}
                        onChange={(e) => setContactValue(e.target.value)}
                        placeholder={contactMethod === 'email' ? 'you@example.com' : '+66 ...'}
                        className="w-full min-h-[44px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-sm text-[#172722] dark:text-[#F3EFE3] placeholder:text-[#4C5D57]/60 dark:placeholder:text-[#98AEA6]"
                      />
                    </div>
                  </div>

                  <label className="flex items-start gap-2.5 text-xs text-[#4C5D57] dark:text-[#B5C7C0] pt-1 cursor-pointer">
                    <input
                      type="checkbox"
                      required
                      checked={consentToShare}
                      onChange={(e) => setConsentToShare(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-[#06483B] dark:accent-[#7AE4BF]"
                    />
                    <span>
                      I consent to share this contact method with {branch.name} so staff can confirm and lock my exchange rate.
                    </span>
                  </label>

                  {bookingError && (
                    <p className="text-xs text-[#B42318] dark:text-[#FCA5A5]">{bookingError}</p>
                  )}

                  <TactileButton type="submit" variant="primary" fullWidth disabled={bookingBusy}>
                    {bookingBusy ? 'Saving request…' : 'Book rate'}
                  </TactileButton>
                </form>
              )}
            </section>
          )}
        </div>
      </div>
    </Layout>
  );
}
