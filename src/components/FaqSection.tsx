import { AnimatePresence, motion } from 'motion/react';
import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';

interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

const FAQ_ITEMS: FaqItem[] = [
  {
    id: 'reference-vs-shop-rates',
    question: 'Why does the reference rate differ from a local shop cash quote?',
    answer:
      'The reference rate board uses ExchangeRate-API as a baseline market indicator. Independent cash exchange booths and Thai bank counters set their own daily cash-buying rates based on physical currency supply, branch location, and overhead—which is why city-center cash booths often pay noticeably more baht than airport or bank counters.',
  },
  {
    id: 'fee-inclusive-payout',
    question: 'Does the Thai baht amount shown include fees?',
    answer:
      'Yes. Both our cash comparison and online transfer tables deduct any fixed or percentage source-currency fees upfront before calculating your THB payout. If a provider charges zero fee or requires a minimum transaction amount, that is reflected clearly right under the quote.',
  },
  {
    id: 'bill-denominations',
    question: 'Do large bills ($50–$100) get a better cash exchange rate in Thailand?',
    answer:
      'Often yes. Many Bangkok, Phuket, and Pattaya exchange counters offer a slightly higher THB rate for crisp $50 or $100 banknotes compared to smaller bills. Use the bill selector above the cash comparison list to preview denomination-specific payouts.',
  },
  {
    id: 'coupons-and-rate-locks',
    question: 'How do counter QR coupons and rate-lock bookings work?',
    answer:
      'Claiming a coupon on any participating branch page generates a one-time code and QR pass immediately—no traveler account is required. If you submit a booking request for a set visit window, the branch cashier can confirm and time-lock your rate and share an updated private booking slip link.',
  },
  {
    id: 'cash-vs-online-transfer',
    question: 'When should I use an online transfer instead of a cash counter?',
    answer:
      'If you already have a Thai bank account, hotel/tour recipient account, or PromptPay ID, an online remittance partner lets you fund in your home currency and deliver THB directly without carrying physical notes. Our Online page compares net THB delivered after all transfer charges.',
  },
  {
    id: 'no-gps-directions',
    question: 'Can I find nearby exchange shops without sharing my GPS location?',
    answer:
      'Yes. You can filter published branches directly by Bangkok, Sukhumvit, Phuket, or Pattaya and open Google Maps directions in one tap. If you choose to tap "Use my location", straight-line distance is computed locally inside your browser and is never uploaded to our servers.',
  },
];

export function FaqSection() {
  const [openId, setOpenId] = useState<string>(FAQ_ITEMS[0].id);

  return (
    <motion.section
      id="faq"
      initial={{ opacity: 0, y: 14 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.12 }}
      transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
      className="max-w-6xl mx-auto px-4 sm:px-6 py-10 border-t border-[#E2DCCB] dark:border-[#243D35] scroll-mt-20"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-4 space-y-2.5">
          <h2 className="text-xl sm:text-2xl font-bold text-[#06483B] dark:text-[#7AE4BF]">
            Frequently asked questions
          </h2>
          <p className="text-sm text-[#4C5D57] dark:text-[#B5C7C0] leading-relaxed">
            Practical answers on how Thai Exchange Guide calculates net THB payouts, verifies local cash counters, and handles coupons and rate bookings.
          </p>
          <p className="text-xs text-[#4C5D57] dark:text-[#98AEA6] pt-1">
            Running an exchange counter?{' '}
            <Link
              to="/partner"
              className="font-semibold text-[#06483B] dark:text-[#7AE4BF] underline underline-offset-4"
            >
              Open partner portal
            </Link>
          </p>
        </div>

        <div className="lg:col-span-8 bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35] rounded-2xl divide-y divide-[#E2DCCB] dark:divide-[#243D35] overflow-hidden">
          {FAQ_ITEMS.map((item) => {
            const isOpen = openId === item.id;
            const panelId = `faq-panel-${item.id}`;
            const buttonId = `faq-button-${item.id}`;

            return (
              <div key={item.id}>
                <h3>
                  <button
                    id={buttonId}
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    onClick={() => setOpenId(isOpen ? '' : item.id)}
                    className="w-full px-5 py-4 sm:px-6 sm:py-5 flex items-center justify-between gap-4 text-left hover:bg-[#FAF8F1]/80 dark:hover:bg-[#182B25]/70 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#06483B] dark:focus-visible:ring-[#7AE4BF]"
                  >
                    <span className="text-sm sm:text-base font-semibold text-[#172722] dark:text-[#F3EFE3] leading-snug">
                      {item.question}
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 shrink-0 text-[#06483B] dark:text-[#7AE4BF] transition-transform duration-200 ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                </h3>

                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div
                      id={panelId}
                      role="region"
                      aria-labelledby={buttonId}
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                      className="overflow-hidden"
                    >
                      <div className="px-5 pb-5 sm:px-6 sm:pb-6 pt-0 text-sm text-[#4C5D57] dark:text-[#B5C7C0] leading-relaxed">
                        {item.answer}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      </div>
    </motion.section>
  );
}
