import { normalizeRateToThbPerUnit } from '../../src/shared/fx.ts';
import { ReferenceRate, SUPPORTED_CURRENCIES, SupportedCurrency } from '../../src/shared/types.ts';
import { DbClient, Env } from './types.ts';

interface ProviderFetchResult {
  ok: true;
  providerName: string;
  rates: Record<SupportedCurrency, number>;
  fetchedAt: string;
  nextUpdateAt: string;
}

interface ProviderFetchFailure {
  ok: false;
  error: string;
}

export async function fetchFromFxProvider(
  env: Env,
  fetchFn: typeof fetch = fetch
): Promise<ProviderFetchResult | ProviderFetchFailure> {
  const apiKey = env.FX_API_KEY?.trim();
  if (!apiKey) {
    return { ok: false, error: 'FX_API_KEY is not configured.' };
  }

  try {
    const targetUrl = `https://v6.exchangerate-api.com/v6/${encodeURIComponent(apiKey)}/latest/THB`;
    const res = await fetchFn(targetUrl, {
      headers: { Accept: 'application/json' },
    });

    if (!res.ok) {
      return { ok: false, error: `ExchangeRate-API returned HTTP ${res.status}` };
    }

    const payload = (await res.json()) as Record<string, unknown>;
    if (payload.result === 'error') {
      return {
        ok: false,
        error: `ExchangeRate-API error: ${String(payload['error-type'] || 'unknown')}`,
      };
    }

    const rawRates = payload.conversion_rates as Record<string, unknown> | undefined;
    if (!rawRates || typeof rawRates !== 'object') {
      return { ok: false, error: 'ExchangeRate-API response missing conversion_rates.' };
    }

    const rates = {} as Record<SupportedCurrency, number>;
    for (const currency of SUPPORTED_CURRENCIES) {
      const val = Number(rawRates[currency]);
      if (!Number.isFinite(val) || val <= 0) {
        return { ok: false, error: `ExchangeRate-API response missing valid rate for ${currency}` };
      }
      rates[currency] = val;
    }

    const fetchedAt = payload.time_last_update_unix
      ? new Date(Number(payload.time_last_update_unix) * 1000).toISOString()
      : new Date().toISOString();

    const nextUpdateAt = payload.time_next_update_unix
      ? new Date(Number(payload.time_next_update_unix) * 1000).toISOString()
      : new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

    return {
      ok: true,
      providerName: 'ExchangeRate-API',
      rates,
      fetchedAt,
      nextUpdateAt,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to reach ExchangeRate-API.',
    };
  }
}

export async function getOrRefreshReferenceRates(
  db: DbClient,
  env: Env,
  forceRefresh = false,
  fetchFn: typeof fetch = fetch
): Promise<{ rates: ReferenceRate[]; staleReason: string | null }> {
  const existingRes = await db.execute(
    `SELECT currency, rate_thb_per_unit, raw_rate, raw_base, provider_name, fetched_at, next_update_at, is_stale, error_message FROM reference_rates`
  );

  const existing = existingRes.rows.map((r) => ({
    currency: String(r.currency) as SupportedCurrency,
    rateThbPerUnit: Number(r.rate_thb_per_unit),
    rawRate: Number(r.raw_rate),
    rawBase: String(r.raw_base),
    providerName: String(r.provider_name),
    fetchedAt: String(r.fetched_at),
    nextUpdateAt: String(r.next_update_at),
    isStale: Number(r.is_stale) === 1,
    errorMessage: String(r.error_message || ''),
  }));

  const nowMs = Date.now();
  const hasAllCurrencies = SUPPORTED_CURRENCIES.every((c) => existing.some((r) => r.currency === c));
  const needsRefresh =
    forceRefresh ||
    !hasAllCurrencies ||
    existing.some((r) => {
      const nextMs = Date.parse(r.nextUpdateAt);
      return !Number.isFinite(nextMs) || nextMs <= nowMs;
    });

  if (!needsRefresh) {
    return { rates: existing, staleReason: null };
  }

  if (!env.FX_API_KEY?.trim()) {
    if (existing.length > 0) {
      const markedStale = existing.map((r) => ({
        ...r,
        isStale: Date.parse(r.nextUpdateAt) <= nowMs ? true : r.isStale,
      }));
      return {
        rates: markedStale,
        staleReason: markedStale.some((r) => r.isStale)
          ? 'Cached reference snapshot expired and FX_API_KEY is not configured.'
          : null,
      };
    }
    return { rates: [], staleReason: 'FX_API_KEY is not configured.' };
  }

  const fetched = await fetchFromFxProvider(env, fetchFn);
  if (fetched.ok) {
    const stmts = SUPPORTED_CURRENCIES.map((currency) => {
      const rawPerThb = fetched.rates[currency];
      const thbPerUnit = normalizeRateToThbPerUnit(rawPerThb, 'THB', currency);
      return {
        sql: `INSERT INTO reference_rates (currency, rate_thb_per_unit, raw_rate, raw_base, provider_name, fetched_at, next_update_at, is_stale, error_message)
              VALUES (?, ?, ?, 'THB', ?, ?, ?, 0, '')
              ON CONFLICT(currency) DO UPDATE SET
                rate_thb_per_unit = excluded.rate_thb_per_unit,
                raw_rate = excluded.raw_rate,
                raw_base = excluded.raw_base,
                provider_name = excluded.provider_name,
                fetched_at = excluded.fetched_at,
                next_update_at = excluded.next_update_at,
                is_stale = 0,
                error_message = ''`,
        args: [
          currency,
          thbPerUnit,
          rawPerThb,
          fetched.providerName,
          fetched.fetchedAt,
          fetched.nextUpdateAt,
        ],
      };
    });
    await db.batch(stmts, 'write');

    return {
      rates: SUPPORTED_CURRENCIES.map((currency) => ({
        currency,
        rateThbPerUnit: normalizeRateToThbPerUnit(fetched.rates[currency], 'THB', currency),
        rawRate: fetched.rates[currency],
        rawBase: 'THB',
        providerName: fetched.providerName,
        fetchedAt: fetched.fetchedAt,
        nextUpdateAt: fetched.nextUpdateAt,
        isStale: false,
      })),
      staleReason: null,
    };
  }

  if (existing.length > 0) {
    await db.execute({
      sql: `UPDATE reference_rates SET is_stale = 1, error_message = ?`,
      args: [fetched.error],
    });
    return {
      rates: existing.map((r) => ({ ...r, isStale: true, errorMessage: fetched.error })),
      staleReason: fetched.error,
    };
  }

  return { rates: [], staleReason: fetched.error };
}
