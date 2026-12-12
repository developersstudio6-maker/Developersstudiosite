import React, { useEffect, useState } from 'react';
import {
  Phone,
  Mail,
  MapPin,
  Instagram,
  MessageCircle,
  Send,
  ArrowUp,
  ExternalLink,
  ShieldCheck,
  UserPlus,
  Gamepad2,
} from 'lucide-react';
import { STUDIO_CONTACT, TARGETO_DETAILS } from '../data/studioData';

interface ContactAndFooterProps {
  isAdmin: boolean;
  onOpenInquiry: () => void;
  onOpenJoinTeam: () => void;
  onAdminLogin: () => Promise<void>;
}

export const ContactAndFooter: React.FC<ContactAndFooterProps> = ({
  isAdmin,
  onOpenInquiry,
  onOpenJoinTeam,
  onAdminLogin,
}) => {
  const [showFloatingActions, setShowFloatingActions] = useState(false);

  useEffect(() => {
    const onScroll = () => setShowFloatingActions(window.scrollY > 360);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const whatsappUrl = `${STUDIO_CONTACT.whatsappBase}?text=${encodeURIComponent(
    'Hi DEVELOPERS STUDIO, I found your website and would like to discuss a project.'
  )}`;

  return (
    <>
      {/* COMPACT DIRECT CONTACT BAND (Inquiry & Join Team live at the Top + Scroll Drawer) */}
      <section id="contact" className="py-12 sm:py-16 bg-[#F8F7F5] border-t border-neutral-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-8">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 mb-7">
            <div className="max-w-2xl">
              <p className="text-xs sm:text-sm font-semibold text-[#D65F24] mb-1.5">Direct Studio Channels</p>
              <h2 className="font-serif text-2xl sm:text-4xl font-bold text-[#111111] leading-[1.15]">
                Ready to Launch Something <span className="italic text-[#D65F24]">Great</span>?
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={onOpenInquiry}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-full bg-[#D65F24] hover:bg-[#B94E1A] text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <Send className="w-4 h-4" />
                <span>Project Inquiry</span>
              </button>
              <button
                type="button"
                onClick={onOpenJoinTeam}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-full bg-[#111111] hover:bg-[#D65F24] text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <UserPlus className="w-4 h-4" />
                <span>Join Our Team</span>
              </button>
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-full bg-[#00B050] hover:bg-[#009944] text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
              >
                <MessageCircle className="w-4 h-4" />
                <span>WhatsApp</span>
              </a>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <a
              href={STUDIO_CONTACT.phoneHref}
              className="flex items-center gap-4 p-4 rounded-2xl bg-white border border-neutral-200 hover:border-[#D65F24] transition-colors"
            >
              <div className="w-11 h-11 rounded-xl bg-[#D65F24]/10 text-[#D65F24] flex items-center justify-center shrink-0">
                <Phone className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs text-[#777777]">Phone &amp; WhatsApp</div>
                <div className="font-mono text-sm font-bold text-[#111111] tabular-nums">
                  {STUDIO_CONTACT.phoneDisplay}
                </div>
              </div>
            </a>

            <a
              href={`mailto:${STUDIO_CONTACT.email}`}
              className="flex items-center gap-4 p-4 rounded-2xl bg-white border border-neutral-200 hover:border-[#D65F24] transition-colors"
            >
              <div className="w-11 h-11 rounded-xl bg-[#D65F24]/10 text-[#D65F24] flex items-center justify-center shrink-0">
                <Mail className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-xs text-[#777777]">Email Address</div>
                <div className="text-sm font-bold text-[#111111] truncate">
                  {STUDIO_CONTACT.email}
                </div>
              </div>
            </a>

            <div className="flex items-center gap-4 p-4 rounded-2xl bg-white border border-neutral-200">
              <div className="w-11 h-11 rounded-xl bg-neutral-100 text-[#111111] flex items-center justify-center shrink-0">
                <MapPin className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs text-[#777777]">Studio Location</div>
                <div className="text-sm font-bold text-[#111111]">
                  {STUDIO_CONTACT.location}
                </div>
              </div>
            </div>

            <a
              href={STUDIO_CONTACT.instagramUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-4 p-4 rounded-2xl bg-white border border-neutral-200 hover:border-[#D65F24] transition-colors"
            >
              <div className="w-11 h-11 rounded-xl bg-[#D65F24]/10 text-[#D65F24] flex items-center justify-center shrink-0">
                <Instagram className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs text-[#777777]">Instagram</div>
                <div className="text-sm font-bold text-[#111111]">
                  @{STUDIO_CONTACT.instagramHandle}
                </div>
              </div>
            </a>
          </div>
        </div>
      </section>

      {/* PREMIUM BLACK FOOTER (extra bottom padding on mobile for sticky quick-action bar + safe area) */}
      <footer className="bg-[#111111] text-neutral-300 pt-10 sm:pt-16 pb-[calc(6rem+env(safe-area-inset-bottom))] sm:pb-10 border-t border-neutral-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-8">
          <div className="grid grid-cols-2 lg:grid-cols-12 gap-7 sm:gap-10 pb-8 sm:pb-12 border-b border-neutral-800">
            {/* Brand Column */}
            <div className="col-span-2 lg:col-span-4">
              <div className="flex items-center gap-3">
                <img
                  src={STUDIO_CONTACT.logoUrl}
                  alt="DEVELOPERS STUDIO"
                  referrerPolicy="no-referrer"
                  className="w-9 h-9 sm:w-10 sm:h-10 rounded-full border border-neutral-700"
                />
                <span className="font-serif text-lg sm:text-xl font-bold text-[#D65F24]">
                  DEVELOPERS STUDIO
                </span>
              </div>
              <p className="mt-3 sm:mt-4 text-xs sm:text-sm text-neutral-400 leading-relaxed max-w-sm">
                Software Development &amp; Digital Technology studio based in Punjab, India. Creators of Targeto.in, high-performance web platforms, interactive 3D games, mobile apps, AI solutions, and smart IoT hardware.
              </p>
            </div>

            {/* Quick Links */}
            <div className="col-span-1 lg:col-span-2">
              <h3 className="text-xs font-bold text-white tracking-wide mb-4">Quick Links</h3>
              <ul className="space-y-2.5 text-sm">
                <li><a href="#home" className="hover:text-[#D65F24] transition-colors">Home</a></li>
                <li><a href="#services" className="hover:text-[#D65F24] transition-colors">Services</a></li>
                <li><a href="#projects" className="hover:text-[#D65F24] transition-colors">Projects</a></li>
                <li><a href="#arcade" className="hover:text-[#D65F24] transition-colors">3D Game Demos</a></li>
                <li><a href="#about" className="hover:text-[#D65F24] transition-colors">About Us</a></li>
                <li>
                  <button
                    type="button"
                    onClick={onOpenInquiry}
                    className="hover:text-[#D65F24] transition-colors cursor-pointer"
                  >
                    Project Inquiry
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={onOpenJoinTeam}
                    className="hover:text-[#D65F24] transition-colors cursor-pointer"
                  >
                    Join Our Team
                  </button>
                </li>
              </ul>
            </div>

            {/* Services */}
            <div className="col-span-1 lg:col-span-3">
              <h3 className="text-xs font-bold text-white tracking-wide mb-3 sm:mb-4">Our Services</h3>
              <ul className="space-y-2 sm:space-y-2.5 text-xs sm:text-sm">
                <li><a href="#services" className="hover:text-[#D65F24] transition-colors">Game Development</a></li>
                <li><a href="#services" className="hover:text-[#D65F24] transition-colors">Website Development</a></li>
                <li><a href="#services" className="hover:text-[#D65F24] transition-colors">Mobile App Dev</a></li>
                <li><a href="#iot" className="hover:text-[#D65F24] transition-colors">IoT (ESP32 &amp; Arduino)</a></li>
                <li><a href="#services" className="hover:text-[#D65F24] transition-colors">AI &amp; Voice Solutions</a></li>
              </ul>
            </div>

            {/* Projects & Contact */}
            <div className="col-span-2 lg:col-span-3">
              <h3 className="text-xs font-bold text-white tracking-wide mb-4">
                Projects &amp; Contact
              </h3>
              <ul className="space-y-2.5 text-sm">
                <li>
                  <a
                    href={TARGETO_DETAILS.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-white hover:text-[#D65F24] font-semibold"
                  >
                    <span>Targeto.in (Live)</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </li>
                <li>
                  <a href={STUDIO_CONTACT.phoneHref} className="hover:text-white font-mono tabular-nums">
                    {STUDIO_CONTACT.phoneDisplay}
                  </a>
                </li>
                <li>
                  <a href={`mailto:${STUDIO_CONTACT.email}`} className="hover:text-white break-all">
                    {STUDIO_CONTACT.email}
                  </a>
                </li>
                <li className="flex items-center gap-3 pt-2">
                  <a
                    href={STUDIO_CONTACT.instagramUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-semibold text-neutral-300 hover:text-[#D65F24]"
                  >
                    Instagram
                  </a>
                  <span aria-hidden="true" className="text-neutral-600">·</span>
                  <a
                    href={STUDIO_CONTACT.whatsappBase}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-semibold text-[#00B050] hover:text-emerald-400"
                  >
                    WhatsApp
                  </a>
                  <span aria-hidden="true" className="text-neutral-600">·</span>
                  <a
                    href={`mailto:${STUDIO_CONTACT.email}`}
                    className="text-xs font-semibold text-neutral-300 hover:text-[#D65F24]"
                  >
                    Email
                  </a>
                </li>
              </ul>
            </div>
          </div>

          <div className="pt-7 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-neutral-500">
            <p>© 2026 DEVELOPERS STUDIO. All Rights Reserved.</p>
            <div className="flex items-center gap-4">
              <span>Engineered in Punjab, India</span>
              <span aria-hidden="true" className="text-neutral-700">·</span>
              <button
                type="button"
                onClick={onAdminLogin}
                className="inline-flex items-center gap-1.5 text-neutral-400 hover:text-[#D65F24] font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-[#D65F24]" />
                <span>{isAdmin ? 'Open Admin Portal' : 'Admin Login'}</span>
              </button>
            </div>
          </div>
        </div>
      </footer>

      {/* DESKTOP FLOATING SCROLL-FOLLOWING INQUIRY + JOIN TEAM + WHATSAPP */}
      <div className="hidden sm:flex fixed bottom-5 right-5 z-40 items-center gap-2.5">
        {showFloatingActions && (
          <>
            <button
              type="button"
              aria-label="Back to top"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              className="w-11 h-11 rounded-full bg-[#111111] hover:bg-[#D65F24] text-white border border-neutral-700 shadow-lg flex items-center justify-center transition-colors cursor-pointer"
            >
              <ArrowUp className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onOpenJoinTeam}
              className="inline-flex items-center gap-2 px-4 h-12 rounded-full bg-[#111111] hover:bg-[#D65F24] text-white border border-neutral-700 text-xs sm:text-sm font-semibold shadow-lg hover:-translate-y-0.5 transition-all cursor-pointer whitespace-nowrap"
            >
              <UserPlus className="w-4 h-4 text-[#D65F24] shrink-0" />
              <span>Join Team</span>
            </button>

            <button
              type="button"
              onClick={onOpenInquiry}
              className="inline-flex items-center gap-2 px-5 h-12 rounded-full bg-[#D65F24] hover:bg-[#B94E1A] text-white text-xs sm:text-sm font-semibold shadow-lg hover:-translate-y-0.5 transition-all cursor-pointer whitespace-nowrap"
            >
              <Send className="w-4 h-4 shrink-0" />
              <span>Project Inquiry</span>
            </button>
          </>
        )}

        <a
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 px-5 h-12 rounded-full bg-[#00B050] hover:bg-[#009944] text-white text-xs sm:text-sm font-semibold shadow-lg hover:-translate-y-0.5 transition-all whitespace-nowrap"
        >
          <MessageCircle className="w-4 h-4 shrink-0" />
          <span>WhatsApp</span>
        </a>
      </div>

      {/* MOBILE STICKY BOTTOM QUICK-ACTION BAR (Thumb-Friendly, Safe-Area Aware) */}
      <nav
        aria-label="Mobile Quick Actions"
        className="sm:hidden fixed bottom-0 inset-x-0 z-40 bg-[#111111]/96 backdrop-blur-md border-t border-neutral-800 px-2 pt-2 pb-safe grid grid-cols-4 gap-1.5 shadow-[0_-8px_24px_rgba(0,0,0,0.28)]"
      >
        <button
          type="button"
          onClick={onOpenInquiry}
          className="min-h-[46px] flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl bg-[#D65F24] text-white text-[10px] font-bold cursor-pointer active:scale-95 transition-transform"
        >
          <Send className="w-4 h-4" />
          <span>Quote</span>
        </button>
        <button
          type="button"
          onClick={onOpenJoinTeam}
          className="min-h-[46px] flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl bg-neutral-900 border border-neutral-700 text-white text-[10px] font-semibold cursor-pointer active:scale-95 transition-transform"
        >
          <UserPlus className="w-4 h-4 text-[#D65F24]" />
          <span>Join Team</span>
        </button>
        <a
          href="#arcade"
          className="min-h-[46px] flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl bg-neutral-900 border border-neutral-700 text-white text-[10px] font-semibold active:scale-95 transition-transform"
        >
          <Gamepad2 className="w-4 h-4 text-[#D65F24]" />
          <span>3D Demos</span>
        </a>
        <a
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="min-h-[46px] flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl bg-[#00B050] text-white text-[10px] font-bold active:scale-95 transition-transform"
        >
          <MessageCircle className="w-4 h-4" />
          <span>WhatsApp</span>
        </a>
      </nav>
    </>
  );
};
