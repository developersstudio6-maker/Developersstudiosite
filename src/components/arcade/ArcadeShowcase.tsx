import React, { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ChevronDown,
  ChevronUp,
  Gamepad2,
  Play,
  RotateCcw,
  Trophy,
  Volume2,
  VolumeX,
  ArrowLeft,
  ArrowRight,
  Zap,
  Shield,
  Award,
} from 'lucide-react';
import type { GameId, LeaderboardRecord } from '../../lib/firebase';
import { siteApi } from '../../lib/siteApi';
import { ARCADE_GAMES } from '../../data/studioData';
import { ThreeArcadeController, type ArcadeHudSnapshot } from './threeArcadeEngine';
import { arcadeAudio } from './soundEffects';

interface ArcadeShowcaseProps {
  activeGameId: GameId;
  onSelectGame: (gameId: GameId) => void;
  liveLeaderboard?: LeaderboardRecord[];
  user: User | null;
  onRequestSignIn: () => Promise<void>;
  onToast: (message: string, tone?: 'success' | 'error') => void;
}

export const ArcadeShowcase: React.FC<ArcadeShowcaseProps> = ({
  activeGameId,
  onSelectGame,
  liveLeaderboard,
  user,
  onRequestSignIn,
  onToast,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<ThreeArcadeController | null>(null);

  const [hud, setHud] = useState<ArcadeHudSnapshot>({
    status: 'ready',
    score: 0,
    speedOrWave: 'READY',
    health: 3,
    combo: 1,
  });
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [muted, setMuted] = useState(false);
  const [leaderboard, setLeaderboard] = useState<LeaderboardRecord[]>([]);
  const [loadingBoard, setLoadingBoard] = useState(false);
  const [savingScore, setSavingScore] = useState(false);
  const [scoreSaved, setScoreSaved] = useState(false);

  const activeMeta = ARCADE_GAMES.find((g) => g.id === activeGameId) || ARCADE_GAMES[0];

  // Mount Three.js engine once cleanly outside React UI re-renders
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const ctrl = new ThreeArcadeController(el, activeGameId, (snapshot) => {
      setHud(snapshot);
    });
    controllerRef.current = ctrl;

    return () => {
      ctrl.dispose();
      controllerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch active 3D game cleanly without tearing down WebGL context
  useEffect(() => {
    setScoreSaved(false);
    controllerRef.current?.switchGame(activeGameId);
  }, [activeGameId]);

  // Load live server + Firestore merged leaderboard per game
  const loadBoard = async (gid: GameId) => {
    setLoadingBoard(true);
    try {
      const rows = await siteApi.getLeaderboard(gid);
      setLeaderboard(rows);
    } catch {
      setLeaderboard([]);
    } finally {
      setLoadingBoard(false);
    }
  };

  useEffect(() => {
    loadBoard(activeGameId);
  }, [activeGameId]);

  useEffect(() => {
    if (liveLeaderboard && liveLeaderboard.length > 0) {
      setLeaderboard(liveLeaderboard);
    }
  }, [liveLeaderboard]);

  // Keyboard gameplay controls (scoped cleanly so typing in forms never triggers gameplay)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      const ctrl = controllerRef.current;
      if (!ctrl) return;

      if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((prev) => !prev);
        return;
      }

      if (hud.status !== 'playing') return;

      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        e.preventDefault();
        ctrl.setInput({ left: true });
        ctrl.triggerLaneStep(-1);
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        e.preventDefault();
        ctrl.setInput({ right: true });
        ctrl.triggerLaneStep(1);
      } else if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        ctrl.setInput({ up: true });
        ctrl.triggerJumpOrFire();
      } else if (e.code === 'Space') {
        e.preventDefault();
        ctrl.setInput({ action: true });
        ctrl.triggerJumpOrFire();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const ctrl = controllerRef.current;
      if (!ctrl) return;
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') ctrl.setInput({ left: false });
      if (e.code === 'ArrowRight' || e.code === 'KeyD') ctrl.setInput({ right: false });
      if (e.code === 'ArrowUp' || e.code === 'KeyW') ctrl.setInput({ up: false });
      if (e.code === 'Space') ctrl.setInput({ action: false });
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [hud.status]);

  const handleStart = () => {
    setScoreSaved(false);
    controllerRef.current?.startGame();
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    arcadeAudio.muted = next;
  };

  const handleSaveHighScore = async () => {
    if (hud.score <= 0) return;
    if (!user) {
      await onRequestSignIn();
      return;
    }
    setSavingScore(true);
    try {
      const res = await siteApi.submitArcadeScore(
        {
          playerName: user.displayName || user.email?.split('@')[0] || 'Studio Player',
          gameId: activeGameId,
          score: hud.score,
        },
        user
      );
      setScoreSaved(true);
      if (Array.isArray(res.entries) && res.entries.length > 0) {
        setLeaderboard(res.entries);
      } else {
        await loadBoard(activeGameId);
      }
      if (res.saved) {
        onToast(`New personal best (${res.bestScore.toLocaleString()}) saved to the ${activeMeta.title} leaderboard!`);
      } else {
        onToast(`Your existing personal best (${res.bestScore.toLocaleString()}) is still higher.`);
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to save score right now.', 'error');
    } finally {
      setSavingScore(false);
    }
  };

  return (
    <section id="arcade" className="py-12 sm:py-20 lg:py-28 bg-[#111111] text-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-8">
        {/* Editorial Section Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 sm:gap-6 mb-6 sm:mb-10">
          <div className="max-w-2xl">
            <p className="text-xs sm:text-sm font-medium text-[#D65F24] mb-2">
              Interactive 3D Game Engineering
            </p>
            <h2 className="font-serif text-3xl sm:text-5xl font-bold tracking-tight leading-[1.12] text-white">
              Play Our Live <span className="italic text-[#D65F24]">3D Game Demos.</span>
            </h2>
            <p className="mt-2.5 sm:mt-4 text-neutral-300 text-sm sm:text-base leading-relaxed">
              Test three real-time WebGL games built with Three.js PBR studio lighting, multi-part procedural models, and procedural Web Audio—right in your browser.
            </p>
          </div>

          {/* Interactive Game Selector Tabs (single-row horizontal swipe on mobile) */}
          <div className="flex items-center gap-1.5 bg-neutral-900 p-1.5 rounded-xl border border-neutral-800 overflow-x-auto no-scrollbar max-w-full">
            {ARCADE_GAMES.map((game) => {
              const active = game.id === activeGameId;
              return (
                <button
                  key={game.id}
                  type="button"
                  onClick={() => onSelectGame(game.id)}
                  className={`min-h-[40px] px-3.5 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#D65F24] text-white'
                      : 'text-neutral-300 hover:text-white hover:bg-neutral-800'
                  }`}
                >
                  {game.title}
                </button>
              );
            })}
          </div>
        </div>

        {/* Full-Width Unobstructed 3D Viewport */}
        <div className="relative w-full h-[430px] sm:h-[560px] lg:h-[620px] rounded-2xl overflow-hidden border border-neutral-800 bg-[#0b101b]">
          {/* Dedicated isolated WebGL canvas container */}
          <div ref={mountRef} className="w-full h-full touch-none" />

          {/* Minimal Top-Left Readout (solid rgba, zero backdrop-blur over WebGL) */}
          <div className="pointer-events-none absolute top-3 left-3 sm:top-4 sm:left-4 z-10 flex flex-wrap items-center gap-2 sm:gap-3 max-w-[74%]">
            <div className="bg-[rgba(17,17,17,0.88)] border border-neutral-700/80 rounded-xl px-3 py-2 sm:px-4 sm:py-2.5">
              <div className="text-[10px] sm:text-[11px] font-medium text-neutral-400 truncate">
                {activeMeta.genre} · {activeMeta.title}
              </div>
              <div className="flex items-center gap-2.5 sm:gap-4 mt-0.5 sm:mt-1 font-mono tabular-nums text-xs sm:text-sm">
                <span className="text-white font-semibold">
                  SCORE {hud.score.toLocaleString()}
                </span>
                <span className="text-[#D65F24] font-semibold">{hud.speedOrWave}</span>
                {hud.combo > 1 && (
                  <span className="text-[#00B050] font-semibold">{hud.combo}x</span>
                )}
              </div>
            </div>

            {hud.status === 'playing' && (
              <div className="bg-[rgba(17,17,17,0.88)] border border-neutral-700/80 rounded-xl px-2.5 py-2 sm:px-3.5 sm:py-2.5 flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#D65F24]" />
                <span className="font-mono text-[11px] sm:text-xs text-neutral-200 tabular-nums">
                  HP {hud.health}/3
                </span>
              </div>
            )}
          </div>

          {/* Mobile Top-Right Quick Utility Buttons (keeps bottom touch pad clean & 1-row) */}
          <div className="sm:hidden absolute top-3 right-3 z-20 flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleStart}
              aria-label="Restart 3D game"
              className="w-10 h-10 rounded-xl bg-[rgba(17,17,17,0.9)] border border-neutral-700 text-neutral-100 flex items-center justify-center cursor-pointer active:scale-95"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? 'Unmute Sound' : 'Mute Sound'}
              className="w-10 h-10 rounded-xl bg-[rgba(17,17,17,0.9)] border border-neutral-700 text-neutral-100 flex items-center justify-center cursor-pointer active:scale-95"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </div>

          {/* Ready / Game Over Center Action Card (only shown when paused/ended, zero occlusion while playing) */}
          {hud.status !== 'playing' && (
            <div className="absolute inset-0 z-10 flex items-center justify-center p-4 pointer-events-none">
              <div className="pointer-events-auto max-w-md w-full bg-[rgba(17,17,17,0.92)] border border-neutral-700 rounded-2xl p-6 sm:p-7 text-center shadow-2xl">
                <div className="w-12 h-12 rounded-xl bg-[#D65F24]/15 text-[#D65F24] flex items-center justify-center mx-auto mb-4">
                  {hud.status === 'gameover' ? <Trophy className="w-6 h-6" /> : <Gamepad2 className="w-6 h-6" />}
                </div>
                <h3 className="font-serif text-2xl font-bold text-white">
                  {hud.status === 'gameover' ? 'Run Complete' : activeMeta.title}
                </h3>
                {hud.status === 'gameover' ? (
                  <div className="mt-3 mb-5">
                    <p className="text-xs text-neutral-400">Final Score</p>
                    <p className="font-mono text-4xl font-bold text-[#D65F24] tabular-nums mt-1">
                      {hud.score.toLocaleString()}
                    </p>
                  </div>
                ) : (
                  <p className="text-sm text-neutral-300 mt-2 mb-5 leading-relaxed">
                    {activeMeta.tagline}
                  </p>
                )}

                <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={handleStart}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#D65F24] hover:bg-[#B94E1A] text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {hud.status === 'gameover' ? (
                      <>
                        <RotateCcw className="w-4 h-4" />
                        Play Again
                      </>
                    ) : (
                      <>
                        <Play className="w-4 h-4" />
                        Play 3D Demo
                      </>
                    )}
                  </button>

                  {hud.status === 'gameover' && hud.score > 0 && !scoreSaved && (
                    <button
                      type="button"
                      disabled={savingScore}
                      onClick={handleSaveHighScore}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
                    >
                      <Award className="w-4 h-4 text-[#D65F24]" />
                      {savingScore
                        ? 'Saving...'
                        : user
                        ? 'Save to Leaderboard'
                        : 'Sign In to Save Score'}
                    </button>
                  )}
                </div>

                {scoreSaved && (
                  <p className="text-xs text-[#00B050] font-medium mt-3">
                    Score synced to DEVELOPERS STUDIO cloud leaderboard.
                  </p>
                )}

                <p className="text-xs text-neutral-400 mt-4">{activeMeta.controlsHint}</p>
              </div>
            </div>
          )}

          {/* Unified Collapsible Bottom Control Dock (Zero Left/Right Flank Clutter) */}
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center w-[94%] max-w-[820px] pointer-events-none">
            <button
              type="button"
              onClick={() => setDockCollapsed((c) => !c)}
              className="pointer-events-auto mb-1.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[rgba(17,17,17,0.9)] border border-neutral-700 text-[11px] font-medium text-neutral-300 hover:text-white cursor-pointer"
            >
              {dockCollapsed ? (
                <>
                  <ChevronUp className="w-3.5 h-3.5" /> Show Controls (H)
                </>
              ) : (
                <>
                  <ChevronDown className="w-3.5 h-3.5" /> Hide Controls (H)
                </>
              )}
            </button>

            {!dockCollapsed && (
              <div className="pointer-events-auto w-full bg-[rgba(17,17,17,0.92)] border border-neutral-700/90 rounded-2xl px-2.5 sm:px-4 py-2.5 sm:py-3 flex items-center justify-between gap-2 sm:gap-3">
                {/* Touch / Direct Gameplay Pad (full-width 3-column thumb pad on mobile) */}
                <div className="grid grid-cols-3 sm:flex items-center gap-2 w-full sm:w-auto">
                  <button
                    type="button"
                    aria-label="Move Left"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      controllerRef.current?.setInput({ left: true });
                      controllerRef.current?.triggerLaneStep(-1);
                    }}
                    onPointerUp={() => controllerRef.current?.setInput({ left: false })}
                    onPointerCancel={() => controllerRef.current?.setInput({ left: false })}
                    onPointerLeave={() => controllerRef.current?.setInput({ left: false })}
                    className="h-12 sm:h-11 px-3 sm:px-4 rounded-xl bg-neutral-800 hover:bg-neutral-700 active:bg-[#D65F24] text-white flex items-center justify-center gap-1 text-xs font-semibold cursor-pointer select-none touch-none"
                  >
                    <ArrowLeft className="w-4 h-4 shrink-0" />
                    <span>Left</span>
                  </button>

                  <button
                    type="button"
                    aria-label="Primary Action"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      controllerRef.current?.setInput({ action: true, up: true });
                      controllerRef.current?.triggerJumpOrFire();
                    }}
                    onPointerUp={() => controllerRef.current?.setInput({ action: false, up: false })}
                    onPointerCancel={() => controllerRef.current?.setInput({ action: false, up: false })}
                    onPointerLeave={() => controllerRef.current?.setInput({ action: false, up: false })}
                    className="h-12 sm:h-11 px-3 sm:px-4 rounded-xl bg-[#D65F24] hover:bg-[#B94E1A] text-white flex items-center justify-center gap-1.5 text-xs font-semibold cursor-pointer select-none touch-none whitespace-nowrap"
                  >
                    <Zap className="w-4 h-4 shrink-0" />
                    <span>
                      {activeGameId === 'velocity-drift'
                        ? 'Boost'
                        : activeGameId === 'starforge-interceptor'
                        ? 'Fire'
                        : 'Jump'}
                    </span>
                  </button>

                  <button
                    type="button"
                    aria-label="Move Right"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      controllerRef.current?.setInput({ right: true });
                      controllerRef.current?.triggerLaneStep(1);
                    }}
                    onPointerUp={() => controllerRef.current?.setInput({ right: false })}
                    onPointerCancel={() => controllerRef.current?.setInput({ right: false })}
                    onPointerLeave={() => controllerRef.current?.setInput({ right: false })}
                    className="h-12 sm:h-11 px-3 sm:px-4 rounded-xl bg-neutral-800 hover:bg-neutral-700 active:bg-[#D65F24] text-white flex items-center justify-center gap-1 text-xs font-semibold cursor-pointer select-none touch-none"
                  >
                    <span>Right</span>
                    <ArrowRight className="w-4 h-4 shrink-0" />
                  </button>
                </div>

                {/* Desktop Utility Controls (on mobile these sit cleanly in the top-right corner) */}
                <div className="hidden sm:flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleStart}
                    className="h-10 px-3.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-100 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Restart
                  </button>
                  <button
                    type="button"
                    onClick={toggleMute}
                    aria-label={muted ? 'Unmute Sound' : 'Mute Sound'}
                    className="h-10 w-10 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-100 flex items-center justify-center cursor-pointer"
                  >
                    {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Cloud Leaderboard Strip Directly Below 3D Stage */}
        <div className="mt-6 bg-neutral-900/90 border border-neutral-800 rounded-2xl p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-neutral-800">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-[#D65F24]/15 text-[#D65F24] flex items-center justify-center">
                <Trophy className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-white">
                  {activeMeta.title} · Global Leaderboard
                </h3>
                <p className="text-xs text-neutral-400">
                  Top verified player runs stored live in Firestore
                </p>
              </div>
            </div>
            {!user && (
              <button
                type="button"
                onClick={onRequestSignIn}
                className="text-xs font-semibold text-[#D65F24] hover:text-orange-400 transition-colors cursor-pointer self-start sm:self-auto"
              >
                Sign in with Google to record your high score →
              </button>
            )}
          </div>

          {loadingBoard ? (
            <div className="py-6 text-sm text-neutral-400">Loading leaderboard standings...</div>
          ) : leaderboard.length === 0 ? (
            <div className="py-6 text-sm text-neutral-400">
              No scores recorded yet for {activeMeta.title}. Play a round and claim the #1 spot!
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-4">
              {leaderboard.slice(0, 5).map((entry, idx) => (
                <div
                  key={entry.id}
                  className="bg-neutral-950/70 border border-neutral-800 rounded-xl px-4 py-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs text-neutral-400 font-mono">#{idx + 1}</div>
                    <div className="text-sm font-semibold text-white truncate">
                      {entry.playerName}
                    </div>
                  </div>
                  <div className="font-mono text-sm font-bold text-[#D65F24] tabular-nums shrink-0">
                    {entry.score.toLocaleString()}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
