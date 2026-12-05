import { ArrowRight, LocateFixed, MapPin, Navigation } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BranchPhoto } from '../components/BranchPhoto.tsx';
import { Layout } from '../components/Layout.tsx';
import { TactileButton } from '../components/TactileButton.tsx';
import { apiFetch } from '../lib/api.ts';
import {
  buildGoogleMapsDirectionsUrl,
  formatBangkokDateTime,
  haversineDistanceKm,
} from '../shared/fx.ts';
import {
  BranchPublic,
  SUPPORTED_AREAS,
  SUPPORTED_CURRENCIES,
  SupportedCurrency,
} from '../shared/types.ts';

interface ShopsApiResponse {
  previewMode: boolean;
  area: string;
  currency: SupportedCurrency;
  branches: BranchPublic[];
}

export function ShopsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialCurrency = (searchParams.get('currency') || 'USD').toUpperCase() as SupportedCurrency;
  const [currency, setCurrency] = useState<SupportedCurrency>(
    (SUPPORTED_CURRENCIES as readonly string[]).includes(initialCurrency) ? initialCurrency : 'USD'
  );
  const [area, setArea] = useState<string>(searchParams.get('area') || 'All');
  const [data, setData] = useState<ShopsApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Visitor precise location stays strictly in browser memory
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsStatus, setGpsStatus] = useState<'idle' | 'requesting' | 'granted' | 'denied'>('idle');
  const [gpsMessage, setGpsMessage] = useState<string>('');

  useEffect(() => {
    const paramArea = searchParams.get('area');
    if (paramArea && paramArea !== area) {
      setArea(paramArea);
    }
  }, [searchParams]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    apiFetch<ShopsApiResponse>(
      `/api/shops?area=${encodeURIComponent(area)}&currency=${encodeURIComponent(currency)}`
    )
      .then((res) => {
        if (active) {
          setData(res);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load nearby exchange shops.');
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [area, currency]);

  function handleRequestLocation() {
    if (!('geolocation' in navigator)) {
      setGpsStatus('denied');
      setGpsMessage('Location is unavailable in this browser. Choose a city or area below.');
      return;
    }
    setGpsStatus('requesting');
    setGpsMessage('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setGpsStatus('granted');
        setGpsMessage('Sorted by straight-line distance from your browser location (never uploaded).');
      },
      () => {
        setGpsStatus('denied');
        setGpsMessage('Location access was denied or unavailable. Select a city or area below.');
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 }
    );
  }

  function selectArea(nextArea: string) {
    setArea(nextArea);
    const next = new URLSearchParams(searchParams);
    next.set('area', nextArea);
    next.set('currency', currency);
    setSearchParams(next, { replace: true });
  }

  const { sponsoredBranches, organicBranches } = useMemo(() => {
    if (!data) return { sponsoredBranches: [], organicBranches: [] };

    const withMeta = data.branches.map((branch) => {
      const distanceKm = coords
        ? haversineDistanceKm(coords.lat, coords.lng, branch.lat, branch.lng)
        : null;
      const matchingQuote =
        branch.quotes.find((q) => q.currency === currency && q.isActive) || null;
      return {
        branch,
        distanceKm,
        rate: matchingQuote?.rateThbPerUnit ?? null,
        quoteUpdatedAt: matchingQuote?.updatedAt ?? branch.updatedAt,
      };
    });

    const sponsored = withMeta.filter((entry) => entry.branch.isSponsored);

    // Preserve genuine distance and rate ordering in organic results
    const organic = [...withMeta].sort((a, b) => {
      if (a.distanceKm != null && b.distanceKm != null) {
        return a.distanceKm - b.distanceKm;
      }
      if (a.rate != null && b.rate != null && a.rate !== b.rate) {
        return b.rate - a.rate;
      }
      return a.branch.name.localeCompare(b.branch.name);
    });

    return { sponsoredBranches: sponsored, organicBranches: organic };
  }, [data, coords, currency]);

  return (
    <Layout previewMode={data?.previewMode}>
      <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-6 pb-10">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-[#06483B] dark:text-[#7AE4BF]">
              Nearby exchange shops
            </h1>
            <p className="text-sm text-[#4C5D57] dark:text-[#B5C7C0] mt-1">
              Verified branch coordinates, opening hours, and cash-buying rates across Thailand.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <select
              aria-label="Rate display currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value as SupportedCurrency)}
              className="min-h-[48px] px-3.5 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-white dark:bg-[#12211D] text-sm font-semibold text-[#06483B] dark:text-[#F3EFE3] focus:outline-none focus:ring-2 focus:ring-[#06483B] dark:focus:ring-[#7AE4BF]"
            >
              {SUPPORTED_CURRENCIES.map((c) => (
                <option key={c} value={c} className="bg-white dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3]">
                  Show {c} rate
                </option>
              ))}
            </select>

            <TactileButton
              type="button"
              variant="primary"
              onClick={handleRequestLocation}
              disabled={gpsStatus === 'requesting'}
            >
              <LocateFixed className="w-4 h-4" aria-hidden="true" />
              <span>
                {gpsStatus === 'requesting'
                  ? 'Checking location…'
                  : gpsStatus === 'granted'
                    ? 'Refresh my distance'
                    : 'Use my location'}
              </span>
            </TactileButton>
          </div>
        </div>

        {/* GPS status or immediate manual area fallback */}
        <div className="mt-5 p-4 rounded-2xl bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-[#06483B] dark:text-[#7AE4BF]">
                {gpsStatus === 'denied'
                  ? 'Manual city & area selection'
                  : 'Filter by city or area'}
              </p>
              {gpsMessage && (
                <p className="text-xs text-[#4C5D57] dark:text-[#B5C7C0] mt-0.5" role="status">
                  {gpsMessage}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Area filter">
              {['All', ...SUPPORTED_AREAS].map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => selectArea(item)}
                  className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#06483B] dark:focus-visible:ring-[#7AE4BF] ${
                    area === item
                      ? 'bg-[#06483B] dark:bg-[#0D6250] text-[#FAF8F1]'
                      : 'bg-[#F1EDE0] dark:bg-[#182B25] text-[#172722] dark:text-[#E7E2D4] hover:bg-[#E5DFCD] dark:hover:bg-[#213831]'
                  }`}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>
        </div>

        {loading && !data ? (
          <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-4">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-64 rounded-2xl bg-[#F1EDE0] dark:bg-[#182B25] animate-pulse" />
            ))}
          </div>
        ) : error ? (
          <div className="mt-6 p-6 rounded-2xl bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35] text-sm text-[#B42318] dark:text-[#FCA5A5]">
            {error}
          </div>
        ) : (
          <>
            {/* Sponsored Featured Section (Explicitly Labelled, Never Distorts Organic Ordering) */}
            {sponsoredBranches.length > 0 && (
              <div className="mt-6">
                <h2 className="text-sm font-semibold text-[#4C5D57] dark:text-[#B5C7C0] mb-3">
                  Featured placement · Sponsored
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {sponsoredBranches.map(({ branch, distanceKm, rate, quoteUpdatedAt }) => (
                    <BranchCard
                      key={`sponsored-${branch.id}`}
                      branch={branch}
                      currency={currency}
                      distanceKm={distanceKm}
                      rate={rate}
                      quoteUpdatedAt={quoteUpdatedAt}
                      sponsored
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Organic Branches Sorted by Distance / Rate */}
            <div className="mt-7">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h2 className="text-base font-bold text-[#06483B] dark:text-[#7AE4BF]">
                  {coords ? 'Closest published branches' : `Published branches (${organicBranches.length})`}
                </h2>
                <span className="text-xs text-[#4C5D57] dark:text-[#98AEA6]">
                  {coords ? 'Ordered by straight-line distance' : 'Ordered by best rate & name'}
                </span>
              </div>

              {organicBranches.length === 0 ? (
                <div className="p-8 rounded-2xl bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35] text-center">
                  <MapPin className="w-7 h-7 mx-auto text-[#4C5D57] dark:text-[#98AEA6]" aria-hidden="true" />
                  <p className="mt-2 font-semibold text-[#172722] dark:text-[#F3EFE3]">
                    No branches found in {area}
                  </p>
                  <p className="text-sm text-[#4C5D57] dark:text-[#B5C7C0] mt-1">
                    Switch to All areas or check online transfer options.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {organicBranches.map(({ branch, distanceKm, rate, quoteUpdatedAt }) => (
                    <BranchCard
                      key={branch.id}
                      branch={branch}
                      currency={currency}
                      distanceKm={distanceKm}
                      rate={rate}
                      quoteUpdatedAt={quoteUpdatedAt}
                    />
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </Layout>
  );
}

function BranchCard({
  branch,
  currency,
  distanceKm,
  rate,
  quoteUpdatedAt,
  sponsored = false,
}: {
  branch: BranchPublic;
  currency: SupportedCurrency;
  distanceKm: number | null;
  rate: number | null;
  quoteUpdatedAt: string;
  sponsored?: boolean;
}) {
  const directionsUrl = buildGoogleMapsDirectionsUrl(branch.lat, branch.lng, branch.address);

  return (
    <article className="bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35] rounded-2xl overflow-hidden flex flex-col">
      <div className="aspect-[16/10] w-full overflow-hidden bg-[#EAE5D3] dark:bg-[#182B25]">
        <BranchPhoto
          src={branch.photoUrl}
          alt={`${branch.name} ${branch.branchName} storefront`}
          title={branch.name}
          area={`${branch.city} · ${branch.area}`}
          className="w-full h-full"
        />
      </div>

      <div className="p-5 flex-1 flex flex-col justify-between gap-4">
        <div>
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-lg font-bold text-[#06483B] dark:text-[#7AE4BF] leading-snug">
                {branch.name}
              </h3>
              <p className="text-xs text-[#4C5D57] dark:text-[#B5C7C0] mt-0.5">
                {branch.branchName} · {branch.area}, {branch.city}
                {distanceKm != null && (
                  <span className="font-semibold text-[#172722] dark:text-[#F3EFE3] tabular-nums">
                    {' '}· {distanceKm} km away
                  </span>
                )}
              </p>
            </div>
            {sponsored && (
              <span className="text-xs font-semibold text-[#06483B] dark:text-[#FFD980] bg-[#F1EDE0] dark:bg-[#FFC653]/20 border border-[#E2DCCB] dark:border-[#FFC653]/35 px-2 py-0.5 rounded-md shrink-0">
                Sponsored
              </span>
            )}
          </div>

          <div className="mt-4 pt-3 border-t border-[#E2DCCB] dark:border-[#243D35] flex items-baseline justify-between gap-3">
            <div>
              <p className="text-xs text-[#4C5D57] dark:text-[#B5C7C0]">{currency} cash buying rate</p>
              <p className="text-2xl font-bold tabular-nums text-[#06483B] dark:text-[#7AE4BF]">
                {rate != null
                  ? `฿${rate.toFixed(currency === 'BDT' || currency === 'INR' ? 4 : 2)}`
                  : 'Check counter'}
              </p>
            </div>
            <p className="text-xs text-[#4C5D57] dark:text-[#98AEA6] text-right tabular-nums">
              Updated {formatBangkokDateTime(quoteUpdatedAt)}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <a
            href={directionsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="tactile-btn inline-flex items-center justify-center gap-1.5 min-h-[48px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] border-b-[3px] border-b-[#C2B9A1] dark:border-b-[#1E352E] bg-[#FAF8F1] dark:bg-[#182B25] text-sm font-semibold text-[#06483B] dark:text-[#F3EFE3] hover:bg-[#F1EDE0] dark:hover:bg-[#1E352E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#06483B] dark:focus-visible:ring-[#7AE4BF]"
          >
            <Navigation className="w-4 h-4" aria-hidden="true" />
            <span>Directions</span>
          </a>
          <Link
            to={`/shops/${branch.slug}`}
            className="tactile-btn inline-flex items-center justify-center gap-1.5 min-h-[48px] px-3 rounded-xl bg-[#FFC653] text-[#172722] border border-[#E5AD3B] border-b-[3px] border-b-[#C88E1A] text-sm font-semibold hover:bg-[#FFD06E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#06483B] dark:focus-visible:ring-[#7AE4BF]"
          >
            <span>Branch details</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </article>
  );
}
