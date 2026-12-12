import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  ExternalLink,
  Gamepad2,
  X,
  Smartphone,
  Clock,
  RefreshCw,
  BookOpen,
} from 'lucide-react';
import {
  BUILTIN_SHOWCASE_PROJECTS,
  STUDIO_CONTACT,
  TARGETO_DETAILS,
  type ShowcaseProject,
} from '../data/studioData';
import type { CustomProjectRecord, GameId, ServiceType } from '../lib/firebase';

interface ProjectsShowcaseProps {
  customProjects: CustomProjectRecord[];
  onPlayArcadeGame: (gameId: GameId) => void;
  onRequestQuoteForProject: (service: ServiceType, note: string) => void;
}

type FilterCategory = 'All' | 'Web' | 'Games' | 'IoT' | 'Mobile' | 'AI';

const FILTER_CATEGORIES: FilterCategory[] = ['All', 'Web', 'Games', 'IoT', 'Mobile', 'AI'];

export const ProjectsShowcase: React.FC<ProjectsShowcaseProps> = ({
  customProjects,
  onPlayArcadeGame,
  onRequestQuoteForProject,
}) => {
  const [targetoTab, setTargetoTab] = useState<'features' | 'pricing' | 'pwa'>('features');
  const [targetoModalOpen, setTargetoModalOpen] = useState(false);
  const [activeCategory, setActiveCategory] = useState<FilterCategory>('All');
  const [activeCaseStudy, setActiveCaseStudy] = useState<ShowcaseProject | null>(null);

  const mergedProjects: ShowcaseProject[] = [
    ...customProjects.map((cp) => ({
      id: cp.id,
      title: cp.title,
      category: cp.category,
      statusLabel: cp.liveUrl ? 'Live Client Project' : 'Studio Delivery',
      summary: cp.summary,
      highlights: cp.highlights,
      technologies: cp.technologies,
      imageUrl: cp.imageUrl || '',
      liveUrl: cp.liveUrl || undefined,
      featured: cp.featured,
    })),
    ...BUILTIN_SHOWCASE_PROJECTS,
  ];

  const visibleProjects =
    activeCategory === 'All'
      ? mergedProjects
      : mergedProjects.filter((p) => p.category === activeCategory);

  const mapCategoryToService = (cat: ShowcaseProject['category']): ServiceType => {
    switch (cat) {
      case 'Games':
        return 'Game Development';
      case 'IoT':
        return 'IoT Systems';
      case 'Mobile':
        return 'App Development';
      case 'AI':
        return 'AI & Voice Solutions';
      default:
        return 'Website Development';
    }
  };

  return (
    <section id="projects" className="py-12 sm:py-18 lg:py-24 bg-[#F8F7F5]">
      <div className="max-w-7xl mx-auto px-4 sm:px-8">
        {/* Section Heading */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 mb-8 sm:mb-12">
          <div className="max-w-2xl">
            <p className="text-xs sm:text-sm font-semibold text-[#D65F24] mb-2">
              Flagship Work &amp; Live Engineering
            </p>
            <h2 className="font-serif text-3xl sm:text-5xl font-bold text-[#111111] tracking-tight leading-[1.12]">
              Projects That <span className="italic text-[#D65F24]">Speak for Us.</span>
            </h2>
            <p className="mt-2.5 sm:mt-4 text-sm sm:text-base text-[#777777] leading-relaxed">
              Every project showcased below is either live in production—led by our flagship platform Targeto.in—or playable right on this page.
            </p>
          </div>
        </div>

        {/* FLAGSHIP PROJECT 1: TARGETO.IN DEEP-DIVE CARD */}
        <div className="bg-white rounded-2xl sm:rounded-3xl border border-neutral-200 overflow-hidden shadow-xs mb-10 sm:mb-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
            {/* Left Showcase Image + Verified Emblem */}
            <div className="lg:col-span-6 relative bg-[#111111] min-h-[220px] sm:min-h-[300px] lg:min-h-[460px]">
              <img
                src={TARGETO_DETAILS.image}
                alt="Targeto.in daily study planner and NEET/JEE exam preparation dashboard"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
              <div className="absolute bottom-5 left-5 right-5 flex items-end justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <img
                    src={STUDIO_CONTACT.targetoBadgeUrl}
                    alt="DEVELOPERS STUDIO × TARGETO emblem"
                    referrerPolicy="no-referrer"
                    className="w-14 h-14 rounded-xl object-cover border border-white/20 bg-[#111111]"
                  />
                  <div>
                    <div className="text-xs font-medium text-neutral-300">
                      Flagship Live Product · targeto.in
                    </div>
                    <div className="font-serif text-2xl font-bold text-white">TARGETO</div>
                  </div>
                </div>
                <div className="text-right font-mono tabular-nums shrink-0">
                  <div className="text-base sm:text-xl font-bold text-[#D65F24]">25,000+</div>
                  <div className="text-[10px] sm:text-[11px] text-neutral-300">Students</div>
                </div>
              </div>
            </div>

            {/* Right Interactive Breakdown */}
            <div className="lg:col-span-6 p-5 sm:p-8 lg:p-10 flex flex-col justify-between">
              <div>
                <div className="text-[11px] sm:text-xs font-semibold text-[#777777] mb-1.5 sm:mb-2">
                  EdTech Platform · NEET UG, JEE Mains &amp; Advanced · Offline PWA
                </div>
                <h3 className="font-serif text-2xl sm:text-4xl font-bold text-[#111111]">
                  Targeto <span className="italic text-[#D65F24]">(targeto.in)</span>
                </h3>
                <p className="mt-2.5 sm:mt-3 text-xs sm:text-base text-[#525252] leading-relaxed">
                  {TARGETO_DETAILS.description}
                </p>

                {/* Interactive Sub-Tabs for Targeto Deep Dive */}
                <div className="mt-5 flex items-center gap-1 bg-[#F8F7F5] p-1 rounded-xl border border-neutral-200 overflow-x-auto no-scrollbar w-full sm:w-fit">
                  {(
                    [
                      ['features', 'Core Study Engine'],
                      ['pricing', 'Plans (₹0 / ₹149)'],
                      ['pwa', 'PWA & Impact'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setTargetoTab(key)}
                      className={`min-h-[38px] px-3 sm:px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        targetoTab === key
                          ? 'bg-white text-[#111111] shadow-xs'
                          : 'text-[#777777] hover:text-[#111111]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {/* Tab Panels */}
                <div className="mt-5">
                  {targetoTab === 'features' && (
                    <ul className="space-y-2.5">
                      {TARGETO_DETAILS.coreFeatures.slice(0, 5).map((feat) => (
                        <li key={feat.title} className="flex items-start gap-2.5 text-sm">
                          <Check className="w-4 h-4 text-[#D65F24] shrink-0 mt-0.5" />
                          <span className="text-[#525252]">
                            <strong className="text-[#111111]">{feat.title}:</strong>{' '}
                            {feat.detail}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}

                  {targetoTab === 'pricing' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      {TARGETO_DETAILS.plans.map((plan) => (
                        <div
                          key={plan.name}
                          className={`rounded-xl p-4 border ${
                            plan.highlighted
                              ? 'bg-[#111111] text-white border-[#111111]'
                              : 'bg-[#F8F7F5] text-[#171717] border-neutral-200'
                          }`}
                        >
                          <div className="text-xs font-semibold text-[#D65F24]">{plan.name}</div>
                          <div className="mt-1 flex items-baseline gap-1 font-mono tabular-nums">
                            <span className="text-2xl font-bold">{plan.price}</span>
                            <span
                              className={`text-xs ${
                                plan.highlighted ? 'text-neutral-400' : 'text-[#777777]'
                              }`}
                            >
                              /{plan.cadence}
                            </span>
                          </div>
                          <ul className="mt-3 space-y-1.5 text-xs">
                            {plan.features.map((f) => (
                              <li key={f} className="flex items-start gap-1.5">
                                <Check className="w-3.5 h-3.5 text-[#D65F24] shrink-0 mt-0.5" />
                                <span
                                  className={
                                    plan.highlighted ? 'text-neutral-200' : 'text-[#525252]'
                                  }
                                >
                                  {f}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  )}

                  {targetoTab === 'pwa' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="rounded-xl bg-[#F8F7F5] border border-neutral-200 p-4">
                        <Smartphone className="w-4 h-4 text-[#D65F24] mb-2" />
                        <div className="text-sm font-bold text-[#111111]">
                          Cross-Platform Offline PWA
                        </div>
                        <p className="mt-1 text-xs text-[#525252] leading-relaxed">
                          Installable on Android, iOS, and desktop. Students check off 45-minute tasks offline and sync automatically when reconnected.
                        </p>
                      </div>
                      <div className="rounded-xl bg-[#F8F7F5] border border-neutral-200 p-4">
                        <Clock className="w-4 h-4 text-[#00B050] mb-2" />
                        <div className="text-sm font-bold text-[#111111]">
                          98.4% Task Completion
                        </div>
                        <p className="mt-1 text-xs text-[#525252] leading-relaxed">
                          Used by over 25,000 enrolled students with built-in 45-min focus timer, background audio, XP streaks, and weak-spot analysis.
                        </p>
                      </div>
                      <div className="sm:col-span-2 rounded-xl bg-[#F8F7F5] border border-neutral-200 p-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[#525252]">
                        <span>
                          <strong className="text-[#111111]">Leadership:</strong> Anikat (CEO &amp; Founder), Obaid Awan (CTO &amp; Lead Dev), Suhaib Awan (COO), Akhil (CFO)
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-6 sm:mt-7 pt-4 sm:pt-5 border-t border-neutral-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 sm:gap-4">
                <div className="text-[11px] sm:text-xs text-[#777777]">
                  {TARGETO_DETAILS.technologies.join(' · ')}
                </div>
                <div className="grid grid-cols-2 sm:flex items-center gap-2.5 sm:gap-3 w-full sm:w-auto">
                  <a
                    href={TARGETO_DETAILS.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[44px] inline-flex items-center justify-center gap-1.5 sm:gap-2 px-4 sm:px-5 py-2.5 rounded-full bg-[#D65F24] hover:bg-[#B94E1A] text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
                  >
                    <span>Visit Targeto</span>
                    <ExternalLink className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                  </a>
                  <button
                    type="button"
                    onClick={() => setTargetoModalOpen(true)}
                    className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 sm:px-5 py-2.5 rounded-full border border-neutral-300 hover:border-[#111111] text-[#111111] text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <span>Case Study</span>
                    <ArrowRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Category Filter Tabs for Additional Projects & Interactive Demos */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 mb-6 sm:mb-8">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-serif text-2xl sm:text-3xl font-bold text-[#111111]">
              Interactive Demos &amp; Domain Showcases
            </h3>
            <span className="md:hidden text-[11px] font-semibold text-[#D65F24] whitespace-nowrap">
              Swipe →
            </span>
          </div>
          <div className="flex items-center gap-1.5 bg-white p-1 rounded-xl border border-neutral-200 overflow-x-auto no-scrollbar max-w-full">
            {FILTER_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  activeCategory === cat
                    ? 'bg-[#111111] text-white'
                    : 'text-[#777777] hover:text-[#111111]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Horizontal snap-swipe deck on mobile; Grid on tablet/desktop */}
        <div className="flex overflow-x-auto snap-x snap-mandatory no-scrollbar gap-4 -mx-4 px-4 pb-2 md:mx-0 md:px-0 md:pb-0 md:grid md:grid-cols-2 lg:grid-cols-3 md:gap-6">
          {visibleProjects.map((project) => (
            <article
              key={project.id}
              className="min-w-[84vw] sm:min-w-[340px] md:min-w-0 snap-start shrink-0 md:shrink bg-white rounded-2xl border border-neutral-200 overflow-hidden flex flex-col justify-between hover:border-[#D65F24]/70 transition-colors"
            >
              <div>
                {/* Resilient Visual Slot (Generated Image OR Custom Architectural Visual for 3D Game Demos) */}
                <div className="aspect-[4/3] bg-[#111111] relative overflow-hidden">
                  {project.imageUrl ? (
                    <img
                      src={project.imageUrl}
                      alt={project.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-[#111111] via-[#1c1f2b] to-[#2e1a12] p-6 flex flex-col justify-between">
                      <div className="flex items-center justify-between text-xs font-mono text-neutral-400">
                        <span>THREE.JS WEBGL</span>
                        <span className="text-[#D65F24]">60FPS PBR</span>
                      </div>
                      <div className="my-auto py-4">
                        <div className="w-12 h-12 rounded-xl bg-[#D65F24]/15 border border-[#D65F24]/40 text-[#D65F24] flex items-center justify-center mb-3">
                          <Gamepad2 className="w-6 h-6" />
                        </div>
                        <div className="font-serif text-2xl font-bold text-white leading-snug">
                          {project.title.split('—')[0]}
                        </div>
                      </div>
                      <div className="text-xs text-neutral-300">
                        Click Play Live 3D Demo below to launch
                      </div>
                    </div>
                  )}
                </div>

                <div className="p-6">
                  <div className="text-xs font-medium text-[#777777]">
                    <span>{project.category}</span>
                    <span aria-hidden="true" className="mx-1.5 text-[#D65F24]">·</span>
                    <span>{project.statusLabel}</span>
                  </div>
                  <h4 className="font-serif text-xl font-bold text-[#111111] mt-1.5">
                    {project.title}
                  </h4>
                  <p className="mt-2.5 text-sm text-[#525252] leading-relaxed">
                    {project.summary}
                  </p>
                  <div className="mt-4 text-xs text-[#777777]">
                    {project.technologies.join(' · ')}
                  </div>
                </div>
              </div>

              <div className="px-6 py-4 border-t border-neutral-100 flex items-center justify-between gap-3">
                {project.arcadeGameId ? (
                  <button
                    type="button"
                    onClick={() => onPlayArcadeGame(project.arcadeGameId!)}
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#D65F24] hover:text-[#B94E1A] cursor-pointer"
                  >
                    <Gamepad2 className="w-4 h-4" />
                    <span>Play 3D Demo</span>
                  </button>
                ) : project.liveUrl ? (
                  <a
                    href={project.liveUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#D65F24] hover:text-[#B94E1A]"
                  >
                    <span>Live Demo</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      onRequestQuoteForProject(
                        mapCategoryToService(project.category),
                        `Interested in building a solution similar to ${project.title}.`
                      )
                    }
                    className="text-sm font-semibold text-[#D65F24] hover:text-[#B94E1A] cursor-pointer"
                  >
                    Build Similar →
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setActiveCaseStudy(project)}
                  className="text-xs font-semibold text-[#111111] hover:text-[#D65F24] cursor-pointer"
                >
                  Case Study
                </button>
              </div>
            </article>
          ))}
        </div>
      </div>

      {/* Targeto Full Case Study Modal */}
      {targetoModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Targeto.in Case Study"
          className="fixed inset-0 z-50 bg-black/65 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setTargetoModalOpen(false)}
        >
          <div
            className="bg-white rounded-t-3xl sm:rounded-2xl border-t sm:border border-neutral-200 max-w-2xl w-full max-h-[90dvh] overflow-y-auto p-5 sm:p-8 pb-7 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sm:hidden w-10 h-1 rounded-full bg-neutral-300 mx-auto mb-3.5" aria-hidden="true" />
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-neutral-100">
              <div className="flex items-center gap-3">
                <img
                  src={STUDIO_CONTACT.targetoBadgeUrl}
                  alt="Targeto emblem"
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded-xl object-cover"
                />
                <div>
                  <div className="text-xs font-semibold text-[#D65F24]">
                    Flagship Case Study · Live at targeto.in
                  </div>
                  <h3 className="font-serif text-2xl sm:text-3xl font-bold text-[#111111]">
                    TARGETO — Exam Precision Engine
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTargetoModalOpen(false)}
                aria-label="Close modal"
                className="w-9 h-9 rounded-lg hover:bg-neutral-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="mt-4 text-sm text-[#525252] leading-relaxed">
              {TARGETO_DETAILS.description}
            </p>

            <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-3">
              {TARGETO_DETAILS.verifiedMetrics.map((m) => (
                <div
                  key={m.label}
                  className="bg-[#F8F7F5] border border-neutral-200 rounded-xl p-3.5 text-center"
                >
                  <div className="font-mono text-lg font-bold text-[#D65F24] tabular-nums">
                    {m.value.toLocaleString()}
                    {m.suffix}
                  </div>
                  <div className="text-[11px] font-semibold text-[#111111] mt-1">{m.label}</div>
                </div>
              ))}
            </div>

            <div className="mt-6 space-y-3">
              <h4 className="text-xs font-bold text-[#111111] flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-[#D65F24]" />
                Engineering &amp; Learning Architecture
              </h4>
              {TARGETO_DETAILS.coreFeatures.map((item) => (
                <div
                  key={item.title}
                  className="p-3.5 rounded-xl bg-[#F8F7F5] border border-neutral-200/80 text-sm"
                >
                  <div className="font-semibold text-[#111111] flex items-center gap-2">
                    <RefreshCw className="w-3.5 h-3.5 text-[#D65F24]" />
                    {item.title}
                  </div>
                  <p className="mt-1 text-xs text-[#525252] leading-relaxed">{item.detail}</p>
                </div>
              ))}
            </div>

            <div className="mt-7 flex flex-wrap items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setTargetoModalOpen(false)}
                className="px-4 py-2.5 rounded-xl border border-neutral-200 text-sm font-semibold text-neutral-700 cursor-pointer"
              >
                Close
              </button>
              <a
                href={TARGETO_DETAILS.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#D65F24] hover:bg-[#B94E1A] text-white text-sm font-semibold"
              >
                <span>Open targeto.in</span>
                <ExternalLink className="w-4 h-4" />
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Generic Project Case Study Modal */}
      {activeCaseStudy && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={activeCaseStudy.title}
          className="fixed inset-0 z-50 bg-black/65 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setActiveCaseStudy(null)}
        >
          <div
            className="bg-white rounded-t-3xl sm:rounded-2xl border-t sm:border border-neutral-200 max-w-lg w-full max-h-[88dvh] overflow-y-auto p-5 sm:p-8 pb-7 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sm:hidden w-10 h-1 rounded-full bg-neutral-300 mx-auto mb-3.5" aria-hidden="true" />
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="text-xs font-medium text-[#777777]">
                  {activeCaseStudy.category} · {activeCaseStudy.statusLabel}
                </div>
                <h3 className="font-serif text-2xl font-bold text-[#111111] mt-1">
                  {activeCaseStudy.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveCaseStudy(null)}
                aria-label="Close case study"
                className="w-9 h-9 rounded-lg hover:bg-neutral-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="mt-4 text-sm text-[#525252] leading-relaxed">
              {activeCaseStudy.summary}
            </p>

            <div className="mt-5">
              <div className="text-xs font-semibold text-[#777777] mb-2">Key Highlights</div>
              <ul className="space-y-2">
                {activeCaseStudy.highlights.map((h) => (
                  <li key={h} className="flex items-start gap-2 text-sm text-[#171717]">
                    <Check className="w-4 h-4 text-[#D65F24] shrink-0 mt-0.5" />
                    <span>{h}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-5 pt-4 border-t border-neutral-100 text-xs text-[#777777]">
              <strong className="text-[#111111]">Technologies: </strong>
              {activeCaseStudy.technologies.join(' · ')}
            </div>

            <div className="mt-6 flex flex-wrap justify-end gap-3">
              {activeCaseStudy.arcadeGameId && (
                <button
                  type="button"
                  onClick={() => {
                    const gid = activeCaseStudy.arcadeGameId!;
                    setActiveCaseStudy(null);
                    onPlayArcadeGame(gid);
                  }}
                  className="px-5 py-2.5 rounded-xl bg-[#111111] hover:bg-[#D65F24] text-white text-sm font-semibold cursor-pointer"
                >
                  Play 3D Demo
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const svc = mapCategoryToService(activeCaseStudy.category);
                  const title = activeCaseStudy.title;
                  setActiveCaseStudy(null);
                  onRequestQuoteForProject(svc, `Interested in building a project similar to ${title}.`);
                }}
                className="px-5 py-2.5 rounded-xl bg-[#D65F24] hover:bg-[#B94E1A] text-white text-sm font-semibold cursor-pointer"
              >
                Request Similar Project
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
