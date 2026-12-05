import {
  DenominationTier,
  EvaluatedQuote,
  OnlineOffer,
  PartnerQuote,
  SupportedCurrency,
} from './types.ts';

export const CURRENCY_META: Record<
  SupportedCurrency,
  { name: string; symbol: string; defaultAmount: number; note: string }
> = {
  USD: { name: 'US Dollar', symbol: '$', defaultAmount: 100, note: 'Clean $100 / $50 bills often get higher booth rates' },
  EUR: { name: 'Euro', symbol: '€', defaultAmount: 100, note: 'Crisp €50–€200 notes accepted at most booths' },
  GBP: { name: 'British Pound', symbol: '£', defaultAmount: 100, note: 'Polymer £20 and £50 notes widely accepted' },
  BDT: { name: 'Bangladeshi Taka', symbol: '৳', defaultAmount: 10000, note: 'Selected Bangkok & Sukhumvit specialists' },
  INR: { name: 'Indian Rupee', symbol: '₹', defaultAmount: 10000, note: 'Check ₹500 notes and booth limits before visiting' },
};

const STALE_THRESHOLD_MS = 48 * 60 * 60 * 1000;

/**
 * Normalizes any provider quote into THB per 1 unit of source currency.
 * If the feed is THB-based (quoting foreign currency units per 1 THB), inverts it.
 */
export function normalizeRateToThbPerUnit(
  rawRate: number,
  baseCurrency: string,
  targetCurrency: string
): number {
  if (!Number.isFinite(rawRate) || rawRate <= 0) {
    throw new Error('FX rate must be a positive finite number');
  }
  const base = baseCurrency.toUpperCase();
  const target = targetCurrency.toUpperCase();

  if (base === 'THB' && target !== 'THB') {
    return roundRate(1 / rawRate);
  }
  if (target === 'THB' && base !== 'THB') {
    return roundRate(rawRate);
  }
  throw new Error(`Unsupported currency normalization pair: ${base} -> ${target}`);
}

export function roundRate(val: number): number {
  return Math.round(val * 10000) / 10000;
}

export function roundThb(val: number): number {
  return Math.round(val * 100) / 100;
}

export interface PayoutInput {
  budget: number;
  rateThbPerUnit: number;
  fixedFeeSource?: number;
  percentFee?: number;
  fixedFeeThb?: number;
}

/**
 * Computes net THB received for a fixed customer budget after known fees.
 * Example: 100 USD total budget at 35 THB/USD with a 2 USD fee included -> (100 - 2) * 35 = 3,430 THB.
 */
export function calculateCustomerPayout(input: PayoutInput): {
  thbReceived: number;
  totalFeeInSource: number;
  effectiveRate: number;
} {
  const budget = Math.max(0, input.budget || 0);
  const rate = input.rateThbPerUnit || 0;
  const fixedSource = Math.max(0, input.fixedFeeSource || 0);
  const percentFee = Math.max(0, input.percentFee || 0);
  const fixedThb = Math.max(0, input.fixedFeeThb || 0);

  if (budget <= 0 || rate <= 0) {
    return { thbReceived: 0, totalFeeInSource: fixedSource, effectiveRate: 0 };
  }

  const pctSourceFee = (budget * percentFee) / 100;
  const netSource = Math.max(0, budget - fixedSource - pctSourceFee);
  const thbReceived = Math.max(0, roundThb(netSource * rate - fixedThb));
  const totalFeeInSource = Math.round((fixedSource + pctSourceFee + fixedThb / rate) * 100) / 100;
  const effectiveRate = roundRate(thbReceived / budget);

  return { thbReceived, totalFeeInSource, effectiveRate };
}

export function isTimestampStale(
  updatedAt: string,
  expiresAt: string | null | undefined,
  nowMs = Date.now()
): boolean {
  if (expiresAt) {
    const exp = Date.parse(expiresAt);
    if (Number.isFinite(exp) && exp <= nowMs) {
      return true;
    }
  }
  const upd = Date.parse(updatedAt);
  if (!Number.isFinite(upd)) return true;
  return nowMs - upd > STALE_THRESHOLD_MS;
}

export function evaluateAndRankQuotes<
  T extends Pick<
    PartnerQuote | OnlineOffer,
    | 'id'
    | 'providerName'
    | 'currency'
    | 'transferRoute'
    | 'rateThbPerUnit'
    | 'fixedFeeSource'
    | 'percentFee'
    | 'fixedFeeThb'
    | 'minAmount'
    | 'maxAmount'
    | 'updatedAt'
    | 'expiresAt'
    | 'isActive'
  > & { denominationTier?: DenominationTier }
>(
  quotes: T[],
  options: {
    currency: SupportedCurrency;
    amount: number;
    denomination?: DenominationTier;
    nowMs?: number;
  }
): EvaluatedQuote<T>[] {
  const nowMs = options.nowMs ?? Date.now();
  const requestedDenom = options.denomination ?? 'any';

  const evaluated: EvaluatedQuote<T>[] = quotes
    .filter((q) => q.currency === options.currency && q.isActive)
    .map((item) => {
      const isIncomplete = !Number.isFinite(item.rateThbPerUnit) || item.rateThbPerUnit <= 0;
      const isStale = isTimestampStale(item.updatedAt, item.expiresAt, nowMs);

      let ineligibleReason: string | null = null;
      if (isIncomplete) {
        ineligibleReason = 'Incomplete rate quote';
      } else if (isStale) {
        ineligibleReason = 'Quote expired or stale';
      } else if (item.minAmount != null && options.amount < item.minAmount) {
        ineligibleReason = `Minimum ${item.minAmount.toLocaleString()} ${item.currency}`;
      } else if (item.maxAmount != null && options.amount > item.maxAmount) {
        ineligibleReason = `Maximum ${item.maxAmount.toLocaleString()} ${item.currency}`;
      } else if (
        requestedDenom !== 'any' &&
        item.denominationTier &&
        item.denominationTier !== 'any' &&
        item.denominationTier !== requestedDenom
      ) {
        ineligibleReason =
          item.denominationTier === 'large'
            ? 'Applies to large bills ($50/$100) only'
            : 'Applies to small bills only';
      }

      const payout = isIncomplete
        ? { thbReceived: 0, totalFeeInSource: 0, effectiveRate: 0 }
        : calculateCustomerPayout({
            budget: options.amount,
            rateThbPerUnit: item.rateThbPerUnit,
            fixedFeeSource: item.fixedFeeSource,
            percentFee: item.percentFee,
            fixedFeeThb: item.fixedFeeThb,
          });

      return {
        item,
        thbReceived: payout.thbReceived,
        effectiveRate: payout.effectiveRate,
        totalFeeInSource: payout.totalFeeInSource,
        isEligible: ineligibleReason === null,
        isStale,
        isIncomplete,
        ineligibleReason,
        isBestRate: false,
        comparisonDiffThb: null,
        comparisonTargetName: null,
      };
    });

  evaluated.sort((a, b) => {
    if (a.isEligible !== b.isEligible) return a.isEligible ? -1 : 1;
    if (b.thbReceived !== a.thbReceived) return b.thbReceived - a.thbReceived;
    return Date.parse(b.item.updatedAt) - Date.parse(a.item.updatedAt);
  });

  const eligible = evaluated.filter((e) => e.isEligible);
  if (eligible.length > 0) {
    eligible[0].isBestRate = true;
    if (eligible.length > 1) {
      // Compare best offer against a relevant baseline (prefer bank quote if present, else second-best offer)
      const baseline =
        eligible.slice(1).find((e) => 'providerType' in e.item && (e.item as unknown as PartnerQuote).providerType === 'bank') ??
        eligible[eligible.length - 1];
      const diff = roundThb(eligible[0].thbReceived - baseline.thbReceived);
      if (diff > 0) {
        eligible[0].comparisonDiffThb = diff;
        eligible[0].comparisonTargetName = baseline.item.providerName;
      }
      for (let i = 1; i < eligible.length; i++) {
        const diffFromBest = roundThb(eligible[0].thbReceived - eligible[i].thbReceived);
        if (diffFromBest > 0) {
          eligible[i].comparisonDiffThb = -diffFromBest;
          eligible[i].comparisonTargetName = eligible[0].item.providerName;
        }
      }
    }
  }

  return evaluated;
}

/**
 * Browser-side Haversine straight-line distance in kilometers.
 */
export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

export function formatBangkokDateTime(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Bangkok',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date) + ' ICT';
}

export function getBangkokDateString(date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const y = parts.find((p) => p.type === 'year')?.value;
  const m = parts.find((p) => p.type === 'month')?.value;
  const d = parts.find((p) => p.type === 'day')?.value;
  return `${y}-${m}-${d}`;
}

export function getBangkokMonthString(date = new Date()): string {
  return getBangkokDateString(date).slice(0, 7);
}

export function buildGoogleMapsDirectionsUrl(lat: number, lng: number, address: string): string {
  if (Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)) {
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${lat},${lng}`)}`;
  }
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
}

export function formatThb(amount: number, decimals = 0): string {
  return `฿${amount.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function sanitizeExternalUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function buildBookingDetailsText(params: {
  bookingRef: string;
  branchName: string;
  currency: string;
  amount: number;
  preferredVisitAtBkk: string;
  contactMethod?: string;
  contactValue?: string;
}): string {
  const lines = [
    `Thai Exchange Guide Booking: ${params.bookingRef}`,
    `Branch: ${params.branchName}`,
    `Amount: ${params.amount.toLocaleString('en-US')} ${params.currency}`,
    `Preferred Visit (ICT): ${params.preferredVisitAtBkk}`,
  ];
  if (params.contactMethod && params.contactValue) {
    lines.push(`Contact (${params.contactMethod}): ${params.contactValue}`);
  }
  return lines.join('\n');
}

export function buildWhatsAppDeepLink(phoneOrWhatsapp: string, bookingDetailsText: string): string | null {
  const digits = phoneOrWhatsapp.replace(/[^\d]/g, '');
  if (!digits) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(bookingDetailsText)}`;
}

export function buildLineDeepLink(lineId: string): string | null {
  const cleaned = lineId.trim().replace(/^~+/, '').replace(/^@+/, '');
  if (!cleaned) return null;
  return `https://line.me/ti/p/~${encodeURIComponent(cleaned)}`;
}
