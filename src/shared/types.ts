export const SUPPORTED_CURRENCIES = ['USD', 'EUR', 'GBP', 'BDT', 'INR'] as const;
export type SupportedCurrency = (typeof SUPPORTED_CURRENCIES)[number];

export const SUPPORTED_AREAS = ['Bangkok', 'Sukhumvit', 'Phuket', 'Pattaya'] as const;
export type SupportedArea = (typeof SUPPORTED_AREAS)[number];

export type DenominationTier = 'any' | 'large' | 'small';
export type BookingStatus = 'Pending' | 'Confirmed' | 'Visited' | 'Cancelled' | 'Expired';
export type ContactMethod = 'email' | 'whatsapp' | 'line' | 'phone';
export type FeeRule = 'one_physical_visit_fee' | 'stack_both';
export type StaffRole = 'admin' | 'cashier';

export interface ReferenceRate {
  currency: SupportedCurrency;
  rateThbPerUnit: number;
  rawRate: number;
  rawBase: string;
  providerName: string;
  fetchedAt: string;
  nextUpdateAt: string;
  isStale: boolean;
  errorMessage?: string;
}

export interface BranchPublic {
  id: string;
  slug: string;
  name: string;
  branchName: string;
  city: string;
  area: string;
  address: string;
  lat: number;
  lng: number;
  hoursText: string;
  phone: string;
  lineId: string;
  whatsappNumber: string;
  photoUrl: string;
  mapVerified: boolean;
  couponEnabled: boolean;
  bookingEnabled: boolean;
  updatedAt: string;
  isSponsored?: boolean;
  sponsorshipArea?: string;
  activeCoupon?: {
    id: string;
    title: string;
    benefitText: string;
    minAmount: number;
    expiresAt: string;
  } | null;
  quotes: PartnerQuote[];
}

export interface PartnerQuote {
  id: string;
  providerType: 'bank' | 'shop';
  branchId: string | null;
  branchSlug?: string | null;
  providerName: string;
  currency: SupportedCurrency;
  denominationTier: DenominationTier;
  transferRoute: string;
  rateThbPerUnit: number;
  fixedFeeSource: number;
  percentFee: number;
  fixedFeeThb: number;
  minAmount: number | null;
  maxAmount: number | null;
  updatedAt: string;
  expiresAt: string | null;
  isActive: boolean;
  notes: string;
}

export interface OnlineOffer {
  id: string;
  providerName: string;
  slug: string;
  currency: SupportedCurrency;
  transferRoute: string;
  rateThbPerUnit: number;
  fixedFeeSource: number;
  percentFee: number;
  fixedFeeThb: number;
  minAmount: number | null;
  maxAmount: number | null;
  deliverySpeed: string;
  affiliateUrl: string;
  disclosureText: string;
  payoutModel: 'fixed_thb' | 'percent_of_amount';
  commissionValue: number;
  updatedAt: string;
  expiresAt: string | null;
  isActive: boolean;
}

export interface EvaluatedQuote<T = PartnerQuote | OnlineOffer> {
  item: T;
  thbReceived: number;
  effectiveRate: number;
  totalFeeInSource: number;
  isEligible: boolean;
  isStale: boolean;
  isIncomplete: boolean;
  ineligibleReason: string | null;
  isBestRate: boolean;
  comparisonDiffThb: number | null;
  comparisonTargetName: string | null;
}

export interface StaffSession {
  role: StaffRole;
  branchId: string | null;
  branchName: string | null;
  displayName: string;
}

export interface IssuedCouponPublic {
  id: string;
  code: string;
  qrToken: string;
  branchId: string;
  branchName: string;
  benefitText: string;
  status: 'claimed' | 'redeemed' | 'expired' | 'cancelled';
  claimedAt: string;
  expiresAt: string;
  redeemedAt: string | null;
}

export interface BookingSlipPublic {
  bookingRef: string;
  statusToken: string;
  branchId: string;
  branchName: string;
  branchSlug: string;
  branchAddress: string;
  branchLat: number;
  branchLng: number;
  branchPhone: string;
  branchWhatsapp: string;
  branchLineId: string;
  currency: SupportedCurrency;
  amount: number;
  preferredVisitAtBkk: string;
  status: BookingStatus;
  confirmedRate: number | null;
  confirmedAmount: number | null;
  rateLockExpiresAt: string | null;
  isRateLocked: boolean;
  createdAt: string;
  bookingSummaryText: string;
  manualContactLinks: {
    whatsappUrl: string | null;
    lineUrl: string | null;
  };
}
