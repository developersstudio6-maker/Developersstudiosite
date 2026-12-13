import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  X,
  LogOut,
  FileText,
  BarChart3,
  FolderPlus,
  CheckCircle2,
  Trash2,
  ShieldCheck,
  Loader2,
  Plus,
  MessageSquareQuote,
} from 'lucide-react';
import {
  auth,
  isStudioAdmin,
  type CustomProjectRecord,
  type InquiryRecord,
  type InquiryStatus,
  type SiteStatsRecord,
  type TestimonialRecord,
} from '../lib/firebase';
import { siteApi } from '../lib/siteApi';

interface StudioPortalDrawerProps {
  open: boolean;
  authReady: boolean;
  initialTab?: 'quotes' | 'leads' | 'stats' | 'content';
  user: User | null;
  isAdmin: boolean;
  siteStats: SiteStatsRecord | null;
  customProjects: CustomProjectRecord[];
  onClose: () => void;
  onSignOut: () => Promise<void>;
  onRefreshPublicData: () => Promise<void>;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}

const STATUS_LABELS: Record<InquiryStatus, string> = {
  new: 'New Request',
  reviewing: 'Under Review',
  proposal_sent: 'Proposal Sent',
  in_progress: 'In Development',
  completed: 'Completed',
};

export const StudioPortalDrawer: React.FC<StudioPortalDrawerProps> = ({
  open,
  authReady,
  initialTab = 'quotes',
  user,
  isAdmin,
  siteStats,
  customProjects,
  onClose,
  onSignOut,
  onRefreshPublicData,
  onToast,
}) => {
  const [tab, setTab] = useState<'quotes' | 'leads' | 'stats' | 'content'>(initialTab);
  const [myQuotes, setMyQuotes] = useState<InquiryRecord[]>([]);
  const [allLeads, setAllLeads] = useState<InquiryRecord[]>([]);
  const [allReviews, setAllReviews] = useState<TestimonialRecord[]>([]);
  const [loading, setLoading] = useState(false);

  // Editable admin state for leads
  const [leadEdits, setLeadEdits] = useState<
    Record<string, { status: InquiryStatus; adminNote: string }>
  >({});

  // Editable admin state for stats
  const [websitesCount, setWebsitesCount] = useState(0);
  const [gamesCount, setGamesCount] = useState(0);
  const [iotCount, setIotCount] = useState(0);
  const [appsCount, setAppsCount] = useState(0);
  const [statsNote, setStatsNote] = useState('');
  const [savingStats, setSavingStats] = useState(false);

  // New portfolio project form (Admin)
  const [projTitle, setProjTitle] = useState('');
  const [projCategory, setProjCategory] = useState<'Web' | 'Games' | 'IoT' | 'Mobile' | 'AI'>('Web');
  const [projSummary, setProjSummary] = useState('');
  const [projTech, setProjTech] = useState('React, TypeScript, Firebase');
  const [projHighlights, setProjHighlights] = useState('');
  const [projUrl, setProjUrl] = useState('');
  const [savingProject, setSavingProject] = useState(false);

  useEffect(() => {
    if (open) {
      setTab(isAdmin && initialTab !== 'quotes' ? initialTab : initialTab === 'quotes' ? 'quotes' : 'quotes');
    }
  }, [open, initialTab, isAdmin]);

  useEffect(() => {
    if (siteStats) {
      setWebsitesCount(siteStats.websitesDelivered || 0);
      setGamesCount(siteStats.gamesDeveloped || 0);
      setIotCount(siteStats.iotProjects || 0);
      setAppsCount(siteStats.appsDeveloped || 0);
      setStatsNote(siteStats.note || '');
    }
  }, [siteStats]);

  const loadPortalData = async (isCancelled?: () => boolean) => {
    const liveUser = auth.currentUser;
    if (!authReady || !user || !liveUser || liveUser.uid !== user.uid || !liveUser.emailVerified) {
      setMyQuotes([]);
      setAllLeads([]);
      setAllReviews([]);
      return;
    }

    setLoading(true);
    try {
      await liveUser.getIdToken();
      if (isCancelled?.() || !auth.currentUser || auth.currentUser.uid !== user.uid) return;

      const mine = await siteApi.getMyInquiries(liveUser);
      if (isCancelled?.() || !auth.currentUser) return;
      setMyQuotes(mine);

      if (isAdmin && isStudioAdmin(auth.currentUser)) {
        const cms = await siteApi.getCmsOverview({ firebaseUser: liveUser });
        if (isCancelled?.() || !auth.currentUser) return;
        setAllLeads(cms.inquiries);
        setAllReviews(cms.testimonials);
        const editMap: Record<string, { status: InquiryStatus; adminNote: string }> = {};
        for (const l of cms.inquiries) {
          editMap[l.id] = { status: l.status, adminNote: l.adminNote || '' };
        }
        setLeadEdits(editMap);
      } else {
        setAllLeads([]);
        setAllReviews([]);
      }
    } catch (err) {
      if (!isCancelled?.() && auth.currentUser) {
        onToast(err instanceof Error ? err.message : 'Unable to load portal records.', 'error');
      }
    } finally {
      if (!isCancelled?.()) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    let cancelled = false;
    if (open && authReady && user && auth.currentUser?.uid === user.uid) {
      loadPortalData(() => cancelled);
    } else if (!user) {
      setMyQuotes([]);
      setAllLeads([]);
      setAllReviews([]);
    }
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, authReady, user?.uid, isAdmin]);

  if (!open || !user) return null;

  const handleSaveLead = async (leadId: string) => {
    const edit = leadEdits[leadId];
    if (!edit) return;
    try {
      await siteApi.updateInquiryStatus(leadId, edit.status, edit.adminNote, { firebaseUser: user });
      onToast('Client lead status updated live across Server & Portal.');
      await loadPortalData();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not update lead.', 'error');
    }
  };

  const handleSaveStats = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingStats(true);
    try {
      await siteApi.updateSiteStats(
        {
          websitesDelivered: Number(websitesCount) || 0,
          gamesDeveloped: Number(gamesCount) || 0,
          iotProjects: Number(iotCount) || 0,
          appsDeveloped: Number(appsCount) || 0,
          note: statsNote,
        },
        { firebaseUser: user }
      );
      await onRefreshPublicData();
      onToast('Verified studio counters updated live across the site.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to save counters.', 'error');
    } finally {
      setSavingStats(false);
    }
  };

  const handleAddProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (projTitle.trim().length < 2 || projSummary.trim().length < 10) {
      onToast('Enter a project title and a summary of at least 10 characters.', 'error');
      return;
    }
    setSavingProject(true);
    try {
      await siteApi.publishProject(
        {
          title: projTitle,
          category: projCategory,
          summary: projSummary,
          highlights: projHighlights
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean),
          technologies: projTech
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          liveUrl: projUrl,
          featured: true,
        },
        { firebaseUser: user }
      );
      setProjTitle('');
      setProjSummary('');
      setProjHighlights('');
      setProjUrl('');
      await onRefreshPublicData();
      onToast('Portfolio project published live to the showcase.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not publish project.', 'error');
    } finally {
      setSavingProject(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="DEVELOPERS STUDIO Portal"
      className="fixed inset-0 z-50 bg-black/60 flex justify-end"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-white h-[100dvh] overflow-y-auto shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Portal Header */}
        <div className="sticky top-0 z-10 bg-white border-b border-neutral-200 px-4 sm:px-6 py-3.5 sm:py-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#D65F24]">
              {isAdmin && <ShieldCheck className="w-4 h-4 shrink-0" />}
              <span className="truncate">{isAdmin ? 'Team Admin Portal' : 'Client Quote Portal'}</span>
            </div>
            <div className="text-sm sm:text-base font-bold text-[#111111] truncate">
              {user.displayName || user.email}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={async () => {
                onClose();
                await onSignOut();
              }}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-neutral-200 hover:bg-neutral-50 text-xs font-semibold text-neutral-700 cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close portal"
              className="w-10 h-10 rounded-xl hover:bg-neutral-100 flex items-center justify-center text-neutral-600 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs (single-row horizontal swipe on mobile) */}
        <div className="px-4 sm:px-6 pt-3.5 pb-3 border-b border-neutral-100 flex items-center gap-2 overflow-x-auto no-scrollbar bg-[#F8F7F5] shrink-0">
          <button
            type="button"
            onClick={() => setTab('quotes')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
              tab === 'quotes'
                ? 'bg-[#111111] text-white'
                : 'bg-white border border-neutral-200 text-neutral-700'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            My Quotes ({myQuotes.length})
          </button>

          {isAdmin && (
            <>
              <button
                type="button"
                onClick={() => setTab('leads')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                  tab === 'leads'
                    ? 'bg-[#D65F24] text-white'
                    : 'bg-white border border-neutral-200 text-neutral-700'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                All Leads ({allLeads.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('stats')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                  tab === 'stats'
                    ? 'bg-[#D65F24] text-white'
                    : 'bg-white border border-neutral-200 text-neutral-700'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" />
                Verified Stats
              </button>
              <button
                type="button"
                onClick={() => setTab('content')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                  tab === 'content'
                    ? 'bg-[#D65F24] text-white'
                    : 'bg-white border border-neutral-200 text-neutral-700'
                }`}
              >
                <FolderPlus className="w-3.5 h-3.5" />
                Projects &amp; Reviews
              </button>
            </>
          )}
        </div>

        {/* Body */}
        <div className="p-6 flex-1 space-y-6">
          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-sm text-[#777777]">
              <Loader2 className="w-4 h-4 animate-spin text-[#D65F24]" />
              <span>Syncing live with server...</span>
            </div>
          ) : tab === 'quotes' ? (
            <div className="space-y-4">
              <div>
                <h3 className="font-serif text-xl font-bold text-[#111111]">
                  Your Submitted Project Inquiries
                </h3>
                <p className="text-xs text-[#777777] mt-0.5">
                  Track status updates and notes directly from the DEVELOPERS STUDIO team.
                </p>
              </div>

              {myQuotes.length === 0 ? (
                <div className="p-6 rounded-2xl bg-[#F8F7F5] border border-neutral-200 text-sm text-[#525252]">
                  You have not submitted any project quotes yet. Use the Contact form on the page to start a tracked inquiry.
                </div>
              ) : (
                myQuotes.map((q) => (
                  <div
                    key={q.id}
                    className="p-5 rounded-2xl bg-[#F8F7F5] border border-neutral-200 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-sm font-bold text-[#111111]">{q.serviceType}</div>
                      <span className="text-xs font-mono font-semibold text-[#D65F24]">
                        Status: {STATUS_LABELS[q.status]}
                      </span>
                    </div>
                    <div className="text-xs text-[#777777]">
                      Budget: {q.budget} · Phone: {q.phone}
                    </div>
                    <p className="text-sm text-[#525252] leading-relaxed">{q.description}</p>
                    {q.adminNote && (
                      <div className="p-3 rounded-xl bg-white border border-neutral-200 text-xs text-[#171717]">
                        <strong className="text-[#D65F24]">Studio Response: </strong>
                        {q.adminNote}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          ) : tab === 'leads' && isAdmin ? (
            <div className="space-y-4">
              <h3 className="font-serif text-xl font-bold text-[#111111]">
                Incoming Client Project Leads
              </h3>
              {allLeads.length === 0 ? (
                <div className="p-6 rounded-2xl bg-[#F8F7F5] border border-neutral-200 text-sm text-[#525252]">
                  No inquiries submitted yet.
                </div>
              ) : (
                allLeads.map((lead) => {
                  const edit = leadEdits[lead.id] || {
                    status: lead.status,
                    adminNote: lead.adminNote || '',
                  };
                  return (
                    <div
                      key={lead.id}
                      className="p-5 rounded-2xl bg-[#F8F7F5] border border-neutral-200 space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="text-sm font-bold text-[#111111]">
                            {lead.fullName} · {lead.serviceType}
                          </div>
                          <div className="text-xs text-[#777777]">
                            {lead.email} · {lead.phone} · {lead.budget}
                          </div>
                        </div>
                      </div>
                      <p className="text-sm text-[#525252]">{lead.description}</p>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-neutral-200">
                        <select
                          value={edit.status}
                          onChange={(e) =>
                            setLeadEdits((prev) => ({
                              ...prev,
                              [lead.id]: { ...edit, status: e.target.value as InquiryStatus },
                            }))
                          }
                          className="h-10 px-3 rounded-xl bg-white border border-neutral-300 text-xs font-semibold"
                        >
                          {(Object.keys(STATUS_LABELS) as InquiryStatus[]).map((st) => (
                            <option key={st} value={st}>
                              {STATUS_LABELS[st]}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={edit.adminNote}
                          maxLength={500}
                          onChange={(e) =>
                            setLeadEdits((prev) => ({
                              ...prev,
                              [lead.id]: { ...edit, adminNote: e.target.value },
                            }))
                          }
                          placeholder="Response note visible to client..."
                          className="sm:col-span-2 h-10 px-3 rounded-xl bg-white border border-neutral-300 text-xs"
                        />
                      </div>
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => handleSaveLead(lead.id)}
                          className="px-4 py-2 rounded-lg bg-[#111111] hover:bg-[#D65F24] text-white text-xs font-semibold cursor-pointer"
                        >
                          Save Update
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          ) : tab === 'stats' && isAdmin ? (
            <form onSubmit={handleSaveStats} className="space-y-4">
              <div>
                <h3 className="font-serif text-xl font-bold text-[#111111]">
                  Edit Verified Agency Counters
                </h3>
                <p className="text-xs text-[#777777] mt-0.5">
                  Set real verified delivery totals. Setting a value to 0 keeps it labeled as Custom until verified.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold mb-1">Websites Delivered</label>
                  <input
                    type="number"
                    min={0}
                    max={100000}
                    value={websitesCount}
                    onChange={(e) => setWebsitesCount(Number(e.target.value))}
                    className="w-full h-11 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Games Developed</label>
                  <input
                    type="number"
                    min={0}
                    max={100000}
                    value={gamesCount}
                    onChange={(e) => setGamesCount(Number(e.target.value))}
                    className="w-full h-11 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">IoT Projects</label>
                  <input
                    type="number"
                    min={0}
                    max={100000}
                    value={iotCount}
                    onChange={(e) => setIotCount(Number(e.target.value))}
                    className="w-full h-11 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Apps Developed</label>
                  <input
                    type="number"
                    min={0}
                    max={100000}
                    value={appsCount}
                    onChange={(e) => setAppsCount(Number(e.target.value))}
                    className="w-full h-11 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 font-mono text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Verification Footnote</label>
                <input
                  type="text"
                  maxLength={200}
                  value={statsNote}
                  onChange={(e) => setStatsNote(e.target.value)}
                  placeholder="e.g., Verified studio project deliveries updated December 2026."
                  className="w-full h-11 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={savingStats}
                className="px-5 py-2.5 rounded-xl bg-[#D65F24] hover:bg-[#B94E1A] text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                {savingStats ? 'Saving...' : 'Publish Verified Counters'}
              </button>
            </form>
          ) : tab === 'content' && isAdmin ? (
            <div className="space-y-8">
              {/* Add Portfolio Project */}
              <form onSubmit={handleAddProject} className="space-y-3.5 pb-6 border-b border-neutral-200">
                <h3 className="font-serif text-xl font-bold text-[#111111] flex items-center gap-2">
                  <Plus className="w-5 h-5 text-[#D65F24]" />
                  Add Live Portfolio Project
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={projTitle}
                    onChange={(e) => setProjTitle(e.target.value)}
                    placeholder="Project Title"
                    className="h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-sm"
                  />
                  <select
                    value={projCategory}
                    onChange={(e) =>
                      setProjCategory(e.target.value as 'Web' | 'Games' | 'IoT' | 'Mobile' | 'AI')
                    }
                    className="h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-sm"
                  >
                    <option value="Web">Web</option>
                    <option value="Games">Games</option>
                    <option value="IoT">IoT</option>
                    <option value="Mobile">Mobile</option>
                    <option value="AI">AI</option>
                  </select>
                </div>
                <textarea
                  rows={2}
                  required
                  maxLength={800}
                  value={projSummary}
                  onChange={(e) => setProjSummary(e.target.value)}
                  placeholder="Concise project overview..."
                  className="w-full p-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-sm"
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={projTech}
                    onChange={(e) => setProjTech(e.target.value)}
                    placeholder="Technologies (comma-separated)"
                    className="h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-sm"
                  />
                  <input
                    type="url"
                    value={projUrl}
                    onChange={(e) => setProjUrl(e.target.value)}
                    placeholder="Live URL (https://...)"
                    className="h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-sm"
                  />
                </div>
                <textarea
                  rows={2}
                  value={projHighlights}
                  onChange={(e) => setProjHighlights(e.target.value)}
                  placeholder="Key highlights (one per line)"
                  className="w-full p-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-sm"
                />
                <button
                  type="submit"
                  disabled={savingProject}
                  className="px-5 py-2.5 rounded-xl bg-[#111111] hover:bg-[#D65F24] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {savingProject ? 'Publishing...' : 'Publish Project'}
                </button>
              </form>

              {/* Manage Custom Projects */}
              {customProjects.length > 0 && (
                <div className="space-y-2.5 pb-6 border-b border-neutral-200">
                  <h4 className="text-xs font-bold text-[#777777]">Published Custom Projects</h4>
                  {customProjects.map((cp) => (
                    <div
                      key={cp.id}
                      className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#F8F7F5] border border-neutral-200"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#111111] truncate">{cp.title}</div>
                        <div className="text-xs text-[#777777]">{cp.category}</div>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await siteApi.deleteProject(cp.id, { firebaseUser: user });
                          await onRefreshPublicData();
                          onToast('Project removed live.');
                        }}
                        className="p-2 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                        aria-label={`Delete ${cp.title}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Moderate Client Testimonials */}
              <div className="space-y-3">
                <h3 className="font-serif text-xl font-bold text-[#111111] flex items-center gap-2">
                  <MessageSquareQuote className="w-5 h-5 text-[#D65F24]" />
                  Client Testimonials Moderation ({allReviews.length})
                </h3>
                {allReviews.length === 0 ? (
                  <p className="text-xs text-[#777777]">No client reviews submitted yet.</p>
                ) : (
                  allReviews.map((rev) => (
                    <div
                      key={rev.id}
                      className="p-4 rounded-xl bg-[#F8F7F5] border border-neutral-200 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-sm font-bold text-[#111111]">
                          {rev.clientName} · {rev.projectCategory}
                        </div>
                        <span
                          className={`text-xs font-semibold ${
                            rev.verified ? 'text-[#008A3E]' : 'text-[#D65F24]'
                          }`}
                        >
                          {rev.verified ? 'Verified Live' : 'Pending Approval'}
                        </span>
                      </div>
                      <p className="text-xs text-[#525252]">{rev.feedback}</p>
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={async () => {
                            await siteApi.moderateTestimonial(rev.id, !rev.verified, { firebaseUser: user });
                            await loadPortalData();
                            await onRefreshPublicData();
                            onToast(rev.verified ? 'Review hidden from public.' : 'Review verified and published live!');
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-neutral-300 text-xs font-semibold text-[#111111] cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#00B050]" />
                          {rev.verified ? 'Unpublish' : 'Approve & Publish'}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await siteApi.deleteTestimonial(rev.id, { firebaseUser: user });
                            await loadPortalData();
                            await onRefreshPublicData();
                            onToast('Review deleted.');
                          }}
                          className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                          aria-label="Delete testimonial"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
};
