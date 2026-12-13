import React, { useMemo, useState } from 'react';
import {
  Crown,
  IndianRupee,
  GraduationCap,
  Users,
  Trash2,
  Edit3,
  Save,
  Lock,
  Plus,
  KeyRound,
  History,
  UserPlus,
  AlertTriangle,
  Download,
  Printer,
  FileText,
  Search,
  MessageCircle,
  X,
  TrendingUp,
  Receipt,
  ExternalLink,
  Briefcase,
  Loader2,
  Check,
  Landmark,
  Copy,
  Eye,
  EyeOff,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import {
  ALL_ROLES,
  adminApi,
  hasPerm,
  type AuditLogEntry,
  type ExecutiveRoleCode,
  type ExecutiveSession,
  type FinanceEntry,
  type FinanceNote,
  type FxRatesPayload,
  type JobApplicationRecord,
  type SafeStaffAccount,
  type StudentRecord,
  type StudioInquiry,
} from '../../lib/adminApi';
import { STUDIO_CONTACT } from '../../data/studioData';
import { InvestmentTrackingModal } from './InvestmentTrackingModal';

type CurrencyCode = 'INR' | 'USD' | 'EUR' | 'GBP';

function formatCurrency(amountInr: number, currency: CurrencyCode = 'INR', fx?: FxRatesPayload | null): string {
  const safe = Number(amountInr) || 0;
  if (currency === 'INR' || !fx) {
    const hasFraction = Math.abs(safe - Math.round(safe)) > 0.001;
    return `₹${safe.toLocaleString('en-IN', {
      minimumFractionDigits: hasFraction ? 2 : 0,
      maximumFractionDigits: 2,
    })}`;
  }
  const rate = fx.rates[currency] || 0;
  const converted = safe * rate;
  const symbol = currency === 'USD' ? '$' : currency === 'EUR' ? '€' : '£';
  return `${symbol}${converted.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatInrExact(amount: number): string {
  return `₹${(Number(amount) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// Neutralize CSV formula injection (=, +, -, @) for safe real-world Excel / Tally import
function sanitizeCsvCell(val: unknown): string {
  const s = String(val ?? '').replace(/"/g, '""');
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe}"`;
}

const PAYMENT_METHODS = [
  'UPI',
  'Bank Transfer (NEFT/IMPS)',
  'Razorpay / Online',
  'Cash',
  'Debit / Credit Card',
  'Cheque',
];

const GST_SLABS = [0, 5, 12, 18, 28];

// =============================================================================
// 1. SENIOR-MOST INQUIRY & JOIN-TEAM DESK (EXPLICIT UPDATE BUTTONS)
// =============================================================================
export const InquiriesDeskModule: React.FC<{
  session: ExecutiveSession;
  inquiries: StudioInquiry[];
  applications: JobApplicationRecord[];
  staff: SafeStaffAccount[];
  seniorMost: SafeStaffAccount | null;
  onInquiryUpsert: (inq: StudioInquiry) => void;
  onApplicationUpsert: (app: JobApplicationRecord) => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}> = ({
  session,
  inquiries,
  applications,
  staff,
  seniorMost,
  onInquiryUpsert,
  onApplicationUpsert,
  onRefresh,
  onToast,
}) => {
  const canTriage = hasPerm(session.permissions, 'inquiries.triage');
  const canCeoSignoff = hasPerm(session.permissions, 'inquiries.ceo_signoff');
  const canCeoApproveHire = hasPerm(session.permissions, 'recruitment.ceo_approve');
  const canReviewApps =
    hasPerm(session.permissions, 'recruitment.review') ||
    canCeoApproveHire ||
    ['CEO', 'CTO', 'CFO', 'COO'].includes(session.user.roleCode);

  const canInviteHire = hasPerm(session.permissions, 'recruitment.invite');
  const canViewResume = hasPerm(session.permissions, 'recruitment.view');

  const [deskTab, setDeskTab] = useState<'clients' | 'team'>('clients');
  const [deskSearch, setDeskSearch] = useState('');
  const [inqStatusFilter, setInqStatusFilter] = useState<'all' | StudioInquiry['status']>('all');
  const [appStatusFilter, setAppStatusFilter] = useState<'all' | JobApplicationRecord['status']>('all');
  const [issuedInvites, setIssuedInvites] = useState<
    Record<string, { inviteCode: string; approvedRole: string; expiresAt: string }>
  >({});
  const [copiedInviteId, setCopiedInviteId] = useState<string | null>(null);
  const [inqDrafts, setInqDrafts] = useState<
    Record<string, { status?: StudioInquiry['status']; assignedToId?: string; seniorRemark?: string }>
  >({});
  const [appDrafts, setAppDrafts] = useState<
    Record<string, { status?: JobApplicationRecord['status']; hrNotes?: string; interviewDate?: string }>
  >({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const filteredInquiries = useMemo(() => {
    const q = deskSearch.trim().toLowerCase();
    return inquiries.filter((i) => {
      if (inqStatusFilter !== 'all' && i.status !== inqStatusFilter) return false;
      if (!q) return true;
      return (
        i.full_name.toLowerCase().includes(q) ||
        i.email.toLowerCase().includes(q) ||
        i.service_type.toLowerCase().includes(q) ||
        i.description.toLowerCase().includes(q)
      );
    });
  }, [inquiries, deskSearch, inqStatusFilter]);

  const filteredApps = useMemo(() => {
    const q = deskSearch.trim().toLowerCase();
    return applications.filter((a) => {
      if (appStatusFilter !== 'all' && a.status !== appStatusFilter) return false;
      if (!q) return true;
      return (
        (a.application_number || '').toLowerCase().includes(q) ||
        a.full_name.toLowerCase().includes(q) ||
        a.email.toLowerCase().includes(q) ||
        a.applying_position.toLowerCase().includes(q) ||
        a.skills.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [applications, deskSearch, appStatusFilter]);

  const handleIssueInvite = async (app: JobApplicationRecord) => {
    setSavingId(app.id);
    try {
      const res = await adminApi.issueInvitation(session.token, app.id);
      setIssuedInvites((prev) => ({
        ...prev,
        [app.id]: {
          inviteCode: res.inviteCode,
          approvedRole: res.approvedRole,
          expiresAt: res.expiresAt,
        },
      }));
      onToast(`Onboarding invite code generated for ${app.full_name}.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not generate invite.', 'error');
    } finally {
      setSavingId(null);
    }
  };

  const handleDownloadResume = async (app: JobApplicationRecord) => {
    try {
      await adminApi.downloadResumeBlob(session.token, app.id, app.resume_file_name || `${app.full_name}-resume.pdf`);
      onToast(`Downloading resume for ${app.full_name}.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Resume download failed.', 'error');
    }
  };

  const updateInquiry = async (id: string, patch: Parameters<typeof adminApi.updateInquiry>[2]) => {
    setSavingId(id);
    try {
      const res = await adminApi.updateInquiry(session.token, id, patch);
      if (res.inquiry) onInquiryUpsert(res.inquiry);
      setInqDrafts((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      onToast('Inquiry updated & synced live.');
      void onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Update failed.', 'error');
    } finally {
      setSavingId(null);
    }
  };

  const updateApplication = async (
    id: string,
    patch: Parameters<typeof adminApi.updateApplication>[2]
  ) => {
    setSavingId(id);
    try {
      const res = await adminApi.updateApplication(session.token, id, patch);
      if (res.application) onApplicationUpsert(res.application);
      setAppDrafts((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      onToast('Application updated & synced live.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Update failed.', 'error');
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="rounded-2xl bg-[#111111] text-white p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-[#D65F24] text-xs font-bold uppercase tracking-wider">
            <Crown className="w-4 h-4" />
            <span>Senior-Most Executive Inquiry &amp; Recruitment Desk</span>
          </div>
          <p className="text-xs text-neutral-300 mt-1">
            Senior-Most Authority: <strong className="text-white">{seniorMost?.fullName || 'Anikat'} ({seniorMost?.roleCode || 'CEO'})</strong>. Change any field below and click <strong className="text-white">Update</strong> to save live.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setDeskTab('clients')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
              deskTab === 'clients'
                ? 'bg-[#D65F24] text-white'
                : 'bg-white/10 text-neutral-300 hover:text-white'
            }`}
          >
            <Briefcase className="w-3.5 h-3.5" />
            <span>Client Inquiries ({inquiries.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setDeskTab('team')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
              deskTab === 'team'
                ? 'bg-[#D65F24] text-white'
                : 'bg-white/10 text-neutral-300 hover:text-white'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Join Team ({applications.length})</span>
          </button>
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="rounded-2xl bg-white border border-neutral-200 p-3.5 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={deskSearch}
            onChange={(e) => setDeskSearch(e.target.value)}
            placeholder={
              deskTab === 'clients'
                ? 'Search client name, email, service, or project...'
                : 'Search candidate, position, or skills...'
            }
            className="w-full min-h-[38px] pl-8 pr-3 py-1.5 rounded-xl bg-[#F8F7F5] border border-neutral-200 text-xs focus:outline-none focus:border-[#D65F24]"
          />
        </div>
        {deskTab === 'clients' ? (
          <select
            value={inqStatusFilter}
            onChange={(e) => setInqStatusFilter(e.target.value as 'all' | StudioInquiry['status'])}
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#F8F7F5] border border-neutral-200 text-xs font-semibold"
          >
            <option value="all">All Statuses</option>
            <option value="new">New</option>
            <option value="in_review">In Review</option>
            <option value="quoted">Quoted</option>
            <option value="closed">Closed</option>
          </select>
        ) : (
          <select
            value={appStatusFilter}
            onChange={(e) => setAppStatusFilter(e.target.value as 'all' | JobApplicationRecord['status'])}
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#F8F7F5] border border-neutral-200 text-xs font-semibold"
          >
            <option value="all">All Stages</option>
            <option value="pending">Pending</option>
            <option value="under_review">Under Review</option>
            <option value="interview">Interview</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
          </select>
        )}
      </div>

      {deskTab === 'clients' ? (
        filteredInquiries.length === 0 ? (
          <div className="rounded-2xl bg-white border border-neutral-200 p-8 sm:p-10 text-center text-sm text-neutral-500">
            No matching client inquiries found.
          </div>
        ) : (
          <div className="space-y-3">
            {filteredInquiries.map((inq) => {
              const draft = inqDrafts[inq.id] || {};
              const statusVal = draft.status ?? inq.status;
              const assignedVal = draft.assignedToId ?? inq.assigned_to_id;
              const remarkVal = draft.seniorRemark ?? inq.senior_remark ?? '';
              const hasChanges =
                statusVal !== inq.status ||
                assignedVal !== inq.assigned_to_id ||
                remarkVal !== (inq.senior_remark ?? '');
              const isSaving = savingId === inq.id;

              return (
                <div
                  key={inq.id}
                  className={`rounded-2xl bg-white border p-4 sm:p-5 space-y-3 transition-colors ${
                    hasChanges ? 'border-[#D65F24] ring-1 ring-[#D65F24]/20' : 'border-neutral-200'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="font-serif text-lg font-bold text-[#111111]">{inq.full_name}</h4>
                        <span className="px-2.5 py-0.5 rounded-md bg-[#D65F24]/10 text-[#D65F24] text-[11px] font-bold">
                          {inq.service_type}
                        </span>
                        {inq.escalated_to_senior === 1 && (
                          <span className="px-2.5 py-0.5 rounded-md bg-amber-100 text-amber-800 text-[10px] font-bold uppercase">
                            Senior Desk · {inq.senior_status}
                          </span>
                        )}
                        {hasChanges && (
                          <span className="px-2 py-0.5 rounded-md bg-[#D65F24] text-white text-[10px] font-bold">
                            Unsaved
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-neutral-500 font-mono mt-0.5 break-all">
                        {inq.email} · {inq.phone} · Budget: {inq.budget}
                      </p>
                    </div>
                    <span className="px-2.5 py-1 rounded-lg bg-neutral-100 text-neutral-700 text-[11px] font-bold uppercase">
                      {inq.status}
                    </span>
                  </div>

                  <p className="text-sm text-neutral-700 leading-relaxed">{inq.description}</p>

                  {inq.senior_remark && (
                    <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2 text-xs text-emerald-900">
                      <strong>CEO Remark:</strong> {inq.senior_remark}
                    </div>
                  )}

                  {(canTriage || canCeoSignoff) && (
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-neutral-100">
                      {canTriage && (
                        <>
                          <select
                            value={statusVal}
                            disabled={isSaving}
                            onChange={(e) =>
                              setInqDrafts((prev) => ({
                                ...prev,
                                [inq.id]: {
                                  ...prev[inq.id],
                                  status: e.target.value as StudioInquiry['status'],
                                },
                              }))
                            }
                            className="h-9 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs font-semibold"
                          >
                            <option value="new">New</option>
                            <option value="in_review">In Review</option>
                            <option value="quoted">Quoted</option>
                            <option value="closed">Closed</option>
                          </select>
                          <select
                            value={assignedVal}
                            disabled={isSaving}
                            onChange={(e) =>
                              setInqDrafts((prev) => ({
                                ...prev,
                                [inq.id]: { ...prev[inq.id], assignedToId: e.target.value },
                              }))
                            }
                            className="h-9 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs"
                          >
                            <option value="">Assign Executive / Staff...</option>
                            {staff.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.fullName} ({s.roleCode})
                              </option>
                            ))}
                          </select>
                        </>
                      )}

                      {canCeoSignoff && (
                        <input
                          type="text"
                          value={remarkVal}
                          disabled={isSaving}
                          onChange={(e) =>
                            setInqDrafts((prev) => ({
                              ...prev,
                              [inq.id]: { ...prev[inq.id], seniorRemark: e.target.value },
                            }))
                          }
                          placeholder="CEO remark / note..."
                          className="h-9 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs flex-1 min-w-[160px]"
                        />
                      )}

                      <button
                        type="button"
                        disabled={isSaving || !hasChanges}
                        onClick={() =>
                          updateInquiry(inq.id, {
                            status: canTriage ? statusVal : undefined,
                            assignedToId: canTriage ? assignedVal : undefined,
                            seniorRemark: canCeoSignoff ? remarkVal : undefined,
                          })
                        }
                        className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors whitespace-nowrap ${
                          hasChanges
                            ? 'bg-[#D65F24] hover:bg-[#B94E1A] text-white cursor-pointer shadow-xs'
                            : 'bg-neutral-100 text-neutral-400 cursor-not-allowed'
                        }`}
                      >
                        {isSaving ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Save className="w-3.5 h-3.5" />
                        )}
                        <span>{isSaving ? 'Updating...' : 'Update Inquiry'}</span>
                      </button>

                      {canTriage && inq.escalated_to_senior !== 1 && (
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() => updateInquiry(inq.id, { escalatedToSenior: true })}
                          className="px-3 py-2 rounded-xl border border-neutral-300 hover:border-[#D65F24] text-xs font-semibold cursor-pointer"
                        >
                          Escalate to CEO
                        </button>
                      )}

                      {canCeoSignoff && inq.senior_status !== 'approved' && (
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() =>
                            updateInquiry(inq.id, {
                              status: statusVal,
                              assignedToId: assignedVal,
                              escalatedToSenior: true,
                              seniorStatus: 'approved',
                              seniorRemark: remarkVal || 'Approved by CEO.',
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#00B050] hover:bg-[#009944] text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                        >
                          <Crown className="w-3.5 h-3.5" />
                          Senior Sign-Off
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )
      ) : filteredApps.length === 0 ? (
        <div className="rounded-2xl bg-white border border-neutral-200 p-8 sm:p-10 text-center text-sm text-neutral-500">
          No matching &ldquo;Join Our Team&rdquo; applications found.
        </div>
      ) : (
        <div className="space-y-3">
          {filteredApps.map((app) => {
            const draft = appDrafts[app.id] || {};
            const statusVal = draft.status ?? app.status;
            const notesVal = draft.hrNotes ?? app.hr_notes ?? '';
            const interviewDateVal = draft.interviewDate ?? app.interview_date ?? '';
            const hasChanges =
              statusVal !== app.status ||
              notesVal !== (app.hr_notes ?? '') ||
              interviewDateVal !== (app.interview_date ?? '');
            const isSaving = savingId === app.id;

            const waClean = app.phone.replace(/[^\d]/g, '');
            const waHref = waClean
              ? `https://wa.me/${waClean.startsWith('91') || waClean.length > 10 ? waClean : `91${waClean}`}?text=${encodeURIComponent(
                  `Hi ${app.full_name}, regarding your ${app.applying_position} application${app.application_number ? ` (${app.application_number})` : ''} at DEVELOPERS STUDIO...`
                )}`
              : null;

            return (
              <div
                key={app.id}
                className={`rounded-2xl bg-white border p-4 sm:p-5 space-y-3 transition-colors ${
                  hasChanges ? 'border-[#D65F24] ring-1 ring-[#D65F24]/20' : 'border-neutral-200'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="font-serif text-lg font-bold text-[#111111]">{app.full_name}</h4>
                      {app.application_number && (
                        <span className="px-2 py-0.5 rounded-md bg-[#D65F24]/12 border border-[#D65F24]/25 text-[#D65F24] font-mono text-[11px] font-bold">
                          {app.application_number}
                        </span>
                      )}
                      <span className="px-2.5 py-0.5 rounded-md bg-[#111111] text-white text-[11px] font-bold">
                        {app.applying_position}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-[#F8F7F5] border border-neutral-200 text-neutral-700 text-[11px] font-semibold">
                        {app.experience_level}
                      </span>
                      {hasChanges && (
                        <span className="px-2 py-0.5 rounded-md bg-[#D65F24] text-white text-[10px] font-bold">
                          Unsaved
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-neutral-500 font-mono mt-1 break-all">
                      {app.email} · {app.phone} · Applied {new Date(app.submitted_at).toLocaleDateString('en-IN')}
                      {app.interview_date ? ` · Interview: ${app.interview_date}` : ''}
                    </p>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase ${
                      app.status === 'approved'
                        ? 'bg-emerald-100 text-emerald-800'
                        : app.status === 'rejected'
                        ? 'bg-red-100 text-red-700'
                        : app.status === 'interview'
                        ? 'bg-blue-100 text-blue-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {app.status.replace('_', ' ')}
                  </span>
                </div>

                {app.skills && app.skills.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {app.skills.map((skill) => (
                      <span
                        key={skill}
                        className="px-2 py-0.5 rounded-md bg-[#D65F24]/10 text-[#D65F24] text-[11px] font-semibold"
                      >
                        {skill}
                      </span>
                    ))}
                  </div>
                )}

                <p className="text-sm text-neutral-700 leading-relaxed">{app.why_join}</p>

                <div className="flex flex-wrap items-center gap-3 text-xs">
                  {app.portfolio_url && (
                    <a
                      href={app.portfolio_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-[#D65F24] hover:underline"
                    >
                      <span>View Portfolio / GitHub</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                  {waHref && (
                    <a
                      href={waHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-[#00B050] hover:underline"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>WhatsApp Candidate</span>
                    </a>
                  )}
                  {app.hasResume && canViewResume && (
                    <button
                      type="button"
                      onClick={() => handleDownloadResume(app)}
                      className="inline-flex items-center gap-1 font-semibold text-[#111111] hover:text-[#D65F24] cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download Resume ({app.resume_file_name || 'PDF'})</span>
                    </button>
                  )}
                </div>

                {issuedInvites[app.id] && (
                  <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-950">
                    <div>
                      <span className="font-bold">Onboarding Invite Code ({issuedInvites[app.id].approvedRole}):</span>{' '}
                      <code className="font-mono font-bold px-2 py-0.5 rounded bg-white border border-emerald-200">
                        {issuedInvites[app.id].inviteCode}
                      </code>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(issuedInvites[app.id].inviteCode);
                        setCopiedInviteId(app.id);
                        onToast('Invite code copied to clipboard.');
                        window.setTimeout(() => setCopiedInviteId(null), 2500);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#00B050] text-white font-bold cursor-pointer"
                    >
                      <Check className="w-3 h-3" />
                      <span>{copiedInviteId === app.id ? 'Copied' : 'Copy Code'}</span>
                    </button>
                  </div>
                )}

                {app.hr_notes && (
                  <div className="rounded-xl bg-[#F8F7F5] border border-neutral-200 px-3.5 py-2 text-xs text-neutral-700">
                    <strong>Review Note:</strong> {app.hr_notes}
                  </div>
                )}

                {canReviewApps && (
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-neutral-100">
                    <select
                      value={statusVal}
                      disabled={isSaving}
                      onChange={(e) =>
                        setAppDrafts((prev) => ({
                          ...prev,
                          [app.id]: {
                            ...prev[app.id],
                            status: e.target.value as JobApplicationRecord['status'],
                          },
                        }))
                      }
                      className="h-9 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs font-semibold"
                    >
                      <option value="pending">Pending</option>
                      <option value="under_review">Under Review</option>
                      <option value="interview">Interview</option>
                      {canCeoApproveHire && <option value="approved">Approved (CEO)</option>}
                      <option value="rejected">Rejected</option>
                    </select>

                    <input
                      type="date"
                      value={interviewDateVal}
                      disabled={isSaving}
                      title="Interview Date (visible on applicant status tracker)"
                      onChange={(e) =>
                        setAppDrafts((prev) => ({
                          ...prev,
                          [app.id]: { ...prev[app.id], interviewDate: e.target.value },
                        }))
                      }
                      className="h-9 px-2.5 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs font-mono"
                    />

                    <input
                      type="text"
                      value={notesVal}
                      disabled={isSaving}
                      onChange={(e) =>
                        setAppDrafts((prev) => ({
                          ...prev,
                          [app.id]: { ...prev[app.id], hrNotes: e.target.value },
                        }))
                      }
                      placeholder="Interview / review notes..."
                      className="h-9 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs flex-1 min-w-[160px]"
                    />
                    <button
                      type="button"
                      disabled={isSaving || !hasChanges}
                      onClick={() =>
                        updateApplication(app.id, {
                          status: statusVal,
                          hrNotes: notesVal,
                          interviewDate: interviewDateVal,
                        })
                      }
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors whitespace-nowrap ${
                        hasChanges
                          ? 'bg-[#D65F24] hover:bg-[#B94E1A] text-white cursor-pointer shadow-xs'
                          : 'bg-neutral-100 text-neutral-400 cursor-not-allowed'
                      }`}
                    >
                      {isSaving ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Save className="w-3.5 h-3.5" />
                      )}
                      <span>{isSaving ? 'Updating...' : 'Update Application'}</span>
                    </button>

                    {canCeoApproveHire && app.status !== 'approved' && (
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() =>
                          updateApplication(app.id, {
                            status: 'approved',
                            hrNotes: notesVal,
                            interviewDate: interviewDateVal,
                            ceoDecisionNote: notesVal || 'Approved by CEO.',
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#00B050] hover:bg-[#009944] text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                      >
                        <Crown className="w-3.5 h-3.5" />
                        CEO Approve
                      </button>
                    )}

                    {canInviteHire && app.status === 'approved' && !app.account_activated && (
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => handleIssueInvite(app)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#111111] hover:bg-[#D65F24] text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>Generate Invite Code</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

// =============================================================================
// 2. REAL-WORLD FINANCE, GST INVOICING, LIVE FX & ACCOUNTING LEDGER
// =============================================================================
const FINANCE_NOTE_CATEGORIES = [
  'Cash Flow',
  'Client Billing',
  'GST / Tax',
  'Expense Audit',
  'Payroll',
  'General',
];

const PAID_FOR_OPTIONS = [
  'Our Company (DEVELOPERS STUDIO)',
  'Paid for Others / Client',
  'Investor / Founder Capital',
  'Targeto.in Product',
  'Team / Staff Member',
  'Vendor / Third-Party',
];

const FINANCE_TYPE_LABELS: Record<FinanceEntry['entry_type'], string> = {
  income: 'Client Income',
  invoice: 'Tax Invoice',
  targeto_revenue: 'Targeto.in SaaS',
  investment: 'Investment Taken',
  expense: 'Company Expense',
  paid_for_others: 'Paid for Others',
  payroll: 'Team Payroll',
};

export const FinanceVaultModule: React.FC<{
  session: ExecutiveSession;
  entries: FinanceEntry[];
  financeNotes: FinanceNote[];
  fxRates: FxRatesPayload | null;
  onEntryUpsert: (entry: FinanceEntry) => void;
  onEntryDelete: (id: string) => void;
  onNoteUpsert: (note: FinanceNote) => void;
  onNoteDelete: (id: string) => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}> = ({
  session,
  entries,
  financeNotes,
  fxRates,
  onEntryUpsert,
  onEntryDelete,
  onNoteUpsert,
  onNoteDelete,
  onRefresh,
  onToast,
}) => {
  const isFinanceLeader = session.user.roleCode === 'CEO' || session.user.roleCode === 'CFO';
  const canManage = isFinanceLeader && hasPerm(session.permissions, 'finance.manage');
  const canSubmit = canManage;
  const canViewFull = isFinanceLeader && hasPerm(session.permissions, 'finance.view_full');

  const [currency, setCurrency] = useState<CurrencyCode>('INR');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  const [showAdd, setShowAdd] = useState(false);
  const [entryType, setEntryType] = useState<FinanceEntry['entry_type']>(canManage ? 'income' : 'expense');
  const [paidFor, setPaidFor] = useState<string>('Our Company (DEVELOPERS STUDIO)');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Client Project');
  const [partyName, setPartyName] = useState('');
  const [partyContact, setPartyContact] = useState('');
  const [partyGstin, setPartyGstin] = useState('');
  const [subtotalInr, setSubtotalInr] = useState('');
  const [gstRate, setGstRate] = useState<number>(0);
  const [paymentStatus, setPaymentStatus] = useState<FinanceEntry['payment_status']>(
    canManage ? 'paid' : 'pending'
  );
  const [paymentMethod, setPaymentMethod] = useState<string>('UPI');
  const [referenceCode, setReferenceCode] = useState('');
  const [entryDate, setEntryDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState('');
  const [bankAccount, setBankAccount] = useState('Studio Primary Bank / UPI');
  const [fundingSource, setFundingSource] = useState('');
  const [projectName, setProjectName] = useState('');
  const [equityOrTerms, setEquityOrTerms] = useState('');
  const [paidByName, setPaidByName] = useState('');
  const [notes, setNotes] = useState('');

  const [editingEntry, setEditingEntry] = useState<FinanceEntry | null>(null);
  const [editDraft, setEditDraft] = useState<{
    entryType: FinanceEntry['entry_type'];
    paidFor: string;
    title: string;
    category: string;
    partyName: string;
    partyContact: string;
    subtotalInr: string;
    gstRate: number;
    paymentMethod: string;
    referenceCode: string;
    partyGstin: string;
    paymentStatus: FinanceEntry['payment_status'];
    entryDate: string;
    dueDate: string;
    bankAccount: string;
    fundingSource: string;
    projectName: string;
    equityOrTerms: string;
    paidByName: string;
    notes: string;
  } | null>(null);

  const [receiptEntry, setReceiptEntry] = useState<FinanceEntry | null>(null);
  const [investmentModalOpen, setInvestmentModalOpen] = useState(false);
  const [editingInvestment, setEditingInvestment] = useState<FinanceEntry | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [statusDrafts, setStatusDrafts] = useState<Record<string, FinanceEntry['payment_status']>>({});
  const [busy, setBusy] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  // CFO & CEO Private Finance Notes state
  const [showAddNote, setShowAddNote] = useState(false);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteCategory, setNoteCategory] = useState('Cash Flow');
  const [noteContent, setNoteContent] = useState('');
  const [noteBusy, setNoteBusy] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteEditDraft, setNoteEditDraft] = useState<{ title: string; category: string; content: string } | null>(null);
  const [confirmDeleteNoteId, setConfirmDeleteNoteId] = useState<string | null>(null);

  // Live GST calculator preview for new entry
  const calcSubtotal = Number(subtotalInr) || 0;
  const calcGstAmt = Math.round(((calcSubtotal * gstRate) / 100) * 100) / 100;
  const calcGrandTotal = Math.round((calcSubtotal + calcGstAmt) * 100) / 100;

  // Live GST preview inside Edit modal
  const editSubtotalNum = Number(editDraft?.subtotalInr) || 0;
  const editGstAmt = editDraft ? Math.round(((editSubtotalNum * editDraft.gstRate) / 100) * 100) / 100 : 0;
  const editGrandTotal = Math.round((editSubtotalNum + editGstAmt) * 100) / 100;

  // Real-world financial summary (exact parity with Overview & Dashboard: realized paid/approved vs pending)
  const summary = useMemo(() => {
    let totalIncome = 0;
    let totalInvestment = 0;
    let totalExpense = 0;
    let paidForOthers = 0;
    let targetoRevenue = 0;
    let pendingReceivables = 0;
    let pendingPayables = 0;
    let gstCollected = 0;
    let gstPaid = 0;

    const monthlyMap = new Map<string, { month: string; income: number; expense: number }>();
    const methodTotals = new Map<string, number>();

    for (const e of entries) {
      const total = Number(e.amount_inr) || 0;
      const tax = Number(e.gst_amount_inr) || 0;
      const settled = e.payment_status === 'paid' || e.payment_status === 'approved';
      const monthKey = (e.entry_date || new Date().toISOString().slice(0, 10)).slice(0, 7);
      if (!monthlyMap.has(monthKey)) {
        monthlyMap.set(monthKey, { month: monthKey, income: 0, expense: 0 });
      }
      const mBucket = monthlyMap.get(monthKey)!;

      if (e.entry_type === 'investment') {
        if (settled) {
          totalInvestment += total;
          mBucket.income += total;
          const pm = e.payment_method || 'Bank Transfer (NEFT/IMPS)';
          methodTotals.set(pm, (methodTotals.get(pm) || 0) + total);
        } else {
          pendingReceivables += total;
        }
      } else if (e.entry_type === 'income' || e.entry_type === 'targeto_revenue' || e.entry_type === 'invoice') {
        if (settled) {
          totalIncome += total;
          gstCollected += tax;
          mBucket.income += total;
          if (e.entry_type === 'targeto_revenue') targetoRevenue += total;
          const pm = e.payment_method || 'UPI';
          methodTotals.set(pm, (methodTotals.get(pm) || 0) + total);
        } else {
          pendingReceivables += total;
        }
      } else if (e.entry_type === 'paid_for_others') {
        if (settled) {
          paidForOthers += total;
          gstPaid += tax;
          mBucket.expense += total;
        } else {
          pendingPayables += total;
        }
      } else if (e.entry_type === 'expense' || e.entry_type === 'payroll') {
        if (settled) {
          totalExpense += total;
          gstPaid += tax;
          mBucket.expense += total;
        } else {
          pendingPayables += total;
        }
      }
    }

    const totalOutflow = totalExpense + paidForOthers;
    const netBalance = totalIncome + totalInvestment - totalOutflow;
    const netGstPayable = Math.max(0, Math.round((gstCollected - gstPaid) * 100) / 100);
    const monthlySeries = Array.from(monthlyMap.values())
      .sort((a, b) => a.month.localeCompare(b.month))
      .slice(-6);
    const paymentBreakdown = Array.from(methodTotals.entries())
      .map(([method, amount]) => ({ method, amount }))
      .sort((a, b) => b.amount - a.amount);

    return {
      totalIncome,
      totalInvestment,
      totalExpense,
      paidForOthers,
      netBalance,
      targetoRevenue,
      pendingReceivables,
      pendingPayables,
      gstCollected,
      gstPaid,
      netGstPayable,
      monthlySeries,
      paymentBreakdown,
    };
  }, [entries]);

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((e) => {
      if (typeFilter !== 'all' && e.entry_type !== typeFilter) return false;
      if (statusFilter !== 'all' && e.payment_status !== statusFilter) return false;
      if (!q) return true;
      return (
        e.title.toLowerCase().includes(q) ||
        e.party_name.toLowerCase().includes(q) ||
        (e.paid_for || '').toLowerCase().includes(q) ||
        (e.funding_source || '').toLowerCase().includes(q) ||
        (e.project_name || '').toLowerCase().includes(q) ||
        (e.paid_by_name || '').toLowerCase().includes(q) ||
        (e.invoice_number || '').toLowerCase().includes(q) ||
        (e.reference_code || '').toLowerCase().includes(q) ||
        (e.payment_method || '').toLowerCase().includes(q)
      );
    });
  }, [entries, search, typeFilter, statusFilter]);

  const investmentRounds = useMemo(
    () => entries.filter((e) => e.entry_type === 'investment'),
    [entries]
  );

  const investmentTotals = useMemo(() => {
    let raised = 0;
    let totalEquity = 0;
    let latestValuation = 0;
    for (const inv of investmentRounds) {
      if (inv.payment_status === 'paid' || inv.payment_status === 'approved') {
        raised += Number(inv.amount_inr) || 0;
      }
      totalEquity += Number(inv.equity_percent) || 0;
      if ((Number(inv.valuation_inr) || 0) > latestValuation) {
        latestValuation = Number(inv.valuation_inr) || 0;
      }
    }
    return {
      raised,
      totalEquity: Math.min(100, Math.round(totalEquity * 100) / 100),
      founderRetained: Math.max(0, Math.round((100 - totalEquity) * 100) / 100),
      latestValuation,
      count: investmentRounds.length,
    };
  }, [investmentRounds]);

  const applyQuickPreset = (preset: 'investment' | 'company_expense' | 'paid_others' | 'client' | 'targeto' | 'payroll') => {
    if (preset === 'investment') {
      setEditingInvestment(null);
      setInvestmentModalOpen(true);
      return;
    }
    setShowAdd(true);
    if (preset === 'company_expense') {
      setEntryType('expense');
      setPaidFor('Our Company (DEVELOPERS STUDIO)');
      setCategory('Company Operations / Tools');
      setFundingSource('Company Funds');
      setGstRate(18);
      setPaymentMethod('UPI');
      setPaymentStatus('paid');
    } else if (preset === 'paid_others') {
      setEntryType('paid_for_others');
      setPaidFor('Paid for Others / Client');
      setCategory('Paid for Client / Third-Party');
      setFundingSource('Reimbursable Advance');
      setGstRate(0);
      setPaymentMethod('UPI');
      setPaymentStatus('paid');
    } else if (preset === 'client') {
      setEntryType('invoice');
      setPaidFor('Our Company (DEVELOPERS STUDIO)');
      setCategory('Client Project');
      setFundingSource('Client Project Milestone');
      setGstRate(18);
      setPaymentMethod('Bank Transfer (NEFT/IMPS)');
      setPaymentStatus('pending');
    } else if (preset === 'targeto') {
      setEntryType('targeto_revenue');
      setPaidFor('Targeto.in Product');
      setCategory('Targeto.in SaaS');
      setPartyName('Targeto.in Student Subscriptions');
      setProjectName('Targeto.in');
      setFundingSource('SaaS Subscriptions');
      setGstRate(18);
      setPaymentMethod('Razorpay / Online');
      setPaymentStatus('paid');
    } else {
      setEntryType('payroll');
      setPaidFor('Team / Staff Member');
      setCategory('Team Payroll');
      setFundingSource('Company Funds');
      setGstRate(0);
      setPaymentMethod('Bank Transfer (NEFT/IMPS)');
      setPaymentStatus('paid');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 2 || partyName.trim().length < 2 || calcSubtotal <= 0) {
      onToast('Enter a valid title, party/investor name, and positive INR amount.', 'error');
      return;
    }
    setBusy(true);
    try {
      const res = await adminApi.createFinance(session.token, {
        entryType,
        paidFor,
        title: title.trim(),
        category: category.trim() || 'General',
        partyName: partyName.trim(),
        partyContact: partyContact.trim(),
        partyGstin: partyGstin.trim(),
        subtotalInr: calcSubtotal,
        gstRate,
        paymentStatus: canManage ? paymentStatus : 'pending',
        paymentMethod,
        referenceCode: referenceCode.trim(),
        entryDate,
        dueDate,
        bankAccount: bankAccount.trim(),
        fundingSource: fundingSource.trim(),
        projectName: projectName.trim(),
        equityOrTerms: equityOrTerms.trim(),
        paidByName: paidByName.trim(),
        notes: notes.trim(),
      });
      if (res.entry) onEntryUpsert(res.entry);
      onToast(`Recorded ${res.entry?.invoice_number || title.trim()} & synced live.`);
      setShowAdd(false);
      setTitle('');
      setPartyName('');
      setPartyContact('');
      setPartyGstin('');
      setSubtotalInr('');
      setReferenceCode('');
      setFundingSource('');
      setProjectName('');
      setEquityOrTerms('');
      setPaidByName('');
      setNotes('');
      void onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to save transaction.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleQuickStatus = async (id: string, status: FinanceEntry['payment_status']) => {
    setUpdatingId(id);
    try {
      const res = await adminApi.updateFinance(session.token, id, { paymentStatus: status });
      if (res.entry) onEntryUpsert(res.entry);
      setStatusDrafts((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      onToast(`Updated status to ${status.toUpperCase()} & synced live.`);
      void onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Update failed.', 'error');
    } finally {
      setUpdatingId(null);
    }
  };

  const startEdit = (e: FinanceEntry) => {
    if (e.entry_type === 'investment') {
      setEditingInvestment(e);
      setInvestmentModalOpen(true);
      return;
    }
    setEditingEntry(e);
    setEditDraft({
      entryType: e.entry_type,
      paidFor: e.paid_for || 'Our Company (DEVELOPERS STUDIO)',
      title: e.title || '',
      category: e.category || 'General',
      partyName: e.party_name || '',
      partyContact: e.party_contact || '',
      subtotalInr: String(Number(e.subtotal_inr) > 0 ? e.subtotal_inr : e.amount_inr),
      gstRate: Number(e.gst_rate || 0),
      paymentMethod: e.payment_method || 'UPI',
      referenceCode: e.reference_code || '',
      partyGstin: e.party_gstin || '',
      paymentStatus: e.payment_status,
      entryDate: e.entry_date || new Date().toISOString().slice(0, 10),
      dueDate: e.due_date || '',
      bankAccount: e.bank_account || 'Studio Primary Bank / UPI',
      fundingSource: e.funding_source || '',
      projectName: e.project_name || '',
      equityOrTerms: e.equity_or_terms || '',
      paidByName: e.paid_by_name || '',
      notes: e.notes || '',
    });
  };

  const handleSaveEdit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!editingEntry || !editDraft) return;
    const parsedSub = Number(editDraft.subtotalInr);
    if (editDraft.title.trim().length < 2 || editDraft.partyName.trim().length < 2 || !Number.isFinite(parsedSub) || parsedSub <= 0) {
      onToast('Title, party/investor name, and positive INR amount are required.', 'error');
      return;
    }
    setBusy(true);
    try {
      const res = await adminApi.updateFinance(session.token, editingEntry.id, {
        entryType: editDraft.entryType,
        paidFor: editDraft.paidFor,
        title: editDraft.title.trim(),
        category: editDraft.category.trim() || 'General',
        partyName: editDraft.partyName.trim(),
        partyContact: editDraft.partyContact.trim(),
        subtotalInr: parsedSub,
        gstRate: editDraft.gstRate,
        paymentMethod: editDraft.paymentMethod,
        referenceCode: editDraft.referenceCode.trim(),
        partyGstin: editDraft.partyGstin.trim(),
        paymentStatus: editDraft.paymentStatus,
        entryDate: editDraft.entryDate,
        dueDate: editDraft.dueDate,
        bankAccount: editDraft.bankAccount.trim(),
        fundingSource: editDraft.fundingSource.trim(),
        projectName: editDraft.projectName.trim(),
        equityOrTerms: editDraft.equityOrTerms.trim(),
        paidByName: editDraft.paidByName.trim(),
        notes: editDraft.notes.trim(),
      });
      if (res.entry) onEntryUpsert(res.entry);
      onToast(`Updated ${res.entry?.invoice_number || editDraft.title} & synced live.`);
      setEditingEntry(null);
      setEditDraft(null);
      void onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Update failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    setUpdatingId(id);
    try {
      await adminApi.deleteFinance(session.token, id);
      onEntryDelete(id);
      setConfirmDeleteId(null);
      onToast('Financial record deleted & synced live.');
      void onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Delete blocked.', 'error');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleCreateNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (noteTitle.trim().length < 2 || noteContent.trim().length < 2) {
      onToast('Enter both a note title and finance note details.', 'error');
      return;
    }
    setNoteBusy(true);
    try {
      const res = await adminApi.createFinanceNote(session.token, {
        title: noteTitle.trim(),
        category: noteCategory,
        content: noteContent.trim(),
      });
      if (res.note) onNoteUpsert(res.note);
      onToast('Finance note saved & synced live (CFO & CEO only).');
      setNoteTitle('');
      setNoteContent('');
      setShowAddNote(false);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to save finance note.', 'error');
    } finally {
      setNoteBusy(false);
    }
  };

  const handleUpdateNote = async (id: string) => {
    if (!noteEditDraft || noteEditDraft.title.trim().length < 2 || noteEditDraft.content.trim().length < 2) {
      onToast('Note title and content cannot be empty.', 'error');
      return;
    }
    setNoteBusy(true);
    try {
      const res = await adminApi.updateFinanceNote(session.token, id, {
        title: noteEditDraft.title.trim(),
        category: noteEditDraft.category,
        content: noteEditDraft.content.trim(),
      });
      if (res.note) onNoteUpsert(res.note);
      setEditingNoteId(null);
      setNoteEditDraft(null);
      onToast('Finance note updated & synced live.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to update finance note.', 'error');
    } finally {
      setNoteBusy(false);
    }
  };

  const handleDeleteNote = async (id: string) => {
    setNoteBusy(true);
    try {
      await adminApi.deleteFinanceNote(session.token, id);
      onNoteDelete(id);
      setConfirmDeleteNoteId(null);
      onToast('Finance note deleted.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to delete finance note.', 'error');
    } finally {
      setNoteBusy(false);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Invoice Number',
      'Date',
      'Type',
      'Paid For / Purpose',
      'Title',
      'Category',
      'Project / Dept',
      'Party / Investor Name',
      'Party Contact',
      'Funding Source',
      'Round Stage',
      'Equity (%)',
      'Valuation (INR)',
      'Capital Allocation',
      'Equity / Terms',
      'Paid By',
      'Party GSTIN',
      'Subtotal (INR)',
      'GST Rate (%)',
      'GST Amount (INR)',
      'Total (INR)',
      'Payment Status',
      'Payment Method',
      'UTR / Reference',
      'Bank / Account',
      'Due Date',
      'Recorded By',
      'Notes',
    ];
    const rows = filteredEntries.map((e) => [
      e.invoice_number || e.id,
      e.entry_date,
      e.entry_type,
      e.paid_for || 'Our Company',
      e.title,
      e.category,
      e.project_name || '',
      e.party_name,
      e.party_contact || '',
      e.funding_source || '',
      e.round_stage || '',
      e.equity_percent ?? 0,
      e.valuation_inr ?? 0,
      e.capital_allocation || '',
      e.equity_or_terms || '',
      e.paid_by_name || '',
      e.party_gstin || '',
      e.subtotal_inr ?? e.amount_inr,
      e.gst_rate ?? 0,
      e.gst_amount_inr ?? 0,
      e.amount_inr,
      e.payment_status,
      e.payment_method || 'UPI',
      e.reference_code || '',
      e.bank_account || '',
      e.due_date || '',
      e.created_by_name,
      e.notes || '',
    ]);
    const csv = [headers.map(sanitizeCsvCell).join(','), ...rows.map((r) => r.map(sanitizeCsvCell).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `DEVELOPERS_STUDIO_Ledger_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    onToast('Accounting CSV exported for Excel / Tally.');
  };

  const maxMonthlyVal = Math.max(
    1,
    ...summary.monthlySeries.flatMap((m) => [m.income, m.expense])
  );

  return (
    <div className="space-y-5">
      {/* Header + Live Currency Switcher + Export + Add */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-serif text-xl font-bold text-[#111111]">
            Real-World Studio Finance, GST &amp; Invoicing
          </h3>
          <p className="text-xs text-neutral-500 mt-0.5">
            Exclusive CFO &amp; CEO Vault · Starts cleanly at ₹0 with full add, edit, delete, GST invoicing &amp; private finance notes synced live.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canViewFull && (
            <div className="inline-flex items-center rounded-xl bg-white border border-neutral-200 p-0.5 text-[11px] font-bold">
              {(['INR', 'USD', 'EUR', 'GBP'] as CurrencyCode[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setCurrency(code)}
                  className={`px-2.5 py-1.5 rounded-lg cursor-pointer transition-colors ${
                    currency === code ? 'bg-[#111111] text-white' : 'text-neutral-600 hover:text-[#D65F24]'
                  }`}
                >
                  {code}
                </button>
              ))}
            </div>
          )}
          {canViewFull && entries.length > 0 && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-neutral-50 border border-neutral-300 text-[#111111] text-xs font-semibold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#D65F24]" />
              <span>Export CSV</span>
            </button>
          )}
          {canManage && (
            <button
              type="button"
              onClick={() => {
                setEditingInvestment(null);
                setInvestmentModalOpen(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#111111] hover:bg-neutral-800 text-white text-xs font-bold cursor-pointer"
            >
              <Landmark className="w-4 h-4 text-[#D65F24]" />
              <span>Log Investment Round</span>
            </button>
          )}
          {canSubmit && (
            <button
              type="button"
              onClick={() => setShowAdd((p) => !p)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#D65F24] hover:bg-[#B94E1A] text-white text-xs font-bold cursor-pointer"
            >
              <IndianRupee className="w-4 h-4" />
              <span>{canManage ? 'New Transaction / Invoice' : 'Submit Expense'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Live FX Rate Strip when non-INR currency is selected */}
      {canViewFull && fxRates && currency !== 'INR' && (
        <div className="rounded-xl bg-white border border-neutral-200 px-4 py-2 text-[11px] text-neutral-600 flex flex-wrap items-center justify-between gap-2">
          <span>
            Live Exchange Rate ({fxRates.source} · {fxRates.date}):{' '}
            <strong className="font-mono text-[#111111]">
              1 {currency} = ₹{(1 / (fxRates.rates[currency] || 0.0119)).toFixed(2)} INR
            </strong>
          </span>
          <span className="text-neutral-400">All ledger records remain stored natively in INR.</span>
        </div>
      )}

      {/* Real-World Financial KPIs (Investment Taken, Revenue, Company Expenses, Paid for Others, Net Cash Balance) */}
      {canViewFull && (
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
          <div className="rounded-2xl bg-white border border-neutral-200 p-4">
            <div className="text-[11px] font-semibold text-neutral-500">Investment Taken</div>
            <div className="font-serif text-lg font-bold text-indigo-700 mt-1 tabular-nums">
              {formatCurrency(summary.totalInvestment, currency, fxRates)}
            </div>
          </div>
          <div className="rounded-2xl bg-white border border-neutral-200 p-4">
            <div className="text-[11px] font-semibold text-neutral-500">Gross Revenue</div>
            <div className="font-serif text-lg font-bold text-emerald-600 mt-1 tabular-nums">
              {formatCurrency(summary.totalIncome, currency, fxRates)}
            </div>
          </div>
          <div className="rounded-2xl bg-white border border-neutral-200 p-4">
            <div className="text-[11px] font-semibold text-neutral-500">Company Expenses</div>
            <div className="font-serif text-lg font-bold text-red-600 mt-1 tabular-nums">
              {formatCurrency(summary.totalExpense, currency, fxRates)}
            </div>
          </div>
          <div className="rounded-2xl bg-white border border-neutral-200 p-4">
            <div className="text-[11px] font-semibold text-neutral-500">Paid for Others</div>
            <div className="font-serif text-lg font-bold text-amber-600 mt-1 tabular-nums">
              {formatCurrency(summary.paidForOthers, currency, fxRates)}
            </div>
          </div>
          <div className="rounded-2xl bg-white border border-neutral-200 p-4">
            <div className="text-[11px] font-semibold text-neutral-500">Net Studio Balance</div>
            <div className="font-serif text-lg font-bold text-[#D65F24] mt-1 tabular-nums">
              {formatCurrency(summary.netBalance, currency, fxRates)}
            </div>
          </div>
          <div className="rounded-2xl bg-white border border-neutral-200 p-4">
            <div className="text-[11px] font-semibold text-neutral-500">Pending · Net GST</div>
            <div className="font-serif text-base font-bold text-[#111111] mt-1 tabular-nums">
              {formatCurrency(summary.pendingReceivables, currency, fxRates)}
            </div>
            <div className="text-[10px] font-mono text-neutral-500">
              GST: {formatCurrency(summary.netGstPayable, currency, fxRates)}
            </div>
          </div>
        </div>
      )}

      {/* Dedicated External Investment, Equity Rounds & Capital Allocation Panel */}
      {canViewFull && (
        <div className="rounded-2xl bg-white border border-neutral-200 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-indigo-50 border border-indigo-200 flex items-center justify-center">
                <Landmark className="w-4 h-4 text-indigo-700" />
              </div>
              <div>
                <h4 className="font-serif text-base font-bold text-[#111111]">
                  Investments, Equity Rounds &amp; Capital Allocation ({investmentTotals.count})
                </h4>
                <p className="text-[11px] text-neutral-500">
                  Track external investors, founder capital, equity dilution, valuations, and audited allocation splits.
                </p>
              </div>
            </div>
            {canManage && (
              <button
                type="button"
                onClick={() => {
                  setEditingInvestment(null);
                  setInvestmentModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#111111] hover:bg-[#D65F24] text-white text-xs font-bold transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Log Investment Round</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl bg-[#F8F7F5] border border-neutral-200/80 p-3">
              <div className="text-[10px] font-semibold text-neutral-500 uppercase">Total Capital Raised</div>
              <div className="font-mono text-base font-bold text-indigo-700 mt-0.5 tabular-nums">
                {formatCurrency(investmentTotals.raised, currency, fxRates)}
              </div>
            </div>
            <div className="rounded-xl bg-[#F8F7F5] border border-neutral-200/80 p-3">
              <div className="text-[10px] font-semibold text-neutral-500 uppercase">Equity Allocated</div>
              <div className="font-mono text-base font-bold text-[#D65F24] mt-0.5 tabular-nums">
                {investmentTotals.totalEquity}%
              </div>
            </div>
            <div className="rounded-xl bg-[#F8F7F5] border border-neutral-200/80 p-3">
              <div className="text-[10px] font-semibold text-neutral-500 uppercase">Founder Equity Retained</div>
              <div className="font-mono text-base font-bold text-emerald-700 mt-0.5 tabular-nums">
                {investmentTotals.founderRetained}%
              </div>
            </div>
            <div className="rounded-xl bg-[#F8F7F5] border border-neutral-200/80 p-3">
              <div className="text-[10px] font-semibold text-neutral-500 uppercase">Peak Valuation</div>
              <div className="font-mono text-base font-bold text-[#111111] mt-0.5 tabular-nums">
                {investmentTotals.latestValuation > 0
                  ? formatCurrency(investmentTotals.latestValuation, currency, fxRates)
                  : '—'}
              </div>
            </div>
          </div>

          {investmentRounds.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {investmentRounds.map((inv) => (
                <div
                  key={inv.id}
                  className="rounded-xl bg-[#FAF9F7] border border-neutral-200 p-3.5 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-bold text-[#111111]">{inv.title}</span>
                        {(inv.round_stage || inv.funding_source) && (
                          <span className="px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-800 text-[10px] font-bold">
                            {inv.round_stage || inv.funding_source}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-neutral-600 mt-0.5">
                        Investor: <strong>{inv.party_name}</strong> · {inv.entry_date}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono text-sm font-bold text-indigo-700 tabular-nums">
                        {formatCurrency(inv.amount_inr, currency, fxRates)}
                      </div>
                      {(inv.equity_percent ?? 0) > 0 && (
                        <div className="font-mono text-[10px] font-semibold text-[#D65F24] tabular-nums">
                          {inv.equity_percent}% equity
                        </div>
                      )}
                    </div>
                  </div>

                  {inv.capital_allocation && (
                    <div className="text-[11px] text-neutral-600 bg-white rounded-lg border border-neutral-200/70 px-2.5 py-1.5">
                      <span className="font-semibold text-[#111111]">Allocation:</span> {inv.capital_allocation}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-neutral-500">
                    <span>
                      {(inv.valuation_inr ?? 0) > 0
                        ? `Valuation: ${formatCurrency(inv.valuation_inr || 0, currency, fxRates)}`
                        : inv.equity_or_terms || inv.payment_method}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setReceiptEntry(inv)}
                        className="px-2 py-1 rounded-lg bg-white border border-neutral-200 hover:border-[#D65F24] text-[10px] font-bold text-neutral-700 cursor-pointer"
                      >
                        Receipt
                      </button>
                      {canManage && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingInvestment(inv);
                            setInvestmentModalOpen(true);
                          }}
                          className="px-2 py-1 rounded-lg bg-white border border-neutral-200 hover:border-[#D65F24] text-[10px] font-bold text-neutral-700 cursor-pointer"
                        >
                          Edit
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Monthly Cash Flow Live Chart */}
      {canViewFull && summary.monthlySeries.length > 0 && (
        <div className="rounded-2xl bg-white border border-neutral-200 p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2 text-xs font-bold text-[#111111]">
              <TrendingUp className="w-4 h-4 text-[#D65F24]" />
              <span>Real-Time Monthly Cash Flow (Revenue vs. Expenses)</span>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-neutral-500">
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-[#00B050]" /> Revenue
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-red-500" /> Expenses
              </span>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {summary.monthlySeries.map((m) => (
              <div key={m.month} className="rounded-xl bg-[#F8F7F5] border border-neutral-200/80 p-3 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono font-bold text-[#111111]">{m.month}</span>
                  <span className="font-mono font-bold text-[#D65F24]">
                    Net: {formatCurrency(m.income - m.expense, currency, fxRates)}
                  </span>
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 text-[10px]">
                    <div className="flex-1 h-2 bg-neutral-200 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#00B050] rounded-full"
                        style={{ width: `${Math.max(3, Math.round((m.income / maxMonthlyVal) * 100))}%` }}
                      />
                    </div>
                    <span className="font-mono w-20 text-right text-emerald-700 font-semibold">
                      {formatCurrency(m.income, currency, fxRates)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-[10px]">
                    <div className="flex-1 h-2 bg-neutral-200 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-red-500 rounded-full"
                        style={{ width: `${Math.max(3, Math.round((m.expense / maxMonthlyVal) * 100))}%` }}
                      />
                    </div>
                    <span className="font-mono w-20 text-right text-red-700 font-semibold">
                      {formatCurrency(m.expense, currency, fxRates)}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Quick Action Templates Strip for Fast Real-World Bookkeeping */}
      {canManage && (
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className="font-bold text-neutral-500">Quick Entry:</span>
          <button
            type="button"
            onClick={() => applyQuickPreset('investment')}
            className="px-3 py-1.5 rounded-lg bg-white border border-indigo-200 hover:border-indigo-600 font-semibold text-indigo-700 cursor-pointer"
          >
            + Investment Taken
          </button>
          <button
            type="button"
            onClick={() => applyQuickPreset('company_expense')}
            className="px-3 py-1.5 rounded-lg bg-white border border-red-200 hover:border-red-500 font-semibold text-red-700 cursor-pointer"
          >
            + Paid for Our Company
          </button>
          <button
            type="button"
            onClick={() => applyQuickPreset('paid_others')}
            className="px-3 py-1.5 rounded-lg bg-white border border-amber-200 hover:border-amber-600 font-semibold text-amber-700 cursor-pointer"
          >
            + Paid for Others / Client
          </button>
          <button
            type="button"
            onClick={() => applyQuickPreset('client')}
            className="px-3 py-1.5 rounded-lg bg-white border border-neutral-200 hover:border-[#D65F24] font-semibold text-[#111111] cursor-pointer"
          >
            + Client GST Invoice (18%)
          </button>
          <button
            type="button"
            onClick={() => applyQuickPreset('targeto')}
            className="px-3 py-1.5 rounded-lg bg-white border border-neutral-200 hover:border-blue-600 font-semibold text-blue-700 cursor-pointer"
          >
            + Targeto.in SaaS
          </button>
          <button
            type="button"
            onClick={() => applyQuickPreset('payroll')}
            className="px-3 py-1.5 rounded-lg bg-white border border-neutral-200 hover:border-neutral-800 font-semibold text-neutral-700 cursor-pointer"
          >
            + Team Payroll
          </button>
        </div>
      )}

      {/* Add Real-World Transaction / Investment / Payout Form */}
      {showAdd && canSubmit && (
        <form onSubmit={handleCreate} className="rounded-2xl bg-white border border-neutral-200 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="font-serif text-base font-bold text-[#111111]">
              Record Transaction, Investment, or Company / Third-Party Payment
            </h4>
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="text-xs text-neutral-500 hover:text-[#D65F24] cursor-pointer"
            >
              Close
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-neutral-600 mb-1">Entry Type *</label>
              <select
                value={entryType}
                disabled={!canManage}
                onChange={(e) => {
                  const next = e.target.value as FinanceEntry['entry_type'];
                  setEntryType(next);
                  if (next === 'investment') setPaidFor('Investor / Founder Capital');
                  else if (next === 'paid_for_others') setPaidFor('Paid for Others / Client');
                  else if (next === 'expense') setPaidFor('Our Company (DEVELOPERS STUDIO)');
                  else if (next === 'payroll') setPaidFor('Team / Staff Member');
                  else if (next === 'targeto_revenue') setPaidFor('Targeto.in Product');
                }}
                className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs font-semibold"
              >
                <option value="investment">Investment Taken (Funding / Capital In)</option>
                <option value="income">Client Project Income</option>
                <option value="invoice">Client Tax Invoice</option>
                <option value="targeto_revenue">Targeto.in Subscription Revenue</option>
                <option value="expense">Company Expense (Paid for Our Company)</option>
                <option value="paid_for_others">Paid for Others / Client / Third-Party</option>
                <option value="payroll">Team Payroll / Stipend</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-neutral-600 mb-1">Paid For / Purpose *</label>
              <select
                value={paidFor}
                onChange={(e) => setPaidFor(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs font-semibold"
              >
                {PAID_FOR_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                {entryType === 'investment' ? 'Investment Amount (INR) *' : 'Base Subtotal (INR) *'}
              </label>
              <input
                type="number"
                required
                min={1}
                step="0.01"
                placeholder="e.g. 50000"
                value={subtotalInr}
                onChange={(e) => setSubtotalInr(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs font-mono font-bold"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-neutral-600 mb-1">Description / Title *</label>
              <input
                type="text"
                required
                placeholder={
                  entryType === 'investment'
                    ? 'e.g. Seed Capital Round 1 / Founder Investment'
                    : entryType === 'paid_for_others'
                    ? 'e.g. Domain & Server purchased for Client'
                    : 'e.g. Office Wi-Fi / Hosting / Client Milestone'
                }
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                {entryType === 'investment' ? 'Investor / Founder Name *' : 'Client / Vendor / Person Name *'}
              </label>
              <input
                type="text"
                required
                placeholder={entryType === 'investment' ? 'e.g. Investor / Founder Name' : 'e.g. Sharma Retail / AWS / Vendor'}
                value={partyName}
                onChange={(e) => setPartyName(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-neutral-600 mb-1">Party Phone / Email</label>
              <input
                type="text"
                placeholder="e.g. +91 98765... or name@email.com"
                value={partyContact}
                onChange={(e) => setPartyContact(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-neutral-600 mb-1">Funding Source / Purpose Tag</label>
              <input
                type="text"
                placeholder="e.g. Founder Seed / Angel / Client Advance / Own Funds"
                value={fundingSource}
                onChange={(e) => setFundingSource(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-neutral-600 mb-1">Equity % / Repayment / Return Terms</label>
              <input
                type="text"
                placeholder="e.g. 0% Founder Capital / 5% Equity / Repay in 6 mo / Reimbursable"
                value={equityOrTerms}
                onChange={(e) => setEquityOrTerms(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-neutral-600 mb-1">Linked Project / Department</label>
              <input
                type="text"
                placeholder="e.g. Targeto.in / Client Web App / Studio Ops"
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-neutral-600 mb-1">Who Paid / Handled Cash</label>
              <input
                type="text"
                placeholder="e.g. Company Bank / Anikat (CEO) / Akhil (CFO)"
                value={paidByName}
                onChange={(e) => setPaidByName(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-neutral-600 mb-1">GST Slab (%)</label>
              <select
                value={gstRate}
                onChange={(e) => setGstRate(Number(e.target.value))}
                className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs font-semibold"
              >
                {GST_SLABS.map((slab) => (
                  <option key={slab} value={slab}>
                    {slab === 0 ? '0% (No GST / Investment / Exempt)' : `${slab}% GST (${slab / 2}% CGST + ${slab / 2}% SGST)`}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-neutral-600 mb-1">Payment Method</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs"
              >
                {PAYMENT_METHODS.map((pm) => (
                  <option key={pm} value={pm}>
                    {pm}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-neutral-600 mb-1">Payment Status</label>
              <select
                value={paymentStatus}
                disabled={!canManage}
                onChange={(e) => setPaymentStatus(e.target.value as FinanceEntry['payment_status'])}
                className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs font-semibold"
              >
                <option value="paid">Paid / Received</option>
                <option value="pending">Pending</option>
                <option value="approved">Approved</option>
                <option value="overdue">Overdue</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-neutral-600 mb-1">UTR / UPI / Tx Reference</label>
              <input
                type="text"
                placeholder="e.g. UPI/42891029310"
                value={referenceCode}
                onChange={(e) => setReferenceCode(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-neutral-600 mb-1">Client/Vendor GSTIN (Optional)</label>
              <input
                type="text"
                maxLength={20}
                placeholder="e.g. 03ABCDE1234F1Z5"
                value={partyGstin}
                onChange={(e) => setPartyGstin(e.target.value.toUpperCase())}
                className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs font-mono uppercase"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-neutral-600 mb-1">Category</label>
              <input
                type="text"
                placeholder="Investment / Web Dev / Cloud / Payroll / Others"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-neutral-600 mb-1">Transaction Date</label>
              <input
                type="date"
                value={entryDate}
                onChange={(e) => setEntryDate(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-neutral-600 mb-1">Due Date / Bank Account</label>
              <div className="flex gap-2">
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-1/2 h-10 px-2 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs"
                />
                <input
                  type="text"
                  value={bankAccount}
                  onChange={(e) => setBankAccount(e.target.value)}
                  placeholder="Account"
                  className="w-1/2 h-10 px-2.5 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs"
                />
              </div>
            </div>
          </div>

          <input
            type="text"
            placeholder="Detailed notes / agreement remarks / deliverables (appears in ledger & printable receipt)"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs"
          />

          {/* Live Calculated GST Total Bar */}
          <div className="rounded-xl bg-[#111111] text-white px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-4">
              <span>Subtotal: <strong className="font-mono">{formatInrExact(calcSubtotal)}</strong></span>
              <span>GST ({gstRate}%): <strong className="font-mono text-amber-300">{formatInrExact(calcGstAmt)}</strong></span>
              <span className="text-sm">
                Grand Total: <strong className="font-mono text-[#00B050]">{formatInrExact(calcGrandTotal)}</strong>
              </span>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="px-5 py-2 rounded-xl bg-[#D65F24] hover:bg-[#B94E1A] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
            >
              {busy ? 'Saving...' : 'Save & Sync Live'}
            </button>
          </div>
        </form>
      )}

      {/* Search & Filter Toolbar (stacked full-width search + 2-col filters on phones) */}
      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 sm:gap-2.5">
        <div className="relative flex-1 min-w-0 sm:min-w-[200px]">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search invoice #, investor, party, project, UTR..."
            className="w-full h-11 sm:h-10 pl-9 pr-3 rounded-xl bg-white border border-neutral-200 text-xs focus:border-[#D65F24] focus:outline-none"
          />
        </div>
        <div className="grid grid-cols-2 sm:flex items-center gap-2">
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="h-11 sm:h-10 px-3 rounded-xl bg-white border border-neutral-200 text-xs font-semibold"
          >
            <option value="all">All Types</option>
            <option value="investment">Investment Taken</option>
            <option value="income">Client Income</option>
            <option value="invoice">Tax Invoice</option>
            <option value="targeto_revenue">Targeto.in SaaS</option>
            <option value="expense">Company Expense</option>
            <option value="paid_for_others">Paid for Others</option>
            <option value="payroll">Team Payroll</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-11 sm:h-10 px-3 rounded-xl bg-white border border-neutral-200 text-xs font-semibold"
          >
            <option value="all">All Statuses</option>
            <option value="paid">Paid</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="overdue">Overdue</option>
          </select>
        </div>
      </div>

      {/* Real-World Ledger (Mobile Native Cards on < md, Full Table on md+) */}
      <div className="md:hidden space-y-2.5">
        {filteredEntries.length === 0 ? (
          <div className="rounded-2xl bg-white border border-neutral-200 px-4 py-7 text-center text-xs text-neutral-500">
            {entries.length === 0
              ? 'Finance ledger starts cleanly at ₹0. Tap "New Transaction / Invoice" above to record your first entry.'
              : 'No matching transactions found.'}
          </div>
        ) : (
          filteredEntries.map((e) => {
            const isFinalized = e.payment_status === 'paid' || e.payment_status === 'approved';
            const sub = Number(e.subtotal_inr) > 0 ? Number(e.subtotal_inr) : Number(e.amount_inr);
            const gst = Number(e.gst_rate || 0);
            const isRowBusy = updatingId === e.id;
            const draftStatus = statusDrafts[e.id] ?? e.payment_status;
            const hasStatusChange = draftStatus !== e.payment_status;
            return (
              <div
                key={`mob-${e.id}`}
                className={`rounded-2xl bg-white border border-neutral-200 p-4 space-y-3 ${isRowBusy ? 'opacity-60' : ''}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                          e.entry_type === 'investment'
                            ? 'bg-indigo-100 text-indigo-800'
                            : e.entry_type === 'paid_for_others'
                            ? 'bg-amber-100 text-amber-800'
                            : e.entry_type === 'expense' || e.entry_type === 'payroll'
                            ? 'bg-red-100 text-red-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {FINANCE_TYPE_LABELS[e.entry_type] || e.entry_type.replace('_', ' ')}
                      </span>
                      <span className="font-mono text-[10px] text-neutral-500">
                        {e.invoice_number || e.reference_code || e.id.slice(0, 10)} · {e.entry_date}
                      </span>
                    </div>
                    <div className="text-sm font-bold text-[#111111] mt-1">{e.title}</div>
                  </div>
                  <div className="text-right shrink-0 font-mono tabular-nums">
                    <div className="text-sm font-bold text-[#111111]">
                      {formatCurrency(e.amount_inr, currency, fxRates)}
                    </div>
                    <div className="text-[10px] text-neutral-500">
                      Sub {formatCurrency(sub, currency, fxRates)} · GST {gst}%
                    </div>
                  </div>
                </div>

                <div className="text-[11px] text-neutral-600 space-y-0.5">
                  <div>
                    <strong className="text-[#111111]">{e.party_name}</strong>
                    {e.paid_for ? ` · For: ${e.paid_for}` : ''}
                    {e.project_name ? ` · Project: ${e.project_name}` : ''}
                  </div>
                  <div className="text-neutral-500">
                    {[
                      e.payment_method || 'UPI',
                      e.reference_code ? `Ref: ${e.reference_code}` : '',
                      e.funding_source ? `Source: ${e.funding_source}` : '',
                      e.equity_or_terms ? `Terms: ${e.equity_or_terms}` : '',
                      e.paid_by_name ? `By: ${e.paid_by_name}` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                  {e.notes && <div className="italic text-neutral-500">Note: {e.notes}</div>}
                </div>

                <div className="pt-2.5 border-t border-neutral-100 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    {canManage ? (
                      <select
                        value={draftStatus}
                        disabled={isRowBusy}
                        onChange={(ev) =>
                          setStatusDrafts((prev) => ({
                            ...prev,
                            [e.id]: ev.target.value as FinanceEntry['payment_status'],
                          }))
                        }
                        className={`h-9 px-2.5 rounded-lg bg-[#F8F7F5] border text-xs font-semibold ${
                          hasStatusChange ? 'border-[#D65F24] ring-1 ring-[#D65F24]/30' : 'border-neutral-300'
                        }`}
                      >
                        <option value="pending">Pending</option>
                        <option value="approved">Approved</option>
                        <option value="paid">Paid</option>
                        <option value="overdue">Overdue</option>
                      </select>
                    ) : (
                      <span className="uppercase font-bold text-[10px] text-neutral-700">{e.payment_status}</span>
                    )}
                    {canManage && hasStatusChange && (
                      <button
                        type="button"
                        disabled={isRowBusy}
                        onClick={() => handleQuickStatus(e.id, draftStatus)}
                        className="h-9 inline-flex items-center gap-1 px-3 rounded-lg bg-[#D65F24] text-white text-xs font-bold cursor-pointer"
                      >
                        {isRowBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                        <span>Update</span>
                      </button>
                    )}
                    {canManage && !isFinalized && !hasStatusChange && (
                      <button
                        type="button"
                        disabled={isRowBusy}
                        onClick={() => handleQuickStatus(e.id, 'paid')}
                        className="h-9 px-2.5 rounded-lg bg-[#00B050] text-white text-xs font-bold cursor-pointer"
                      >
                        Mark Paid
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setReceiptEntry(e)}
                      className="h-9 w-9 rounded-lg border border-neutral-200 text-[#D65F24] flex items-center justify-center cursor-pointer"
                      title="Receipt"
                    >
                      <Receipt className="w-4 h-4" />
                    </button>
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => startEdit(e)}
                        className="h-9 inline-flex items-center gap-1 px-2.5 rounded-lg border border-neutral-200 text-neutral-700 text-xs font-semibold cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>
                    )}
                    {canManage &&
                      (confirmDeleteId === e.id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={isRowBusy}
                            onClick={() => handleDelete(e.id)}
                            className="h-9 px-2.5 rounded-lg bg-red-600 text-white text-xs font-bold cursor-pointer"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="h-9 px-2 rounded-lg bg-neutral-200 text-neutral-700 text-xs cursor-pointer"
                          >
                            No
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(e.id)}
                          className="h-9 w-9 rounded-lg border border-red-200 text-red-600 flex items-center justify-center cursor-pointer"
                          title="Delete entry"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      ))}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop Ledger Table */}
      <div className="hidden md:block rounded-2xl bg-white border border-neutral-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8F7F5] text-neutral-500 border-b border-neutral-200">
              <tr>
                <th className="px-4 py-3 font-bold">Invoice &amp; Date</th>
                <th className="px-4 py-3 font-bold">Title &amp; Party</th>
                <th className="px-4 py-3 font-bold">Method &amp; UTR</th>
                <th className="px-4 py-3 font-bold text-right">Subtotal / GST</th>
                <th className="px-4 py-3 font-bold text-right">Total</th>
                <th className="px-4 py-3 font-bold">Status</th>
                <th className="px-4 py-3 font-bold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {filteredEntries.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-neutral-500">
                    {entries.length === 0
                      ? 'Finance ledger starts cleanly at ₹0. Click "New Transaction / Invoice" above to record your first entry.'
                      : 'No matching transactions found.'}
                  </td>
                </tr>
              ) : (
                filteredEntries.map((e) => {
                  const isFinalized = e.payment_status === 'paid' || e.payment_status === 'approved';
                  const sub = Number(e.subtotal_inr) > 0 ? Number(e.subtotal_inr) : Number(e.amount_inr);
                  const gst = Number(e.gst_rate || 0);
                  const isRowBusy = updatingId === e.id;
                  return (
                    <tr key={e.id} className={`hover:bg-[#F8F7F5]/60 ${isRowBusy ? 'opacity-60' : ''}`}>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-mono font-bold text-[#111111]">
                          {e.invoice_number || e.reference_code || e.id.slice(0, 10)}
                        </div>
                        <div className="font-mono text-[11px] text-neutral-500">{e.entry_date}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-[#111111]">{e.title}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                              e.entry_type === 'investment'
                                ? 'bg-indigo-100 text-indigo-800'
                                : e.entry_type === 'paid_for_others'
                                ? 'bg-amber-100 text-amber-800'
                                : e.entry_type === 'expense' || e.entry_type === 'payroll'
                                ? 'bg-red-100 text-red-800'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {FINANCE_TYPE_LABELS[e.entry_type] || e.entry_type.replace('_', ' ')}
                          </span>
                        </div>
                        <div className="text-[11px] text-neutral-500 mt-0.5">
                          {e.party_name}
                          {e.paid_for ? ` · For: ${e.paid_for}` : ''}
                          {e.project_name ? ` · Project: ${e.project_name}` : ''}
                          {e.party_gstin ? ` · GSTIN ${e.party_gstin}` : ''}
                        </div>
                        {(e.funding_source || e.equity_or_terms || e.paid_by_name) && (
                          <div className="text-[10px] text-neutral-500 mt-0.5">
                            {[
                              e.funding_source ? `Source: ${e.funding_source}` : '',
                              e.equity_or_terms ? `Terms: ${e.equity_or_terms}` : '',
                              e.paid_by_name ? `Handled by: ${e.paid_by_name}` : '',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        )}
                        {e.notes && (
                          <div className="text-[11px] text-neutral-600 mt-0.5 italic">
                            Note: {e.notes}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-medium text-neutral-800">{e.payment_method || 'UPI'}</div>
                        {e.reference_code && (
                          <div className="font-mono text-[10px] text-neutral-400">{e.reference_code}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap font-mono text-[11px] text-neutral-600">
                        <div>{formatCurrency(sub, currency, fxRates)}</div>
                        <div className="text-[10px] text-neutral-400">GST {gst}%</div>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap font-mono font-bold text-[#111111]">
                        {formatCurrency(e.amount_inr, currency, fxRates)}
                      </td>
                      <td className="px-4 py-3">
                        {(() => {
                          const draftStatus = statusDrafts[e.id] ?? e.payment_status;
                          const hasStatusChange = draftStatus !== e.payment_status;
                          return (
                            <div className="flex items-center gap-1.5">
                              {canManage ? (
                                <select
                                  value={draftStatus}
                                  disabled={isRowBusy}
                                  onChange={(ev) =>
                                    setStatusDrafts((prev) => ({
                                      ...prev,
                                      [e.id]: ev.target.value as FinanceEntry['payment_status'],
                                    }))
                                  }
                                  className={`h-8 px-2 rounded-lg bg-[#F8F7F5] border text-[11px] font-semibold ${
                                    hasStatusChange
                                      ? 'border-[#D65F24] ring-1 ring-[#D65F24]/30'
                                      : 'border-neutral-300'
                                  }`}
                                >
                                  <option value="pending">Pending</option>
                                  <option value="approved">Approved</option>
                                  <option value="paid">Paid</option>
                                  <option value="overdue">Overdue</option>
                                </select>
                              ) : (
                                <span className="uppercase font-bold text-[10px]">{e.payment_status}</span>
                              )}
                              {canManage && hasStatusChange && (
                                <button
                                  type="button"
                                  disabled={isRowBusy}
                                  onClick={() => handleQuickStatus(e.id, draftStatus)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#D65F24] hover:bg-[#B94E1A] text-white text-[10px] font-bold cursor-pointer whitespace-nowrap"
                                >
                                  {isRowBusy ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <Check className="w-3 h-3" />
                                  )}
                                  <span>{isRowBusy ? 'Updating...' : 'Update'}</span>
                                </button>
                              )}
                              {canManage && !isFinalized && !hasStatusChange && (
                                <button
                                  type="button"
                                  disabled={isRowBusy}
                                  onClick={() => handleQuickStatus(e.id, 'paid')}
                                  className="px-2 py-1 rounded-lg bg-[#00B050] hover:bg-[#009944] text-white text-[10px] font-bold cursor-pointer whitespace-nowrap"
                                  title="Mark as Paid immediately"
                                >
                                  Mark Paid
                                </button>
                              )}
                            </div>
                          );
                        })()}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setReceiptEntry(e)}
                            className="p-1.5 rounded-lg text-[#D65F24] hover:bg-[#D65F24]/10 cursor-pointer"
                            title="View / Print GST Invoice & Receipt"
                          >
                            <Receipt className="w-3.5 h-3.5" />
                          </button>
                          {canManage && (
                            <button
                              type="button"
                              onClick={() => startEdit(e)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-neutral-200 hover:border-[#D65F24] text-neutral-700 hover:text-[#D65F24] text-[11px] font-semibold cursor-pointer"
                              title="Edit & Update transaction details"
                            >
                              <Edit3 className="w-3 h-3" />
                              <span>Edit</span>
                            </button>
                          )}
                          {canManage &&
                            (confirmDeleteId === e.id ? (
                              <span className="inline-flex items-center gap-1 ml-1">
                                <button
                                  type="button"
                                  disabled={isRowBusy}
                                  onClick={() => handleDelete(e.id)}
                                  className="px-2 py-1 rounded bg-red-600 text-white text-[10px] font-bold cursor-pointer"
                                >
                                  Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-1.5 py-1 rounded bg-neutral-200 text-neutral-700 text-[10px] cursor-pointer"
                                >
                                  No
                                </button>
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(e.id)}
                                className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                                title="Delete entry"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            ))}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* CFO & CEO Exclusive Private Finance Notes */}
      <div className="rounded-2xl bg-white border border-neutral-200 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#D65F24]" />
              <h4 className="font-serif text-base font-bold text-[#111111]">
                CFO &amp; CEO Private Finance Notes
              </h4>
              <span className="px-2 py-0.5 rounded-md bg-[#111111] text-white font-mono text-[10px] font-bold">
                CFO &amp; CEO ONLY
              </span>
            </div>
            <p className="text-xs text-neutral-500 mt-0.5">
              Private financial notebook for cash-flow remarks, client dues, GST reminders, and audit notes — hidden from all other roles.
            </p>
          </div>
          {canManage && (
            <button
              type="button"
              onClick={() => setShowAddNote((p) => !p)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#111111] hover:bg-[#D65F24] text-white text-xs font-bold transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{showAddNote ? 'Close Form' : 'Add Finance Note'}</span>
            </button>
          )}
        </div>

        {showAddNote && canManage && (
          <form onSubmit={handleCreateNote} className="rounded-xl bg-[#F8F7F5] border border-neutral-200 p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-neutral-600 mb-1">Note Subject / Title *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Monthly GST filing checklist or Client retainer follow-up"
                  value={noteTitle}
                  onChange={(e) => setNoteTitle(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-white border border-neutral-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-neutral-600 mb-1">Category</label>
                <select
                  value={noteCategory}
                  onChange={(e) => setNoteCategory(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-white border border-neutral-300 text-xs font-semibold"
                >
                  {FINANCE_NOTE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-neutral-600 mb-1">Finance Note Details *</label>
              <textarea
                rows={3}
                required
                placeholder="Write detailed financial remarks, pending amounts, bank reconciliation notes, or reminders..."
                value={noteContent}
                onChange={(e) => setNoteContent(e.target.value)}
                className="w-full p-3 rounded-xl bg-white border border-neutral-300 text-xs resize-y"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddNote(false)}
                className="px-3.5 py-2 rounded-xl bg-neutral-200 text-neutral-700 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={noteBusy}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D65F24] hover:bg-[#B94E1A] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {noteBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>{noteBusy ? 'Saving...' : 'Save Finance Note'}</span>
              </button>
            </div>
          </form>
        )}

        {financeNotes.length === 0 ? (
          <div className="rounded-xl bg-[#F8F7F5] border border-dashed border-neutral-300 px-4 py-6 text-center text-xs text-neutral-500">
            No finance notes yet. Click &ldquo;Add Finance Note&rdquo; to record private CFO &amp; CEO notes.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {financeNotes.map((n) => {
              const isEditing = editingNoteId === n.id && noteEditDraft !== null;
              return (
                <div
                  key={n.id}
                  className={`rounded-xl border p-4 space-y-2.5 ${
                    isEditing ? 'bg-orange-50/40 border-[#D65F24]' : 'bg-[#F8F7F5] border-neutral-200'
                  }`}
                >
                  {isEditing ? (
                    <div className="space-y-2.5">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <input
                          type="text"
                          value={noteEditDraft.title}
                          onChange={(e) => setNoteEditDraft({ ...noteEditDraft, title: e.target.value })}
                          className="sm:col-span-2 h-9 px-3 rounded-lg bg-white border border-neutral-300 text-xs font-semibold"
                        />
                        <select
                          value={noteEditDraft.category}
                          onChange={(e) => setNoteEditDraft({ ...noteEditDraft, category: e.target.value })}
                          className="h-9 px-2.5 rounded-lg bg-white border border-neutral-300 text-xs font-semibold"
                        >
                          {FINANCE_NOTE_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                      </div>
                      <textarea
                        rows={3}
                        value={noteEditDraft.content}
                        onChange={(e) => setNoteEditDraft({ ...noteEditDraft, content: e.target.value })}
                        className="w-full p-2.5 rounded-lg bg-white border border-neutral-300 text-xs resize-y"
                      />
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingNoteId(null);
                            setNoteEditDraft(null);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-neutral-200 text-neutral-700 text-xs font-semibold cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={noteBusy}
                          onClick={() => handleUpdateNote(n.id)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#D65F24] hover:bg-[#B94E1A] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                        >
                          {noteBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                          <span>{noteBusy ? 'Updating...' : 'Update Note'}</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-xs text-[#111111]">{n.title}</span>
                            <span className="px-2 py-0.5 rounded bg-white border border-neutral-200 text-[10px] font-bold text-[#D65F24]">
                              {n.category}
                            </span>
                          </div>
                          <div className="text-[10px] text-neutral-500 mt-0.5">
                            {n.author_name} ({n.author_role}) · {new Date(n.updated_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                          </div>
                        </div>
                        {canManage && (
                          <div className="inline-flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingNoteId(n.id);
                                setNoteEditDraft({ title: n.title, category: n.category, content: n.content });
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-neutral-200 hover:border-[#D65F24] text-neutral-700 hover:text-[#D65F24] text-[10px] font-semibold cursor-pointer"
                            >
                              <Edit3 className="w-3 h-3" />
                              <span>Edit</span>
                            </button>
                            {confirmDeleteNoteId === n.id ? (
                              <span className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={noteBusy}
                                  onClick={() => handleDeleteNote(n.id)}
                                  className="px-2 py-1 rounded bg-red-600 text-white text-[10px] font-bold cursor-pointer"
                                >
                                  Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteNoteId(null)}
                                  className="px-1.5 py-1 rounded bg-neutral-200 text-neutral-700 text-[10px] cursor-pointer"
                                >
                                  No
                                </button>
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteNoteId(n.id)}
                                className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                                title="Delete finance note"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                      <p className="text-xs text-neutral-700 whitespace-pre-wrap leading-relaxed">{n.content}</p>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Inline Edit Transaction Modal (Bottom sheet on mobile) */}
      {editingEntry && editDraft && (
        <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/70 p-0 sm:p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveEdit}
            className="w-full max-w-xl max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white border-t sm:border border-neutral-200 p-5 sm:p-6 pb-7 space-y-4 shadow-2xl sm:my-auto"
          >
            <div className="sm:hidden w-10 h-1 rounded-full bg-neutral-300 mx-auto -mt-1 mb-1" aria-hidden="true" />
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-serif text-base sm:text-lg font-bold text-[#111111] truncate">
                Edit · {editingEntry.invoice_number || editingEntry.title}
              </h4>
              <button
                type="button"
                onClick={() => {
                  setEditingEntry(null);
                  setEditDraft(null);
                }}
                className="p-1 text-neutral-400 hover:text-[#111111] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-neutral-600 mb-1">Entry Type</label>
                <select
                  value={editDraft.entryType}
                  onChange={(e) =>
                    setEditDraft({ ...editDraft, entryType: e.target.value as FinanceEntry['entry_type'] })
                  }
                  className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs font-semibold"
                >
                  <option value="investment">Investment Taken (Funding / Capital In)</option>
                  <option value="income">Client Project Income</option>
                  <option value="invoice">Client Tax Invoice</option>
                  <option value="targeto_revenue">Targeto.in Revenue</option>
                  <option value="expense">Company Expense (Our Company)</option>
                  <option value="paid_for_others">Paid for Others / Client / Third-Party</option>
                  <option value="payroll">Team Payroll</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-neutral-600 mb-1">Paid For / Purpose</label>
                <select
                  value={editDraft.paidFor}
                  onChange={(e) => setEditDraft({ ...editDraft, paidFor: e.target.value })}
                  className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs font-semibold"
                >
                  {PAID_FOR_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-neutral-600 mb-1">Transaction Title *</label>
                <input
                  type="text"
                  required
                  value={editDraft.title}
                  onChange={(e) => setEditDraft({ ...editDraft, title: e.target.value })}
                  className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-neutral-600 mb-1">Party / Investor Name *</label>
                <input
                  type="text"
                  required
                  value={editDraft.partyName}
                  onChange={(e) => setEditDraft({ ...editDraft, partyName: e.target.value })}
                  className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-neutral-600 mb-1">Party Phone / Email</label>
                <input
                  type="text"
                  value={editDraft.partyContact}
                  onChange={(e) => setEditDraft({ ...editDraft, partyContact: e.target.value })}
                  className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-neutral-600 mb-1">Category</label>
                <input
                  type="text"
                  value={editDraft.category}
                  onChange={(e) => setEditDraft({ ...editDraft, category: e.target.value })}
                  className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-neutral-600 mb-1">Funding Source / Purpose</label>
                <input
                  type="text"
                  value={editDraft.fundingSource}
                  onChange={(e) => setEditDraft({ ...editDraft, fundingSource: e.target.value })}
                  className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-neutral-600 mb-1">Equity % / Terms</label>
                <input
                  type="text"
                  value={editDraft.equityOrTerms}
                  onChange={(e) => setEditDraft({ ...editDraft, equityOrTerms: e.target.value })}
                  className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-neutral-600 mb-1">Linked Project / Dept</label>
                <input
                  type="text"
                  value={editDraft.projectName}
                  onChange={(e) => setEditDraft({ ...editDraft, projectName: e.target.value })}
                  className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-neutral-600 mb-1">Who Paid / Handled Cash</label>
                <input
                  type="text"
                  value={editDraft.paidByName}
                  onChange={(e) => setEditDraft({ ...editDraft, paidByName: e.target.value })}
                  className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-neutral-600 mb-1">Subtotal (INR) *</label>
                <input
                  type="number"
                  required
                  min={1}
                  step="0.01"
                  value={editDraft.subtotalInr}
                  onChange={(e) => setEditDraft({ ...editDraft, subtotalInr: e.target.value })}
                  className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs font-mono font-bold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-neutral-600 mb-1">GST Slab (%)</label>
                <select
                  value={editDraft.gstRate}
                  onChange={(e) => setEditDraft({ ...editDraft, gstRate: Number(e.target.value) })}
                  className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs"
                >
                  {GST_SLABS.map((s) => (
                    <option key={s} value={s}>
                      {s}% GST
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-neutral-600 mb-1">Payment Method</label>
                <select
                  value={editDraft.paymentMethod}
                  onChange={(e) => setEditDraft({ ...editDraft, paymentMethod: e.target.value })}
                  className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs"
                >
                  {PAYMENT_METHODS.map((pm) => (
                    <option key={pm} value={pm}>
                      {pm}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-neutral-600 mb-1">Status</label>
                <select
                  value={editDraft.paymentStatus}
                  onChange={(e) =>
                    setEditDraft({ ...editDraft, paymentStatus: e.target.value as FinanceEntry['payment_status'] })
                  }
                  className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs font-semibold"
                >
                  <option value="paid">Paid</option>
                  <option value="pending">Pending</option>
                  <option value="approved">Approved</option>
                  <option value="overdue">Overdue</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-neutral-600 mb-1">UTR / Tx Reference</label>
                <input
                  type="text"
                  value={editDraft.referenceCode}
                  onChange={(e) => setEditDraft({ ...editDraft, referenceCode: e.target.value })}
                  className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-neutral-600 mb-1">Party GSTIN</label>
                <input
                  type="text"
                  value={editDraft.partyGstin}
                  onChange={(e) => setEditDraft({ ...editDraft, partyGstin: e.target.value.toUpperCase() })}
                  className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs font-mono uppercase"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-neutral-600 mb-1">Transaction Date</label>
                <input
                  type="date"
                  value={editDraft.entryDate}
                  onChange={(e) => setEditDraft({ ...editDraft, entryDate: e.target.value })}
                  className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-neutral-600 mb-1">Bank / UPI Account</label>
                <input
                  type="text"
                  value={editDraft.bankAccount}
                  onChange={(e) => setEditDraft({ ...editDraft, bankAccount: e.target.value })}
                  className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs"
                />
              </div>
            </div>
            <input
              type="text"
              placeholder="Notes"
              value={editDraft.notes}
              onChange={(e) => setEditDraft({ ...editDraft, notes: e.target.value })}
              className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs"
            />
            <div className="rounded-xl bg-[#111111] text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span>
                Updated Total ({editDraft.gstRate}% GST):{' '}
                <strong className="font-mono text-[#00B050]">{formatInrExact(editGrandTotal)}</strong>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingEntry(null);
                    setEditDraft(null);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#D65F24] hover:bg-[#B94E1A] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>{busy ? 'Updating...' : 'Update Transaction'}</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Printable Real-World GST Tax Invoice & Payment Receipt Modal */}
      {receiptEntry && (
        <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/75 p-0 sm:p-4 overflow-y-auto">
          <div className="w-full max-w-2xl max-h-[94dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white text-[#111111] border-t sm:border border-neutral-200 shadow-2xl sm:my-auto">
            {/* Non-print Action Bar */}
            <div className="px-6 py-3.5 bg-[#111111] text-white flex flex-wrap items-center justify-between gap-2 print:hidden">
              <div className="flex items-center gap-2 text-xs font-bold">
                <FileText className="w-4 h-4 text-[#D65F24]" />
                <span>Official Invoice / Payment Receipt</span>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={`${STUDIO_CONTACT.whatsappBase}?text=${encodeURIComponent(
                    `DEVELOPERS STUDIO Receipt\nInvoice: ${receiptEntry.invoice_number || receiptEntry.id}\nParty: ${receiptEntry.party_name}\nItem: ${receiptEntry.title}\nAmount: ${formatInrExact(receiptEntry.amount_inr)} (GST ${receiptEntry.gst_rate || 0}%)\nStatus: ${receiptEntry.payment_status.toUpperCase()}\nMethod: ${receiptEntry.payment_method || 'UPI'}${receiptEntry.reference_code ? `\nRef/UTR: ${receiptEntry.reference_code}` : ''}`
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#00B050] hover:bg-[#009944] text-white text-xs font-bold"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  WhatsApp
                </a>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D65F24] hover:bg-[#B94E1A] text-white text-xs font-bold cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print / Save PDF
                </button>
                <button
                  type="button"
                  onClick={() => setReceiptEntry(null)}
                  className="p-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Real-World Invoice Body */}
            <div className="p-7 sm:p-9 space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-neutral-200">
                <div className="flex items-center gap-3">
                  <img
                    src={STUDIO_CONTACT.logoUrl}
                    alt="DEVELOPERS STUDIO"
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-full border border-neutral-200"
                  />
                  <div>
                    <h3 className="font-serif text-2xl font-bold text-[#D65F24]">DEVELOPERS STUDIO</h3>
                    <p className="text-xs text-neutral-500">
                      {STUDIO_CONTACT.location} · {STUDIO_CONTACT.phoneDisplay} · {STUDIO_CONTACT.email}
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs font-bold uppercase tracking-wider text-neutral-400">
                    {receiptEntry.gst_rate && receiptEntry.gst_rate > 0 ? 'TAX INVOICE' : 'PAYMENT RECEIPT'}
                  </div>
                  <div className="font-mono text-base font-bold text-[#111111]">
                    {receiptEntry.invoice_number || receiptEntry.id}
                  </div>
                  <span
                    className={`inline-block mt-1 px-2.5 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                      receiptEntry.payment_status === 'paid'
                        ? 'bg-emerald-100 text-emerald-800'
                        : receiptEntry.payment_status === 'overdue'
                        ? 'bg-red-100 text-red-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {receiptEntry.payment_status}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div className="rounded-xl bg-[#F8F7F5] p-4 space-y-1">
                  <div className="text-[10px] font-bold uppercase text-neutral-400">
                    {receiptEntry.entry_type === 'investment' ? 'Investor / Capital Party' : 'Billed To / Party'}
                  </div>
                  <div className="text-sm font-bold text-[#111111]">{receiptEntry.party_name}</div>
                  {receiptEntry.party_contact && (
                    <div className="text-neutral-600">Contact: {receiptEntry.party_contact}</div>
                  )}
                  {receiptEntry.party_gstin && (
                    <div className="font-mono text-neutral-600">GSTIN: {receiptEntry.party_gstin}</div>
                  )}
                  <div className="text-neutral-500">
                    For: <strong className="text-[#111111]">{receiptEntry.paid_for || 'Our Company'}</strong>
                  </div>
                  {receiptEntry.project_name && (
                    <div className="text-neutral-500">Project: {receiptEntry.project_name}</div>
                  )}
                  <div className="text-neutral-500">Category: {receiptEntry.category}</div>
                </div>
                <div className="rounded-xl bg-[#F8F7F5] p-4 space-y-1">
                  <div className="text-[10px] font-bold uppercase text-neutral-400">Payment &amp; Terms Details</div>
                  <div>Date: <strong className="font-mono">{receiptEntry.entry_date}</strong></div>
                  {receiptEntry.due_date && (
                    <div>Due Date: <strong className="font-mono">{receiptEntry.due_date}</strong></div>
                  )}
                  {receiptEntry.funding_source && (
                    <div>Source: <strong>{receiptEntry.funding_source}</strong></div>
                  )}
                  {receiptEntry.equity_or_terms && (
                    <div>Equity / Terms: <strong>{receiptEntry.equity_or_terms}</strong></div>
                  )}
                  {receiptEntry.paid_by_name && (
                    <div>Handled By: <strong>{receiptEntry.paid_by_name}</strong></div>
                  )}
                  <div>Method: <strong>{receiptEntry.payment_method || 'UPI'}</strong></div>
                  {receiptEntry.bank_account && (
                    <div>Account: <strong className="font-mono">{receiptEntry.bank_account}</strong></div>
                  )}
                  {receiptEntry.reference_code && (
                    <div>UTR / Ref: <strong className="font-mono">{receiptEntry.reference_code}</strong></div>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-neutral-200 overflow-hidden">
                <table className="w-full text-xs">
                  <thead className="bg-[#F8F7F5] text-neutral-500">
                    <tr>
                      <th className="px-4 py-3 text-left font-bold">Description</th>
                      <th className="px-4 py-3 text-right font-bold">Amount (INR)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    <tr>
                      <td className="px-4 py-3.5">
                        <div className="font-semibold text-[#111111]">{receiptEntry.title}</div>
                        {receiptEntry.notes && (
                          <div className="text-neutral-500 mt-1 whitespace-pre-line leading-relaxed">
                            {receiptEntry.notes}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono font-semibold align-top">
                        {formatInrExact(receiptEntry.subtotal_inr ?? receiptEntry.amount_inr)}
                      </td>
                    </tr>
                    {(receiptEntry.gst_rate ?? 0) > 0 && (
                      <>
                        <tr>
                          <td className="px-4 py-2 text-neutral-600">
                            CGST ({(receiptEntry.gst_rate || 0) / 2}%)
                          </td>
                          <td className="px-4 py-2 text-right font-mono text-neutral-700">
                            {formatInrExact((receiptEntry.gst_amount_inr || 0) / 2)}
                          </td>
                        </tr>
                        <tr>
                          <td className="px-4 py-2 text-neutral-600">
                            SGST ({(receiptEntry.gst_rate || 0) / 2}%)
                          </td>
                          <td className="px-4 py-2 text-right font-mono text-neutral-700">
                            {formatInrExact((receiptEntry.gst_amount_inr || 0) / 2)}
                          </td>
                        </tr>
                      </>
                    )}
                    <tr className="bg-[#111111] text-white">
                      <td className="px-4 py-3.5 font-bold text-sm">Grand Total (INR)</td>
                      <td className="px-4 py-3.5 text-right font-mono font-bold text-base">
                        {formatInrExact(receiptEntry.amount_inr)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {(() => {
                const match = (receiptEntry.notes || '').match(/Receipt Proof:\s*(\/assets\/[^\s]+)/i);
                const receiptImgPath = match ? match[1] : null;
                if (!receiptImgPath) return null;
                return (
                  <div className="rounded-xl border border-neutral-200 bg-[#F8F7F5] p-4">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 mb-3">
                      Attached Payment Receipt Screenshot
                    </div>
                    <div className="flex justify-center rounded-lg bg-[#111111] p-3">
                      <img
                        src={receiptImgPath}
                        alt={`Payment receipt for ${receiptEntry.title}`}
                        className="max-h-80 w-auto rounded-md object-contain"
                      />
                    </div>
                  </div>
                );
              })()}

              {fxRates && (
                <div className="text-[11px] text-neutral-500 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Approx. International Equivalent: <strong>{formatCurrency(receiptEntry.amount_inr, 'USD', fxRates)} USD</strong> ·{' '}
                    <strong>{formatCurrency(receiptEntry.amount_inr, 'EUR', fxRates)} EUR</strong>
                  </span>
                  <span>Authorized by: {receiptEntry.created_by_name}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Dedicated CFO & CEO Investment Tracking Modal */}
      {canManage && (
        <InvestmentTrackingModal
          open={investmentModalOpen}
          session={session}
          editingEntry={editingInvestment}
          onClose={() => {
            setInvestmentModalOpen(false);
            setEditingInvestment(null);
          }}
          onSaved={(entry) => {
            onEntryUpsert(entry);
            void onRefresh();
          }}
          onToast={onToast}
        />
      )}
    </div>
  );
};

// =============================================================================
// 3. STUDENTS & TARGETO TRACKER (WITH FULL EDIT & UPDATE BUTTON)
// =============================================================================
export const StudentsModule: React.FC<{
  session: ExecutiveSession;
  students: StudentRecord[];
  onStudentUpsert: (student: StudentRecord) => void;
  onStudentDelete: (id: string) => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}> = ({ session, students, onStudentUpsert, onStudentDelete, onRefresh, onToast }) => {
  const canManageAcad = hasPerm(session.permissions, 'students.manage');
  const canEditFees = hasPerm(session.permissions, 'students.edit_fees');
  const canDeleteStudent = hasPerm(session.permissions, 'students.delete');

  const [showAdd, setShowAdd] = useState(false);
  const [fullName, setFullName] = useState('');
  const [program, setProgram] = useState('Targeto NEET UG');
  const [city, setCity] = useState('');
  const [skills, setSkills] = useState('');
  const [feePaidInr, setFeePaidInr] = useState('149');
  const [feeDueInr, setFeeDueInr] = useState('0');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<{
    fullName: string;
    program: string;
    progressPercent: string;
    feePaidInr: string;
    feeDueInr: string;
    notes: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [studentSearch, setStudentSearch] = useState('');

  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return students;
    return students.filter(
      (st) =>
        st.full_name.toLowerCase().includes(q) ||
        st.program.toLowerCase().includes(q) ||
        st.city.toLowerCase().includes(q) ||
        st.skills.some((sk) => sk.toLowerCase().includes(q))
    );
  }, [students, studentSearch]);

  const studentStats = useMemo(() => {
    const count = students.length;
    const avgProgress =
      count > 0 ? Math.round(students.reduce((s, st) => s + (Number(st.progress_percent) || 0), 0) / count) : 0;
    const paid = students.reduce((s, st) => s + (Number(st.fee_paid_inr) || 0), 0);
    const due = students.reduce((s, st) => s + (Number(st.fee_due_inr) || 0), 0);
    return { count, avgProgress, paid, due };
  }, [students]);

  const handleExportStudentsCsv = () => {
    const rows = [
      ['Name', 'Program', 'Plan', 'City', 'Progress %', 'Fee Paid (INR)', 'Fee Due (INR)', 'Skills', 'Notes'],
      ...filteredStudents.map((st) => [
        st.full_name,
        st.program,
        st.plan_tier,
        st.city,
        String(st.progress_percent),
        String(st.fee_paid_inr),
        String(st.fee_due_inr),
        st.skills.join('; '),
        st.notes || '',
      ]),
    ];
    const csv = rows.map((r) => r.map((c) => sanitizeCsvCell(c)).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `targeto-students-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    onToast('Student roster CSV downloaded.');
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await adminApi.createStudent(session.token, {
        fullName,
        program,
        planTier: 'Targeto Pro',
        city,
        skills: skills.split(',').map((s) => s.trim()).filter(Boolean),
        feePaidInr: Number(feePaidInr) || 0,
        feeDueInr: Number(feeDueInr) || 0,
      });
      if (res.student) onStudentUpsert(res.student);
      onToast(`Saved student "${fullName}" live.`);
      setShowAdd(false);
      setFullName('');
      setSkills('');
      void onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to add student.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveStudent = async (st: StudentRecord) => {
    if (!editDraft) return;
    setBusy(true);
    try {
      const res = await adminApi.updateStudent(session.token, st.id, {
        fullName: canManageAcad ? editDraft.fullName.trim() : undefined,
        program: canManageAcad ? editDraft.program.trim() : undefined,
        progressPercent: canManageAcad ? Number(editDraft.progressPercent) : undefined,
        feePaidInr: canEditFees ? Number(editDraft.feePaidInr) : undefined,
        feeDueInr: canEditFees ? Number(editDraft.feeDueInr) : undefined,
        notes: editDraft.notes.trim(),
      });
      if (res.student) onStudentUpsert(res.student);
      onToast(`Updated ${editDraft.fullName || st.full_name} live.`);
      setEditingId(null);
      setEditDraft(null);
      void onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Update failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteStudent = async (st: StudentRecord) => {
    try {
      await adminApi.deleteStudent(session.token, st.id);
      onStudentDelete(st.id);
      onToast(`Removed ${st.full_name}.`);
      void onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Delete blocked.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      {/* Student KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl bg-white border border-neutral-200 p-4">
          <div className="text-xs text-neutral-500 font-semibold">Enrolled Students</div>
          <div className="font-mono text-2xl font-bold text-[#111111] mt-1 tabular-nums">{studentStats.count}</div>
        </div>
        <div className="rounded-2xl bg-white border border-neutral-200 p-4">
          <div className="text-xs text-neutral-500 font-semibold">Average Progress</div>
          <div className="font-mono text-2xl font-bold text-[#D65F24] mt-1 tabular-nums">{studentStats.avgProgress}%</div>
        </div>
        <div className="rounded-2xl bg-white border border-neutral-200 p-4">
          <div className="text-xs text-neutral-500 font-semibold">Total Fees Paid</div>
          <div className="font-mono text-2xl font-bold text-[#00B050] mt-1 tabular-nums">
            {formatCurrency(studentStats.paid)}
          </div>
        </div>
        <div className="rounded-2xl bg-white border border-neutral-200 p-4">
          <div className="text-xs text-neutral-500 font-semibold">Total Fees Due</div>
          <div className="font-mono text-2xl font-bold text-amber-600 mt-1 tabular-nums">
            {formatCurrency(studentStats.due)}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[200px] max-w-md">
          <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={studentSearch}
            onChange={(e) => setStudentSearch(e.target.value)}
            placeholder="Search student name, program, city, or subject..."
            className="w-full min-h-[40px] pl-8 pr-3 py-1.5 rounded-xl bg-white border border-neutral-200 text-xs focus:outline-none focus:border-[#D65F24]"
          />
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportStudentsCsv}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-neutral-300 hover:bg-[#F8F7F5] text-xs font-bold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          {canManageAcad && (
            <button
              type="button"
              onClick={() => setShowAdd((p) => !p)}
              className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#D65F24] hover:bg-[#B94E1A] text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Student</span>
            </button>
          )}
        </div>
      </div>

      {showAdd && canManageAcad && (
        <form onSubmit={handleAdd} className="rounded-2xl bg-white border border-neutral-200 p-5 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              placeholder="Student Full Name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs"
            />
            <input
              type="text"
              placeholder="Program (Targeto NEET / JEE / Coding)"
              value={program}
              onChange={(e) => setProgram(e.target.value)}
              className="h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs"
            />
            <input
              type="text"
              placeholder="City"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              placeholder="Skills / Subjects (comma-separated)"
              value={skills}
              onChange={(e) => setSkills(e.target.value)}
              className="h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs"
            />
            {canEditFees && (
              <>
                <input
                  type="number"
                  placeholder="Fee Paid (INR)"
                  value={feePaidInr}
                  onChange={(e) => setFeePaidInr(e.target.value)}
                  className="h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs font-mono"
                />
                <input
                  type="number"
                  placeholder="Fee Due (INR)"
                  value={feeDueInr}
                  onChange={(e) => setFeeDueInr(e.target.value)}
                  className="h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs font-mono"
                />
              </>
            )}
          </div>
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#111111] hover:bg-[#D65F24] text-white text-xs font-bold cursor-pointer"
          >
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>{busy ? 'Saving...' : 'Save Student'}</span>
          </button>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filteredStudents.map((st) => {
          const isEditing = editingId === st.id && editDraft !== null;
          return (
            <div
              key={st.id}
              className={`rounded-2xl bg-white border p-5 space-y-3 ${
                isEditing ? 'border-[#D65F24] ring-1 ring-[#D65F24]/20' : 'border-neutral-200'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <GraduationCap className="w-4 h-4 text-[#D65F24]" />
                    <h4 className="font-serif text-base font-bold text-[#111111]">{st.full_name}</h4>
                  </div>
                  <p className="text-xs text-neutral-500 mt-0.5">
                    {st.program} · {st.plan_tier} {st.city ? `· ${st.city}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-xs font-bold text-[#D65F24]">{st.progress_percent}%</span>
                  {(canManageAcad || canEditFees) && !isEditing && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(st.id);
                        setEditDraft({
                          fullName: st.full_name,
                          program: st.program,
                          progressPercent: String(st.progress_percent),
                          feePaidInr: String(st.fee_paid_inr),
                          feeDueInr: String(st.fee_due_inr),
                          notes: st.notes || '',
                        });
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-neutral-200 hover:border-[#D65F24] text-neutral-700 hover:text-[#D65F24] text-[11px] font-semibold cursor-pointer"
                    >
                      <Edit3 className="w-3 h-3" />
                      <span>Edit</span>
                    </button>
                  )}
                  {canDeleteStudent && (
                    <button
                      type="button"
                      onClick={() => handleDeleteStudent(st)}
                      className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                      title="Delete student (CEO only)"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {st.skills.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {st.skills.map((sk) => (
                    <span key={sk} className="px-2 py-0.5 rounded-md bg-[#F8F7F5] border border-neutral-200 text-[11px] text-neutral-700">
                      {sk}
                    </span>
                  ))}
                </div>
              )}

              {isEditing ? (
                <div className="space-y-2.5 pt-3 border-t border-neutral-100">
                  {canManageAcad && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] font-bold text-neutral-500 mb-0.5">Full Name</label>
                        <input
                          type="text"
                          value={editDraft.fullName}
                          onChange={(e) => setEditDraft({ ...editDraft, fullName: e.target.value })}
                          className="w-full h-9 px-2.5 rounded-lg bg-[#F8F7F5] border border-neutral-300 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-neutral-500 mb-0.5">Program</label>
                        <input
                          type="text"
                          value={editDraft.program}
                          onChange={(e) => setEditDraft({ ...editDraft, program: e.target.value })}
                          className="w-full h-9 px-2.5 rounded-lg bg-[#F8F7F5] border border-neutral-300 text-xs"
                        />
                      </div>
                    </div>
                  )}
                  <div className="grid grid-cols-3 gap-2">
                    {canManageAcad && (
                      <div>
                        <label className="block text-[10px] font-bold text-neutral-500 mb-0.5">Progress %</label>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={editDraft.progressPercent}
                          onChange={(e) => setEditDraft({ ...editDraft, progressPercent: e.target.value })}
                          className="w-full h-9 px-2 rounded-lg bg-[#F8F7F5] border border-neutral-300 text-xs font-mono"
                        />
                      </div>
                    )}
                    {canEditFees && (
                      <>
                        <div>
                          <label className="block text-[10px] font-bold text-neutral-500 mb-0.5">Paid (₹)</label>
                          <input
                            type="number"
                            min={0}
                            value={editDraft.feePaidInr}
                            onChange={(e) => setEditDraft({ ...editDraft, feePaidInr: e.target.value })}
                            className="w-full h-9 px-2 rounded-lg bg-[#F8F7F5] border border-neutral-300 text-xs font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-neutral-500 mb-0.5">Due (₹)</label>
                          <input
                            type="number"
                            min={0}
                            value={editDraft.feeDueInr}
                            onChange={(e) => setEditDraft({ ...editDraft, feeDueInr: e.target.value })}
                            className="w-full h-9 px-2 rounded-lg bg-[#F8F7F5] border border-neutral-300 text-xs font-mono"
                          />
                        </div>
                      </>
                    )}
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-neutral-500 mb-0.5">Notes</label>
                    <input
                      type="text"
                      value={editDraft.notes}
                      onChange={(e) => setEditDraft({ ...editDraft, notes: e.target.value })}
                      placeholder="Academic or fee remarks..."
                      className="w-full h-9 px-2.5 rounded-lg bg-[#F8F7F5] border border-neutral-300 text-xs"
                    />
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleSaveStudent(st)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D65F24] hover:bg-[#B94E1A] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                    >
                      {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                      <span>{busy ? 'Updating...' : 'Update Student'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(null);
                        setEditDraft(null);
                      }}
                      className="px-3.5 py-2 rounded-xl border border-neutral-300 text-xs font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {st.notes && <p className="text-xs text-neutral-600">{st.notes}</p>}
                  <div className="flex items-center justify-between text-xs pt-2 border-t border-neutral-100">
                    <span className="font-mono font-bold text-emerald-700">Paid: {formatCurrency(st.fee_paid_inr)}</span>
                    <span className="font-mono font-bold text-amber-700">Due: {formatCurrency(st.fee_due_inr)}</span>
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

// =============================================================================
// 4. TEAM & SKILLS DIRECTORY (WITH STRICT ROLE LIMITATIONS & UPDATE BUTTON)
// =============================================================================
export const TeamSkillsModule: React.FC<{
  session: ExecutiveSession;
  staff: SafeStaffAccount[];
  onStaffUpsert: (member: SafeStaffAccount) => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}> = ({ session, staff, onStaffUpsert, onRefresh, onToast }) => {
  const isCeo = hasPerm(session.permissions, 'leadership.appoint_remove');
  const canManageNonLead = hasPerm(session.permissions, 'staff.manage_non_leadership');
  const canEditComp = hasPerm(session.permissions, 'finance.manage');
  const isCto = session.user.roleCode === 'CTO';

  const [showAdd, setShowAdd] = useState(false);
  const [newUser, setNewUser] = useState({
    username: '',
    fullName: '',
    roleCode: 'DEVELOPER' as ExecutiveRoleCode,
    title: '',
    skills: '',
    password: '',
  });

  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<{
    fullName: string;
    title: string;
    roleCode: ExecutiveRoleCode;
    skills: string;
    compensationNote: string;
    newPassword: string;
  } | null>(null);

  const [busy, setBusy] = useState(false);

  const canEditMember = (m: SafeStaffAccount) => {
    if (m.id === session.user.id) return true;
    if (isCeo) return true;
    if (canManageNonLead && !m.isLeadership) return true;
    if (isCto && !m.isLeadership && (m.roleCode === 'DEVELOPER' || m.roleCode === 'TEAM_MEMBER')) return true;
    return false;
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await adminApi.createStaff(session.token, {
        ...newUser,
        skills: newUser.skills.split(',').map((s) => s.trim()).filter(Boolean),
      });
      if (res.staff) onStaffUpsert(res.staff);
      onToast(`Created @${newUser.username} (${newUser.roleCode}) live.`);
      setShowAdd(false);
      setNewUser({ username: '', fullName: '', roleCode: 'DEVELOPER', title: '', skills: '', password: '' });
      void onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to create account.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEdit = async (m: SafeStaffAccount) => {
    if (!draft) return;
    setBusy(true);
    try {
      const isSelf = m.id === session.user.id;
      const canEditProfileMeta = isCeo || (canManageNonLead && !m.isLeadership);
      const res = await adminApi.updateStaff(session.token, m.id, {
        fullName: canEditProfileMeta ? draft.fullName.trim() : undefined,
        title: canEditProfileMeta ? draft.title.trim() : undefined,
        roleCode: !isSelf && canEditProfileMeta ? draft.roleCode : undefined,
        skills: draft.skills.split(',').map((s) => s.trim()).filter(Boolean),
        compensationNote: canEditComp ? draft.compensationNote : undefined,
        newPassword: draft.newPassword.trim() || undefined,
      });
      if (res.staff) onStaffUpsert(res.staff);
      onToast(`Updated ${draft.fullName || m.fullName} live.`);
      setEditingId(null);
      setDraft(null);
      void onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Update blocked.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-serif text-xl font-bold text-[#111111]">
            Leadership &amp; Staff Directory ({staff.length})
          </h3>
          <p className="text-xs text-neutral-500 mt-0.5">
            Each executive &amp; team member has a unique password, tracked skills, and server-enforced role boundaries.
          </p>
        </div>
        {(isCeo || canManageNonLead) && (
          <button
            type="button"
            onClick={() => setShowAdd((p) => !p)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#D65F24] hover:bg-[#B94E1A] text-white text-xs font-bold cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span>Add Team Member</span>
          </button>
        )}
      </div>

      {showAdd && (isCeo || canManageNonLead) && (
        <form onSubmit={handleCreate} className="rounded-2xl bg-white border border-neutral-200 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold text-[#111111]">
              {isCeo
                ? 'Add Leadership or Team Member (CEO Full Authority)'
                : 'Add Team Member (HR / Authorized Non-Leadership Access)'}
            </div>
            <span className="text-[11px] text-neutral-500">
              {isCeo
                ? 'CEO permissions remain permanently locked.'
                : 'Can add Developer, Designer, or Team Member. CEO & Leadership roles remain CEO-only.'}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              placeholder="Username"
              value={newUser.username}
              onChange={(e) => setNewUser({ ...newUser, username: e.target.value })}
              className="h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs font-mono"
            />
            <input
              type="text"
              required
              placeholder="Full Name"
              value={newUser.fullName}
              onChange={(e) => setNewUser({ ...newUser, fullName: e.target.value })}
              className="h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs"
            />
            <select
              value={newUser.roleCode}
              onChange={(e) => setNewUser({ ...newUser, roleCode: e.target.value as ExecutiveRoleCode })}
              className="h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs font-semibold"
            >
              {(isCeo ? ALL_ROLES.filter((r) => r.code !== 'CEO') : ALL_ROLES.filter((r) => !r.isLeadership)).map((r) => (
                <option key={r.code} value={r.code}>
                  {r.label}
                </option>
              ))}
            </select>
            <input
              type="text"
              placeholder="Title (e.g. Full-Stack Dev)"
              value={newUser.title}
              onChange={(e) => setNewUser({ ...newUser, title: e.target.value })}
              className="h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs"
            />
            <input
              type="text"
              placeholder="Skills (comma-separated)"
              value={newUser.skills}
              onChange={(e) => setNewUser({ ...newUser, skills: e.target.value })}
              className="h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs"
            />
            <input
              type="password"
              required
              minLength={8}
              placeholder="Unique Password (8+ chars)"
              value={newUser.password}
              onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
              className="h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#111111] hover:bg-[#D65F24] text-white text-xs font-bold cursor-pointer"
          >
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UserPlus className="w-3.5 h-3.5" />}
            <span>{busy ? 'Creating...' : 'Create Account'}</span>
          </button>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {staff.map((m) => {
          const isSelf = m.id === session.user.id;
          const isEditing = editingId === m.id && draft !== null;
          const canEditProfileMeta = isCeo || (canManageNonLead && !m.isLeadership);
          return (
            <div
              key={m.id}
              className={`rounded-2xl bg-white border p-5 space-y-3 ${
                isEditing ? 'border-[#D65F24] ring-1 ring-[#D65F24]/20' : 'border-neutral-200'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-serif text-lg font-bold text-[#111111]">{m.fullName}</span>
                    <span
                      className={`px-2 py-0.5 rounded-md font-mono text-[10px] font-bold ${
                        m.roleCode === 'CEO'
                          ? 'bg-[#D65F24] text-white'
                          : m.isLeadership
                          ? 'bg-[#111111] text-white'
                          : 'bg-neutral-100 text-neutral-700'
                      }`}
                    >
                      {m.roleCode}
                    </span>
                    {isSelf && (
                      <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                        YOU
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-neutral-600 mt-0.5">{m.title} · {m.department}</div>
                  <div className="text-[11px] font-mono text-neutral-400">@{m.username}</div>
                </div>

                {canEditMember(m) && !isEditing && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(m.id);
                      setDraft({
                        fullName: m.fullName,
                        title: m.title,
                        roleCode: m.roleCode,
                        skills: m.skills.join(', '),
                        compensationNote: m.compensationNote || '',
                        newPassword: '',
                      });
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-neutral-200 hover:border-[#D65F24] text-neutral-700 hover:text-[#D65F24] text-[11px] font-semibold cursor-pointer"
                    title="Edit profile & skills"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>
                )}
              </div>

              {!isEditing ? (
                <>
                  <div className="flex flex-wrap gap-1.5">
                    {m.skills.map((s) => (
                      <span key={s} className="px-2 py-0.5 rounded-md bg-[#F8F7F5] border border-neutral-200 text-[11px] text-neutral-700">
                        {s}
                      </span>
                    ))}
                  </div>
                  {m.compensationNote && (
                    <div className="text-[11px] text-neutral-500 pt-2 border-t border-neutral-100">
                      Compensation: <strong className="text-[#111111]">{m.compensationNote}</strong>
                    </div>
                  )}
                </>
              ) : (
                <div className="space-y-2.5 pt-3 border-t border-neutral-100">
                  {canEditProfileMeta && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] font-bold text-neutral-500 mb-0.5">Full Name</label>
                        <input
                          type="text"
                          value={draft.fullName}
                          onChange={(e) => setDraft({ ...draft, fullName: e.target.value })}
                          className="w-full h-9 px-3 rounded-lg bg-[#F8F7F5] border border-neutral-300 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-neutral-500 mb-0.5">Job Title</label>
                        <input
                          type="text"
                          value={draft.title}
                          onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                          className="w-full h-9 px-3 rounded-lg bg-[#F8F7F5] border border-neutral-300 text-xs"
                        />
                      </div>
                    </div>
                  )}
                  {!isSelf && canEditProfileMeta && (
                    <div>
                      <label className="block text-[10px] font-bold text-neutral-500 mb-0.5">Role</label>
                      <select
                        value={draft.roleCode}
                        onChange={(e) => setDraft({ ...draft, roleCode: e.target.value as ExecutiveRoleCode })}
                        className="w-full h-9 px-3 rounded-lg bg-[#F8F7F5] border border-neutral-300 text-xs font-semibold"
                      >
                        {(isCeo ? ALL_ROLES.filter((r) => r.code !== 'CEO') : ALL_ROLES.filter((r) => !r.isLeadership)).map((r) => (
                          <option key={r.code} value={r.code}>
                            {r.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div>
                    <label className="block text-[10px] font-bold text-neutral-500 mb-0.5">Skills (comma-separated)</label>
                    <input
                      type="text"
                      value={draft.skills}
                      onChange={(e) => setDraft({ ...draft, skills: e.target.value })}
                      placeholder="React, Node.js, Finance..."
                      className="w-full h-9 px-3 rounded-lg bg-[#F8F7F5] border border-neutral-300 text-xs"
                    />
                  </div>
                  {canEditComp && (
                    <div>
                      <label className="block text-[10px] font-bold text-neutral-500 mb-0.5">Compensation Note</label>
                      <input
                        type="text"
                        value={draft.compensationNote}
                        onChange={(e) => setDraft({ ...draft, compensationNote: e.target.value })}
                        placeholder="Monthly package / equity note"
                        className="w-full h-9 px-3 rounded-lg bg-[#F8F7F5] border border-neutral-300 text-xs"
                      />
                    </div>
                  )}
                  {!isSelf && canEditProfileMeta && (
                    <div>
                      <label className="block text-[10px] font-bold text-neutral-500 mb-0.5">Reset Password (optional)</label>
                      <input
                        type="password"
                        value={draft.newPassword}
                        onChange={(e) => setDraft({ ...draft, newPassword: e.target.value })}
                        placeholder="Min 8 characters to reset password"
                        className="w-full h-9 px-3 rounded-lg bg-[#F8F7F5] border border-neutral-300 text-xs"
                      />
                    </div>
                  )}
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleSaveEdit(m)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D65F24] hover:bg-[#B94E1A] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                    >
                      {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                      <span>{busy ? 'Updating...' : 'Update Member'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(null);
                        setDraft(null);
                      }}
                      className="px-3.5 py-2 rounded-xl border border-neutral-300 text-xs font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

const AUDIT_ALLOWED_ROLES: ReadonlySet<ExecutiveRoleCode> = new Set(['CEO', 'CTO', 'CFO', 'COO']);

// =============================================================================
// 5. SECURITY & AUDIT LOGS (Strictly CEO, CTO, CFO & COO Only)
// =============================================================================
function generateStrongPassword(length = 14): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '@#$%&*!?';
  const all = upper + lower + digits + symbols;
  const bytes = new Uint32Array(length);
  window.crypto.getRandomValues(bytes);
  const chars = [
    upper[bytes[0] % upper.length],
    lower[bytes[1] % lower.length],
    digits[bytes[2] % digits.length],
    symbols[bytes[3] % symbols.length],
  ];
  for (let i = 4; i < length; i++) {
    chars.push(all[bytes[i] % all.length]);
  }
  // Fisher-Yates shuffle using crypto values
  const shuffleBytes = new Uint32Array(chars.length);
  window.crypto.getRandomValues(shuffleBytes);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = shuffleBytes[i] % (i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join('');
}

export const SecurityAuditModule: React.FC<{
  session: ExecutiveSession;
  staff: SafeStaffAccount[];
  auditLogs: AuditLogEntry[];
  onTokenRotated: (token: string, expiresAt: number) => void;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}> = ({ session, staff, auditLogs, onTokenRotated, onToast }) => {
  const canViewAudit = AUDIT_ALLOWED_ROLES.has(session.user.roleCode);
  const isCeo = session.user.roleCode === 'CEO';
  const isCto = session.user.roleCode === 'CTO';
  const canBulkRotate = isCeo || isCto;
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [auditSearch, setAuditSearch] = useState('');
  const [busy, setBusy] = useState(false);

  // CEO & CTO Bulk Password Rotation state (CEO account strictly locked for CTO)
  const [bulkDrafts, setBulkDrafts] = useState<Record<string, string>>({});
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [bulkSaving, setBulkSaving] = useState(false);
  const [handoverList, setHandoverList] = useState<
    Array<{ fullName: string; roleCode: string; username: string; password: string }>
  >([]);

  const activeAccounts = useMemo(
    () =>
      [...staff]
        .filter((m) => m.status === 'active')
        .sort((a, b) => a.seniorityRank - b.seniorityRank || a.fullName.localeCompare(b.fullName)),
    [staff]
  );

  const rotatableAccounts = useMemo(
    () => activeAccounts.filter((m) => isCeo || m.roleCode !== 'CEO'),
    [activeAccounts, isCeo]
  );

  const filledBulkCount = useMemo(
    () => rotatableAccounts.filter((m) => (bulkDrafts[m.id] || '').trim().length > 0).length,
    [rotatableAccounts, bulkDrafts]
  );

  const filteredLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter(
      (l) =>
        l.actor_name.toLowerCase().includes(q) ||
        l.actor_role.toLowerCase().includes(q) ||
        l.action.toLowerCase().includes(q) ||
        l.target_summary.toLowerCase().includes(q)
    );
  }, [auditLogs, auditSearch]);

  const handleChangePwd = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await adminApi.changePassword(session.token, currentPassword, newPassword);
      onTokenRotated(res.token, res.expiresAt);
      setCurrentPassword('');
      setNewPassword('');
      onToast(res.message);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to change password.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateAll = () => {
    const next: Record<string, string> = {};
    const nextReveal: Record<string, boolean> = {};
    for (const member of rotatableAccounts) {
      next[member.id] = generateStrongPassword(14);
      nextReveal[member.id] = true;
    }
    setBulkDrafts(next);
    setRevealedIds(nextReveal);
    onToast(
      `Generated unique 14-character passwords for ${rotatableAccounts.length} team account(s)${
        !isCeo ? ' (CEO account protected)' : ''
      }. Review and click Save.`
    );
  };

  const handleBulkSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const updates = rotatableAccounts
      .map((m) => ({
        member: m,
        staffId: m.id,
        newPassword: (bulkDrafts[m.id] || '').trim(),
      }))
      .filter((u) => u.newPassword.length > 0);

    if (updates.length === 0) {
      onToast('Enter or generate at least one new password first.', 'error');
      return;
    }

    const tooShort = updates.find((u) => u.newPassword.length < 8);
    if (tooShort) {
      onToast(`${tooShort.member.fullName}'s password must be at least 8 characters.`, 'error');
      return;
    }

    setBulkSaving(true);
    try {
      const res = await adminApi.bulkResetPasswords(
        session.token,
        updates.map((u) => ({ staffId: u.staffId, newPassword: u.newPassword }))
      );
      if (res.token && res.expiresAt) {
        onTokenRotated(res.token, res.expiresAt);
      }
      setHandoverList(
        updates.map((u) => ({
          fullName: u.member.fullName,
          roleCode: u.member.roleCode,
          username: u.member.username,
          password: u.newPassword,
        }))
      );
      setBulkDrafts({});
      setRevealedIds({});
      onToast(res.message);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to update passwords.', 'error');
    } finally {
      setBulkSaving(false);
    }
  };

  const formatHandoverText = () => {
    const lines = [
      'DEVELOPERS STUDIO — UPDATED EXECUTIVE & EMPLOYEE CREDENTIALS',
      `Generated on: ${new Date().toLocaleString('en-IN')}`,
      'Keep this private and share each credential only with its owner.',
      '------------------------------------------------------------',
      ...handoverList.map(
        (h) => `${h.roleCode} | ${h.fullName} | Login: ${h.username} (or ${h.roleCode}) | Password: ${h.password}`
      ),
    ];
    return lines.join('\n');
  };

  const handleCopyHandover = async () => {
    try {
      await navigator.clipboard.writeText(formatHandoverText());
      onToast('Copied updated credentials sheet to clipboard.');
    } catch {
      onToast('Could not copy automatically — use Download .txt instead.', 'error');
    }
  };

  const handleDownloadHandover = () => {
    const blob = new Blob([formatHandoverText()], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `developers-studio-passwords-${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 2500);
    onToast('Downloaded private credentials file to your device.');
  };

  if (!canViewAudit) {
    return (
      <div className="rounded-2xl bg-amber-50 border border-amber-200 p-5 flex items-center gap-3 text-xs text-amber-900">
        <AlertTriangle className="w-5 h-5 shrink-0" />
        <span>Security &amp; Audit Logs are strictly restricted to CEO, CTO, CFO, and COO.</span>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* CEO & CTO Bulk Password Rotation (CEO Account Strictly Locked for CTO) */}
      {canBulkRotate && (
        <form onSubmit={handleBulkSave} className="rounded-2xl bg-white border border-neutral-200 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-sm font-bold text-[#111111]">
                <ShieldCheck className="w-4 h-4 text-[#D65F24]" />
                <span>
                  {isCeo
                    ? "Update Everyone's Passwords (CEO Vault Rotation)"
                    : 'Team Password Rotation (CTO Access · CEO Protected)'}
                </span>
              </div>
              <p className="text-xs text-neutral-500 mt-0.5">
                {isCeo
                  ? 'Set new unique passwords for all executives & employees at once. Saved securely as salted hashes on the server & synced to Cloud Vault; old sessions are signed out automatically.'
                  : 'Rotate passwords for team members and executives. The CEO account is strictly protected and can only be changed by the CEO.'}
              </p>
            </div>
            <button
              type="button"
              onClick={handleGenerateAll}
              className="self-start sm:self-auto inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F8F7F5] hover:bg-neutral-200/80 border border-neutral-300 text-xs font-bold text-[#111111] cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5 text-[#D65F24]" />
              <span>{isCeo ? 'Auto-Generate All' : 'Auto-Generate Team'}</span>
            </button>
          </div>

          <div className="divide-y divide-neutral-100 border border-neutral-200 rounded-xl overflow-hidden">
            {activeAccounts.map((member) => {
              const isLockedCeo = !isCeo && member.roleCode === 'CEO';
              const val = bulkDrafts[member.id] || '';
              const shown = Boolean(revealedIds[member.id]);
              return (
                <div
                  key={member.id}
                  className={`p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                    isLockedCeo ? 'bg-neutral-50' : 'bg-white hover:bg-[#FAF9F7]'
                  }`}
                >
                  <div className="min-w-0 sm:w-56 shrink-0">
                    <div className="text-xs font-bold text-[#111111] truncate">
                      {member.fullName}{' '}
                      {member.id === session.user.id && (
                        <span className="text-[10px] font-semibold text-[#D65F24]">(You)</span>
                      )}
                    </div>
                    <div className="text-[11px] font-mono text-neutral-500 truncate">
                      {member.roleCode} · @{member.username}
                    </div>
                  </div>

                  {isLockedCeo ? (
                    <div className="flex-1 flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-[11px] font-semibold text-amber-900">
                      <span className="inline-flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                        Protected CEO Account — Only the CEO can change this password
                      </span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 flex-1">
                      <div className="relative flex-1">
                        <input
                          type={shown ? 'text' : 'password'}
                          value={val}
                          onChange={(e) =>
                            setBulkDrafts((prev) => ({ ...prev, [member.id]: e.target.value }))
                          }
                          placeholder="Leave blank to keep current, or type new 8+ char password..."
                          maxLength={128}
                          className="w-full h-9 pl-3 pr-9 rounded-lg bg-[#F8F7F5] border border-neutral-300 text-xs font-mono focus:border-[#D65F24] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setRevealedIds((prev) => ({ ...prev, [member.id]: !prev[member.id] }))
                          }
                          aria-label={shown ? 'Hide password' : 'Show password'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-[#111111] cursor-pointer"
                        >
                          {shown ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setBulkDrafts((prev) => ({ ...prev, [member.id]: generateStrongPassword(14) }));
                          setRevealedIds((prev) => ({ ...prev, [member.id]: true }));
                        }}
                        className="h-9 px-2.5 rounded-lg bg-[#F8F7F5] hover:bg-neutral-200 border border-neutral-300 text-[11px] font-semibold text-[#111111] cursor-pointer whitespace-nowrap"
                      >
                        Generate
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-neutral-500">
              {filledBulkCount > 0
                ? `${filledBulkCount} of ${rotatableAccounts.length} eligible account(s) queued for password update`
                : 'Type passwords manually or click Auto-Generate'}
            </span>
            <button
              type="submit"
              disabled={bulkSaving || filledBulkCount === 0}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#D65F24] hover:bg-[#B94E1A] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {bulkSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>
                {bulkSaving
                  ? 'Updating Server & Cloud...'
                  : `Save ${filledBulkCount > 0 ? filledBulkCount : 'All'} Updated Password${filledBulkCount === 1 ? '' : 's'}`}
              </span>
            </button>
          </div>

          {/* One-Time Client-Side Handover Sheet After Successful Update */}
          {handoverList.length > 0 && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-emerald-900">
                    Passwords Updated! Save or Copy This One-Time Handover List Now
                  </div>
                  <div className="text-[11px] text-emerald-800">
                    For security, plaintext passwords are never stored on the server and will disappear once you close this box.
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleCopyHandover()}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-emerald-300 hover:bg-emerald-100 text-xs font-bold text-emerald-900 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" /> Copy All
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadHandover}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-xs font-bold text-white cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" /> Download .txt
                  </button>
                  <button
                    type="button"
                    onClick={() => setHandoverList([])}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-emerald-900 hover:bg-emerald-100 cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              </div>

              <div className="bg-white rounded-lg border border-emerald-200 divide-y divide-emerald-100 text-xs font-mono">
                {handoverList.map((item) => (
                  <div key={item.username} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[#111111]">
                      {item.roleCode} · {item.fullName} (@{item.username})
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="text-emerald-800 font-bold select-all">{item.password}</span>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(item.password);
                            onToast(`Copied ${item.roleCode} password to clipboard.`);
                          } catch {
                            onToast('Copy failed — highlight and copy manually.', 'error');
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-[11px] font-sans font-semibold text-emerald-900 cursor-pointer"
                      >
                        <Copy className="w-3 h-3" /> Copy
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </form>
      )}

      <form onSubmit={handleChangePwd} className="rounded-2xl bg-white border border-neutral-200 p-5 space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-[#111111]">
          <KeyRound className="w-4 h-4 text-[#D65F24]" />
          <span>Rotate Personal Password</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input
            type="password"
            required
            placeholder="Current Password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            className="h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs"
          />
          <input
            type="password"
            required
            minLength={8}
            placeholder="New Password (8+ chars)"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs"
          />
        </div>
        <button
          type="submit"
          disabled={busy}
          className="px-4 py-2 rounded-xl bg-[#111111] hover:bg-[#D65F24] text-white text-xs font-bold cursor-pointer"
        >
          {busy ? 'Updating...' : 'Update Password'}
        </button>
      </form>

      <div className="rounded-2xl bg-white border border-neutral-200 overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-neutral-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
          <div>
            <div className="flex items-center gap-2 text-sm font-bold text-[#111111]">
              <History className="w-4 h-4 text-[#D65F24] shrink-0" />
              <span>Real-Time Security &amp; Activity Audit Trail ({filteredLogs.length})</span>
            </div>
            <p className="text-[11px] text-neutral-500 mt-0.5">
              Visible exclusively to CEO, CTO, CFO, and COO · Streams live on every action.
            </p>
          </div>
          <div className="relative w-full sm:w-auto sm:min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={auditSearch}
              onChange={(e) => setAuditSearch(e.target.value)}
              placeholder="Filter actor, role, action..."
              className="w-full h-10 sm:h-9 pl-8 pr-3 rounded-xl bg-[#F8F7F5] border border-neutral-200 text-xs focus:border-[#D65F24] focus:outline-none"
            />
          </div>
        </div>

        {/* Mobile Audit Cards (< md) */}
        <div className="md:hidden divide-y divide-neutral-100">
          {filteredLogs.length === 0 ? (
            <div className="px-4 py-6 text-center text-xs text-neutral-500">
              No matching audit records found.
            </div>
          ) : (
            filteredLogs.map((l) => (
              <div key={`mob-audit-${l.id}`} className="p-3.5 space-y-1 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-[#D65F24] truncate">{l.action}</span>
                  <span className="font-mono text-[10px] text-neutral-400 shrink-0">
                    {new Date(l.created_at).toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="text-neutral-800">
                  <strong>{l.actor_name}</strong>{' '}
                  <span className="text-neutral-500">({l.actor_role})</span>
                </div>
                <div className="text-neutral-600 leading-relaxed">{l.target_summary}</div>
              </div>
            ))
          )}
        </div>

        {/* Desktop Audit Table (md+) */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8F7F5] text-neutral-500">
              <tr>
                <th className="px-4 py-2.5 font-bold">Time</th>
                <th className="px-4 py-2.5 font-bold">Actor</th>
                <th className="px-4 py-2.5 font-bold">Action</th>
                <th className="px-4 py-2.5 font-bold">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-6 text-center text-neutral-500">
                    No matching audit records found.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((l) => (
                  <tr key={l.id}>
                    <td className="px-4 py-2.5 font-mono text-neutral-500 whitespace-nowrap">
                      {new Date(l.created_at).toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <strong>{l.actor_name}</strong> ({l.actor_role})
                    </td>
                    <td className="px-4 py-2.5 font-mono font-bold text-[#D65F24]">{l.action}</td>
                    <td className="px-4 py-2.5 text-neutral-700">{l.target_summary}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export { Users };
