import { ExternalLink } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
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
  EvaluatedQuote,
  OnlineOffer,
  SUPPORTED_CURRENCIES,
  SupportedCurrency,
} from '../shared/types.ts';

interface OnlineApiResponse {
  previewMode: boolean;
  currency: SupportedCurrency;
  amount: number;
  offers: EvaluatedQuote<OnlineOffer>[];
}

export function OnlinePage() {
  const [searchParams] = useSearchParams();
  const initialCurrency = (searchParams.get('currency') || 'USD').toUpperCase() as SupportedCurrency;
  const [currency, setCurrency] = useState<SupportedCurrency>(
    (SUPPORTED_CURRENCIES as readonly string[]).includes(initialCurrency) ? initialCurrency : 'USD'
  );
  const [amountInput, setAmountInput] = useState<string>(searchParams.get('amount') || '100');
  const [data, setData] = useState<OnlineApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [clickBusyId, setClickBusyId] = useState<string | null>(null);

  const numericAmount = useMemo(() => {
    const val = Number(amountInput);
    return Number.isFinite(val) && val > 0 ? val : 0;
  }, [amountInput]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    apiFetch<OnlineApiResponse>(
      `/api/online?currency=${encodeURIComponent(currency)}&amount=${encodeURIComponent(numericAmount || 100)}`
    )
      .then((res) => {
        if (active) {
          setData(res);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load online transfer quotes.');
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [currency]);

  const ranked = useMemo(() => {
    if (!data) return [];
    return evaluateAndRankQuotes(
      data.offers.map((o) => o.item),
      { currency, amount: numericAmount }
    );
  }, [data, currency, numericAmount]);

  async function handlePartnerVisit(offer: OnlineOffer) {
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

  return (
    <Layout previewMode={data?.previewMode}>
      <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-6 pb-12">
        <h1 className="text-2xl sm:text-3xl font-bold text-[#06483B] dark:text-[#7AE4BF]">
          Send money online to Thailand
        </h1>
        <p className="text-sm text-[#4C5D57] dark:text-[#B5C7C0] mt-1.5 max-w-2xl">
          Compare digital transfer services sending to a Thai bank account or PromptPay. Every quote shows net THB delivered after transfer fees.
        </p>

        <div className="mt-5 bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35] rounded-2xl p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-7">
            <label
              htmlFor="online-amount"
              className="block text-xs font-medium text-[#4C5D57] dark:text-[#B5C7C0] mb-1"
            >
              Total send budget
            </label>
            <input
              id="online-amount"
              type="number"
              min="1"
              step="any"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              className="w-full min-h-[48px] px-3.5 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-lg font-bold tabular-nums text-[#172722] dark:text-[#F3EFE3] focus:outline-none focus:ring-2 focus:ring-[#06483B] dark:focus:ring-[#7AE4BF]"
            />
          </div>
          <div className="sm:col-span-5">
            <label
              htmlFor="online-currency"
              className="block text-xs font-medium text-[#4C5D57] dark:text-[#B5C7C0] mb-1"
            >
              Send currency
            </label>
            <select
              id="online-currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value as SupportedCurrency)}
              className="w-full min-h-[48px] px-3.5 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-sm font-semibold text-[#06483B] dark:text-[#F3EFE3] focus:outline-none focus:ring-2 focus:ring-[#06483B] dark:focus:ring-[#7AE4BF]"
            >
              {SUPPORTED_CURRENCIES.map((c) => (
                <option key={c} value={c} className="bg-white dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3]">
                  {c} — {CURRENCY_META[c].name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-6">
          {loading && !data ? (
            <div className="h-44 rounded-2xl bg-[#F1EDE0] dark:bg-[#182B25] animate-pulse" />
          ) : error ? (
            <div className="p-6 rounded-2xl bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35] text-sm text-[#B42318] dark:text-[#FCA5A5]">
              {error}
            </div>
          ) : ranked.length === 0 ? (
            <div className="p-6 rounded-2xl bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35] text-sm text-[#4C5D57] dark:text-[#B5C7C0]">
              No active online transfer partners are configured for {currency} yet.
            </div>
          ) : (
            <div className="divide-y divide-[#E2DCCB] dark:divide-[#243D35] bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35] rounded-2xl overflow-hidden">
              {ranked.map((row) => (
                <div
                  key={row.item.id}
                  className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="max-w-xl">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-bold text-lg text-[#172722] dark:text-[#F3EFE3]">
                        {row.item.providerName}
                      </h2>
                      {row.isBestRate && (
                        <span className="text-xs font-semibold text-[#06483B] dark:text-[#FFD980] bg-[#FFC653]/45 dark:bg-[#FFC653]/20 border border-transparent dark:border-[#FFC653]/35 px-2 py-0.5 rounded-md">
                          Best rate
                        </span>
                      )}
                      {row.isStale && (
                        <span className="text-xs text-[#B42318] dark:text-[#FCA5A5]">Stale quote</span>
                      )}
                    </div>
                    <p className="text-xs text-[#4C5D57] dark:text-[#B5C7C0] mt-1">
                      {row.item.transferRoute.replace(/_/g, ' ')} · {row.item.deliverySpeed} ·{' '}
                      <span className="font-mono tabular-nums text-[#172722] dark:text-[#E7E2D4]">
                        1 {currency} = {row.item.rateThbPerUnit.toFixed(currency === 'BDT' || currency === 'INR' ? 4 : 2)} THB
                      </span>
                      {' · '}
                      Fee: {row.totalFeeInSource} {currency} · Updated {formatBangkokDateTime(row.item.updatedAt)}
                    </p>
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
                    <p className="text-[11px] text-[#4C5D57] dark:text-[#98AEA6] mt-2">
                      {row.item.disclosureText}
                    </p>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                    <div className="sm:text-right">
                      <p className="text-2xl font-bold tabular-nums text-[#06483B] dark:text-[#7AE4BF]">
                        {formatThb(row.thbReceived, row.thbReceived < 100 ? 2 : 0)}
                      </p>
                      <p className="text-xs text-[#4C5D57] dark:text-[#B5C7C0]">Net THB delivered</p>
                    </div>
                    <TactileButton
                      type="button"
                      variant="primary"
                      disabled={clickBusyId === row.item.id}
                      onClick={() => handlePartnerVisit(row.item)}
                    >
                      <span>{clickBusyId === row.item.id ? 'Opening…' : 'Send online'}</span>
                      <ExternalLink className="w-4 h-4" aria-hidden="true" />
                    </TactileButton>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Layout>
  );
}
