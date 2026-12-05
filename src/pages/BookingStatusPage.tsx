import { Copy, Lock, Navigation } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Layout } from '../components/Layout.tsx';
import { apiFetch } from '../lib/api.ts';
import { buildGoogleMapsDirectionsUrl, formatBangkokDateTime } from '../shared/fx.ts';
import { BookingSlipPublic } from '../shared/types.ts';

export function BookingStatusPage() {
  const { token } = useParams<{ token: string }>();
  const [slip, setSlip] = useState<BookingSlipPublic | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!token) return;
    let active = true;
    apiFetch<BookingSlipPublic>(`/api/bookings/status/${encodeURIComponent(token)}`)
      .then((res) => {
        if (active) {
          setSlip(res);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load booking status.');
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [token]);

  function handleCopy() {
    if (!slip) return;
    navigator.clipboard?.writeText(slip.bookingSummaryText).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  return (
    <Layout>
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-8">
        {loading ? (
          <div className="h-56 rounded-2xl bg-[#F1EDE0] dark:bg-[#182B25] animate-pulse" />
        ) : error || !slip ? (
          <div className="bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35] rounded-2xl p-6">
            <h1 className="text-xl font-bold text-[#06483B] dark:text-[#7AE4BF]">Booking not found</h1>
            <p className="text-sm text-[#4C5D57] dark:text-[#B5C7C0] mt-1">{error}</p>
          </div>
        ) : (
          <div className="bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35] rounded-2xl p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs text-[#4C5D57] dark:text-[#B5C7C0]">Booking slip</p>
                <h1 className="text-2xl font-bold text-[#06483B] dark:text-[#7AE4BF] mt-0.5">
                  {slip.bookingRef}
                </h1>
                <p className="text-sm font-medium text-[#172722] dark:text-[#F3EFE3] mt-1">
                  {slip.branchName}
                </p>
              </div>
              <div className="text-right">
                <span className="text-sm font-bold text-[#06483B] dark:text-[#7AE4BF]">{slip.status}</span>
                {slip.isRateLocked && (
                  <p className="inline-flex items-center gap-1 text-xs font-semibold text-[#06483B] dark:text-[#FFD980] mt-1 ml-2 bg-[#FFC653]/45 dark:bg-[#FFC653]/20 border border-transparent dark:border-[#FFC653]/35 px-2 py-0.5 rounded-md">
                    <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Rate locked</span>
                  </p>
                )}
              </div>
            </div>

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-[#E2DCCB] dark:border-[#243D35] text-sm text-[#172722] dark:text-[#F3EFE3]">
              <div>
                <dt className="text-xs text-[#4C5D57] dark:text-[#98AEA6]">Requested amount</dt>
                <dd className="font-bold tabular-nums mt-0.5">
                  {slip.amount.toLocaleString()} {slip.currency}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#4C5D57] dark:text-[#98AEA6]">Preferred visit (ICT)</dt>
                <dd className="font-semibold mt-0.5">{slip.preferredVisitAtBkk}</dd>
              </div>
              {slip.isRateLocked && slip.confirmedRate != null && (
                <>
                  <div>
                    <dt className="text-xs text-[#4C5D57] dark:text-[#98AEA6]">Confirmed locked rate</dt>
                    <dd className="font-mono font-bold text-[#06483B] dark:text-[#7AE4BF] tabular-nums mt-0.5">
                      ฿{slip.confirmedRate.toFixed(4)} / {slip.currency}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#4C5D57] dark:text-[#98AEA6]">Rate lock expires</dt>
                    <dd className="font-medium tabular-nums mt-0.5">
                      {slip.rateLockExpiresAt ? formatBangkokDateTime(slip.rateLockExpiresAt) : '—'}
                    </dd>
                  </div>
                </>
              )}
              <div className="sm:col-span-2">
                <dt className="text-xs text-[#4C5D57] dark:text-[#98AEA6]">Branch address</dt>
                <dd className="mt-0.5">{slip.branchAddress}</dd>
              </div>
            </dl>

            <div className="flex flex-wrap gap-2.5 pt-4 border-t border-[#E2DCCB] dark:border-[#243D35]">
              <a
                href={buildGoogleMapsDirectionsUrl(slip.branchLat, slip.branchLng, slip.branchAddress)}
                target="_blank"
                rel="noopener noreferrer"
                className="tactile-btn inline-flex items-center justify-center gap-2 min-h-[48px] px-4 rounded-xl bg-[#FFC653] text-[#172722] border border-[#E5AD3B] border-b-[3px] border-b-[#C88E1A] text-sm font-semibold"
              >
                <Navigation className="w-4 h-4" aria-hidden="true" />
                <span>Directions</span>
              </a>
              {slip.manualContactLinks.whatsappUrl && (
                <a
                  href={slip.manualContactLinks.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="tactile-btn inline-flex items-center justify-center min-h-[48px] px-4 rounded-xl bg-[#06483B] dark:bg-[#0D6250] text-[#FAF8F1] border border-[#053A30] border-b-[3px] border-b-[#02241E] text-sm font-semibold"
                >
                  WhatsApp Shop
                </a>
              )}
              {slip.manualContactLinks.lineUrl && (
                <a
                  href={slip.manualContactLinks.lineUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="tactile-btn inline-flex items-center justify-center min-h-[48px] px-4 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] border-b-[3px] border-b-[#C2B9A1] dark:border-b-[#1E352E] bg-[#FAF8F1] dark:bg-[#182B25] text-sm font-semibold text-[#06483B] dark:text-[#F3EFE3]"
                >
                  LINE Shop
                </a>
              )}
              <button
                type="button"
                onClick={handleCopy}
                className="tactile-btn inline-flex items-center justify-center gap-1.5 min-h-[48px] px-4 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] border-b-[3px] border-b-[#C2B9A1] dark:border-b-[#1E352E] bg-white dark:bg-[#182B25] text-sm font-semibold text-[#06483B] dark:text-[#F3EFE3] cursor-pointer"
              >
                <Copy className="w-4 h-4" aria-hidden="true" />
                <span>{copied ? 'Copied!' : 'Copy Booking Details'}</span>
              </button>
              <Link
                to={`/shops/${slip.branchSlug}`}
                className="inline-flex items-center justify-center min-h-[48px] px-3 text-sm font-semibold text-[#06483B] dark:text-[#7AE4BF] underline"
              >
                View branch
              </Link>
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
}
