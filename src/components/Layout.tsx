import { ArrowRightLeft, Globe, MapPin, Moon, Sun } from 'lucide-react';
import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTheme } from '../lib/theme.tsx';

interface LayoutProps {
  children: React.ReactNode;
  previewMode?: boolean;
  hideBottomNav?: boolean;
}

export function Layout({ children, previewMode = false, hideBottomNav = false }: LayoutProps) {
  const location = useLocation();
  const pathname = location.pathname;
  const { theme, toggleTheme } = useTheme();

  const isRatesActive = pathname === '/' && location.hash !== '#faq';
  const isNearbyActive = pathname.startsWith('/shops');
  const isOnlineActive = pathname.startsWith('/online');
  const isFaqActive = pathname === '/' && location.hash === '#faq';

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8F1] dark:bg-[#0B1512] text-[#172722] dark:text-[#F3EFE3] transition-colors duration-200">
      {/* Sticky Glassmorphism Top Bar: 3-zone contract */}
      <header className="sticky top-0 z-40 border-b border-[#E2DCCB]/85 dark:border-[#243D35]/85 bg-[#FAF8F1]/82 dark:bg-[#0B1512]/82 backdrop-blur-md transition-colors duration-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-4 sm:gap-8">
          {/* Zone 1: Brand Wordmark */}
          <Link
            to="/"
            className="text-lg sm:text-xl font-bold tracking-tight text-[#06483B] dark:text-[#7AE4BF] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#06483B] dark:focus-visible:ring-[#7AE4BF] rounded-md px-1"
          >
            Thai Exchange Guide
          </Link>

          {/* Zone 2: Clean Desktop Navigation Links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[#172722] dark:text-[#E7E2D4]"
          >
            <Link
              to="/"
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#06483B] dark:focus-visible:ring-[#7AE4BF] rounded-sm ${
                isRatesActive
                  ? 'border-[#06483B] dark:border-[#7AE4BF] text-[#06483B] dark:text-[#7AE4BF] font-semibold'
                  : 'border-transparent text-[#4C5D57] dark:text-[#B5C7C0] hover:text-[#06483B] dark:hover:text-[#F3EFE3]'
              }`}
            >
              Rates
            </Link>
            <Link
              to="/shops"
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#06483B] dark:focus-visible:ring-[#7AE4BF] rounded-sm ${
                isNearbyActive
                  ? 'border-[#06483B] dark:border-[#7AE4BF] text-[#06483B] dark:text-[#7AE4BF] font-semibold'
                  : 'border-transparent text-[#4C5D57] dark:text-[#B5C7C0] hover:text-[#06483B] dark:hover:text-[#F3EFE3]'
              }`}
            >
              Nearby
            </Link>
            <Link
              to="/online"
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#06483B] dark:focus-visible:ring-[#7AE4BF] rounded-sm ${
                isOnlineActive
                  ? 'border-[#06483B] dark:border-[#7AE4BF] text-[#06483B] dark:text-[#7AE4BF] font-semibold'
                  : 'border-transparent text-[#4C5D57] dark:text-[#B5C7C0] hover:text-[#06483B] dark:hover:text-[#F3EFE3]'
              }`}
            >
              Online
            </Link>
            <Link
              to="/#faq"
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#06483B] dark:focus-visible:ring-[#7AE4BF] rounded-sm ${
                isFaqActive
                  ? 'border-[#06483B] dark:border-[#7AE4BF] text-[#06483B] dark:text-[#7AE4BF] font-semibold'
                  : 'border-transparent text-[#4C5D57] dark:text-[#B5C7C0] hover:text-[#06483B] dark:hover:text-[#F3EFE3]'
              }`}
            >
              FAQ
            </Link>
          </nav>

          {/* Zone 3: Theme Toggle + Desktop Primary Action */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] px-2.5 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-white/80 dark:bg-[#182B25]/85 text-[#06483B] dark:text-[#F3EFE3] hover:bg-[#F1EDE0] dark:hover:bg-[#223B33] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#06483B] dark:focus-visible:ring-[#7AE4BF]"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-[#FFC653]" aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4 text-[#06483B]" aria-hidden="true" />
              )}
            </button>

            <Link
              to="/shops"
              className="hidden md:inline-flex tactile-btn items-center justify-center min-h-[42px] px-4 py-2 rounded-xl bg-[#FFC653] text-[#172722] font-semibold text-sm border border-[#E5AD3B] border-b-[3px] border-b-[#C88E1A] hover:bg-[#FFD06E] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#06483B] dark:focus-visible:ring-[#7AE4BF] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FAF8F1] dark:focus-visible:ring-offset-[#0B1512]"
            >
              Find nearby shops
            </Link>
          </div>
        </div>
      </header>

      {previewMode && (
        <div className="bg-[#F1EDE0] dark:bg-[#12211D] border-b border-[#E2DCCB] dark:border-[#243D35] px-4 py-2 text-xs text-[#4C5D57] dark:text-[#B5C7C0]">
          <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong className="font-semibold text-[#06483B] dark:text-[#7AE4BF]">Preview mode:</strong>{' '}
              Sample reference rates and fictional Thailand branches are shown for evaluation.
            </span>
            <span className="text-[#4C5D57] dark:text-[#B5C7C0]">Production uses live Turso &amp; FX feeds</span>
          </div>
        </div>
      )}

      <main className={`flex-1 ${hideBottomNav ? 'pb-12' : 'pb-24 md:pb-12'}`}>{children}</main>

      {/* Sophisticated Production Multi-Column Footer (Zero public /admin links) */}
      <footer className="border-t border-[#E2DCCB] dark:border-[#243D35] bg-[#F4F0E3] dark:bg-[#0E1A16] pt-12 pb-8 px-4 sm:px-6 mb-16 md:mb-0 transition-colors duration-200">
        <div className="max-w-6xl mx-auto">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-8 pb-10">
            <div className="lg:col-span-5 space-y-3">
              <Link
                to="/"
                className="inline-block font-bold text-lg tracking-tight text-[#06483B] dark:text-[#7AE4BF]"
              >
                Thai Exchange Guide
              </Link>
              <p className="text-sm text-[#4C5D57] dark:text-[#B5C7C0] leading-relaxed max-w-md">
                Transparent Thai baht conversion, fee-inclusive cash counter quotes, verified branch directions, and online remittance comparisons for travelers across Thailand.
              </p>
              <p className="text-xs font-mono text-[#4C5D57] dark:text-[#98AEA6]">
                thaiexchangeguide.com · Asia/Bangkok (ICT)
              </p>
            </div>

            <div className="lg:col-span-2 space-y-3">
              <h2 className="text-sm font-bold text-[#06483B] dark:text-[#F3EFE3]">Explore</h2>
              <ul className="space-y-2.5 text-sm text-[#4C5D57] dark:text-[#B5C7C0]">
                <li>
                  <Link
                    to="/"
                    className="hover:text-[#06483B] dark:hover:text-[#7AE4BF] transition-colors"
                  >
                    THB Calculator
                  </Link>
                </li>
                <li>
                  <Link
                    to="/shops"
                    className="hover:text-[#06483B] dark:hover:text-[#7AE4BF] transition-colors"
                  >
                    Nearby shops
                  </Link>
                </li>
                <li>
                  <Link
                    to="/online"
                    className="hover:text-[#06483B] dark:hover:text-[#7AE4BF] transition-colors"
                  >
                    Online transfers
                  </Link>
                </li>
                <li>
                  <Link
                    to="/#faq"
                    className="hover:text-[#06483B] dark:hover:text-[#7AE4BF] transition-colors"
                  >
                    Common questions
                  </Link>
                </li>
              </ul>
            </div>

            <div className="lg:col-span-2 space-y-3">
              <h2 className="text-sm font-bold text-[#06483B] dark:text-[#F3EFE3]">Popular Areas</h2>
              <ul className="space-y-2.5 text-sm text-[#4C5D57] dark:text-[#B5C7C0]">
                <li>
                  <Link
                    to="/shops?area=Bangkok"
                    className="hover:text-[#06483B] dark:hover:text-[#7AE4BF] transition-colors"
                  >
                    Bangkok counters
                  </Link>
                </li>
                <li>
                  <Link
                    to="/shops?area=Sukhumvit"
                    className="hover:text-[#06483B] dark:hover:text-[#7AE4BF] transition-colors"
                  >
                    Sukhumvit BTS
                  </Link>
                </li>
                <li>
                  <Link
                    to="/shops?area=Phuket"
                    className="hover:text-[#06483B] dark:hover:text-[#7AE4BF] transition-colors"
                  >
                    Phuket &amp; Patong
                  </Link>
                </li>
                <li>
                  <Link
                    to="/shops?area=Pattaya"
                    className="hover:text-[#06483B] dark:hover:text-[#7AE4BF] transition-colors"
                  >
                    Pattaya Central
                  </Link>
                </li>
              </ul>
            </div>

            <div className="lg:col-span-3 space-y-3">
              <h2 className="text-sm font-bold text-[#06483B] dark:text-[#F3EFE3]">
                Partners &amp; Transparency
              </h2>
              <p className="text-xs text-[#4C5D57] dark:text-[#B5C7C0] leading-relaxed">
                Reference rates come from ExchangeRate-API. Cash quotes and counter coupons are published directly by participating exchange counters.
              </p>
              <div className="pt-1">
                <Link
                  to="/partner"
                  className="inline-flex items-center text-sm font-semibold text-[#06483B] dark:text-[#7AE4BF] underline underline-offset-4 hover:opacity-85"
                >
                  Shop partner portal
                </Link>
              </div>
            </div>
          </div>

          <div className="pt-6 border-t border-[#E2DCCB] dark:border-[#243D35] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-[#4C5D57] dark:text-[#98AEA6]">
            <p>© {new Date().getFullYear()} Thai Exchange Guide. All rights reserved.</p>
            <p>All payouts shown reflect fees entered by each provider. Confirm rates at the counter before exchanging.</p>
          </div>
        </div>
      </footer>

      {/* Mobile Bottom Nav: strictly Rates, Nearby, Online (64px height, <=15% mobile viewport cap) */}
      {!hideBottomNav && (
        <nav
          aria-label="Mobile navigation"
          className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-[#FAF8F1]/90 dark:bg-[#0B1512]/90 backdrop-blur-md border-t border-[#E2DCCB] dark:border-[#243D35] grid grid-cols-3 transition-colors duration-200"
        >
          <Link
            to="/"
            className={`flex flex-col items-center justify-center gap-1 min-h-[48px] text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#06483B] dark:focus-visible:ring-[#7AE4BF] ${
              isRatesActive || isFaqActive
                ? 'text-[#06483B] dark:text-[#7AE4BF] font-semibold'
                : 'text-[#4C5D57] dark:text-[#B5C7C0]'
            }`}
          >
            <ArrowRightLeft className="w-5 h-5" aria-hidden="true" />
            <span>Rates</span>
          </Link>
          <Link
            to="/shops"
            className={`flex flex-col items-center justify-center gap-1 min-h-[48px] text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#06483B] dark:focus-visible:ring-[#7AE4BF] ${
              isNearbyActive
                ? 'text-[#06483B] dark:text-[#7AE4BF] font-semibold'
                : 'text-[#4C5D57] dark:text-[#B5C7C0]'
            }`}
          >
            <MapPin className="w-5 h-5" aria-hidden="true" />
            <span>Nearby</span>
          </Link>
          <Link
            to="/online"
            className={`flex flex-col items-center justify-center gap-1 min-h-[48px] text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#06483B] dark:focus-visible:ring-[#7AE4BF] ${
              isOnlineActive
                ? 'text-[#06483B] dark:text-[#7AE4BF] font-semibold'
                : 'text-[#4C5D57] dark:text-[#B5C7C0]'
            }`}
          >
            <Globe className="w-5 h-5" aria-hidden="true" />
            <span>Online</span>
          </Link>
        </nav>
      )}
    </div>
  );
}
