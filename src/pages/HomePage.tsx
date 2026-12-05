import { ArrowRight, ExternalLink, MapPin } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FaqSection } from '../components/FaqSection.tsx';
import { Layout } from '../components/Layout.tsx';
import { TactileButton } from '../components/TactileButton.tsx';
import { apiFetch } from '../lib/api.ts';
import {
  CURRENCY_META,
  evaluateAndRankQuotes,
  formatBangkokDateTime,
  formatThb,
} from '../shared/fx.ts';
import {
  DenominationTier,
  EvaluatedQuote,
  OnlineOffer,
  PartnerQuote,
  ReferenceRate,
  SUPPORTED_CURRENCIES,
  SupportedCurrency,
} from '../shared/types.ts';

interface HomeApiResponse {
  previewMode: boolean;
  currency: SupportedCurrency;
  amount: number;
  denomination: DenominationTier;
  referenceRates: ReferenceRate[];
  selectedReferenceRate: ReferenceRate | null;
  referenceStaleReason: string | null;
  cashQuotes: EvaluatedQuote<PartnerQuote>[];
  onlineOffers: EvaluatedQuote<OnlineOffer>[];
  publishedBranchCount: number;
}

export function HomePage() {
  const navigate = useNavigate();
  const [currency, setCurrency] = useState<SupportedCurrency>('USD');
  const [amountInput, setAmountInput] = useState<string>('100');
  const [denomination, setDenomination] = useState<DenominationTier>('any');
  const [data, setData] = useState<HomeApiResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [clickBusyId, setClickBusyId] = useState<string | null>(null);

  const numericAmount = useMemo(() => {
    const parsed = Number(amountInput);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  }, [amountInput]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    apiFetch<HomeApiResponse>(
      `/api/home?currency=${encodeURIComponent(currency)}&amount=${encodeURIComponent(
        numericAmount || 100
      )}&denomination=${encodeURIComponent(denomination)}`
    )
      .then((res) => {
        if (active) {
          setData(res);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load exchange rates.');
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [currency, denomination]);

  const rankedCash = useMemo(() => {
    if (!data) return [];
    const items = data.cashQuotes.map((q) => q.item);
    return evaluateAndRankQuotes(items, {
      currency,
      amount: numericAmount,
      denomination,
    });
  }, [data, currency, numericAmount, denomination]);

  const rankedOnline = useMemo(() => {
    if (!data) return [];
    const items = data.onlineOffers.map((o) => o.item);
    return evaluateAndRankQuotes(items, {
      currency,
      amount: numericAmount,
    });
  }, [data, currency, numericAmount]);

  const selectedRefRate = useMemo(() => {
    return data?.referenceRates.find((r) => r.currency === currency) || null;
  }, [data, currency]);

  const bestCash = rankedCash.find((q) => q.isBestRate) || null;
  const heroRate = bestCash ? bestCash.item.rateThbPerUnit : selectedRefRate?.rateThbPerUnit ?? null;
  const heroThb = bestCash
    ? bestCash.thbReceived
    : heroRate != null && numericAmount > 0
      ? Math.round(numericAmount * heroRate * 100) / 100
      : null;

  async function handleOutboundClick(offer: OnlineOffer) {
    setClickBusyId(offer.id);
    try {
      const res = await apiFetch<{ clickId: string; destinationUrl: string }>('/api/referrals/click', {
        method: 'POST',
        body: JSON.stringify({
          offerId: offer.id,
          currency,
          amount: numericAmount || 100,
        }),
      });
      window.location.assign(res.destinationUrl);
    } catch {
      setClickBusyId(null);
    }
  }

  function handleCurrencyChange(next: SupportedCurrency) {
    setCurrency(next);
    if (!amountInput || Number(amountInput) === CURRENCY_META[currency].defaultAmount) {
      setAmountInput(String(CURRENCY_META[next].defaultAmount));
    }
  }

  return (
    <Layout previewMode={data?.previewMode}>
      {/* Hero / First Screen — instantaneous zero-delay rendering */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-5 pb-8 sm:pt-10 sm:pb-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-stretch">
          {/* Left / Mobile Primary Above-the-Fold Converter */}
          <div className="lg:col-span-7 flex flex-col justify-between">
            <div>
              <h1
                className="text-3xl sm:text-4xl lg:text-[2.75rem] font-bold tracking-tight text-[#06483B] dark:text-[#7AE4BF] leading-[1.12]"
                style={{ textWrap: 'balance' }}
              >
                Exchange money in Thailand
              </h1>
              <p className="mt-2.5 text-sm sm:text-base text-[#4C5D57] dark:text-[#B5C7C0] max-w-xl">
                Check what you actually receive in Thai baht after fees, then compare nearby cash shops and online transfers.
              </p>

              {/* Converter Card */}
              <div className="mt-5 bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35] rounded-2xl p-4 sm:p-6 shadow-xs transition-colors">
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                  <div className="sm:col-span-7">
                    <label
                      htmlFor="hero-amount"
                      className="block text-xs font-medium text-[#4C5D57] dark:text-[#B5C7C0] mb-1.5"
                    >
                      Your budget
                    </label>
                    <input
                      id="hero-amount"
                      type="number"
                      min="1"
                      step="any"
                      inputMode="decimal"
                      value={amountInput}
                      onChange={(e) => setAmountInput(e.target.value)}
                      className="w-full min-h-[48px] px-3.5 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-xl font-bold tabular-nums text-[#172722] dark:text-[#F3EFE3] focus:outline-none focus:ring-2 focus:ring-[#06483B] dark:focus:ring-[#7AE4BF] focus:bg-white dark:focus:bg-[#1D352E]"
                    />
                  </div>
                  <div className="sm:col-span-5">
                    <label
                      htmlFor="hero-currency"
                      className="block text-xs font-medium text-[#4C5D57] dark:text-[#B5C7C0] mb-1.5"
                    >
                      Currency
                    </label>
                    <select
                      id="hero-currency"
                      value={currency}
                      onChange={(e) => handleCurrencyChange(e.target.value as SupportedCurrency)}
                      className="w-full min-h-[48px] px-3.5 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-base font-semibold text-[#06483B] dark:text-[#F3EFE3] focus:outline-none focus:ring-2 focus:ring-[#06483B] dark:focus:ring-[#7AE4BF] focus:bg-white dark:focus:bg-[#1D352E]"
                    >
                      {SUPPORTED_CURRENCIES.map((code) => (
                        <option key={code} value={code} className="bg-white dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3]">
                          {code} — {CURRENCY_META[code].name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Large THB Result */}
                <div className="mt-5 pt-5 border-t border-[#E2DCCB] dark:border-[#243D35]">
                  <div className="flex items-baseline justify-between gap-3 flex-wrap">
                    <span className="text-xs font-medium text-[#4C5D57] dark:text-[#B5C7C0]">
                      {bestCash
                        ? `Best cash counter (${bestCash.item.providerName})`
                        : selectedRefRate
                          ? `Reference rate (${selectedRefRate.providerName})`
                          : 'Estimated Thai baht'}
                    </span>
                    {selectedRefRate && (
                      <span className="text-xs text-[#4C5D57] dark:text-[#98AEA6] tabular-nums">
                        {selectedRefRate.isStale ? 'Stale · ' : ''}
                        Updated {formatBangkokDateTime(bestCash ? bestCash.item.updatedAt : selectedRefRate.fetchedAt)}
                      </span>
                    )}
                  </div>

                  {loading && !data ? (
                    <div className="mt-2 h-12 w-48 rounded-lg bg-[#F1EDE0] dark:bg-[#182B25] animate-pulse" />
                  ) : error ? (
                    <p className="mt-2 text-lg font-semibold text-[#B42318] dark:text-[#FCA5A5]">{error}</p>
                  ) : heroThb != null && numericAmount > 0 ? (
                    <div className="mt-1.5 flex items-baseline gap-3 flex-wrap">
                      <p
                        data-testid="hero-thb-result"
                        className="text-4xl sm:text-5xl font-bold tracking-tight tabular-nums text-[#06483B] dark:text-[#7AE4BF]"
                      >
                        {formatThb(heroThb, heroThb < 100 ? 2 : 0)}
                      </p>
                      {heroRate && (
                        <span className="text-sm font-mono tabular-nums text-[#4C5D57] dark:text-[#B5C7C0]">
                          1 {currency} = {heroRate.toFixed(currency === 'BDT' || currency === 'INR' ? 4 : 2)} THB
                        </span>
                      )}
                    </div>
                  ) : (
                    <p className="mt-2 text-2xl font-bold text-[#4C5D57] dark:text-[#B5C7C0]">
                      {numericAmount <= 0 ? 'Enter an amount' : 'Rate unavailable'}
                    </p>
                  )}

                  {bestCash?.comparisonDiffThb && bestCash.comparisonTargetName && (
                    <p className="mt-2 text-sm font-medium text-[#06483B] dark:text-[#7AE4BF] tabular-nums">
                      You get {formatThb(bestCash.comparisonDiffThb)} more than {bestCash.comparisonTargetName}
                    </p>
                  )}
                </div>

                {/* Primary Action */}
                <div className="mt-5">
                  <TactileButton
                    type="button"
                    fullWidth
                    onClick={() => navigate(`/shops?currency=${currency}&amount=${numericAmount || 100}`)}
                  >
                    <MapPin className="w-4 h-4" aria-hidden="true" />
                    <span>Find nearby shops</span>
                  </TactileButton>
                </div>
              </div>
            </div>
          </div>

          {/* Right on Desktop / Below Main Action on Mobile: Compact Bangkok Riverside Photograph */}
          <div className="lg:col-span-5 flex flex-col">
            <div className="h-52 sm:h-64 lg:h-full rounded-2xl overflow-hidden border border-[#E2DCCB] dark:border-[#243D35] bg-[#EAE5D3] dark:bg-[#182B25] relative">
              <img
                src="/src/assets/images/bangkok_riverside_hero_1796459225276.jpg"
                alt="Morning longtail boat passing Wat Arun on the Chao Phraya riverside in Bangkok"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#172722]/85 via-[#172722]/40 to-transparent p-4">
                <p className="text-xs font-medium text-[#FAF8F1]">
                  Bangkok · Sukhumvit · Phuket · Pattaya
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Compact Five-Currency Reference Board */}
      <motion.section
        initial={{ opacity: 0, y: 14 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.12 }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        className="max-w-6xl mx-auto px-4 sm:px-6 py-6 border-t border-[#E2DCCB] dark:border-[#243D35]"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-[#06483B] dark:text-[#7AE4BF]">
              Reference rate board
            </h2>
            <p className="text-xs text-[#4C5D57] dark:text-[#B5C7C0] mt-0.5">
              Reference rate per 1 unit · Tap a currency to calculate
            </p>
          </div>
          {selectedRefRate && (
            <span className="text-xs text-[#4C5D57] dark:text-[#98AEA6] tabular-nums">
              Source: {selectedRefRate.providerName} · {selectedRefRate.isStale ? 'Stale snapshot' : 'Current'} ·{' '}
              {formatBangkokDateTime(selectedRefRate.fetchedAt)}
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          {SUPPORTED_CURRENCIES.map((code) => {
            const rateObj = data?.referenceRates.find((r) => r.currency === code);
            const active = code === currency;
            return (
              <button
                key={code}
                type="button"
                onClick={() => handleCurrencyChange(code)}
                className={`text-left p-3.5 rounded-xl border transition-colors min-h-[76px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#06483B] dark:focus-visible:ring-[#7AE4BF] ${
                  active
                    ? 'bg-[#06483B] dark:bg-[#0D6250] text-[#FAF8F1] border-[#06483B] dark:border-[#7AE4BF]/50'
                    : 'bg-white dark:bg-[#12211D] text-[#172722] dark:text-[#F3EFE3] border-[#E2DCCB] dark:border-[#243D35] hover:border-[#06483B]/45 dark:hover:border-[#7AE4BF]/45'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-sm">{code}</span>
                  <span
                    className={`text-xs ${
                      active ? 'text-[#FFC653]' : 'text-[#4C5D57] dark:text-[#B5C7C0]'
                    }`}
                  >
                    {rateObj ? (rateObj.isStale ? 'Stale' : 'Reference rate') : 'Unavailable'}
                  </span>
                </div>
                <p className="mt-1.5 font-mono text-lg font-semibold tabular-nums">
                  {rateObj
                    ? `฿${rateObj.rateThbPerUnit.toFixed(code === 'BDT' || code === 'INR' ? 4 : 2)}`
                    : 'Rate unavailable'}
                </p>
              </button>
            );
          })}
        </div>
      </motion.section>

      {/* Cash Exchange Comparison (Bank Cash vs Local Shops) */}
      <motion.section
        initial={{ opacity: 0, y: 14 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.12 }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        className="max-w-6xl mx-auto px-4 sm:px-6 py-8 border-t border-[#E2DCCB] dark:border-[#243D35]"
      >
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-5">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-[#06483B] dark:text-[#7AE4BF]">
              Cash exchange in Thailand
            </h2>
            <p className="text-sm text-[#4C5D57] dark:text-[#B5C7C0] mt-1">
              Bank cash-buying counters and local exchange shops for{' '}
              <span className="font-semibold text-[#172722] dark:text-[#F3EFE3] tabular-nums">
                {numericAmount > 0 ? numericAmount.toLocaleString() : 0} {currency}
              </span>
              .
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#F1EDE0] dark:bg-[#182B25] rounded-xl border border-[#E2DCCB] dark:border-[#2D4B41] self-start overflow-x-auto max-w-full">
            {(
              [
                ['any', 'All bills'],
                ['large', 'Large ($50–$100)'],
                ['small', 'Small bills'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setDenomination(val)}
                className={`px-3 py-2 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#06483B] dark:focus-visible:ring-[#7AE4BF] ${
                  denomination === val
                    ? 'bg-white dark:bg-[#0D6250] text-[#06483B] dark:text-[#FAF8F1] font-semibold shadow-xs'
                    : 'text-[#4C5D57] dark:text-[#B5C7C0] hover:text-[#172722] dark:hover:text-[#F3EFE3]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {rankedCash.length === 0 ? (
          <div className="bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35] rounded-2xl p-6 text-sm text-[#4C5D57] dark:text-[#B5C7C0]">
            No cash exchange quotes are currently published for {currency}.
          </div>
        ) : (
          <div className="divide-y divide-[#E2DCCB] dark:divide-[#243D35] bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35] rounded-2xl overflow-hidden">
            {rankedCash.map((row) => (
              <div
                key={row.item.id}
                className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    <span className="font-bold text-base text-[#172722] dark:text-[#F3EFE3]">
                      {row.item.providerName}
                    </span>
                    {row.isBestRate && (
                      <span className="text-xs font-semibold text-[#06483B] dark:text-[#FFD980] bg-[#FFC653]/45 dark:bg-[#FFC653]/20 border border-transparent dark:border-[#FFC653]/35 px-2 py-0.5 rounded-md">
                        Best rate
                      </span>
                    )}
                    {row.isStale && (
                      <span className="text-xs font-medium text-[#B42318] dark:text-[#FCA5A5]">
                        Stale quote
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#4C5D57] dark:text-[#B5C7C0] mt-1">
                    {row.item.providerType === 'bank' ? 'Bank cash counter' : 'Local exchange shop'}
                    {' · '}
                    <span className="font-mono tabular-nums text-[#172722] dark:text-[#E7E2D4]">
                      1 {currency} = {row.item.rateThbPerUnit.toFixed(currency === 'BDT' || currency === 'INR' ? 4 : 2)} THB
                    </span>
                    {row.totalFeeInSource > 0 && (
                      <>
                        {' · '}
                        <span className="tabular-nums">
                          Fee deducted: {row.totalFeeInSource} {currency}
                        </span>
                      </>
                    )}
                    {' · '}
                    Updated {formatBangkokDateTime(row.item.updatedAt)}
                  </p>
                  {row.item.notes && (
                    <p className="text-xs text-[#4C5D57] dark:text-[#98AEA6] mt-1">{row.item.notes}</p>
                  )}
                  {row.ineligibleReason && (
                    <p className="text-xs font-medium text-[#B42318] dark:text-[#FCA5A5] mt-1">
                      {row.ineligibleReason}
                    </p>
                  )}
                  {row.comparisonDiffThb != null && row.comparisonDiffThb > 0 && row.comparisonTargetName && (
                    <p className="text-xs font-semibold text-[#06483B] dark:text-[#7AE4BF] mt-1 tabular-nums">
                      You get {formatThb(row.comparisonDiffThb)} more than {row.comparisonTargetName}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                  <div className="sm:text-right">
                    <p className="text-xl sm:text-2xl font-bold tabular-nums text-[#06483B] dark:text-[#7AE4BF]">
                      {row.isIncomplete ? 'Rate unavailable' : formatThb(row.thbReceived, row.thbReceived < 100 ? 2 : 0)}
                    </p>
                    <p className="text-xs text-[#4C5D57] dark:text-[#B5C7C0]">THB received</p>
                  </div>
                  {row.item.branchSlug && (
                    <Link
                      to={`/shops/${row.item.branchSlug}`}
                      className="tactile-btn inline-flex items-center justify-center min-h-[48px] px-4 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] border-b-[3px] border-b-[#C2B9A1] dark:border-b-[#1E352E] bg-[#FAF8F1] dark:bg-[#182B25] text-sm font-semibold text-[#06483B] dark:text-[#F3EFE3] hover:bg-[#F1EDE0] dark:hover:bg-[#1E352E] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#06483B] dark:focus-visible:ring-[#7AE4BF]"
                    >
                      <span>View shop</span>
                      <ArrowRight className="w-4 h-4 ml-1.5" aria-hidden="true" />
                    </Link>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </motion.section>

      {/* Online Transfer Comparison (Grouped Separately) */}
      <motion.section
        initial={{ opacity: 0, y: 14 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.12 }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        className="max-w-6xl mx-auto px-4 sm:px-6 py-8 border-t border-[#E2DCCB] dark:border-[#243D35]"
      >
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-5">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-[#06483B] dark:text-[#7AE4BF]">
              Online delivery to a Thai bank
            </h2>
            <p className="text-sm text-[#4C5D57] dark:text-[#B5C7C0] mt-1">
              Digital remittance quotes for{' '}
              <span className="font-semibold text-[#172722] dark:text-[#F3EFE3] tabular-nums">
                {numericAmount > 0 ? numericAmount.toLocaleString() : 0} {currency}
              </span>{' '}
              after transfer fees.
            </p>
          </div>
          <Link
            to={`/online?currency=${currency}&amount=${numericAmount || 100}`}
            className="text-sm font-semibold text-[#06483B] dark:text-[#7AE4BF] underline underline-offset-4 whitespace-nowrap shrink-0"
          >
            Compare all online options
          </Link>
        </div>

        {rankedOnline.length === 0 ? (
          <div className="bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35] rounded-2xl p-6 text-sm text-[#4C5D57] dark:text-[#B5C7C0]">
            No online transfer partners are currently configured for {currency}.
          </div>
        ) : (
          <div className="divide-y divide-[#E2DCCB] dark:divide-[#243D35] bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35] rounded-2xl overflow-hidden">
            {rankedOnline.map((row) => (
              <div
                key={row.item.id}
                className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="min-w-0 max-w-2xl">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    <span className="font-bold text-base text-[#172722] dark:text-[#F3EFE3]">
                      {row.item.providerName}
                    </span>
                    {row.isBestRate && (
                      <span className="text-xs font-semibold text-[#06483B] dark:text-[#FFD980] bg-[#FFC653]/45 dark:bg-[#FFC653]/20 border border-transparent dark:border-[#FFC653]/35 px-2 py-0.5 rounded-md">
                        Best rate
                      </span>
                    )}
                    {row.isStale && (
                      <span className="text-xs font-medium text-[#B42318] dark:text-[#FCA5A5]">
                        Stale quote
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#4C5D57] dark:text-[#B5C7C0] mt-1">
                    {row.item.transferRoute.replace(/_/g, ' ')} · {row.item.deliverySpeed} ·{' '}
                    <span className="font-mono tabular-nums text-[#172722] dark:text-[#E7E2D4]">
                      1 {currency} = {row.item.rateThbPerUnit.toFixed(currency === 'BDT' || currency === 'INR' ? 4 : 2)} THB
                    </span>
                    {row.totalFeeInSource > 0 && (
                      <>
                        {' · '}
                        <span className="tabular-nums">
                          Fee: {row.totalFeeInSource} {currency}
                        </span>
                      </>
                    )}
                  </p>
                  {row.comparisonDiffThb != null && row.comparisonDiffThb > 0 && row.comparisonTargetName && (
                    <p className="text-xs font-semibold text-[#06483B] dark:text-[#7AE4BF] mt-1 tabular-nums">
                      You get {formatThb(row.comparisonDiffThb)} more than {row.comparisonTargetName}
                    </p>
                  )}
                  <p className="text-[11px] text-[#4C5D57] dark:text-[#98AEA6] mt-1.5">
                    {row.item.disclosureText}
                  </p>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                  <div className="sm:text-right">
                    <p className="text-xl sm:text-2xl font-bold tabular-nums text-[#06483B] dark:text-[#7AE4BF]">
                      {formatThb(row.thbReceived, row.thbReceived < 100 ? 2 : 0)}
                    </p>
                    <p className="text-xs text-[#4C5D57] dark:text-[#B5C7C0]">THB delivered</p>
                  </div>
                  <TactileButton
                    type="button"
                    variant="secondary"
                    disabled={clickBusyId === row.item.id}
                    onClick={() => handleOutboundClick(row.item)}
                  >
                    <span>{clickBusyId === row.item.id ? 'Opening…' : 'Visit partner'}</span>
                    <ExternalLink className="w-4 h-4" aria-hidden="true" />
                  </TactileButton>
                </div>
              </div>
            ))}
          </div>
        )}
      </motion.section>

      {/* Project-Based FAQ Accordion Section */}
      <FaqSection />
    </Layout>
  );
}
