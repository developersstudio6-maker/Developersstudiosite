import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Send,
  MessageCircle,
  CheckCircle2,
  AlertCircle,
  Loader2,
  X,
  Phone,
  Mail,
  Briefcase,
  UserPlus,
  Copy,
  Check,
  Search,
  RefreshCw,
  Calendar,
  Clock,
} from 'lucide-react';
import { STUDIO_CONTACT } from '../data/studioData';
import type { BudgetRange, ServiceType } from '../lib/firebase';
import { adminApi, type PublicApplicationStatus } from '../lib/adminApi';
import { siteApi } from '../lib/siteApi';

export type InquiryPanelTab = 'project' | 'join';

export const SERVICE_OPTIONS: ServiceType[] = [
  'Website Development',
  'Game Development',
  'App Development',
  'IoT Systems',
  'AI & Voice Solutions',
  'Full Digital Product',
];

export const BUDGET_OPTIONS: BudgetRange[] = [
  'Under ₹25,000',
  '₹25,000 – ₹75,000',
  '₹75,000 – ₹2,00,000',
  '₹2,00,000+',
  'Flexible / Discuss',
];

export const JOIN_ROLE_OPTIONS = [
  'Full-Stack / Web Developer',
  '3D / Game Developer (Three.js / Unity)',
  'Mobile App Developer (Flutter / React Native)',
  'UI/UX Designer',
  'IoT / Embedded Engineer (ESP32 / Arduino)',
  'AI & Automation Engineer',
  'Marketing & Growth Specialist',
  'Student Intern / Trainee',
];

export const EXPERIENCE_OPTIONS = [
  'Student / Fresher',
  '0–1 Year',
  '1–3 Years',
  '3–5 Years',
  '5+ Years (Senior)',
];

export interface ProjectInquiryFormProps {
  user: User | null;
  prefilledService: ServiceType;
  prefilledNote: string;
  compact?: boolean;
  onOpenPortal: () => void;
  onInquiryCreated?: () => Promise<void>;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
  idPrefix?: string;
}

export const ProjectInquiryForm: React.FC<ProjectInquiryFormProps> = ({
  user,
  prefilledService,
  prefilledNote,
  compact = false,
  onOpenPortal,
  onInquiryCreated,
  onToast,
  idPrefix = 'inq',
}) => {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [serviceType, setServiceType] = useState<ServiceType>(prefilledService);
  const [budget, setBudget] = useState<BudgetRange>('₹25,000 – ₹75,000');
  const [description, setDescription] = useState(prefilledNote);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedId, setSubmittedId] = useState<string | null>(null);

  useEffect(() => {
    setServiceType(prefilledService);
  }, [prefilledService]);

  useEffect(() => {
    if (prefilledNote) {
      setDescription(prefilledNote);
    }
  }, [prefilledNote]);

  useEffect(() => {
    if (user) {
      if (!fullName && user.displayName) setFullName(user.displayName);
      if (!email && user.email) setEmail(user.email);
    }
  }, [user, fullName, email]);

  const buildWhatsAppLink = () => {
    const lines = [
      `Hello DEVELOPERS STUDIO!`,
      fullName ? `Name: ${fullName}` : '',
      phone ? `Phone: ${phone}` : '',
      `Service: ${serviceType}`,
      `Budget: ${budget}`,
      description ? `Project Details: ${description}` : 'I would like to discuss a new project.',
    ].filter(Boolean);
    return `${STUDIO_CONTACT.whatsappBase}?text=${encodeURIComponent(lines.join('\n'))}`;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (fullName.trim().length < 2) {
      setError('Please enter your full name (at least 2 characters).');
      return;
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) {
      setError('Please enter a valid email address.');
      return;
    }
    if (phone.trim().length < 7) {
      setError('Please enter a valid phone or WhatsApp number.');
      return;
    }
    if (description.trim().length < 10) {
      setError('Please describe your project idea in at least 10 characters.');
      return;
    }

    setSubmitting(true);
    try {
      const apiData = await siteApi.submitInquiry(
        {
          fullName: fullName.trim(),
          email: email.trim(),
          phone: phone.trim(),
          serviceType,
          budget,
          description: description.trim(),
        },
        user
      );

      setSubmittedId(String(apiData.id || `inq_${Date.now()}`));
      setDescription('');
      if (onInquiryCreated) await onInquiryCreated();
      onToast(
        apiData.escalatedToSenior
          ? 'Priority inquiry sent directly to our Senior-Most Executive desk!'
          : 'Project inquiry sent to DEVELOPERS STUDIO! Our leadership team will respond shortly.'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to send inquiry right now.';
      setError(msg);
      onToast('Could not submit inquiry. Please try again or contact us on WhatsApp.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  if (submittedId) {
    return (
      <div className="py-5 text-center">
        <div className="w-12 h-12 rounded-2xl bg-[#00B050]/12 text-[#00B050] flex items-center justify-center mx-auto mb-3">
          <CheckCircle2 className="w-6 h-6" />
        </div>
        <h3 className="font-serif text-2xl font-bold text-[#111111]">Inquiry Received!</h3>
        <p className="mt-2 text-xs sm:text-sm text-[#525252] leading-relaxed">
          Your project request is live on the DEVELOPERS STUDIO Executive Desk. Follow up anytime on WhatsApp or track it in your portal.
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          {user && (
            <button
              type="button"
              onClick={onOpenPortal}
              className="px-4 py-2.5 rounded-xl bg-[#111111] hover:bg-[#D65F24] text-white text-xs font-semibold cursor-pointer"
            >
              Track in Portal
            </button>
          )}
          <a
            href={buildWhatsAppLink()}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#00B050] hover:bg-[#009944] text-white text-xs font-semibold"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            WhatsApp
          </a>
          <button
            type="button"
            onClick={() => setSubmittedId(null)}
            className="px-3.5 py-2.5 rounded-xl border border-neutral-200 text-xs font-semibold text-[#171717] cursor-pointer"
          >
            New Inquiry
          </button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className={compact ? 'space-y-3' : 'space-y-3.5'} noValidate>
      <div className="pb-2.5 border-b border-neutral-100">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-serif text-lg sm:text-xl font-bold text-[#111111]">
            Start Your <span className="italic text-[#D65F24]">Project</span> Inquiry
          </h2>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#00B050] whitespace-nowrap">
            <span className="w-2 h-2 rounded-full bg-[#00B050]" aria-hidden="true" />
            Fast Reply
          </span>
        </div>
        <p className="text-[11px] sm:text-xs text-[#777777] mt-0.5">
          {user
            ? `Signed in as ${user.email} · Live quote tracking active`
            : 'Sent directly to our Punjab engineering & leadership desk.'}
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div>
          <label htmlFor={`${idPrefix}-name`} className="block text-[11px] font-semibold text-[#171717] mb-1">
            Full Name *
          </label>
          <input
            id={`${idPrefix}-name`}
            type="text"
            required
            maxLength={100}
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Your full name"
            className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 focus:bg-white focus:border-[#D65F24] focus:outline-none text-sm"
          />
        </div>
        <div>
          <label htmlFor={`${idPrefix}-phone`} className="block text-[11px] font-semibold text-[#171717] mb-1">
            Phone / WhatsApp *
          </label>
          <input
            id={`${idPrefix}-phone`}
            type="tel"
            required
            maxLength={25}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+91 98765 43210"
            className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 focus:bg-white focus:border-[#D65F24] focus:outline-none text-sm"
          />
        </div>
      </div>

      <div>
        <label htmlFor={`${idPrefix}-email`} className="block text-[11px] font-semibold text-[#171717] mb-1">
          Email Address *
        </label>
        <input
          id={`${idPrefix}-email`}
          type="email"
          required
          maxLength={160}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@company.com"
          className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 focus:bg-white focus:border-[#D65F24] focus:outline-none text-sm"
        />
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <label htmlFor={`${idPrefix}-service`} className="block text-[11px] font-semibold text-[#171717] mb-1">
            Service *
          </label>
          <select
            id={`${idPrefix}-service`}
            value={serviceType}
            onChange={(e) => setServiceType(e.target.value as ServiceType)}
            className="w-full h-10 px-2.5 rounded-xl bg-[#F8F7F5] border border-neutral-300 focus:bg-white focus:border-[#D65F24] focus:outline-none text-xs sm:text-sm"
          >
            {SERVICE_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={`${idPrefix}-budget`} className="block text-[11px] font-semibold text-[#171717] mb-1">
            Budget
          </label>
          <select
            id={`${idPrefix}-budget`}
            value={budget}
            onChange={(e) => setBudget(e.target.value as BudgetRange)}
            className="w-full h-10 px-2.5 rounded-xl bg-[#F8F7F5] border border-neutral-300 focus:bg-white focus:border-[#D65F24] focus:outline-none text-xs sm:text-sm"
          >
            {BUDGET_OPTIONS.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <label htmlFor={`${idPrefix}-desc`} className="block text-[11px] font-semibold text-[#171717] mb-1">
          Project Details *
        </label>
        <textarea
          id={`${idPrefix}-desc`}
          required
          rows={compact ? 2 : 3}
          maxLength={2000}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Website, 3D game, mobile app, IoT hardware, or AI solution..."
          className="w-full p-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 focus:bg-white focus:border-[#D65F24] focus:outline-none text-sm"
        />
      </div>

      {error && (
        <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <div className="flex items-center gap-2 pt-1">
        <button
          type="submit"
          disabled={submitting}
          className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 sm:py-3 rounded-xl bg-[#D65F24] hover:bg-[#B94E1A] text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap active:scale-[0.98]"
        >
          {submitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Sending...</span>
            </>
          ) : (
            <>
              <Send className="w-4 h-4" />
              <span>Send Inquiry</span>
            </>
          )}
        </button>

        <a
          href={buildWhatsAppLink()}
          target="_blank"
          rel="noopener noreferrer"
          className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:py-3 rounded-xl bg-[#00B050] hover:bg-[#009944] text-white text-sm font-semibold transition-colors whitespace-nowrap active:scale-[0.98]"
        >
          <MessageCircle className="w-4 h-4" />
          <span>WhatsApp</span>
        </a>
      </div>
    </form>
  );
};

// =============================================================================
// JOIN OUR TEAM APPLICATION PANEL (Live Real-Time Sync into Executive Vault)
// =============================================================================
export const JoinTeamInquiryForm: React.FC<{
  user: User | null;
  compact?: boolean;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
  idPrefix?: string;
}> = ({ user, compact = false, onToast, idPrefix = 'join' }) => {
  const [mode, setMode] = useState<'apply' | 'track'>('apply');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [applyingPosition, setApplyingPosition] = useState(JOIN_ROLE_OPTIONS[0]);
  const [experienceLevel, setExperienceLevel] = useState(EXPERIENCE_OPTIONS[0]);
  const [skillsText, setSkillsText] = useState('');
  const [portfolioUrl, setPortfolioUrl] = useState('');
  const [whyJoin, setWhyJoin] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedInfo, setSubmittedInfo] = useState<{
    id: string;
    applicationNo: string;
    submittedAt: string;
    position: string;
  } | null>(null);
  const [copiedAppNo, setCopiedAppNo] = useState(false);

  // Live Application Status Tracker state
  const [savedAppNo, setSavedAppNo] = useState<string>(() => {
    try {
      return window.localStorage.getItem('ds_last_application_no') || '';
    } catch {
      return '';
    }
  });
  const [trackInput, setTrackInput] = useState<string>(() => {
    try {
      return window.localStorage.getItem('ds_last_application_no') || '';
    } catch {
      return '';
    }
  });
  const [tracking, setTracking] = useState(false);
  const [trackError, setTrackError] = useState<string | null>(null);
  const [trackedStatus, setTrackedStatus] = useState<PublicApplicationStatus | null>(null);

  useEffect(() => {
    if (user) {
      if (!fullName && user.displayName) setFullName(user.displayName);
      if (!email && user.email) setEmail(user.email);
    }
  }, [user, fullName, email]);

  const buildJoinWhatsAppLink = (appNo?: string) => {
    const lines = [
      `Hello DEVELOPERS STUDIO! I applied to Join Your Team.`,
      appNo ? `Application No: ${appNo}` : '',
      fullName ? `Name: ${fullName}` : '',
      `Role: ${submittedInfo?.position || applyingPosition}`,
      `Experience: ${experienceLevel}`,
      skillsText ? `Skills: ${skillsText}` : '',
      portfolioUrl ? `Portfolio: ${portfolioUrl}` : '',
    ].filter(Boolean);
    return `${STUDIO_CONTACT.whatsappBase}?text=${encodeURIComponent(lines.join('\n'))}`;
  };

  const handleCopyAppNo = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedAppNo(true);
      onToast(`Copied Application No: ${code}`);
      window.setTimeout(() => setCopiedAppNo(false), 2200);
    } catch {
      onToast(`Application No: ${code}`);
    }
  };

  const lookupStatus = async (rawCode: string) => {
    const cleaned = rawCode.trim();
    if (cleaned.length < 6) {
      setTrackError('Enter your Application No (e.g. DS-APP-2026-XXXXXX).');
      return;
    }
    setTracking(true);
    setTrackError(null);
    try {
      const data = await adminApi.trackPublicApplication(cleaned);
      setTrackedStatus(data);
      setTrackInput(data.applicationNo);
      setSavedAppNo(data.applicationNo);
      try {
        window.localStorage.setItem('ds_last_application_no', data.applicationNo);
      } catch {
        // ignore storage errors
      }
    } catch (err) {
      setTrackedStatus(null);
      setTrackError(err instanceof Error ? err.message : 'Unable to fetch application status.');
    } finally {
      setTracking(false);
    }
  };

  const handleTrackSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await lookupStatus(trackInput);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (fullName.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (phone.trim().length < 7) {
      setError('Please enter a valid phone or WhatsApp number.');
      return;
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) {
      setError('Please enter a valid email address.');
      return;
    }
    if (whyJoin.trim().length < 10) {
      setError('Please write a short intro (at least 10 characters) about why you want to join.');
      return;
    }

    const skills = skillsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    setSubmitting(true);
    try {
      const res = await adminApi.submitPublicApplication({
        fullName: fullName.trim(),
        phone: phone.trim(),
        email: email.trim(),
        applyingPosition,
        experienceLevel,
        skills,
        portfolioUrl: portfolioUrl.trim() || undefined,
        whyJoin: whyJoin.trim(),
      });
      const issuedNo = res.applicationNo || res.id;
      setSubmittedInfo({
        id: res.id,
        applicationNo: issuedNo,
        submittedAt: res.submittedAt,
        position: applyingPosition,
      });
      setSavedAppNo(issuedNo);
      setTrackInput(issuedNo);
      try {
        window.localStorage.setItem('ds_last_application_no', issuedNo);
      } catch {
        // ignore storage errors
      }
      setWhyJoin('');
      setSkillsText('');
      setPortfolioUrl('');
      onToast(`Application saved! Your Application No is ${issuedNo}.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to submit application right now.';
      setError(msg);
      onToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const renderModeSwitcher = () => (
    <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#F8F7F5] border border-neutral-200 mb-3">
      <button
        type="button"
        onClick={() => setMode('apply')}
        className={`inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
          mode === 'apply'
            ? 'bg-[#111111] text-white'
            : 'text-[#525252] hover:text-[#111111]'
        }`}
      >
        <UserPlus className="w-3.5 h-3.5 shrink-0" />
        <span>Apply Now</span>
      </button>
      <button
        type="button"
        onClick={() => {
          setMode('track');
          if (!trackedStatus && trackInput.trim().length >= 6) {
            void lookupStatus(trackInput);
          }
        }}
        className={`inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
          mode === 'track'
            ? 'bg-[#D65F24] text-white'
            : 'text-[#525252] hover:text-[#111111]'
        }`}
      >
        <Search className="w-3.5 h-3.5 shrink-0" />
        <span>Track Status</span>
      </button>
    </div>
  );

  if (mode === 'track') {
    const steps = [
      { step: 1, label: 'Received' },
      { step: 2, label: 'Review' },
      { step: 3, label: 'Interview' },
      {
        step: 4,
        label: trackedStatus?.status === 'rejected' ? 'Closed' : 'Approved',
      },
    ];

    const badgeStyle =
      trackedStatus?.status === 'approved'
        ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
        : trackedStatus?.status === 'rejected'
        ? 'bg-red-100 text-red-700 border-red-200'
        : trackedStatus?.status === 'interview'
        ? 'bg-blue-100 text-blue-800 border-blue-200'
        : 'bg-amber-100 text-amber-800 border-amber-200';

    return (
      <div className="space-y-3.5">
        {renderModeSwitcher()}

        <div className="pb-2 border-b border-neutral-100">
          <h2 className="font-serif text-lg sm:text-xl font-bold text-[#111111]">
            Track <span className="italic text-[#D65F24]">Application</span> Status
          </h2>
          <p className="text-[11px] sm:text-xs text-[#777777] mt-0.5">
            Enter your server-issued Application No to view live HR &amp; CEO review progress.
          </p>
        </div>

        <form onSubmit={handleTrackSubmit} className="space-y-2.5" noValidate>
          <div>
            <label htmlFor={`${idPrefix}-track-no`} className="block text-[11px] font-semibold text-[#171717] mb-1">
              Application Number *
            </label>
            <div className="flex gap-2">
              <input
                id={`${idPrefix}-track-no`}
                type="text"
                maxLength={40}
                spellCheck={false}
                value={trackInput}
                onChange={(e) => setTrackInput(e.target.value)}
                placeholder="DS-APP-2026-XXXXXX"
                className="flex-1 min-w-0 h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 focus:bg-white focus:border-[#D65F24] focus:outline-none font-mono text-xs sm:text-sm uppercase"
              />
              <button
                type="submit"
                disabled={tracking}
                className="h-10 px-4 rounded-xl bg-[#111111] hover:bg-[#D65F24] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                {tracking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                <span>{tracking ? 'Checking...' : 'Check'}</span>
              </button>
            </div>
            {savedAppNo && trackInput.trim().toUpperCase() !== savedAppNo.toUpperCase() && (
              <button
                type="button"
                onClick={() => {
                  setTrackInput(savedAppNo);
                  void lookupStatus(savedAppNo);
                }}
                className="mt-1.5 text-[11px] font-mono text-[#D65F24] hover:underline cursor-pointer"
              >
                Use your last Application No: {savedAppNo}
              </button>
            )}
          </div>
        </form>

        {trackError && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{trackError}</span>
          </div>
        )}

        {trackedStatus && (
          <div className="rounded-2xl border border-neutral-200 bg-[#F8F7F5] p-4 space-y-3.5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="font-mono text-xs font-bold text-[#D65F24] tracking-wide">
                  {trackedStatus.applicationNo}
                </div>
                <div className="font-serif text-base font-bold text-[#111111] mt-0.5">
                  {trackedStatus.applicantName}
                </div>
                <div className="text-[11px] text-neutral-600">
                  {trackedStatus.applyingPosition} · {trackedStatus.experienceLevel}
                </div>
              </div>
              <span className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold ${badgeStyle}`}>
                {trackedStatus.statusLabel}
              </span>
            </div>

            {/* 4-Stage Progress Bar */}
            <div className="grid grid-cols-4 gap-1.5 pt-1">
              {steps.map((s) => {
                const isDone = trackedStatus.stageStep >= s.step;
                const isRejectedFinal = trackedStatus.status === 'rejected' && s.step === 4;
                return (
                  <div key={s.step} className="space-y-1">
                    <div
                      className={`h-1.5 rounded-full transition-colors ${
                        isRejectedFinal
                          ? 'bg-red-500'
                          : isDone
                          ? trackedStatus.status === 'approved'
                            ? 'bg-[#00B050]'
                            : 'bg-[#D65F24]'
                          : 'bg-neutral-300'
                      }`}
                    />
                    <div
                      className={`text-[10px] font-semibold text-center ${
                        isDone ? 'text-[#111111]' : 'text-neutral-400'
                      }`}
                    >
                      {s.label}
                    </div>
                  </div>
                );
              })}
            </div>

            <p className="text-xs text-[#3F3F46] leading-relaxed bg-white rounded-xl border border-neutral-200 p-3">
              {trackedStatus.statusMessage}
            </p>

            {trackedStatus.interviewDate && (
              <div className="flex items-center gap-2 rounded-xl bg-blue-50 border border-blue-200 px-3 py-2 text-xs text-blue-900">
                <Calendar className="w-4 h-4 text-blue-600 shrink-0" />
                <span>
                  Interview Date: <strong className="font-mono">{trackedStatus.interviewDate}</strong>
                </span>
              </div>
            )}

            {trackedStatus.approvedRoleLabel && (
              <div className="flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-900">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  CEO Approved Role: <strong>{trackedStatus.approvedRoleLabel}</strong>
                </span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[10px] text-neutral-500">
              <span className="inline-flex items-center gap-1 font-mono">
                <Clock className="w-3 h-3" />
                Updated {new Date(trackedStatus.updatedAt).toLocaleString('en-IN', {
                  day: '2-digit',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
              <button
                type="button"
                disabled={tracking}
                onClick={() => void lookupStatus(trackedStatus.applicationNo)}
                className="inline-flex items-center gap-1 font-bold text-[#111111] hover:text-[#D65F24] cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${tracking ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (submittedInfo) {
    return (
      <div className="py-3 text-center space-y-4">
        {renderModeSwitcher()}
        <div className="w-12 h-12 rounded-2xl bg-[#00B050]/12 text-[#00B050] flex items-center justify-center mx-auto">
          <CheckCircle2 className="w-6 h-6" />
        </div>
        <div>
          <h3 className="font-serif text-2xl font-bold text-[#111111]">Application Saved!</h3>
          <p className="mt-1.5 text-xs sm:text-sm text-[#525252] leading-relaxed">
            Your application is live on the DEVELOPERS STUDIO server. Save your Application No to check your status anytime.
          </p>
        </div>

        <div className="rounded-2xl bg-[#111111] text-white p-4 text-left space-y-2.5 border border-neutral-800">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">
              Your Application No
            </span>
            <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold uppercase">
              Pending Review
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-lg sm:text-xl font-bold tracking-wider text-[#F4A261] select-all">
              {submittedInfo.applicationNo}
            </span>
            <button
              type="button"
              onClick={() => void handleCopyAppNo(submittedInfo.applicationNo)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-neutral-800 hover:bg-[#D65F24] text-white text-xs font-semibold transition-colors cursor-pointer shrink-0"
            >
              {copiedAppNo ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedAppNo ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
          <div className="text-[11px] text-neutral-400">
            Role: <strong className="text-neutral-200">{submittedInfo.position}</strong>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => {
              setMode('track');
              setTrackInput(submittedInfo.applicationNo);
              void lookupStatus(submittedInfo.applicationNo);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#D65F24] hover:bg-[#B94E1A] text-white text-xs font-semibold cursor-pointer"
          >
            <Search className="w-3.5 h-3.5" />
            <span>Track Live Status</span>
          </button>
          <a
            href={buildJoinWhatsAppLink(submittedInfo.applicationNo)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#00B050] hover:bg-[#009944] text-white text-xs font-semibold"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            <span>WhatsApp</span>
          </a>
          <button
            type="button"
            onClick={() => setSubmittedInfo(null)}
            className="px-3.5 py-2.5 rounded-xl border border-neutral-200 text-xs font-semibold text-[#171717] cursor-pointer"
          >
            New Application
          </button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className={compact ? 'space-y-2.5' : 'space-y-3.5'} noValidate>
      {renderModeSwitcher()}
      <div className="pb-2 border-b border-neutral-100">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-serif text-lg sm:text-xl font-bold text-[#111111]">
            Join <span className="italic text-[#D65F24]">DEVELOPERS STUDIO</span>
          </h2>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#D65F24] whitespace-nowrap">
            <span className="w-2 h-2 rounded-full bg-[#D65F24]" aria-hidden="true" />
            We&apos;re Hiring
          </span>
        </div>
        <p className="text-[11px] sm:text-xs text-[#777777] mt-0.5">
          Instant server Application No issued on submit so you can track HR &amp; CEO status live.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div>
          <label htmlFor={`${idPrefix}-name`} className="block text-[11px] font-semibold text-[#171717] mb-1">
            Full Name *
          </label>
          <input
            id={`${idPrefix}-name`}
            type="text"
            required
            maxLength={100}
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Your full name"
            className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 focus:bg-white focus:border-[#D65F24] focus:outline-none text-sm"
          />
        </div>
        <div>
          <label htmlFor={`${idPrefix}-phone`} className="block text-[11px] font-semibold text-[#171717] mb-1">
            Phone / WhatsApp *
          </label>
          <input
            id={`${idPrefix}-phone`}
            type="tel"
            required
            maxLength={25}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+91 98765 43210"
            className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 focus:bg-white focus:border-[#D65F24] focus:outline-none text-sm"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div>
          <label htmlFor={`${idPrefix}-email`} className="block text-[11px] font-semibold text-[#171717] mb-1">
            Email Address *
          </label>
          <input
            id={`${idPrefix}-email`}
            type="email"
            required
            maxLength={160}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@email.com"
            className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 focus:bg-white focus:border-[#D65F24] focus:outline-none text-sm"
          />
        </div>
        <div>
          <label htmlFor={`${idPrefix}-exp`} className="block text-[11px] font-semibold text-[#171717] mb-1">
            Experience *
          </label>
          <select
            id={`${idPrefix}-exp`}
            value={experienceLevel}
            onChange={(e) => setExperienceLevel(e.target.value)}
            className="w-full h-10 px-2.5 rounded-xl bg-[#F8F7F5] border border-neutral-300 focus:bg-white focus:border-[#D65F24] focus:outline-none text-xs sm:text-sm"
          >
            {EXPERIENCE_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div>
          <label htmlFor={`${idPrefix}-role`} className="block text-[11px] font-semibold text-[#171717] mb-1">
            Applying Role *
          </label>
          <select
            id={`${idPrefix}-role`}
            value={applyingPosition}
            onChange={(e) => setApplyingPosition(e.target.value)}
            className="w-full h-10 px-2.5 rounded-xl bg-[#F8F7F5] border border-neutral-300 focus:bg-white focus:border-[#D65F24] focus:outline-none text-xs sm:text-sm"
          >
            {JOIN_ROLE_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={`${idPrefix}-skills`} className="block text-[11px] font-semibold text-[#171717] mb-1">
            Key Skills
          </label>
          <input
            id={`${idPrefix}-skills`}
            type="text"
            maxLength={240}
            value={skillsText}
            onChange={(e) => setSkillsText(e.target.value)}
            placeholder="React, Unity, Figma, ESP32..."
            className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 focus:bg-white focus:border-[#D65F24] focus:outline-none text-sm"
          />
        </div>
      </div>

      <div>
        <label htmlFor={`${idPrefix}-portfolio`} className="block text-[11px] font-semibold text-[#171717] mb-1">
          GitHub / Portfolio URL (optional)
        </label>
        <input
          id={`${idPrefix}-portfolio`}
          type="url"
          maxLength={240}
          value={portfolioUrl}
          onChange={(e) => setPortfolioUrl(e.target.value)}
          placeholder="https://github.com/username or portfolio link"
          className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 focus:bg-white focus:border-[#D65F24] focus:outline-none text-sm"
        />
      </div>

      <div>
        <label htmlFor={`${idPrefix}-why`} className="block text-[11px] font-semibold text-[#171717] mb-1">
          Why Do You Want to Join Us? *
        </label>
        <textarea
          id={`${idPrefix}-why`}
          required
          rows={compact ? 2 : 3}
          maxLength={2000}
          value={whyJoin}
          onChange={(e) => setWhyJoin(e.target.value)}
          placeholder="Tell us what you love building and what you'd like to work on..."
          className="w-full p-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 focus:bg-white focus:border-[#D65F24] focus:outline-none text-sm"
        />
      </div>

      {error && (
        <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <div className="flex items-center gap-2 pt-1">
        <button
          type="submit"
          disabled={submitting}
          className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 sm:py-3 rounded-xl bg-[#111111] hover:bg-[#D65F24] text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap active:scale-[0.98]"
        >
          {submitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Submitting...</span>
            </>
          ) : (
            <>
              <UserPlus className="w-4 h-4" />
              <span>Apply to Join</span>
            </>
          )}
        </button>

        <a
          href={buildJoinWhatsAppLink()}
          target="_blank"
          rel="noopener noreferrer"
          className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:py-3 rounded-xl bg-[#00B050] hover:bg-[#009944] text-white text-sm font-semibold transition-colors whitespace-nowrap active:scale-[0.98]"
        >
          <MessageCircle className="w-4 h-4" />
          <span>WhatsApp</span>
        </a>
      </div>
    </form>
  );
};

// =============================================================================
// DUAL TABBED INQUIRY PANEL (Project Inquiry | Join Our Team)
// =============================================================================
export const DualInquiryPanel: React.FC<{
  activeTab: InquiryPanelTab;
  onTabChange: (tab: InquiryPanelTab) => void;
  user: User | null;
  prefilledService: ServiceType;
  prefilledNote: string;
  compact?: boolean;
  onOpenPortal: () => void;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
  idPrefix: string;
}> = ({
  activeTab,
  onTabChange,
  user,
  prefilledService,
  prefilledNote,
  compact = false,
  onOpenPortal,
  onToast,
  idPrefix,
}) => {
  return (
    <div>
      {/* Clean 2-Tab Switcher */}
      <div
        role="tablist"
        aria-label="Inquiry Type"
        className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-[#F8F7F5] border border-neutral-200 mb-4"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'project'}
          onClick={() => onTabChange('project')}
          className={`inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'project'
              ? 'bg-[#D65F24] text-white shadow-xs'
              : 'text-[#525252] hover:text-[#111111]'
          }`}
        >
          <Briefcase className="w-3.5 h-3.5 shrink-0" />
          <span>Project Inquiry</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'join'}
          onClick={() => onTabChange('join')}
          className={`inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'join'
              ? 'bg-[#111111] text-white shadow-xs'
              : 'text-[#525252] hover:text-[#111111]'
          }`}
        >
          <UserPlus className="w-3.5 h-3.5 shrink-0" />
          <span>Join Our Team</span>
        </button>
      </div>

      {activeTab === 'project' ? (
        <ProjectInquiryForm
          user={user}
          prefilledService={prefilledService}
          prefilledNote={prefilledNote}
          compact={compact}
          onOpenPortal={onOpenPortal}
          onToast={onToast}
          idPrefix={`${idPrefix}-proj`}
        />
      ) : (
        <JoinTeamInquiryForm
          user={user}
          compact={compact}
          onToast={onToast}
          idPrefix={`${idPrefix}-join`}
        />
      )}
    </div>
  );
};

interface QuickInquiryDrawerProps {
  open: boolean;
  initialTab: InquiryPanelTab;
  user: User | null;
  prefilledService: ServiceType;
  prefilledNote: string;
  onClose: () => void;
  onOpenPortal: () => void;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}

export const QuickInquiryDrawer: React.FC<QuickInquiryDrawerProps> = ({
  open,
  initialTab,
  user,
  prefilledService,
  prefilledNote,
  onClose,
  onOpenPortal,
  onToast,
}) => {
  const [tab, setTab] = useState<InquiryPanelTab>(initialTab);

  useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-stretch sm:justify-end bg-black/55 backdrop-blur-[2px]">
      <div className="hidden sm:block sm:flex-1" onClick={onClose} aria-hidden="true" />
      <div className="sm:hidden fixed inset-0" onClick={onClose} aria-hidden="true" />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={tab === 'join' ? 'Join Our Team Panel' : 'Project Inquiry Panel'}
        className="relative z-10 w-full sm:max-w-md bg-white max-h-[92dvh] sm:max-h-none sm:h-[100dvh] rounded-t-3xl sm:rounded-none shadow-2xl border-t sm:border-t-0 sm:border-l border-neutral-200 flex flex-col overflow-hidden"
      >
        <div className="bg-[#111111] text-white px-4 sm:px-5 pt-2.5 sm:pt-3.5 pb-3.5 shrink-0">
          <div className="sm:hidden w-10 h-1 rounded-full bg-neutral-700 mx-auto mb-2.5" aria-hidden="true" />
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src={STUDIO_CONTACT.logoUrl}
                alt="DEVELOPERS STUDIO"
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-full border border-neutral-700 shrink-0"
              />
              <div className="min-w-0">
                <div className="font-serif text-base font-bold text-[#D65F24] leading-tight truncate">
                  DEVELOPERS STUDIO
                </div>
                <div className="text-[11px] text-neutral-400 truncate">
                  {tab === 'join' ? 'Live Careers & Team Application' : 'Live Project Inquiry Panel'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close inquiry panel"
              className="w-10 h-10 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-neutral-300 flex items-center justify-center cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6 pb-8 sm:pb-6">
          <DualInquiryPanel
            activeTab={tab}
            onTabChange={setTab}
            user={user}
            prefilledService={prefilledService}
            prefilledNote={prefilledNote}
            onOpenPortal={() => {
              onClose();
              onOpenPortal();
            }}
            onToast={onToast}
            idPrefix="drawer"
          />

          <div className="mt-5 pt-4 border-t border-neutral-200 grid grid-cols-1 gap-2 text-xs pb-safe">
            <a
              href={STUDIO_CONTACT.phoneHref}
              className="min-h-[44px] flex items-center gap-3 p-2.5 rounded-xl bg-[#F8F7F5] hover:border-[#D65F24] border border-neutral-200 transition-colors"
            >
              <Phone className="w-4 h-4 text-[#D65F24] shrink-0" />
              <span className="font-mono font-bold text-[#111111]">{STUDIO_CONTACT.phoneDisplay}</span>
            </a>
            <a
              href={`mailto:${STUDIO_CONTACT.email}`}
              className="min-h-[44px] flex items-center gap-3 p-2.5 rounded-xl bg-[#F8F7F5] hover:border-[#D65F24] border border-neutral-200 transition-colors"
            >
              <Mail className="w-4 h-4 text-[#D65F24] shrink-0" />
              <span className="font-semibold text-[#111111] break-all">{STUDIO_CONTACT.email}</span>
            </a>
          </div>
        </div>
      </aside>
    </div>
  );
};
