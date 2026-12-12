import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Phone,
  Mail,
  MapPin,
  Instagram,
  MessageCircle,
  Menu,
  X,
  User as UserIcon,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { STUDIO_CONTACT } from '../data/studioData';

interface NavbarAndTopBarProps {
  user: User | null;
  isAdmin: boolean;
  execRoleBadge?: string | null;
  onOpenPortal: () => void;
  onOpenInquiry: () => void;
  onOpenJoinTeam: () => void;
  onSignIn: () => Promise<void>;
  onAdminLogin: () => Promise<void>;
}

const NAV_LINKS = [
  { label: 'Home', href: '#home' },
  { label: 'Services', href: '#services' },
  { label: 'Projects', href: '#projects' },
  { label: '3D Demos', href: '#arcade' },
  { label: 'IoT', href: '#iot' },
  { label: 'About', href: '#about' },
  { label: 'Contact', href: '#contact' },
];

export const NavbarAndTopBar: React.FC<NavbarAndTopBarProps> = ({
  user,
  isAdmin,
  execRoleBadge,
  onOpenPortal,
  onOpenInquiry,
  onOpenJoinTeam,
  onSignIn,
  onAdminLogin,
}) => {
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 18);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const whatsappQuickUrl = `${STUDIO_CONTACT.whatsappBase}?text=${encodeURIComponent(
    'Hello DEVELOPERS STUDIO, I would like to discuss a new digital project.'
  )}`;

  return (
    <>
      {/* Thin Black Top Contact Bar (compact single-row on mobile phones) */}
      <div className="bg-[#111111] text-neutral-300 text-[11px] sm:text-xs border-b border-neutral-800">
        <div className="max-w-7xl mx-auto px-3.5 sm:px-8 py-2 flex items-center justify-between gap-x-3 gap-y-1.5">
          {/* Left info */}
          <div className="flex items-center gap-x-4 sm:gap-x-5 min-w-0">
            <a
              href={STUDIO_CONTACT.phoneHref}
              className="inline-flex items-center gap-1.5 hover:text-white transition-colors whitespace-nowrap"
            >
              <Phone className="w-3.5 h-3.5 text-[#D65F24] shrink-0" />
              <span className="font-mono tabular-nums">{STUDIO_CONTACT.phoneDisplay}</span>
            </a>
            <a
              href={`mailto:${STUDIO_CONTACT.email}`}
              className="hidden sm:inline-flex items-center gap-1.5 hover:text-white transition-colors whitespace-nowrap"
            >
              <Mail className="w-3.5 h-3.5 text-[#D65F24]" />
              <span>{STUDIO_CONTACT.email}</span>
            </a>
            <span className="hidden md:inline-flex items-center gap-1.5 text-neutral-400 whitespace-nowrap">
              <MapPin className="w-3.5 h-3.5 text-[#D65F24]" />
              {STUDIO_CONTACT.location}
            </span>
            <a
              href={STUDIO_CONTACT.instagramUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden xl:inline-flex items-center gap-1.5 hover:text-white transition-colors whitespace-nowrap"
            >
              <Instagram className="w-3.5 h-3.5 text-[#D65F24]" />
              <span>@{STUDIO_CONTACT.instagramHandle}</span>
            </a>
          </div>

          {/* Right availability + Admin Login + WhatsApp */}
          <div className="flex items-center gap-2.5 sm:gap-4 shrink-0">
            <div className="hidden lg:inline-flex items-center gap-2 text-neutral-200 whitespace-nowrap">
              <span
                className="w-2 h-2 rounded-full bg-[#00B050]"
                aria-hidden="true"
              />
              <span>Available for New Projects</span>
            </div>
            <button
              type="button"
              onClick={onAdminLogin}
              className="inline-flex items-center gap-1 text-neutral-300 hover:text-[#D65F24] font-medium transition-colors cursor-pointer whitespace-nowrap"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[#D65F24]" />
              <span className="sm:hidden">{execRoleBadge || 'Admin'}</span>
              <span className="hidden sm:inline">
                {execRoleBadge ? `Executive (${execRoleBadge})` : 'Executive Admin'}
              </span>
            </button>
            <a
              href={whatsappQuickUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-[#00B050] hover:bg-[#009944] text-white font-semibold transition-colors whitespace-nowrap"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>WhatsApp</span>
            </a>
          </div>
        </div>
      </div>

      {/* Sticky White Navigation Bar */}
      <header
        className={`sticky top-0 z-40 bg-white/96 transition-shadow duration-200 border-b ${
          scrolled ? 'shadow-sm border-neutral-200' : 'border-neutral-100'
        }`}
      >
        <div className="max-w-7xl mx-auto px-3.5 sm:px-8 h-14 sm:h-[72px] flex items-center justify-between gap-2 sm:gap-4 lg:gap-6">
          {/* Brand Lockup */}
          <a
            href="#home"
            className="flex items-center gap-2 sm:gap-3 min-w-0 shrink group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D65F24] rounded-lg"
          >
            <img
              src={STUDIO_CONTACT.logoUrl}
              alt="DEVELOPERS STUDIO Logo"
              referrerPolicy="no-referrer"
              className="w-8 h-8 sm:w-10 sm:h-10 rounded-full object-cover border border-neutral-200 shrink-0"
            />
            <span className="font-serif text-[15px] sm:text-xl font-bold tracking-tight text-[#D65F24] whitespace-nowrap truncate">
              DEVELOPERS STUDIO
            </span>
          </a>

          {/* Desktop Navigation Links */}
          <nav
            aria-label="Primary Navigation"
            className="hidden lg:flex items-center gap-6 text-sm font-medium text-[#171717]"
          >
            {NAV_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="relative py-1 text-neutral-700 hover:text-[#D65F24] transition-colors whitespace-nowrap shrink-0 after:absolute after:left-0 after:bottom-0 after:h-[1.5px] after:w-0 after:bg-[#D65F24] hover:after:w-full after:transition-all"
              >
                {item.label}
              </a>
            ))}
          </nav>

          {/* Desktop Right Actions */}
          <div className="hidden lg:flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onOpenJoinTeam}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-neutral-300 hover:border-[#111111] text-xs font-semibold text-[#111111] transition-colors cursor-pointer whitespace-nowrap"
            >
              <UserPlus className="w-3.5 h-3.5 text-[#D65F24]" />
              <span>Join Team</span>
            </button>
            {user ? (
              <button
                type="button"
                onClick={onOpenPortal}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-neutral-200 hover:border-neutral-300 bg-[#F8F7F5] text-xs font-semibold text-[#111111] transition-colors cursor-pointer whitespace-nowrap"
              >
                {isAdmin ? (
                  <ShieldCheck className="w-4 h-4 text-[#D65F24]" />
                ) : (
                  <UserIcon className="w-4 h-4 text-[#D65F24]" />
                )}
                <span>{isAdmin ? 'Admin Portal' : 'My Portal'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onSignIn}
                className="text-xs font-semibold text-neutral-700 hover:text-[#111111] px-2 py-2 transition-colors cursor-pointer whitespace-nowrap"
              >
                Sign In
              </button>
            )}
            <button
              type="button"
              onClick={onOpenInquiry}
              className="px-4 py-2.5 rounded-full bg-[#D65F24] hover:bg-[#B94E1A] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Get a Quote
            </button>
          </div>

          {/* Mobile Hamburger Trigger */}
          <div className="flex lg:hidden items-center gap-1.5 shrink-0">
            {user && (
              <button
                type="button"
                onClick={onOpenPortal}
                className="min-h-[40px] px-2.5 sm:px-3 rounded-xl border border-neutral-200 bg-[#F8F7F5] text-xs font-semibold text-[#111111] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                {isAdmin ? (
                  <ShieldCheck className="w-4 h-4 text-[#D65F24] shrink-0" />
                ) : (
                  <UserIcon className="w-4 h-4 text-[#D65F24] shrink-0" />
                )}
                <span>{isAdmin ? 'Admin' : 'Portal'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={mobileOpen}
              className="w-11 h-11 rounded-xl border border-neutral-200 flex items-center justify-center text-[#111111] hover:bg-neutral-50 active:scale-95 transition-transform cursor-pointer"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer Menu */}
        {mobileOpen && (
          <div className="lg:hidden bg-white border-t border-neutral-200 px-4 py-4 space-y-3.5 max-h-[calc(100dvh-6.5rem)] overflow-y-auto shadow-xl">
            <nav className="grid grid-cols-2 gap-1.5">
              {NAV_LINKS.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className="min-h-[44px] flex items-center px-3.5 py-2.5 rounded-xl text-sm font-semibold text-[#171717] bg-[#F8F7F5]/70 hover:bg-[#F8F7F5] hover:text-[#D65F24] transition-colors"
                >
                  {item.label}
                </a>
              ))}
            </nav>

            <div className="pt-3 border-t border-neutral-100 flex flex-col gap-2.5">
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    onOpenInquiry();
                  }}
                  className="text-center px-4 py-3 rounded-xl bg-[#D65F24] text-white text-sm font-semibold cursor-pointer"
                >
                  Get a Quote
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    onOpenJoinTeam();
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-3 rounded-xl bg-[#111111] text-white text-sm font-semibold cursor-pointer"
                >
                  <UserPlus className="w-4 h-4 text-[#D65F24]" />
                  <span>Join Team</span>
                </button>
              </div>
              <div className="flex flex-col sm:flex-row gap-2.5">
                {user ? (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileOpen(false);
                      onOpenPortal();
                    }}
                    className="flex-1 px-5 py-3 rounded-xl border border-neutral-300 text-sm font-semibold text-[#111111] cursor-pointer"
                  >
                    {isAdmin ? 'Open Admin Portal' : 'Open Client Portal'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileOpen(false);
                      onSignIn();
                    }}
                    className="flex-1 px-5 py-3 rounded-xl border border-neutral-300 text-sm font-semibold text-[#111111] cursor-pointer"
                  >
                    Sign In with Google
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  onAdminLogin();
                }}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#F8F7F5] border border-neutral-200 text-xs font-semibold text-[#111111] hover:border-[#D65F24] transition-colors cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4 text-[#D65F24]" />
                <span>
                  {execRoleBadge
                    ? `Open Executive Panel (${execRoleBadge})`
                    : 'Executive Admin Login (CEO / CFO / CTO / COO)'}
                </span>
              </button>
            </div>
          </div>
        )}
      </header>
    </>
  );
};
