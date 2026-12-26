import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CalendarCheck, ChevronLeft, ChevronRight, ShieldCheck, Store } from 'lucide-react';
import { YardPlugLogo } from '../../components/YardPlugLogo';

const IMG_HERO = '/src/assets/images/hero_yardplug_market_1798164773103.jpg';
const IMG_HOODIE = '/src/assets/images/product_streetwear_hoodie_1798164772900.jpg';
const IMG_LEATHER = '/src/assets/images/product_leather_tote_1798164773264.jpg';
const IMG_JOLLOF = '/src/assets/images/product_jollof_mealbox_1798164773495.jpg';
const IMG_BRAIDS = '/src/assets/images/service_braids_studio_1798164774715.jpg';
const IMG_BARBER = '/src/assets/images/service_barber_fade_1798164774233.jpg';

export const ONBOARDING_STORAGE_KEY = 'yardplug_onboarding_seen_v1';

interface OnboardingExperienceProps {
  onGetStarted: () => void;
  onLogin: () => void;
  onSkip: () => void;
}

const SLIDE_BACKGROUNDS = [
  'bg-[#E6ECF8]',
  'bg-[#F7F9FC]',
  'bg-[#F1F6E8]',
  'bg-[#ECF0F4]',
];

const TOTAL_SLIDES = 4;

export const OnboardingExperience: React.FC<OnboardingExperienceProps> = ({
  onGetStarted,
  onLogin,
  onSkip,
}) => {
  const [phase, setPhase] = useState<'splash' | 'slides'>('splash');
  const [slideIndex, setSlideIndex] = useState(0);
  const touchStartX = useRef<number | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPhase('slides');
    }, 1500);
    return () => window.clearTimeout(timer);
  }, []);

  const goNext = useCallback(() => {
    setSlideIndex((prev) => Math.min(TOTAL_SLIDES - 1, prev + 1));
  }, []);

  const goPrev = useCallback(() => {
    setSlideIndex((prev) => Math.max(0, prev - 1));
  }, []);

  useEffect(() => {
    if (phase !== 'slides') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') goNext();
      if (e.key === 'ArrowLeft') goPrev();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goNext, goPrev, phase]);

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const delta = e.changedTouches[0].clientX - touchStartX.current;
    if (delta < -50) goNext();
    if (delta > 50) goPrev();
    touchStartX.current = null;
  };

  // Phase 1: Full-screen branded Splash Screen
  if (phase === 'splash') {
    return (
      <button
        type="button"
        onClick={() => setPhase('slides')}
        aria-label="Enter YardPlug welcome tour"
        className="fixed inset-0 z-[100] w-full min-h-[100dvh] bg-[#172C35] flex flex-col items-center justify-center p-8 text-center cursor-pointer transition-opacity duration-300"
      >
        <div className="flex flex-col items-center">
          <div className="mb-5">
            <YardPlugLogo size="lg" showWordmark={false} tone="light" />
          </div>
          <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-white">
            Yard<span className="text-[#B8E34A]">Plug</span>
          </h1>
          <div className="mt-3 flex items-center gap-3 text-xs sm:text-sm font-medium tracking-[0.18em] uppercase text-white/80">
            <span className="w-6 h-px bg-[#B8E34A]" aria-hidden="true" />
            <span>Oye-Ekiti Market</span>
            <span className="w-6 h-px bg-[#B8E34A]" aria-hidden="true" />
          </div>
        </div>
        <p className="absolute bottom-10 inset-x-0 text-xs text-white/60">
          Everything You Need. All in One Place.
        </p>
      </button>
    );
  }

  // Phase 2: Full-screen Onboarding Carousel tailored to YardPlug's real offerings
  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className={`fixed inset-0 z-[100] min-h-[100dvh] w-full flex flex-col transition-colors duration-300 ${SLIDE_BACKGROUNDS[slideIndex]}`}
    >
      {/* Top Bar: Centered Brand Wordmark + Skip */}
      <header className="relative w-full max-w-5xl mx-auto px-5 sm:px-8 pt-5 pb-3 pt-safe flex items-center justify-center">
        <YardPlugLogo size="md" tone="dark" />
        <button
          type="button"
          onClick={onSkip}
          className="absolute right-5 sm:right-8 top-5 min-h-[40px] px-2 text-sm font-medium text-[#172C35]/70 hover:text-[#172C35] transition-colors"
        >
          Skip
        </button>
      </header>

      {/* Main Slide Body */}
      <div className="flex-1 w-full max-w-3xl mx-auto px-5 sm:px-8 flex flex-col items-center justify-center overflow-y-auto py-4">
        {slideIndex === 0 && (
          <div className="w-full flex flex-col items-center text-center">
            <h1 className="text-[28px] sm:text-4xl font-extrabold tracking-tight text-[#172C35] leading-[1.12] max-w-md">
              Everything You Need, All in One Place
            </h1>
            <p className="mt-3 text-sm sm:text-base text-slate-600 max-w-md leading-relaxed">
              Shop everyday products and book trusted local service providers across Oye-Ekiti and FUOYE.
            </p>
            <div className="mt-7 w-full max-w-md aspect-[4/3] rounded-3xl overflow-hidden border border-white/80 bg-white shadow-[0_18px_40px_rgba(23,44,53,0.12)]">
              <img
                src={IMG_HERO}
                alt="YardPlug curated products including leather tote, sneakers, earbuds, and skincare"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        )}

        {slideIndex === 1 && (
          <div className="w-full flex flex-col items-center text-center">
            <h1 className="text-[28px] sm:text-4xl font-extrabold tracking-tight text-[#172C35] leading-[1.12] max-w-md">
              Your Local Market In One Place
            </h1>
            <p className="mt-2.5 text-sm sm:text-base text-slate-600 max-w-md">
              From fashion and hot meals to braids and clean fades.
            </p>
            <div className="mt-6 w-full max-w-md grid grid-cols-2 gap-3.5 sm:gap-5">
              {[
                { src: IMG_HOODIE, label: 'Fashion & Apparel' },
                { src: IMG_JOLLOF, label: 'Food & Groceries' },
                { src: IMG_BRAIDS, label: 'Hair & Beauty' },
                { src: IMG_BARBER, label: 'Barbers & Care' },
              ].map((tile) => (
                <div key={tile.label} className="flex flex-col items-center">
                  <div className="w-full aspect-square rounded-2xl overflow-hidden bg-white border border-slate-200/80 shadow-sm">
                    <img
                      src={tile.src}
                      alt={tile.label}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <p className="mt-2 text-xs sm:text-sm font-semibold text-[#172C35] leading-snug">
                    {tile.label}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {slideIndex === 2 && (
          <div className="w-full flex flex-col items-center text-center">
            <h1 className="text-[28px] sm:text-4xl font-extrabold tracking-tight text-[#172C35] leading-[1.12] max-w-md">
              Book Local Pros Without Waiting
            </h1>
            <p className="mt-3 text-sm sm:text-base text-slate-600 max-w-md leading-relaxed">
              Check open appointment slots, compare starting prices in naira, and request bookings directly.
            </p>
            <div className="mt-6 w-full max-w-md grid grid-cols-2 gap-3">
              <div className="aspect-[3/4] rounded-2xl overflow-hidden bg-white border border-white shadow-md">
                <img
                  src={IMG_BRAIDS}
                  alt="Knotless braids styling studio in Oye-Ekiti"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="aspect-[3/4] rounded-2xl overflow-hidden bg-white border border-white shadow-md">
                <img
                  src={IMG_BARBER}
                  alt="Modern barbershop precision fade in Oye-Ekiti"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs font-medium text-[#172C35]">
              <span className="inline-flex items-center gap-1.5">
                <CalendarCheck className="w-4 h-4 text-[#2457D6]" />
                Pick real time slots
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#2457D6]" />
                Approved providers
              </span>
            </div>
          </div>
        )}

        {slideIndex === 3 && (
          <div className="w-full flex flex-col items-center text-center">
            <h1 className="text-[28px] sm:text-4xl font-extrabold tracking-tight text-[#172C35] leading-[1.12] max-w-md">
              Buy &amp; Sell With One Account
            </h1>
            <p className="mt-3 text-sm sm:text-base text-slate-600 max-w-md leading-relaxed">
              Independent vendors can open a storefront, list products or services, and manage orders from any phone.
            </p>
            <div className="mt-6 w-full max-w-md aspect-[4/3] rounded-3xl overflow-hidden bg-white border border-white shadow-[0_18px_40px_rgba(23,44,53,0.12)]">
              <img
                src={IMG_LEATHER}
                alt="Handcrafted leather bag and gold accessories from a YardPlug vendor"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <p className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#172C35]">
              <Store className="w-4 h-4 text-[#2457D6]" />
              Launch your store in Oye-Ekiti and grow across Nigeria
            </p>
          </div>
        )}
      </div>

      {/* Bottom Navigation & CTA Controls */}
      <footer className="w-full max-w-md mx-auto px-5 pb-6 pt-3 pb-safe space-y-5">
        {/* Pagination Dots with Desktop Prev/Next Chevrons */}
        <div className="flex items-center justify-center gap-4">
          <button
            type="button"
            onClick={goPrev}
            disabled={slideIndex === 0}
            aria-label="Previous slide"
            className="hidden sm:inline-flex w-8 h-8 rounded-full items-center justify-center text-[#172C35]/70 hover:bg-black/5 disabled:opacity-25 transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-2" role="tablist" aria-label="Onboarding slides">
            {Array.from({ length: TOTAL_SLIDES }).map((_, i) => (
              <button
                key={i}
                type="button"
                role="tab"
                aria-selected={slideIndex === i}
                aria-label={`Slide ${i + 1}`}
                onClick={() => setSlideIndex(i)}
                className={`h-2.5 rounded-full transition-all duration-200 ${
                  slideIndex === i
                    ? 'w-6 bg-[#2457D6]'
                    : 'w-2.5 bg-[#172C35]/20 hover:bg-[#172C35]/40'
                }`}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={goNext}
            disabled={slideIndex === TOTAL_SLIDES - 1}
            aria-label="Next slide"
            className="hidden sm:inline-flex w-8 h-8 rounded-full items-center justify-center text-[#172C35]/70 hover:bg-black/5 disabled:opacity-25 transition-colors"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {/* Bottom Dual Action Buttons (matching reference layout) */}
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={onLogin}
            className="min-h-[50px] rounded-xl bg-white border border-slate-200/80 text-[#172C35] text-sm font-bold shadow-sm hover:bg-slate-50 transition-colors"
          >
            Login
          </button>
          <button
            type="button"
            onClick={() => {
              if (slideIndex < TOTAL_SLIDES - 1) {
                goNext();
              } else {
                onGetStarted();
              }
            }}
            className="min-h-[50px] rounded-xl bg-[#2457D6] text-white text-sm font-bold shadow-sm hover:bg-[#1B46B3] transition-colors"
          >
            {slideIndex < TOTAL_SLIDES - 1 ? 'Next' : 'Get started'}
          </button>
        </div>
      </footer>
    </div>
  );
};
