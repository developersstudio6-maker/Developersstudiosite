import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { CheckCircle2, AlertCircle, X } from 'lucide-react';
import {
  auth,
  isStudioAdmin,
  logOut,
  signInWithGoogle,
  type CustomProjectRecord,
  type GameId,
  type LeaderboardRecord,
  type ServiceType,
  type SiteStatsRecord,
  type TestimonialRecord,
} from './lib/firebase';
import { siteApi, type PublicTeamMemberRecord } from './lib/siteApi';
import { NavbarAndTopBar } from './components/NavbarAndTopBar';
import { HeroAndStats } from './components/HeroAndStats';
import { ServicesAndIot } from './components/ServicesAndIot';
import { SmartProjectMatcher } from './components/SmartProjectMatcher';
import { ArcadeShowcase } from './components/arcade/ArcadeShowcase';
import { ProjectsShowcase } from './components/ProjectsShowcase';
import { AgencyNarrativeSections } from './components/AgencyNarrativeSections';
import { ContactAndFooter } from './components/ContactAndFooter';
import { QuickInquiryDrawer, type InquiryPanelTab } from './components/ProjectInquiryPanel';
import { StudioPortalDrawer } from './components/StudioPortalDrawer';
import { ExecutiveAdminModal } from './components/admin/ExecutiveAdminModal';
import type { ExecutiveSession } from './lib/adminApi';
import { autoReconcileVaultWithCloud } from './lib/vaultCloudSync';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [siteStats, setSiteStats] = useState<SiteStatsRecord | null>(null);
  const [customProjects, setCustomProjects] = useState<CustomProjectRecord[]>([]);
  const [testimonials, setTestimonials] = useState<TestimonialRecord[]>([]);
  const [liveTeam, setLiveTeam] = useState<PublicTeamMemberRecord[]>([]);
  const [leaderboards, setLeaderboards] = useState<Record<GameId, LeaderboardRecord[]>>({
    'velocity-drift': [],
    'starforge-interceptor': [],
    'cyber-runner': [],
  });

  const [activeArcadeGame, setActiveArcadeGame] = useState<GameId>('velocity-drift');
  const [prefilledService, setPrefilledService] = useState<ServiceType>('Website Development');
  const [prefilledNote, setPrefilledNote] = useState('');

  const [portalOpen, setPortalOpen] = useState(false);
  const [portalInitialTab, setPortalInitialTab] = useState<'quotes' | 'leads' | 'stats' | 'content'>('quotes');
  const [inquiryDrawerOpen, setInquiryDrawerOpen] = useState(false);
  const [inquiryDrawerTab, setInquiryDrawerTab] = useState<InquiryPanelTab>('project');

  // Memory-only Executive Admin Session (never stored in localStorage/sessionStorage)
  const [execAdminOpen, setExecAdminOpen] = useState(false);
  const [execSession, setExecSession] = useState<ExecutiveSession | null>(null);

  const [toast, setToast] = useState<{ message: string; tone: 'success' | 'error' } | null>(null);

  const admin = isStudioAdmin(user);

  const showToast = useCallback((message: string, tone: 'success' | 'error' = 'success') => {
    setToast({ message, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4600);
    return () => window.clearTimeout(t);
  }, [toast]);

  const loadPublicSiteData = useCallback(async () => {
    try {
      const boot = await siteApi.getBootstrap();
      setSiteStats(boot.stats);
      setCustomProjects(boot.projects);
      setTestimonials(boot.testimonials);
      setLiveTeam(boot.team);
      setLeaderboards(boot.leaderboards);
    } catch {
      // Non-fatal: static defaults remain visible while server reconnects
    }
  }, []);

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    void loadPublicSiteData();

    const unsubStream = siteApi.subscribeStream((evt) => {
      if (evt.type === 'site:stats_updated' && evt.payload?.stats) {
        setSiteStats(evt.payload.stats as SiteStatsRecord);
      } else if (evt.type === 'site:projects_updated' && Array.isArray(evt.payload?.projects)) {
        setCustomProjects(evt.payload.projects as CustomProjectRecord[]);
      } else if (evt.type === 'site:testimonial_updated' && Array.isArray(evt.payload?.testimonials)) {
        setTestimonials(evt.payload.testimonials as TestimonialRecord[]);
      } else if (evt.type === 'site:team_updated' && Array.isArray(evt.payload?.team)) {
        setLiveTeam(evt.payload.team as PublicTeamMemberRecord[]);
      } else if (
        evt.type === 'site:leaderboard_updated' &&
        typeof evt.payload?.gameId === 'string' &&
        Array.isArray(evt.payload?.entries)
      ) {
        const gid = evt.payload.gameId as GameId;
        const entries = evt.payload.entries as LeaderboardRecord[];
        setLeaderboards((prev) => ({ ...prev, [gid]: entries }));
      }
    });

    return () => {
      unsubAuth();
      unsubStream();
    };
  }, [loadPublicSiteData]);

  // Automatically restore Executive Vault & Public Site CMS from Firestore if the server restarted fresh
  useEffect(() => {
    if (!authReady || !user || !isStudioAdmin(user)) return;
    let active = true;
    autoReconcileVaultWithCloud(user)
      .then((result) => {
        if (!active) return;
        if (result.action === 'restored') {
          showToast(
            `Cloud Vault restored (${result.staffCount || 0} accounts, ${result.financeCount || 0} finance records).`
          );
        }
      })
      .catch(() => {
        // Non-fatal: user can still trigger sync manually inside Admin Dashboard
      });

    siteApi
      .syncFirestorePublicCollectionsToServer(user)
      .then(() => {
        if (active) void loadPublicSiteData();
      })
      .catch(() => {
        // Non-fatal background reconciliation
      });

    return () => {
      active = false;
    };
  }, [authReady, user, showToast, loadPublicSiteData]);

  const handleSignIn = useCallback(async (): Promise<User | null> => {
    try {
      const signedUser = await signInWithGoogle();
      if (isStudioAdmin(signedUser)) {
        showToast('Signed in as Studio Admin (developersstudios6@gmail.com).');
      } else {
        showToast(`Signed in as ${signedUser.displayName || signedUser.email}`);
      }
      return signedUser;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in cancelled or failed.';
      if (!msg.includes('popup-closed-by-user')) {
        showToast('Could not complete Google Sign-in. Please allow popups and try again.', 'error');
      }
      return null;
    }
  }, [showToast]);

  const handleOpenExecutiveAdmin = useCallback(async () => {
    setExecAdminOpen(true);
  }, []);

  const handleOpenGoogleCms = useCallback(async () => {
    if (user) {
      if (isStudioAdmin(user)) {
        setPortalInitialTab('stats');
        setPortalOpen(true);
        return;
      }
      showToast(
        'Website Live CMS requires Google Sign-in with developersstudios6@gmail.com.',
        'error'
      );
      setPortalInitialTab('quotes');
      setPortalOpen(true);
      return;
    }

    const signedUser = await handleSignIn();
    if (!signedUser) return;
    if (isStudioAdmin(signedUser)) {
      setPortalInitialTab('stats');
      setPortalOpen(true);
    } else {
      showToast(
        'Signed into Client Portal. Website CMS requires developersstudios6@gmail.com.',
        'error'
      );
      setPortalInitialTab('quotes');
      setPortalOpen(true);
    }
  }, [user, handleSignIn, showToast]);

  const handleSignOut = useCallback(async () => {
    setPortalOpen(false);
    await logOut();
    showToast('Signed out of DEVELOPERS STUDIO.');
  }, [showToast]);

  const openInquiryWithPrefill = useCallback((service: ServiceType, note?: string) => {
    setPrefilledService(service);
    if (note) setPrefilledNote(note);
    setInquiryDrawerTab('project');
    setInquiryDrawerOpen(true);
  }, []);

  const openInquiryDrawer = useCallback((tab: InquiryPanelTab = 'project') => {
    setInquiryDrawerTab(tab);
    setInquiryDrawerOpen(true);
  }, []);

  const handlePlayArcadeGame = useCallback((gameId: GameId) => {
    setActiveArcadeGame(gameId);
    const el = document.getElementById('arcade');
    el?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  return (
    <div className="min-h-screen bg-white text-[#171717]">
      <NavbarAndTopBar
        user={authReady ? user : null}
        isAdmin={admin}
        onOpenPortal={() => {
          setPortalInitialTab(admin ? 'leads' : 'quotes');
          setPortalOpen(true);
        }}
        onOpenInquiry={() => openInquiryDrawer('project')}
        onOpenJoinTeam={() => openInquiryDrawer('join')}
        onSignIn={async () => {
          const signedUser = await handleSignIn();
          if (signedUser && isStudioAdmin(signedUser)) {
            setPortalInitialTab('leads');
            setPortalOpen(true);
          }
        }}
        onAdminLogin={handleOpenExecutiveAdmin}
        execRoleBadge={execSession ? execSession.user.roleCode : null}
      />

      <main>
        <HeroAndStats
          user={user}
          siteStats={siteStats}
          isAdmin={admin}
          prefilledService={prefilledService}
          prefilledNote={prefilledNote}
          onSelectServiceCategory={(service) => openInquiryWithPrefill(service)}
          onOpenPortal={() => {
            setPortalInitialTab(admin ? 'leads' : 'quotes');
            setPortalOpen(true);
          }}
          onOpenAdminStats={() => {
            setPortalInitialTab('stats');
            setPortalOpen(true);
          }}
          onOpenInquiryDrawer={() => openInquiryDrawer('project')}
          onOpenJoinTeamDrawer={() => openInquiryDrawer('join')}
          onToast={showToast}
        />

        <ServicesAndIot onRequestQuoteForService={openInquiryWithPrefill} />

        <SmartProjectMatcher onApplyToQuote={openInquiryWithPrefill} />

        <ProjectsShowcase
          customProjects={customProjects}
          onPlayArcadeGame={handlePlayArcadeGame}
          onRequestQuoteForProject={openInquiryWithPrefill}
        />

        <ArcadeShowcase
          activeGameId={activeArcadeGame}
          onSelectGame={setActiveArcadeGame}
          liveLeaderboard={leaderboards[activeArcadeGame]}
          user={user}
          onRequestSignIn={async () => {
            await handleSignIn();
          }}
          onToast={showToast}
        />

        <AgencyNarrativeSections
          testimonials={testimonials}
          liveTeam={liveTeam}
          user={user}
          isAdmin={admin}
          onRequestSignIn={async () => {
            await handleSignIn();
          }}
          onRefreshTestimonials={loadPublicSiteData}
          onToast={showToast}
        />

        <ContactAndFooter
          isAdmin={admin}
          onOpenInquiry={() => openInquiryDrawer('project')}
          onOpenJoinTeam={() => openInquiryDrawer('join')}
          onAdminLogin={handleOpenExecutiveAdmin}
        />
      </main>

      <QuickInquiryDrawer
        open={inquiryDrawerOpen}
        initialTab={inquiryDrawerTab}
        user={user}
        prefilledService={prefilledService}
        prefilledNote={prefilledNote}
        onClose={() => setInquiryDrawerOpen(false)}
        onOpenPortal={() => {
          setPortalInitialTab(admin ? 'leads' : 'quotes');
          setPortalOpen(true);
        }}
        onToast={showToast}
      />

      <StudioPortalDrawer
        open={portalOpen}
        authReady={authReady}
        initialTab={portalInitialTab}
        user={user}
        isAdmin={admin}
        siteStats={siteStats}
        customProjects={customProjects}
        onClose={() => setPortalOpen(false)}
        onSignOut={handleSignOut}
        onRefreshPublicData={loadPublicSiteData}
        onToast={showToast}
      />

      <ExecutiveAdminModal
        open={execAdminOpen}
        session={execSession}
        firebaseUser={user}
        onConnectCloudAdmin={handleSignIn}
        onSessionChange={setExecSession}
        onClose={() => setExecAdminOpen(false)}
        onOpenGoogleCms={handleOpenGoogleCms}
        onToast={showToast}
      />

      {/* Non-blocking Toast Banner */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] sm:bottom-6 left-1/2 -translate-x-1/2 sm:left-6 sm:translate-x-0 z-50 max-w-md w-[92vw] sm:w-auto rounded-xl px-4 py-3 shadow-xl border flex items-center gap-3 text-sm font-medium ${
            toast.tone === 'error'
              ? 'bg-red-950 text-red-100 border-red-800'
              : 'bg-[#111111] text-white border-neutral-700'
          }`}
        >
          {toast.tone === 'error' ? (
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-[#00B050] shrink-0" />
          )}
          <span className="flex-1">{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="text-neutral-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
