import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Phone,
  Mail,
  Instagram,
  MessageCircle,
  Gamepad2,
  Globe,
  Smartphone,
  Cpu,
  Sparkles,
  Settings,
  UserPlus,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  HERO_SERVICE_CARDS,
  STUDIO_CONTACT,
  TARGETO_DETAILS,
} from '../data/studioData';
import type { ServiceType, SiteStatsRecord } from '../lib/firebase';
import { DualInquiryPanel, type InquiryPanelTab } from './ProjectInquiryPanel';

interface HeroAndStatsProps {
  user: User | null;
  siteStats: SiteStatsRecord | null;
  isAdmin: boolean;
  prefilledService: ServiceType;
  prefilledNote: string;
  onSelectServiceCategory: (service: ServiceType) => void;
  onOpenPortal: () => void;
  onOpenAdminStats: () => void;
  onOpenInquiryDrawer: () => void;
  onOpenJoinTeamDrawer: () => void;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}

function useCountUp(target: number, active: boolean, decimals = 0, durationMs = 1100): string {
  const [val, setVal] = useState(0);

  useEffect(() => {
    if (!active) return;
    let raf = 0;
    const start = performance.now();

    const step = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setVal(target * eased);
      if (t < 1) {
        raf = requestAnimationFrame(step);
      } else {
        setVal(target);
      }
    };

    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, active, durationMs]);

  if (decimals > 0) {
    return val.toFixed(decimals);
  }
  return Math.round(val).toLocaleString();
}

const CategoryIcon: React.FC<{ name: string; className?: string }> = ({ name, className }) => {
  switch (name) {
    case 'gamepad':
      return <Gamepad2 className={className} />;
    case 'globe':
      return <Globe className={className} />;
    case 'smartphone':
      return <Smartphone className={className} />;
    case 'cpu':
      return <Cpu className={className} />;
    default:
      return <Sparkles className={className} />;
  }
};

const AnimatedTargetoStat: React.FC<{
  value: number;
  suffix: string;
  decimals?: number;
  label: string;
  context: string;
  visible: boolean;
}> = ({ value, suffix, decimals = 0, label, context, visible }) => {
  const display = useCountUp(value, visible, decimals);
  return (
    <div className="px-1 sm:px-2">
      <div className="font-mono text-3xl sm:text-5xl font-bold text-[#D65F24] tabular-nums tracking-tight">
        {display}
        {suffix}
      </div>
      <div className="mt-1.5 sm:mt-2 text-sm sm:text-base font-semibold text-white">{label}</div>
      <div className="mt-0.5 sm:mt-1 text-[11px] sm:text-xs text-neutral-400">{context}</div>
    </div>
  );
};

const AnimatedAgencyCounter: React.FC<{
  value: number | undefined;
  label: string;
  visible: boolean;
}> = ({ value, label, visible }) => {
  const hasVerifiedCount = typeof value === 'number' && value > 0;
  const display = useCountUp(hasVerifiedCount ? value : 0, visible && hasVerifiedCount, 0);

  return (
    <div className="bg-neutral-900/90 border border-neutral-800 rounded-xl p-3.5 sm:p-5">
      <div className="font-mono text-xl sm:text-3xl font-bold text-white tabular-nums">
        {hasVerifiedCount ? `${display}+` : 'Custom'}
      </div>
      <div className="mt-1 text-xs sm:text-sm font-medium text-neutral-300">{label}</div>
      <div className="mt-0.5 sm:mt-1 text-[10px] sm:text-[11px] text-neutral-500">
        {hasVerifiedCount ? 'Verified studio milestone' : 'Set verified count in Admin Portal'}
      </div>
    </div>
  );
};

export const HeroAndStats: React.FC<HeroAndStatsProps> = ({
  user,
  siteStats,
  isAdmin,
  prefilledService,
  prefilledNote,
  onSelectServiceCategory,
  onOpenPortal,
  onOpenAdminStats,
  onOpenInquiryDrawer,
  onOpenJoinTeamDrawer,
  onToast,
}) => {
  const statsRef = useRef<HTMLElement | null>(null);
  const [statsVisible, setStatsVisible] = useState(false);
  const [heroPanelTab, setHeroPanelTab] = useState<InquiryPanelTab>('project');

  useEffect(() => {
    const el = statsRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setStatsVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.2 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const whatsappUrl = `${STUDIO_CONTACT.whatsappBase}?text=${encodeURIComponent(
    'Hello DEVELOPERS STUDIO, I would like a free quote for my project.'
  )}`;

  return (
    <>
      {/* Editorial Hero Section with Top Dual Inquiry Panel (Project Inquiry + Join Our Team) */}
      <section
        id="home"
        className="relative overflow-hidden bg-gradient-to-b from-white via-[#F5F9FF] to-[#F8F7F5] pt-6 pb-10 sm:pt-12 sm:pb-18 lg:pt-16 lg:pb-24"
      >
        {/* Very subtle editorial blurred ambient shapes */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 right-[-8%] w-[440px] h-[440px] rounded-full bg-[#D65F24]/7 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-12 left-[-10%] w-[420px] h-[420px] rounded-full bg-sky-200/40 blur-3xl"
        />

        <div className="relative max-w-7xl mx-auto px-4 sm:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 lg:gap-10 items-start">
            {/* Left Editorial Hero Column */}
            <div className="lg:col-span-7 pt-1 sm:pt-2">
              {/* Quiet Trust Marker (Unboxed Editorial Metadata) */}
              <p className="text-[11px] sm:text-sm font-semibold text-[#777777] tracking-wide mb-3 sm:mb-4">
                Trusted across India <span aria-hidden="true" className="mx-1.5 text-[#D65F24]">·</span> Punjab, India <span aria-hidden="true" className="mx-1.5 text-[#D65F24]">·</span> Creators of Targeto.in
              </p>

              {/* Very Large Black Serif Headline with Italic Orange Highlight */}
              <h1 className="font-serif text-[34px] xs:text-[38px] sm:text-6xl lg:text-[68px] font-bold text-[#111111] leading-[1.06] tracking-tight">
                We Build
                <br />
                <span className="italic text-[#D65F24]">Digital Products</span>
                <br />
                That Work.
              </h1>

              <p className="mt-3.5 sm:mt-6 max-w-xl text-sm sm:text-lg text-[#525252] leading-relaxed">
                Full-service digital agency specializing in high-performance websites, immersive 3D games, mobile apps, AI solutions, and smart IoT systems.
              </p>

              {/* Primary CTA Buttons (clean 2-col touch grid on phones) */}
              <div className="mt-5 sm:mt-8 grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5 sm:gap-3.5">
                <a
                  href="#projects"
                  className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 sm:px-7 py-3 sm:py-3.5 rounded-full bg-[#111111] hover:bg-[#D65F24] text-white text-xs sm:text-base font-semibold transition-colors whitespace-nowrap active:scale-[0.98]"
                >
                  <span>View Work</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </a>
                <button
                  type="button"
                  onClick={() => {
                    setHeroPanelTab('join');
                    if (window.innerWidth < 1024) {
                      onOpenJoinTeamDrawer();
                    } else {
                      document.getElementById('inquiry-top')?.scrollIntoView({ behavior: 'smooth' });
                    }
                  }}
                  className="min-h-[44px] inline-flex items-center justify-center gap-1.5 sm:gap-2 px-4 sm:px-6 py-3 sm:py-3.5 rounded-full bg-white hover:bg-neutral-50 border border-neutral-300 text-[#111111] text-xs sm:text-base font-semibold transition-colors whitespace-nowrap cursor-pointer active:scale-[0.98]"
                >
                  <UserPlus className="w-4 h-4 text-[#D65F24] shrink-0" />
                  <span>Join Team</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenInquiryDrawer}
                  className="hidden sm:inline-flex items-center gap-2 px-5 py-3.5 rounded-full bg-white hover:bg-neutral-50 border border-neutral-300 text-[#111111] text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer"
                >
                  Quick Quote
                </button>
              </div>

              {/* Direct Contact Action Strip (Scrollable single row on mobile) */}
              <div className="mt-5 sm:mt-8 pt-4 sm:pt-6 border-t border-neutral-200/80 flex items-center gap-2 sm:gap-3 overflow-x-auto no-scrollbar pb-1">
                <a
                  href={STUDIO_CONTACT.phoneHref}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-neutral-200 hover:border-[#D65F24] text-xs sm:text-sm font-semibold text-[#171717] transition-colors whitespace-nowrap shrink-0"
                >
                  <Phone className="w-3.5 h-3.5 text-[#D65F24]" />
                  <span>Call Us</span>
                </a>
                <a
                  href={`mailto:${STUDIO_CONTACT.email}`}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-neutral-200 hover:border-[#D65F24] text-xs sm:text-sm font-semibold text-[#171717] transition-colors whitespace-nowrap shrink-0"
                >
                  <Mail className="w-3.5 h-3.5 text-[#D65F24]" />
                  <span>Email</span>
                </a>
                <a
                  href={STUDIO_CONTACT.instagramUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-neutral-200 hover:border-[#D65F24] text-xs sm:text-sm font-semibold text-[#171717] transition-colors whitespace-nowrap shrink-0"
                >
                  <Instagram className="w-3.5 h-3.5 text-[#D65F24]" />
                  <span>Instagram</span>
                </a>
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#00B050] hover:bg-[#009944] text-xs sm:text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>WhatsApp</span>
                </a>
              </div>
            </div>

            {/* Right Top Dual Inquiry Panel (Project Inquiry | Join Our Team) */}
            <div
              id="inquiry-top"
              className="lg:col-span-5 bg-white rounded-2xl sm:rounded-3xl border border-neutral-200/90 shadow-lg p-4 sm:p-6"
            >
              <DualInquiryPanel
                activeTab={heroPanelTab}
                onTabChange={setHeroPanelTab}
                user={user}
                prefilledService={prefilledService}
                prefilledNote={prefilledNote}
                compact
                onOpenPortal={onOpenPortal}
                onToast={onToast}
                idPrefix="hero"
              />
            </div>
          </div>

          {/* Five Horizontal Service Category Cards (Swipeable strip on mobile to eliminate vertical scroll bloat) */}
          <div className="mt-8 sm:mt-14 lg:mt-16">
            <div className="flex sm:hidden items-center justify-between text-[11px] font-semibold text-[#777777] mb-2">
              <span>Explore Services</span>
              <span className="text-[#D65F24]">Swipe →</span>
            </div>
            <div className="flex overflow-x-auto snap-x snap-mandatory no-scrollbar gap-3 -mx-4 px-4 pb-2 sm:mx-0 sm:px-0 sm:pb-0 sm:grid sm:grid-cols-2 lg:grid-cols-5 sm:gap-4">
              {HERO_SERVICE_CARDS.map((card) => {
                const liveCount = card.statKey ? siteStats?.[card.statKey] : undefined;
                const verifiedBadgeText =
                  typeof liveCount === 'number' && liveCount > 0
                    ? `${liveCount}+ Delivered`
                    : card.metricLabel;

                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => onSelectServiceCategory(card.serviceOption)}
                    style={{ borderTopColor: card.borderColor }}
                    className="min-w-[220px] sm:min-w-0 snap-start shrink-0 sm:shrink group text-left bg-white rounded-2xl border border-neutral-200/90 border-t-4 p-4 sm:p-5 shadow-xs hover:-translate-y-1 hover:shadow-md transition-all duration-200 flex flex-col justify-between cursor-pointer"
                  >
                    <div>
                      <div
                        className={`w-10 h-10 sm:w-11 sm:h-11 rounded-xl ${card.accentBg} ${card.accentText} flex items-center justify-center mb-3 sm:mb-4`}
                      >
                        <CategoryIcon name={card.iconName} className="w-5 h-5" />
                      </div>
                      <h2 className="text-sm sm:text-base font-bold text-[#111111] group-hover:text-[#D65F24] transition-colors">
                        {card.title}
                      </h2>
                      <p className="mt-1 text-xs text-[#777777] leading-relaxed">
                        {card.shortTagline}
                      </p>
                    </div>
                    <div className="mt-3 pt-2.5 border-t border-neutral-100 text-[11px] sm:text-xs font-semibold text-[#171717] font-mono tabular-nums">
                      {verifiedBadgeText}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Full-Width Black Company Statistics Section */}
      <section ref={statsRef} className="bg-[#111111] text-white py-10 sm:py-16 lg:py-20">
        <div className="max-w-7xl mx-auto px-5 sm:px-8">
          {/* Verified Targeto.in Product Impact */}
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-8 border-b border-neutral-800">
            <div>
              <p className="text-xs font-semibold text-[#D65F24] tracking-wide">
                Verified Live Product Impact · Targeto.in
              </p>
              <h2 className="font-serif text-2xl sm:text-3xl font-bold text-white mt-1.5">
                Real Scale Built by <span className="italic text-[#D65F24]">DEVELOPERS STUDIO</span>
              </h2>
            </div>
            <a
              href={TARGETO_DETAILS.url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-semibold text-neutral-300 hover:text-[#D65F24] transition-colors whitespace-nowrap"
            >
              Inspect live platform at targeto.in →
            </a>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-8 py-7 sm:py-10">
            {TARGETO_DETAILS.verifiedMetrics.map((m) => (
              <AnimatedTargetoStat
                key={m.label}
                value={m.value}
                suffix={m.suffix}
                decimals={m.decimals}
                label={m.label}
                context={m.context}
                visible={statsVisible}
              />
            ))}
          </div>

          {/* Admin-Editable Agency Delivery Counters (Honest, Zero Fabricated Claims) */}
          <div className="pt-8 border-t border-neutral-800">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
              <div>
                <h3 className="text-sm font-semibold text-neutral-200">
                  Studio Delivery Counters
                </h3>
                <p className="text-xs text-neutral-400">
                  {siteStats?.note
                    ? siteStats.note
                    : 'Only verified numbers published by the DEVELOPERS STUDIO team appear here.'}
                </p>
              </div>
              {isAdmin && (
                <button
                  type="button"
                  onClick={onOpenAdminStats}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-neutral-900 border border-neutral-700 hover:border-[#D65F24] text-xs font-semibold text-white transition-colors cursor-pointer"
                >
                  <Settings className="w-3.5 h-3.5 text-[#D65F24]" />
                  Edit Verified Counters
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <AnimatedAgencyCounter
                value={siteStats?.websitesDelivered}
                label="Websites Delivered"
                visible={statsVisible}
              />
              <AnimatedAgencyCounter
                value={siteStats?.gamesDeveloped}
                label="Games Developed"
                visible={statsVisible}
              />
              <AnimatedAgencyCounter
                value={siteStats?.iotProjects}
                label="IoT Projects"
                visible={statsVisible}
              />
              <AnimatedAgencyCounter
                value={siteStats?.appsDeveloped}
                label="Apps Developed"
                visible={statsVisible}
              />
            </div>
          </div>
        </div>
      </section>
    </>
  );
};
