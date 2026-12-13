import React, { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  BarChart3,
  CheckCircle2,
  ExternalLink,
  FolderPlus,
  Globe,
  Image as ImageIcon,
  Loader2,
  MessageSquareQuote,
  RefreshCw,
  Save,
  Trash2,
  Trophy,
  Upload,
} from 'lucide-react';
import type { ExecutiveSession } from '../../lib/adminApi';
import type {
  CustomProjectRecord,
  GameId,
  LeaderboardRecord,
  SiteStatsRecord,
  TestimonialRecord,
} from '../../lib/firebase';
import { siteApi } from '../../lib/siteApi';
import { mediaApi } from '../../lib/mediaApi';

interface WebsiteCmsModuleProps {
  session: ExecutiveSession;
  firebaseUser: User | null;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}

const GAME_LABELS: Record<GameId, string> = {
  'velocity-drift': 'Velocity Drift 3D',
  'starforge-interceptor': 'Starforge Interceptor',
  'cyber-runner': 'Cyber Runner 3D',
};

export const WebsiteCmsModule: React.FC<WebsiteCmsModuleProps> = ({
  session,
  firebaseUser,
  onToast,
}) => {
  const [loading, setLoading] = useState(true);
  const [savingStats, setSavingStats] = useState(false);
  const [savingProject, setSavingProject] = useState(false);

  const [stats, setStats] = useState<SiteStatsRecord | null>(null);
  const [projects, setProjects] = useState<CustomProjectRecord[]>([]);
  const [testimonials, setTestimonials] = useState<TestimonialRecord[]>([]);
  const [leaderboards, setLeaderboards] = useState<Record<GameId, LeaderboardRecord[]>>({
    'velocity-drift': [],
    'starforge-interceptor': [],
    'cyber-runner': [],
  });

  // Editable stats state
  const [websitesDelivered, setWebsitesDelivered] = useState(0);
  const [gamesDeveloped, setGamesDeveloped] = useState(0);
  const [iotProjects, setIotProjects] = useState(0);
  const [appsDeveloped, setAppsDeveloped] = useState(0);
  const [statsNote, setStatsNote] = useState('');

  // New portfolio project state
  const [projTitle, setProjTitle] = useState('');
  const [projCategory, setProjCategory] = useState<'Web' | 'Games' | 'IoT' | 'Mobile' | 'AI'>('Web');
  const [projSummary, setProjSummary] = useState('');
  const [projTech, setProjTech] = useState('React, TypeScript, Node.js');
  const [projHighlights, setProjHighlights] = useState('');
  const [projUrl, setProjUrl] = useState('');
  const [projImageUrl, setProjImageUrl] = useState('');
  const [uploadingCover, setUploadingCover] = useState(false);

  const authCtx = {
    execToken: session.token,
    firebaseUser,
  };

  const loadCms = useCallback(async () => {
    setLoading(true);
    try {
      const overview = await siteApi.getCmsOverview({
        execToken: session.token,
        firebaseUser,
      });
      setStats(overview.stats);
      setWebsitesDelivered(overview.stats.websitesDelivered || 0);
      setGamesDeveloped(overview.stats.gamesDeveloped || 0);
      setIotProjects(overview.stats.iotProjects || 0);
      setAppsDeveloped(overview.stats.appsDeveloped || 0);
      setStatsNote(overview.stats.note || '');
      setProjects(overview.projects || []);
      setTestimonials(overview.testimonials || []);
      setLeaderboards(
        overview.leaderboards || {
          'velocity-drift': [],
          'starforge-interceptor': [],
          'cyber-runner': [],
        }
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to load Live Website CMS.', 'error');
    } finally {
      setLoading(false);
    }
  }, [session.token, firebaseUser, onToast]);

  useEffect(() => {
    void loadCms();
  }, [loadCms]);

  const handleSaveStats = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingStats(true);
    try {
      const res = await siteApi.updateSiteStats(
        {
          websitesDelivered: Number(websitesDelivered) || 0,
          gamesDeveloped: Number(gamesDeveloped) || 0,
          iotProjects: Number(iotProjects) || 0,
          appsDeveloped: Number(appsDeveloped) || 0,
          note: statsNote,
        },
        authCtx
      );
      setStats(res.stats);
      onToast('Live website counters updated and pushed to all visitors immediately!');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to save website stats.', 'error');
    } finally {
      setSavingStats(false);
    }
  };

  const handlePublishProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (projTitle.trim().length < 2 || projSummary.trim().length < 10) {
      onToast('Enter a project title (min 2 chars) and summary (min 10 chars).', 'error');
      return;
    }
    setSavingProject(true);
    try {
      const res = await siteApi.publishProject(
        {
          title: projTitle.trim(),
          category: projCategory,
          summary: projSummary.trim(),
          technologies: projTech
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          highlights: projHighlights
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean),
          liveUrl: projUrl.trim() || undefined,
          imageUrl: projImageUrl.trim() || undefined,
          featured: true,
        },
        authCtx
      );
      setProjects(res.projects);
      setProjTitle('');
      setProjSummary('');
      setProjImageUrl('');
      setProjHighlights('');
      setProjUrl('');
      onToast('Portfolio project published live on the website!');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to publish project.', 'error');
    } finally {
      setSavingProject(false);
    }
  };

  const handleDeleteProject = async (id: string) => {
    try {
      const res = await siteApi.deleteProject(id, authCtx);
      setProjects(res.projects);
      onToast('Portfolio project removed from the live website.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not delete project.', 'error');
    }
  };

  const handleToggleTestimonial = async (rev: TestimonialRecord) => {
    try {
      const res = await siteApi.moderateTestimonial(rev.id, !rev.verified, authCtx);
      setTestimonials(res.allTestimonials);
      onToast(rev.verified ? 'Review hidden from public site.' : 'Review approved & published live!');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not update review.', 'error');
    }
  };

  const handleDeleteTestimonial = async (id: string) => {
    try {
      const res = await siteApi.deleteTestimonial(id, authCtx);
      setTestimonials(res.allTestimonials);
      onToast('Review deleted.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not delete review.', 'error');
    }
  };

  if (loading) {
    return (
      <div className="py-16 flex items-center justify-center gap-2 text-sm text-neutral-500">
        <Loader2 className="w-4 h-4 animate-spin text-[#D65F24]" />
        <span>Loading Live Website Server Controls...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white rounded-2xl border border-neutral-200 p-5">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-[#D65F24]">
            <Globe className="w-4 h-4" />
            <span>Server-Bound Live Website CMS</span>
          </div>
          <h2 className="font-serif text-2xl font-bold text-[#111111] mt-1">
            Control Live Public Website Content
          </h2>
          <p className="text-xs text-neutral-500 mt-0.5">
            Every update saves on the server and pushes in real time to all open visitor tabs without page reload.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadCms()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F6F6F4] hover:bg-neutral-200/70 border border-neutral-200 text-xs font-semibold text-[#111111] cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Sync Live State</span>
        </button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Live Studio Delivery Counters */}
        <form
          onSubmit={handleSaveStats}
          className="xl:col-span-5 bg-white rounded-2xl border border-neutral-200 p-5 space-y-4"
        >
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-[#D65F24]" />
            <h3 className="text-sm font-bold text-[#111111]">Verified Website Delivery Counters</h3>
          </div>
          <p className="text-xs text-neutral-500">
            Setting a value to 0 displays it as Custom on the landing page until you publish a verified milestone.
          </p>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-neutral-700 mb-1">Websites Delivered</label>
              <input
                type="number"
                min={0}
                max={100000}
                value={websitesDelivered}
                onChange={(e) => setWebsitesDelivered(Number(e.target.value))}
                className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-neutral-700 mb-1">Games Developed</label>
              <input
                type="number"
                min={0}
                max={100000}
                value={gamesDeveloped}
                onChange={(e) => setGamesDeveloped(Number(e.target.value))}
                className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-neutral-700 mb-1">IoT Projects</label>
              <input
                type="number"
                min={0}
                max={100000}
                value={iotProjects}
                onChange={(e) => setIotProjects(Number(e.target.value))}
                className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-neutral-700 mb-1">Apps Developed</label>
              <input
                type="number"
                min={0}
                max={100000}
                value={appsDeveloped}
                onChange={(e) => setAppsDeveloped(Number(e.target.value))}
                className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 font-mono text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-neutral-700 mb-1">Verification Footnote</label>
            <input
              type="text"
              maxLength={200}
              value={statsNote}
              onChange={(e) => setStatsNote(e.target.value)}
              placeholder="e.g., Verified DEVELOPERS STUDIO deliveries."
              className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs"
            />
          </div>

          <button
            type="submit"
            disabled={savingStats}
            className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#D65F24] hover:bg-[#B94E1A] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            <span>{savingStats ? 'Publishing Live...' : 'Update Website Counters'}</span>
          </button>

          {stats && (
            <div className="text-[11px] text-neutral-400">
              Current live totals: Web {stats.websitesDelivered} · Games {stats.gamesDeveloped} · IoT{' '}
              {stats.iotProjects} · Apps {stats.appsDeveloped}
            </div>
          )}
        </form>

        {/* Publish New Portfolio Project */}
        <form
          onSubmit={handlePublishProject}
          className="xl:col-span-7 bg-white rounded-2xl border border-neutral-200 p-5 space-y-3.5"
        >
          <div className="flex items-center gap-2">
            <FolderPlus className="w-4 h-4 text-[#D65F24]" />
            <h3 className="text-sm font-bold text-[#111111]">Publish Portfolio Project to Live Website</h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              maxLength={100}
              value={projTitle}
              onChange={(e) => setProjTitle(e.target.value)}
              placeholder="Project Title *"
              className="sm:col-span-2 h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs"
            />
            <select
              value={projCategory}
              onChange={(e) => setProjCategory(e.target.value as 'Web' | 'Games' | 'IoT' | 'Mobile' | 'AI')}
              className="h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs font-semibold"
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
            placeholder="Concise project overview (min 10 characters)..."
            className="w-full p-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={projTech}
              onChange={(e) => setProjTech(e.target.value)}
              placeholder="Technologies (comma-separated)"
              className="h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs"
            />
            <input
              type="url"
              value={projUrl}
              onChange={(e) => setProjUrl(e.target.value)}
              placeholder="Live Demo URL (https://...)"
              className="h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs"
            />
          </div>

          <textarea
            rows={2}
            value={projHighlights}
            onChange={(e) => setProjHighlights(e.target.value)}
            placeholder="Key highlights (one per line)"
            className="w-full p-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs"
          />

          <div className="flex flex-col sm:flex-row sm:items-center gap-3 p-3 rounded-xl bg-[#F8F7F5] border border-neutral-200">
            <div className="flex items-center gap-2.5 flex-1 min-w-0">
              {projImageUrl ? (
                <img
                  src={projImageUrl}
                  alt="Project cover preview"
                  className="w-12 h-12 rounded-lg object-cover border border-neutral-300 shrink-0"
                />
              ) : (
                <div className="w-12 h-12 rounded-lg bg-neutral-200/70 text-neutral-500 flex items-center justify-center shrink-0">
                  <ImageIcon className="w-5 h-5" />
                </div>
              )}
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#111111] truncate">
                  {projImageUrl ? 'Cover Photo Saved on Server' : 'Project Cover Photo (Optional)'}
                </div>
                <div className="text-[11px] text-neutral-500 truncate">
                  {projImageUrl || 'Upload PNG/JPG/WEBP directly to the server media vault'}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white hover:bg-neutral-100 border border-neutral-300 text-xs font-semibold text-[#111111] cursor-pointer">
                {uploadingCover ? <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D65F24]" /> : <Upload className="w-3.5 h-3.5 text-[#D65F24]" />}
                <span>{uploadingCover ? 'Uploading...' : projImageUrl ? 'Change Photo' : 'Upload Photo'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  className="hidden"
                  disabled={uploadingCover}
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setUploadingCover(true);
                    try {
                      const uploaded = await mediaApi.uploadFile(
                        file,
                        {
                          title: projTitle.trim() ? `${projTitle.trim()} Cover` : undefined,
                          vaultScope: 'website',
                          folder: 'projects',
                        },
                        authCtx
                      );
                      setProjImageUrl(uploaded.url);
                      onToast(`Uploaded cover photo to server (${uploaded.url}).`);
                    } catch (err) {
                      onToast(err instanceof Error ? err.message : 'Photo upload failed.', 'error');
                    } finally {
                      setUploadingCover(false);
                      e.target.value = '';
                    }
                  }}
                />
              </label>
              {projImageUrl && (
                <button
                  type="button"
                  onClick={() => setProjImageUrl('')}
                  className="text-xs font-semibold text-red-600 hover:underline cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          <button
            type="submit"
            disabled={savingProject}
            className="min-h-[42px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#111111] hover:bg-[#D65F24] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
          >
            <FolderPlus className="w-4 h-4" />
            <span>{savingProject ? 'Publishing...' : 'Publish Live to Showcase'}</span>
          </button>

          {projects.length > 0 && (
            <div className="pt-3 border-t border-neutral-100 space-y-2">
              <div className="text-[11px] font-bold text-neutral-500">
                Live Custom Portfolio Projects ({projects.length})
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {projects.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-2 p-3 rounded-xl bg-[#F8F7F5] border border-neutral-200"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#111111] truncate">{p.title}</div>
                      <div className="text-[11px] text-neutral-500 flex items-center gap-1.5">
                        <span>{p.category}</span>
                        {p.liveUrl && (
                          <a
                            href={p.liveUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-0.5 text-[#D65F24] hover:underline"
                          >
                            <span>Link</span>
                            <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDeleteProject(p.id)}
                      aria-label={`Remove ${p.title}`}
                      className="p-2 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </form>
      </div>

      {/* Reviews Moderation & Live Arcade Standings */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-7 bg-white rounded-2xl border border-neutral-200 p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MessageSquareQuote className="w-4 h-4 text-[#D65F24]" />
              <h3 className="text-sm font-bold text-[#111111]">
                Client Testimonials Moderation ({testimonials.length})
              </h3>
            </div>
          </div>

          {testimonials.length === 0 ? (
            <p className="text-xs text-neutral-500 py-4">
              No client reviews submitted yet. Verified reviews appear live on the landing page carousel.
            </p>
          ) : (
            <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
              {testimonials.map((rev) => (
                <div
                  key={rev.id}
                  className="p-3.5 rounded-xl bg-[#F8F7F5] border border-neutral-200 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold text-[#111111]">
                      {rev.clientName} · {rev.clientRole} ({rev.projectCategory}) · {rev.rating}/5
                    </div>
                    <span
                      className={`text-[11px] font-bold ${
                        rev.verified ? 'text-emerald-700' : 'text-[#D65F24]'
                      }`}
                    >
                      {rev.verified ? 'Verified Live' : 'Pending Approval'}
                    </span>
                  </div>
                  <p className="text-xs text-neutral-600 leading-relaxed">{rev.feedback}</p>
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => void handleToggleTestimonial(rev)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-neutral-300 hover:border-[#111111] text-[11px] font-semibold text-[#111111] cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      <span>{rev.verified ? 'Unpublish' : 'Approve & Publish Live'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteTestimonial(rev.id)}
                      className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                      aria-label="Delete review"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Live 3D Arcade Standings Snapshot */}
        <div className="xl:col-span-5 bg-white rounded-2xl border border-neutral-200 p-5 space-y-3.5">
          <div className="flex items-center gap-2">
            <Trophy className="w-4 h-4 text-[#D65F24]" />
            <h3 className="text-sm font-bold text-[#111111]">Live 3D Arcade Leaderboards</h3>
          </div>
          <div className="space-y-3">
            {(Object.keys(GAME_LABELS) as GameId[]).map((gid) => {
              const rows = leaderboards[gid] || [];
              return (
                <div key={gid} className="p-3 rounded-xl bg-[#F8F7F5] border border-neutral-200">
                  <div className="text-xs font-bold text-[#111111] mb-1.5">{GAME_LABELS[gid]}</div>
                  {rows.length === 0 ? (
                    <div className="text-[11px] text-neutral-500">No high scores recorded yet.</div>
                  ) : (
                    <div className="space-y-1">
                      {rows.slice(0, 3).map((entry, idx) => (
                        <div key={entry.id} className="flex items-center justify-between text-xs">
                          <span className="text-neutral-700 truncate">
                            #{idx + 1} {entry.playerName}
                          </span>
                          <span className="font-mono font-bold text-[#D65F24] tabular-nums">
                            {entry.score.toLocaleString()}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
