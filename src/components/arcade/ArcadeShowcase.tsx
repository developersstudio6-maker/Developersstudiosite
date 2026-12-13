import React, { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ChevronDown,
  ChevronUp,
  Gamepad2,
  Play,
  Pause,
  RotateCcw,
  Trophy,
  Volume2,
  VolumeX,
  ArrowLeft,
  ArrowRight,
  ArrowDown,
  Zap,
  Shield,
  Award,
  Video,
  Maximize2,
  Minimize2,
  Flame,
  Crosshair,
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

const INITIAL_HUD: ArcadeHudSnapshot = {
  status: 'ready',
  score: 0,
  speedOrWave: 'READY',
  health: 3,
  maxHealth: 3,
  combo: 1,
  bestCombo: 1,
  nitroPercent: 0,
  meterLabel: 'NITRO',
  shieldActive: false,
  activeBuff: null,
  bossHp: 0,
  bossMaxHp: 0,
  callout: null,
  calloutTone: 'accent',
  cameraMode: 'chase',
  runStatLabel: 'Near Misses',
  runStatValue: 0,
};

export const ArcadeShowcase: React.FC<ArcadeShowcaseProps> = ({
  activeGameId,
  onSelectGame,
  liveLeaderboard,
  user,
  onRequestSignIn,
  onToast,
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<ThreeArcadeController | null>(null);

  // Touch swipe tracking on the 3D viewport
  const touchGestureRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    swiped: boolean;
    boostTimeout: number | null;
  }>({
    active: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
    swiped: false,
    boostTimeout: null,
  });

  const [hud, setHud] = useState<ArcadeHudSnapshot>(INITIAL_HUD);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [muted, setMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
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
      if (touchGestureRef.current.boostTimeout !== null) {
        window.clearTimeout(touchGestureRef.current.boostTimeout);
      }
      ctrl.dispose();
      controllerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Track fullscreen changes cleanly
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(document.fullscreenElement === stageRef.current);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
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

      if (e.code === 'KeyH') {
        setDockCollapsed((prev) => !prev);
        return;
      }

      if (e.code === 'KeyP' || (e.code === 'Escape' && (hud.status === 'playing' || hud.status === 'paused'))) {
        if (hud.status === 'playing' || hud.status === 'paused') {
          e.preventDefault();
          ctrl.togglePause();
        }
        return;
      }

      if (e.code === 'KeyC' && (hud.status === 'playing' || hud.status === 'paused')) {
        e.preventDefault();
        ctrl.toggleCameraMode();
        return;
      }

      if (hud.status !== 'playing') return;

      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        e.preventDefault();
        ctrl.setInput({ left: true });
        if (!e.repeat) ctrl.triggerLaneStep(-1);
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        e.preventDefault();
        ctrl.setInput({ right: true });
        if (!e.repeat) ctrl.triggerLaneStep(1);
      } else if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        ctrl.setInput({ up: true });
        if (!e.repeat) ctrl.triggerJumpOrFire();
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        e.preventDefault();
        ctrl.setInput({ down: true });
        if (!e.repeat) ctrl.triggerSlide();
      } else if (e.code === 'Space') {
        e.preventDefault();
        ctrl.setInput({ action: true });
        if (!e.repeat) ctrl.triggerJumpOrFire();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const ctrl = controllerRef.current;
      if (!ctrl) return;
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') ctrl.setInput({ left: false });
      if (e.code === 'ArrowRight' || e.code === 'KeyD') ctrl.setInput({ right: false });
      if (e.code === 'ArrowUp' || e.code === 'KeyW') ctrl.setInput({ up: false });
      if (e.code === 'ArrowDown' || e.code === 'KeyS') ctrl.setInput({ down: false });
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

  const handleTogglePause = () => {
    controllerRef.current?.togglePause();
  };

  const handleToggleCamera = () => {
    controllerRef.current?.toggleCameraMode();
  };

  const handleToggleFullscreen = async () => {
    const el = stageRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement === el) {
        await document.exitFullscreen();
      } else if (el.requestFullscreen) {
        await el.requestFullscreen();
      }
    } catch {
      // Ignore fullscreen denial inside restricted iframes
    }
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    arcadeAudio.muted = next;
  };

  // Direct canvas touch/swipe gestures for mobile & trackpad play
  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (hud.status !== 'playing') return;
    const g = touchGestureRef.current;
    g.active = true;
    g.pointerId = e.pointerId;
    g.startX = e.clientX;
    g.startY = e.clientY;
    g.swiped = false;

    if (activeGameId === 'starforge-interceptor') {
      controllerRef.current?.setInput({ action: true });
      controllerRef.current?.triggerJumpOrFire();
    }
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = touchGestureRef.current;
    if (!g.active || g.pointerId !== e.pointerId || hud.status !== 'playing') return;
    const ctrl = controllerRef.current;
    if (!ctrl) return;

    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;

    if (activeGameId === 'starforge-interceptor') {
      if (dx < -14) {
        ctrl.setInput({ left: true, right: false, action: true });
      } else if (dx > 14) {
        ctrl.setInput({ right: true, left: false, action: true });
      } else {
        ctrl.setInput({ left: false, right: false, action: true });
      }
      g.swiped = true;
      return;
    }

    if (g.swiped) return;
    const threshold = 28;

    if (Math.abs(dx) >= threshold && Math.abs(dx) > Math.abs(dy)) {
      ctrl.triggerLaneStep(dx > 0 ? 1 : -1);
      g.swiped = true;
    } else if (dy <= -threshold) {
      if (activeGameId === 'velocity-drift') {
        ctrl.setInput({ action: true, up: true });
        if (g.boostTimeout !== null) window.clearTimeout(g.boostTimeout);
        g.boostTimeout = window.setTimeout(() => {
          controllerRef.current?.setInput({ action: false, up: false });
        }, 700);
      } else {
        ctrl.triggerJumpOrFire();
      }
      g.swiped = true;
    } else if (dy >= threshold) {
      ctrl.triggerSlide();
      g.swiped = true;
    }
  };

  const handleStagePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = touchGestureRef.current;
    if (!g.active || g.pointerId !== e.pointerId) return;
    g.active = false;
    g.pointerId = -1;

    const ctrl = controllerRef.current;
    if (!ctrl) return;

    if (activeGameId === 'starforge-interceptor') {
      ctrl.setInput({ left: false, right: false, action: false });
      return;
    }

    // Quick tap on canvas triggers jump (Cyber Runner) or quick nitro burst (Velocity Drift)
    if (!g.swiped && hud.status === 'playing') {
      if (activeGameId === 'cyber-runner') {
        ctrl.triggerJumpOrFire();
      } else if (activeGameId === 'velocity-drift') {
        ctrl.setInput({ action: true, up: true });
        if (g.boostTimeout !== null) window.clearTimeout(g.boostTimeout);
        g.boostTimeout = window.setTimeout(() => {
          controllerRef.current?.setInput({ action: false, up: false });
        }, 550);
      }
    }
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

  const calloutClass =
    hud.calloutTone === 'danger'
      ? 'border-red-500/70 text-red-300 bg-[rgba(40,12,12,0.92)]'
      : hud.calloutTone === 'success'
      ? 'border-emerald-500/70 text-emerald-300 bg-[rgba(10,36,24,0.92)]'
      : hud.calloutTone === 'info'
      ? 'border-cyan-400/70 text-cyan-200 bg-[rgba(10,28,40,0.92)]'
      : 'border-[#D65F24]/80 text-orange-200 bg-[rgba(36,18,10,0.92)]';

  const meterFillClass =
    hud.activeBuff?.includes('TRIPLE') || hud.activeBuff?.includes('OVERDRIVE')
      ? 'bg-cyan-400'
      : hud.activeBuff?.includes('MAGNET')
      ? 'bg-emerald-400'
      : 'bg-[#D65F24]';

  const bossPct = hud.bossMaxHp > 0 ? Math.max(0, Math.min(100, Math.round((hud.bossHp / hud.bossMaxHp) * 100))) : 0;

  return (
    <section id="arcade" className="py-12 sm:py-20 lg:py-28 bg-[#111111] text-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-8">
        {/* Editorial Section Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 sm:gap-6 mb-6 sm:mb-10">
          <div className="max-w-2xl">
            <p className="text-xs sm:text-sm font-medium text-[#D65F24] mb-2">
              Interactive 3D Game Engineering · Upgraded Edition
            </p>
            <h2 className="font-serif text-3xl sm:text-5xl font-bold tracking-tight leading-[1.12] text-white">
              Play Our Live <span className="italic text-[#D65F24]">3D Game Demos.</span>
            </h2>
            <p className="mt-2.5 sm:mt-4 text-neutral-300 text-sm sm:text-base leading-relaxed">
              Test three upgraded WebGL games with Nitro Overdrive, boss battles, triple-shot plasma, jetpack double-jumps, cockpit cameras, 3D particle explosions, and procedural Web Audio.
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
        <div
          ref={stageRef}
          className={`relative w-full ${
            isFullscreen ? 'h-screen rounded-none border-0' : 'h-[450px] sm:h-[580px] lg:h-[640px] rounded-2xl border border-neutral-800'
          } overflow-hidden bg-[#0b101b] select-none`}
        >
          {/* Dedicated isolated WebGL canvas container with direct touch-swipe gestures */}
          <div
            ref={mountRef}
            onPointerDown={handleStagePointerDown}
            onPointerMove={handleStagePointerMove}
            onPointerUp={handleStagePointerEnd}
            onPointerCancel={handleStagePointerEnd}
            className="w-full h-full touch-none"
          />

          {/* Compact Top-Left HUD Readout (solid rgba, zero backdrop-blur over WebGL) */}
          <div className="pointer-events-none absolute top-3 left-3 sm:top-4 sm:left-4 z-10 flex flex-col gap-2 max-w-[68%] sm:max-w-[440px]">
            <div className="bg-[rgba(17,17,17,0.88)] border border-neutral-700/80 rounded-xl px-3 py-2 sm:px-4 sm:py-2.5">
              <div className="flex items-center justify-between gap-3 text-[10px] sm:text-[11px] font-medium text-neutral-400">
                <span className="truncate">
                  {activeMeta.genre} · {activeMeta.title}
                </span>
                {hud.status === 'playing' && (
                  <span className="font-mono uppercase text-[10px] text-neutral-400 shrink-0">
                    {hud.cameraMode === 'cockpit' ? 'COCKPIT' : 'CHASE'}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 font-mono tabular-nums text-xs sm:text-sm">
                <span className="text-white font-semibold">
                  {hud.score.toLocaleString()}
                </span>
                <span className="text-[#D65F24] font-semibold">{hud.speedOrWave}</span>
                {hud.combo > 1 && (
                  <span className="text-emerald-400 font-semibold">{hud.combo}x</span>
                )}
              </div>

              {/* Health Bar + Shield + Nitro / Buff Meter (only while active or paused) */}
              {(hud.status === 'playing' || hud.status === 'paused') && (
                <div className="mt-2 pt-2 border-t border-neutral-800/90 flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
                      {Array.from({ length: hud.maxHealth }).map((_, idx) => (
                        <span
                          key={idx}
                          className={`h-2 w-5 sm:w-6 rounded-sm transition-colors ${
                            idx < hud.health ? 'bg-[#D65F24]' : 'bg-neutral-800'
                          }`}
                        />
                      ))}
                      <span className="ml-1 font-mono text-[10px] text-neutral-300 tabular-nums">
                        {hud.health}/{hud.maxHealth}
                      </span>
                    </div>

                    {hud.shieldActive && (
                      <span className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold text-cyan-300">
                        <Shield className="w-3 h-3" />
                        SHIELD
                      </span>
                    )}
                  </div>

                  {/* Nitro / Active Power-up Bar */}
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[10px] font-semibold text-neutral-300 whitespace-nowrap min-w-[64px]">
                      {hud.activeBuff || hud.meterLabel}
                    </span>
                    <div className="flex-1 h-1.5 rounded-full bg-neutral-800 overflow-hidden">
                      <div
                        className={`h-full transition-[width] duration-100 ${meterFillClass}`}
                        style={{ width: `${Math.max(0, Math.min(100, hud.nitroPercent))}%` }}
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Top-Center Boss Health Bar & Action Callout (zero center occlusion) */}
          {hud.status === 'playing' && (hud.bossMaxHp > 0 || hud.callout) && (
            <div className="pointer-events-none absolute top-3 sm:top-4 left-1/2 -translate-x-1/2 z-10 flex flex-col items-center gap-2 w-[220px] sm:w-[320px]">
              {hud.bossMaxHp > 0 && (
                <div className="w-full bg-[rgba(24,10,12,0.92)] border border-red-500/70 rounded-xl px-3 py-2">
                  <div className="flex items-center justify-between text-[10px] font-mono font-semibold text-red-300 mb-1">
                    <span className="inline-flex items-center gap-1">
                      <Crosshair className="w-3 h-3" />
                      DREADNOUGHT BOSS
                    </span>
                    <span className="tabular-nums">{bossPct}%</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-neutral-900 overflow-hidden">
                    <div
                      className="h-full bg-red-500 transition-[width] duration-100"
                      style={{ width: `${bossPct}%` }}
                    />
                  </div>
                </div>
              )}

              {hud.callout && (
                <div
                  className={`px-3.5 py-1.5 rounded-lg border font-mono text-[11px] sm:text-xs font-bold tracking-wide text-center shadow-lg ${calloutClass}`}
                >
                  {hud.callout}
                </div>
              )}
            </div>
          )}

          {/* Mobile Top-Right Quick Utility Buttons (keeps bottom touch pad clean & 1-row) */}
          <div className="sm:hidden absolute top-3 right-3 z-20 flex items-center gap-1.5">
            {(hud.status === 'playing' || hud.status === 'paused') && (
              <>
                <button
                  type="button"
                  onClick={handleTogglePause}
                  aria-label={hud.status === 'paused' ? 'Resume game' : 'Pause game'}
                  className="w-9 h-9 rounded-xl bg-[rgba(17,17,17,0.9)] border border-neutral-700 text-neutral-100 flex items-center justify-center cursor-pointer active:scale-95"
                >
                  {hud.status === 'paused' ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={handleToggleCamera}
                  aria-label="Switch camera view"
                  className="w-9 h-9 rounded-xl bg-[rgba(17,17,17,0.9)] border border-neutral-700 text-neutral-100 flex items-center justify-center cursor-pointer active:scale-95"
                >
                  <Video className="w-4 h-4" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={handleStart}
              aria-label="Restart 3D game"
              className="w-9 h-9 rounded-xl bg-[rgba(17,17,17,0.9)] border border-neutral-700 text-neutral-100 flex items-center justify-center cursor-pointer active:scale-95"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? 'Unmute Sound' : 'Mute Sound'}
              className="w-9 h-9 rounded-xl bg-[rgba(17,17,17,0.9)] border border-neutral-700 text-neutral-100 flex items-center justify-center cursor-pointer active:scale-95"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </div>

          {/* Ready / Paused / Game Over Center Action Card (zero occlusion while playing) */}
          {hud.status !== 'playing' && (
            <div className="absolute inset-0 z-10 flex items-center justify-center p-4 pointer-events-none">
              <div className="pointer-events-auto max-w-md w-full bg-[rgba(17,17,17,0.94)] border border-neutral-700 rounded-2xl p-6 sm:p-7 text-center shadow-2xl">
                <div className="w-12 h-12 rounded-xl bg-[#D65F24]/15 text-[#D65F24] flex items-center justify-center mx-auto mb-4">
                  {hud.status === 'gameover' ? (
                    <Trophy className="w-6 h-6" />
                  ) : hud.status === 'paused' ? (
                    <Pause className="w-6 h-6" />
                  ) : (
                    <Gamepad2 className="w-6 h-6" />
                  )}
                </div>

                <h3 className="font-serif text-2xl font-bold text-white">
                  {hud.status === 'gameover'
                    ? 'Run Complete'
                    : hud.status === 'paused'
                    ? 'Game Paused'
                    : activeMeta.title}
                </h3>

                {hud.status === 'gameover' ? (
                  <div className="mt-3 mb-5">
                    <p className="text-xs text-neutral-400">Final Score</p>
                    <p className="font-mono text-4xl font-bold text-[#D65F24] tabular-nums mt-1">
                      {hud.score.toLocaleString()}
                    </p>
                    <div className="grid grid-cols-2 gap-2.5 mt-4">
                      <div className="bg-neutral-900 border border-neutral-800 rounded-xl px-3 py-2">
                        <div className="text-[11px] text-neutral-400">Best Combo</div>
                        <div className="font-mono text-base font-bold text-emerald-400 tabular-nums">
                          {hud.bestCombo}x
                        </div>
                      </div>
                      <div className="bg-neutral-900 border border-neutral-800 rounded-xl px-3 py-2">
                        <div className="text-[11px] text-neutral-400">{hud.runStatLabel}</div>
                        <div className="font-mono text-base font-bold text-white tabular-nums">
                          {hud.runStatValue.toLocaleString()}
                        </div>
                      </div>
                    </div>
                  </div>
                ) : hud.status === 'paused' ? (
                  <p className="text-sm text-neutral-300 mt-2 mb-5">
                    Score <span className="font-mono font-semibold text-white">{hud.score.toLocaleString()}</span> ·{' '}
                    <span className="font-mono text-[#D65F24]">{hud.speedOrWave}</span>
                  </p>
                ) : (
                  <p className="text-sm text-neutral-300 mt-2 mb-5 leading-relaxed">
                    {activeMeta.tagline}
                  </p>
                )}

                <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                  {hud.status === 'paused' ? (
                    <>
                      <button
                        type="button"
                        onClick={handleTogglePause}
                        className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#D65F24] hover:bg-[#B94E1A] text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Play className="w-4 h-4" />
                        Resume (P)
                      </button>
                      <button
                        type="button"
                        onClick={handleStart}
                        className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <RotateCcw className="w-4 h-4" />
                        Restart
                      </button>
                    </>
                  ) : (
                    <>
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
                    </>
                  )}
                </div>

                {scoreSaved && (
                  <p className="text-xs text-[#00B050] font-medium mt-3">
                    Score synced to DEVELOPERS STUDIO cloud leaderboard.
                  </p>
                )}

                <p className="text-xs text-neutral-400 mt-4 leading-relaxed">{activeMeta.controlsHint}</p>
              </div>
            </div>
          )}

          {/* Unified Collapsible Bottom Control Dock (Zero Left/Right Flank Clutter) */}
          <div className="absolute bottom-3 sm:bottom-4 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center w-[94%] max-w-[920px] pointer-events-none">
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
                {/* Direct Gameplay Pad (4 buttons for Cyber Runner with Slide, 3 for Drift & Starforge) */}
                <div
                  className={`grid ${
                    activeGameId === 'cyber-runner' ? 'grid-cols-4' : 'grid-cols-3'
                  } sm:flex items-center gap-1.5 sm:gap-2 w-full sm:w-auto`}
                >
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
                    className="h-12 sm:h-11 px-2.5 sm:px-4 rounded-xl bg-neutral-800 hover:bg-neutral-700 active:bg-[#D65F24] text-white flex items-center justify-center gap-1 text-xs font-semibold cursor-pointer select-none touch-none"
                  >
                    <ArrowLeft className="w-4 h-4 shrink-0" />
                    <span className={activeGameId === 'cyber-runner' ? 'hidden xs:inline sm:inline' : ''}>Left</span>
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
                    className="h-12 sm:h-11 px-2.5 sm:px-4 rounded-xl bg-[#D65F24] hover:bg-[#B94E1A] text-white flex items-center justify-center gap-1.5 text-xs font-semibold cursor-pointer select-none touch-none whitespace-nowrap"
                  >
                    {activeGameId === 'velocity-drift' ? (
                      <Flame className="w-4 h-4 shrink-0" />
                    ) : (
                      <Zap className="w-4 h-4 shrink-0" />
                    )}
                    <span>
                      {activeGameId === 'velocity-drift'
                        ? 'Nitro'
                        : activeGameId === 'starforge-interceptor'
                        ? 'Fire'
                        : 'Jump'}
                    </span>
                  </button>

                  {activeGameId === 'cyber-runner' && (
                    <button
                      type="button"
                      aria-label="Cyber Slide"
                      onPointerDown={(e) => {
                        e.preventDefault();
                        controllerRef.current?.setInput({ down: true });
                        controllerRef.current?.triggerSlide();
                      }}
                      onPointerUp={() => controllerRef.current?.setInput({ down: false })}
                      onPointerCancel={() => controllerRef.current?.setInput({ down: false })}
                      onPointerLeave={() => controllerRef.current?.setInput({ down: false })}
                      className="h-12 sm:h-11 px-2.5 sm:px-4 rounded-xl bg-neutral-800 hover:bg-neutral-700 active:bg-cyan-600 text-cyan-200 flex items-center justify-center gap-1 text-xs font-semibold cursor-pointer select-none touch-none whitespace-nowrap"
                    >
                      <ArrowDown className="w-4 h-4 shrink-0" />
                      <span>Slide</span>
                    </button>
                  )}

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
                    className="h-12 sm:h-11 px-2.5 sm:px-4 rounded-xl bg-neutral-800 hover:bg-neutral-700 active:bg-[#D65F24] text-white flex items-center justify-center gap-1 text-xs font-semibold cursor-pointer select-none touch-none"
                  >
                    <span className={activeGameId === 'cyber-runner' ? 'hidden xs:inline sm:inline' : ''}>Right</span>
                    <ArrowRight className="w-4 h-4 shrink-0" />
                  </button>
                </div>

                {/* Desktop Utility Controls (Pause, Camera, Fullscreen, Restart, Mute) */}
                <div className="hidden sm:flex items-center gap-2 shrink-0">
                  {(hud.status === 'playing' || hud.status === 'paused') && (
                    <button
                      type="button"
                      onClick={handleTogglePause}
                      title="Pause or Resume (P)"
                      className="h-10 px-3 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-100 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      {hud.status === 'paused' ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                      {hud.status === 'paused' ? 'Resume' : 'Pause'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleToggleCamera}
                    title="Switch Camera View (C)"
                    className="h-10 px-3 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-100 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Video className="w-3.5 h-3.5 text-[#D65F24]" />
                    {hud.cameraMode === 'cockpit' ? 'Cockpit' : 'Chase'}
                  </button>
                  <button
                    type="button"
                    onClick={handleStart}
                    className="h-10 px-3 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-100 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Restart
                  </button>
                  <button
                    type="button"
                    onClick={handleToggleFullscreen}
                    aria-label={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
                    title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
                    className="h-10 w-10 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-100 flex items-center justify-center cursor-pointer"
                  >
                    {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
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
