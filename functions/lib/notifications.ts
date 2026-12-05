import {
  buildBookingDetailsText,
  buildLineDeepLink,
  buildWhatsAppDeepLink,
} from '../../src/shared/fx.ts';

export function buildBookingContactPackage(params: {
  bookingRef: string;
  branchName: string;
  branchPhone: string;
  branchLineId: string;
  branchWhatsapp: string;
  currency: string;
  amount: number;
  preferredVisitAtBkk: string;
  contactMethod?: string;
  contactValue?: string;
}): {
  bookingSummaryText: string;
  whatsappUrl: string | null;
  lineUrl: string | null;
} {
  const bookingSummaryText = buildBookingDetailsText(params);
  const waNumber = params.branchWhatsapp.trim() || params.branchPhone.trim();
  const whatsappUrl = buildWhatsAppDeepLink(waNumber, bookingSummaryText);
  const lineUrl = buildLineDeepLink(params.branchLineId);

  return {
    bookingSummaryText,
    whatsappUrl,
    lineUrl,
  };
}
