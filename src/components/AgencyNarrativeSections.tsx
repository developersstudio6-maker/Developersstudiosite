import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Star,
  Quote,
  CheckCircle2,
  Compass,
  PenTool,
  Code2,
  Rocket,
} from 'lucide-react';
import {
  LEADERSHIP_TEAM,
  STUDIO_CONTACT,
  TECH_STACK_GROUPS,
  WHY_CHOOSE_US,
  WORK_PROCESS_STEPS,
} from '../data/studioData';
import type { TestimonialRecord } from '../lib/firebase';
import { siteApi, type PublicTeamMemberRecord } from '../lib/siteApi';

interface AgencyNarrativeSectionsProps {
  testimonials: TestimonialRecord[];
  liveTeam?: PublicTeamMemberRecord[];
  user: User | null;
  isAdmin: boolean;
  onRequestSignIn: () => Promise<void>;
  onRefreshTestimonials: () => Promise<void>;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}

const PROCESS_ICONS = [Compass, PenTool, Code2, Rocket];

export const AgencyNarrativeSections: React.FC<AgencyNarrativeSectionsProps> = ({
  testimonials,
  liveTeam = [],
  user,
  isAdmin,
  onRequestSignIn,
  onRefreshTestimonials,
  onToast,
}) => {
  const [carouselIdx, setCarouselIdx] = useState(0);
  const [showReviewForm, setShowReviewForm] = useState(false);
  const [clientName, setClientName] = useState('');
  const [clientRole, setClientRole] = useState('');
  const [projectCategory, setProjectCategory] = useState<
    'Web' | 'Games' | 'IoT' | 'Mobile' | 'AI' | 'Targeto'
  >('Targeto');
  const [feedback, setFeedback] = useState('');
  const [rating, setRating] = useState(5);
  const [submittingReview, setSubmittingReview] = useState(false);

  const safeIdx = testimonials.length > 0 ? carouselIdx % testimonials.length : 0;
  const activeTestimonial = testimonials[safeIdx];

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      await onRequestSignIn();
      return;
    }
    if (clientName.trim().length < 2 || clientRole.trim().length < 2 || feedback.trim().length < 10) {
      onToast('Please enter your name, role/context, and at least 10 characters of feedback.', 'error');
      return;
    }

    setSubmittingReview(true);
    try {
      await siteApi.submitTestimonial(
        {
          clientName: clientName.trim(),
          clientRole: clientRole.trim(),
          projectCategory,
          feedback: feedback.trim(),
          rating,
        },
        user
      );
      setClientName('');
      setClientRole('');
      setFeedback('');
      setRating(5);
      setShowReviewForm(false);
      await onRefreshTestimonials();
      onToast(
        isAdmin
          ? 'Verified testimonial published live!'
          : 'Thank you! Your review has been submitted for team verification.'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to submit review.', 'error');
    } finally {
      setSubmittingReview(false);
    }
  };

  // Merge live server-bound team roster with authentic leadership portraits & social links
  const displayedTeam = React.useMemo(() => {
    if (!liveTeam || liveTeam.length === 0) return LEADERSHIP_TEAM;
    const byName = new Map(LEADERSHIP_TEAM.map((m) => [m.name.toLowerCase(), m]));
    const byRole = new Map<string, (typeof LEADERSHIP_TEAM)[number]>([
      ['CEO', LEADERSHIP_TEAM[0]],
      ['CTO', LEADERSHIP_TEAM[1]],
      ['COO', LEADERSHIP_TEAM[2]],
      ['CFO', LEADERSHIP_TEAM[3]],
    ]);

    const merged = liveTeam.map((srv) => {
      const staticMatch =
        byName.get(srv.fullName.toLowerCase()) ||
        (srv.seniorityRank <= 4 ? byRole.get(srv.roleCode) : undefined);

      return {
        id: srv.id,
        name: srv.fullName || staticMatch?.name || 'Team Member',
        designation: srv.title || staticMatch?.designation || srv.roleCode,
        bio: srv.bio || staticMatch?.bio || `${srv.title || srv.roleCode} at DEVELOPERS STUDIO.`,
        focus:
          srv.skills && srv.skills.length > 0
            ? srv.skills.slice(0, 3).join(' · ')
            : staticMatch?.focus || srv.department || 'Product Engineering',
        photoUrl: staticMatch?.photoUrl || '',
        socials: staticMatch?.socials || [],
      };
    });

    return merged.length > 0 ? merged : LEADERSHIP_TEAM;
  }, [liveTeam]);

  return (
    <>
      {/* SECTION 10: WHY CHOOSE US */}
      <section className="py-12 sm:py-18 lg:py-24 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-8">
          <div className="flex items-end justify-between gap-4 mb-7 sm:mb-12">
            <div className="max-w-2xl">
              <p className="text-xs sm:text-sm font-semibold text-[#D65F24] mb-2">Built for Long-Term Impact</p>
              <h2 className="font-serif text-3xl sm:text-5xl font-bold text-[#111111] leading-[1.12]">
                Why Businesses Choose <span className="italic text-[#D65F24]">DEVELOPERS STUDIO</span>
              </h2>
            </div>
            <span className="md:hidden text-[11px] font-semibold text-[#D65F24] whitespace-nowrap pb-1">
              Swipe →
            </span>
          </div>

          <div className="flex overflow-x-auto snap-x snap-mandatory no-scrollbar gap-3.5 -mx-4 px-4 pb-2 md:mx-0 md:px-0 md:pb-0 md:grid md:grid-cols-2 lg:grid-cols-3 md:gap-6">
            {WHY_CHOOSE_US.map((item) => (
              <div
                key={item.index}
                className="min-w-[80vw] sm:min-w-[300px] md:min-w-0 snap-start shrink-0 md:shrink bg-[#F8F7F5] rounded-2xl border border-neutral-200/80 p-5 sm:p-7 hover:border-[#D65F24]/60 transition-colors"
              >
                <div className="font-mono text-xs font-bold text-[#D65F24] mb-3">{item.index}</div>
                <h3 className="font-serif text-xl sm:text-2xl font-bold text-[#111111]">{item.title}</h3>
                <p className="mt-2 sm:mt-3 text-xs sm:text-sm text-[#525252] leading-relaxed">{item.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* SECTION 11: TECHNOLOGY STACK */}
      <section className="py-12 sm:py-18 lg:py-24 bg-[#F8F7F5] border-y border-neutral-200/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-8">
          <div className="flex items-end justify-between gap-4 mb-7 sm:mb-12">
            <div className="max-w-2xl">
              <p className="text-xs sm:text-sm font-semibold text-[#D65F24] mb-2">Production Engineering Stack</p>
              <h2 className="font-serif text-3xl sm:text-5xl font-bold text-[#111111] leading-[1.12]">
                Technologies We <span className="italic text-[#D65F24]">Build With.</span>
              </h2>
              <p className="mt-2.5 sm:mt-4 text-sm sm:text-base text-[#777777]">
                Battle-tested frameworks, game engines, embedded hardware platforms, and AI APIs actively used by our team.
              </p>
            </div>
            <span className="md:hidden text-[11px] font-semibold text-[#D65F24] whitespace-nowrap pb-1">
              Swipe →
            </span>
          </div>

          <div className="flex overflow-x-auto snap-x snap-mandatory no-scrollbar gap-3.5 -mx-4 px-4 pb-2 md:mx-0 md:px-0 md:pb-0 md:grid md:grid-cols-2 lg:grid-cols-3 md:gap-6">
            {TECH_STACK_GROUPS.map((group) => (
              <div
                key={group.category}
                className="min-w-[82vw] sm:min-w-[320px] md:min-w-0 snap-start shrink-0 md:shrink bg-white rounded-2xl border border-neutral-200 p-5 sm:p-6"
              >
                <h3 className="text-sm font-bold text-[#111111] pb-2.5 mb-3.5 border-b border-neutral-100">
                  {group.category}
                </h3>
                <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
                  {group.items.map((tech) => (
                    <div
                      key={`${group.category}-${tech.name}`}
                      className="flex items-center gap-2.5 p-2 sm:p-2.5 rounded-xl bg-[#F8F7F5] border border-neutral-200/70"
                    >
                      <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-[#111111] text-white font-mono text-[11px] sm:text-xs font-bold flex items-center justify-center shrink-0">
                        {tech.mark}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#111111] truncate">
                          {tech.name}
                        </div>
                        <div className="text-[11px] text-[#777777] truncate">{tech.role}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* SECTION 12: ABOUT DEVELOPERS STUDIO (Dark & Orange Editorial Presentation) */}
      <section id="about" className="py-12 sm:py-18 lg:py-24 bg-[#111111] text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
            <div className="lg:col-span-5">
              <div className="flex items-center gap-3 mb-4 sm:mb-6">
                <img
                  src={STUDIO_CONTACT.logoUrl}
                  alt="DEVELOPERS STUDIO Emblem"
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 sm:w-14 sm:h-14 rounded-full border border-neutral-700"
                />
                <div>
                  <div className="text-xs font-semibold text-[#D65F24]">
                    Founded in Punjab, India
                  </div>
                  <div className="font-serif text-lg sm:text-xl font-bold text-white">
                    DEVELOPERS STUDIO
                  </div>
                </div>
              </div>

              <h2 className="font-serif text-3xl sm:text-5xl font-bold leading-[1.12] text-white">
                We Are More Than <span className="italic text-[#D65F24]">Developers.</span>
              </h2>
              <p className="mt-4 text-sm sm:text-base text-neutral-300 leading-relaxed">
                DEVELOPERS STUDIO is a technology-focused development team building digital products, modern software solutions, interactive 3D games, and practical hardware experiences—led by Targeto.in serving 25,000+ exam aspirants.
              </p>
            </div>

            <div className="lg:col-span-7 flex overflow-x-auto snap-x snap-mandatory no-scrollbar gap-3.5 -mx-4 px-4 pb-2 sm:mx-0 sm:px-0 sm:pb-0 sm:grid sm:grid-cols-2 sm:gap-5">
              <div className="min-w-[78vw] sm:min-w-0 snap-start shrink-0 bg-neutral-900/90 border border-neutral-800 rounded-2xl p-5 sm:p-6">
                <div className="font-mono text-xs text-[#D65F24] font-semibold mb-2">01 · VISION</div>
                <h3 className="font-serif text-lg sm:text-xl font-bold text-white">
                  Engineering Useful Technology
                </h3>
                <p className="mt-2 text-xs sm:text-sm text-neutral-300 leading-relaxed">
                  To build software, games, and smart hardware from India that solve real daily challenges with precision, clarity, and reliability.
                </p>
              </div>

              <div className="min-w-[78vw] sm:min-w-0 snap-start shrink-0 bg-neutral-900/90 border border-neutral-800 rounded-2xl p-5 sm:p-6">
                <div className="font-mono text-xs text-[#D65F24] font-semibold mb-2">02 · MISSION</div>
                <h3 className="font-serif text-lg sm:text-xl font-bold text-white">
                  Turn Bold Ideas Into Shipped Products
                </h3>
                <p className="mt-2 text-xs sm:text-sm text-neutral-300 leading-relaxed">
                  Partner directly with founders, educators, and businesses to ship fast, responsive, maintainable digital systems—without agency bloat.
                </p>
              </div>

              <div className="min-w-[78vw] sm:min-w-0 snap-start shrink-0 bg-neutral-900/90 border border-neutral-800 rounded-2xl p-5 sm:p-6">
                <div className="font-mono text-xs text-[#D65F24] font-semibold mb-2">
                  03 · APPROACH
                </div>
                <h3 className="font-serif text-lg sm:text-xl font-bold text-white">
                  Product-First Execution
                </h3>
                <p className="mt-2 text-xs sm:text-sm text-neutral-300 leading-relaxed">
                  We obsess over real user retention, offline resilience, clean visual hierarchy, and measurable performance rather than surface-level templates.
                </p>
              </div>

              <div className="min-w-[78vw] sm:min-w-0 snap-start shrink-0 bg-neutral-900/90 border border-neutral-800 rounded-2xl p-5 sm:p-6">
                <div className="font-mono text-xs text-[#D65F24] font-semibold mb-2">
                  04 · JOURNEY
                </div>
                <h3 className="font-serif text-lg sm:text-xl font-bold text-white">
                  From Student Challenges to Full-Stack Studio
                </h3>
                <p className="mt-2 text-xs sm:text-sm text-neutral-300 leading-relaxed">
                  Born in Punjab, India, our team proved its execution with Targeto.in—now bringing the same discipline to web, mobile, 3D games, AI, and IoT clients.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 13: OUR LEADERSHIP TEAM (Real Cropped Portraits & Authentic Bios) */}
      <section className="py-12 sm:py-18 lg:py-24 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-8">
          <div className="flex items-end justify-between gap-4 mb-7 sm:mb-12">
            <div className="max-w-2xl">
              <p className="text-xs sm:text-sm font-semibold text-[#D65F24] mb-2">Leadership &amp; Builders</p>
              <h2 className="font-serif text-3xl sm:text-5xl font-bold text-[#111111] leading-[1.12]">
                Meet the <span className="italic text-[#D65F24]">Team</span> Behind DEVELOPERS STUDIO.
              </h2>
              <p className="mt-2.5 sm:mt-4 text-sm sm:text-base text-[#777777]">
                The leadership team engineering Targeto.in and delivering software, games, and smart technology for clients.
              </p>
            </div>
            <span className="md:hidden text-[11px] font-semibold text-[#D65F24] whitespace-nowrap pb-1">
              Swipe →
            </span>
          </div>

          <div className="flex overflow-x-auto snap-x snap-mandatory no-scrollbar gap-4 -mx-4 px-4 pb-2 md:mx-0 md:px-0 md:pb-0 md:grid md:grid-cols-2 md:gap-6">
            {displayedTeam.map((member) => (
              <article
                key={member.id}
                className="min-w-[84vw] sm:min-w-[340px] md:min-w-0 snap-start shrink-0 md:shrink bg-[#F8F7F5] rounded-2xl border border-neutral-200 p-5 sm:p-7 flex flex-col sm:flex-row items-start gap-4 sm:gap-6 hover:border-[#D65F24]/60 transition-colors"
              >
                <div className="w-20 h-20 sm:w-32 sm:h-32 rounded-2xl overflow-hidden border border-neutral-200 bg-[#111111] shrink-0 flex items-center justify-center">
                  {member.photoUrl ? (
                    <img
                      src={member.photoUrl}
                      alt={`${member.name} — ${member.designation} at DEVELOPERS STUDIO`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="font-serif text-2xl sm:text-3xl font-bold text-[#D65F24]">
                      {member.name
                        .split(' ')
                        .map((p) => p[0])
                        .join('')
                        .slice(0, 2)
                        .toUpperCase()}
                    </span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-[#D65F24]">{member.designation}</div>
                  <h3 className="font-serif text-xl sm:text-2xl font-bold text-[#111111] mt-0.5">
                    {member.name}
                  </h3>
                  <p className="mt-2 text-xs sm:text-sm text-[#525252] leading-relaxed">{member.bio}</p>
                  <div className="mt-3.5 pt-3 border-t border-neutral-200/80 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-[#777777]">{member.focus}</span>
                    <div className="flex items-center gap-3">
                      {member.socials.map((soc) => (
                        <a
                          key={soc.label}
                          href={soc.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-semibold text-[#111111] hover:text-[#D65F24] inline-flex items-center gap-1"
                        >
                          <span>{soc.label}</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      ))}
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* SECTION 14: WORK PROCESS (Horizontal Swipe on Mobile, 4-Col Timeline on Desktop) */}
      <section className="py-12 sm:py-18 lg:py-24 bg-[#F8F7F5] border-y border-neutral-200/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-8">
          <div className="flex items-end justify-between gap-4 mb-7 sm:mb-12">
            <div className="max-w-2xl">
              <p className="text-xs sm:text-sm font-semibold text-[#D65F24] mb-2">How We Deliver</p>
              <h2 className="font-serif text-3xl sm:text-5xl font-bold text-[#111111] leading-[1.12]">
                From Idea to <span className="italic text-[#D65F24]">Reality.</span>
              </h2>
            </div>
            <span className="lg:hidden text-[11px] font-semibold text-[#D65F24] whitespace-nowrap pb-1">
              Swipe →
            </span>
          </div>

          <div className="relative flex overflow-x-auto snap-x snap-mandatory no-scrollbar gap-3.5 -mx-4 px-4 pb-2 lg:mx-0 lg:px-0 lg:pb-0 lg:grid lg:grid-cols-4 lg:gap-6">
            {/* Desktop connecting horizontal line */}
            <div
              aria-hidden="true"
              className="hidden lg:block absolute top-11 left-[12%] right-[12%] h-[1px] bg-neutral-300"
            />
            {WORK_PROCESS_STEPS.map((step, i) => {
              const Icon = PROCESS_ICONS[i] || Compass;
              return (
                <div
                  key={step.step}
                  className="min-w-[76vw] sm:min-w-[260px] lg:min-w-0 snap-start shrink-0 lg:shrink relative bg-white rounded-2xl border border-neutral-200 p-5 sm:p-7"
                >
                  <div className="flex items-center justify-between mb-4">
                    <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-[#111111] text-white flex items-center justify-center relative z-10">
                      <Icon className="w-5 h-5 text-[#D65F24]" />
                    </div>
                    <span className="font-mono text-base sm:text-lg font-bold text-[#D65F24]">{step.step}</span>
                  </div>
                  <h3 className="font-serif text-xl sm:text-2xl font-bold text-[#111111]">{step.title}</h3>
                  <p className="mt-2 text-xs sm:text-sm text-[#525252] leading-relaxed">
                    {step.description}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* SECTION 15: VERIFIED TESTIMONIALS CAROUSEL (Zero Fabricated Fake Reviews) */}
      <section className="py-12 sm:py-18 lg:py-24 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
            <div>
              <p className="text-sm font-semibold text-[#D65F24] mb-2">Verified Client Feedback</p>
              <h2 className="font-serif text-3xl sm:text-4xl font-bold text-[#111111]">
                What Our Clients &amp; Users <span className="italic text-[#D65F24]">Say.</span>
              </h2>
            </div>

            <button
              type="button"
              onClick={() => {
                if (!user) {
                  onRequestSignIn();
                } else {
                  setClientName(user.displayName || '');
                  setShowReviewForm((prev) => !prev);
                }
              }}
              className="px-4 py-2.5 rounded-xl border border-neutral-300 hover:border-[#D65F24] text-xs sm:text-sm font-semibold text-[#111111] transition-colors cursor-pointer self-start sm:self-auto"
            >
              {showReviewForm ? 'Close Review Form' : 'Submit Verified Feedback'}
            </button>
          </div>

          {showReviewForm && (
            <form
              onSubmit={handleSubmitReview}
              className="mb-10 bg-[#F8F7F5] rounded-2xl border border-neutral-200 p-6 sm:p-7 space-y-4"
            >
              <div className="text-sm font-bold text-[#111111]">
                Share Your Experience with DEVELOPERS STUDIO or Targeto.in
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <input
                  type="text"
                  required
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  maxLength={80}
                  placeholder="Your Full Name"
                  className="h-11 px-4 rounded-xl bg-white border border-neutral-300 text-sm focus:border-[#D65F24] focus:outline-none"
                />
                <input
                  type="text"
                  required
                  value={clientRole}
                  onChange={(e) => setClientRole(e.target.value)}
                  maxLength={100}
                  placeholder="Role / Organization or Exam Target"
                  className="h-11 px-4 rounded-xl bg-white border border-neutral-300 text-sm focus:border-[#D65F24] focus:outline-none"
                />
                <select
                  value={projectCategory}
                  onChange={(e) =>
                    setProjectCategory(
                      e.target.value as 'Web' | 'Games' | 'IoT' | 'Mobile' | 'AI' | 'Targeto'
                    )
                  }
                  className="h-11 px-4 rounded-xl bg-white border border-neutral-300 text-sm focus:border-[#D65F24] focus:outline-none"
                >
                  <option value="Targeto">Targeto.in</option>
                  <option value="Web">Web Development</option>
                  <option value="Games">Game Development</option>
                  <option value="Mobile">App Development</option>
                  <option value="IoT">IoT Systems</option>
                  <option value="AI">AI Solutions</option>
                </select>
              </div>

              <textarea
                required
                rows={3}
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
                maxLength={600}
                placeholder="Tell others about the product, delivery experience, or results..."
                className="w-full p-4 rounded-xl bg-white border border-neutral-300 text-sm focus:border-[#D65F24] focus:outline-none"
              />

              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#171717]">
                  <span>Rating:</span>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setRating(n)}
                      aria-label={`Rate ${n} out of 5`}
                      className="p-1 cursor-pointer"
                    >
                      <Star
                        className={`w-4 h-4 ${
                          n <= rating ? 'fill-[#D65F24] text-[#D65F24]' : 'text-neutral-300'
                        }`}
                      />
                    </button>
                  ))}
                </div>
                <button
                  type="submit"
                  disabled={submittingReview}
                  className="px-5 py-2.5 rounded-xl bg-[#D65F24] hover:bg-[#B94E1A] text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
                >
                  {submittingReview ? 'Submitting...' : 'Submit Review'}
                </button>
              </div>
            </form>
          )}

          {testimonials.length === 0 ? (
            <div className="bg-[#F8F7F5] rounded-2xl border border-neutral-200 p-8 sm:p-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
              <div className="max-w-xl">
                <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#008A3E] mb-2">
                  <CheckCircle2 className="w-4 h-4" />
                  100% Authentic Review Policy
                </div>
                <h3 className="font-serif text-2xl font-bold text-[#111111]">
                  We Only Publish Verified Client &amp; Student Feedback.
                </h3>
                <p className="mt-2 text-sm text-[#525252] leading-relaxed">
                  Rather than displaying placeholder quotes, DEVELOPERS STUDIO publishes only verified reviews submitted by real clients and Targeto.in students after team approval in our Admin Portal.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!user) onRequestSignIn();
                  else setShowReviewForm(true);
                }}
                className="px-5 py-3 rounded-xl bg-[#111111] hover:bg-[#D65F24] text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                Be the First to Leave Verified Feedback
              </button>
            </div>
          ) : (
            <div className="bg-[#F8F7F5] rounded-2xl border border-neutral-200 p-7 sm:p-10">
              <div className="flex items-start justify-between gap-4">
                <Quote className="w-8 h-8 text-[#D65F24]/50 shrink-0" />
                {testimonials.length > 1 && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      aria-label="Previous testimonial"
                      onClick={() =>
                        setCarouselIdx((i) => (i - 1 + testimonials.length) % testimonials.length)
                      }
                      className="w-10 h-10 rounded-xl bg-white border border-neutral-200 hover:border-[#111111] flex items-center justify-center cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      aria-label="Next testimonial"
                      onClick={() => setCarouselIdx((i) => (i + 1) % testimonials.length)}
                      className="w-10 h-10 rounded-xl bg-white border border-neutral-200 hover:border-[#111111] flex items-center justify-center cursor-pointer"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>

              {activeTestimonial && (
                <div className="mt-5">
                  <p className="font-serif text-xl sm:text-2xl text-[#111111] leading-relaxed">
                    “{activeTestimonial.feedback}”
                  </p>
                  <div className="mt-6 flex flex-wrap items-center justify-between gap-4 pt-5 border-t border-neutral-200/80">
                    <div className="flex items-center gap-3.5">
                      <div className="w-11 h-11 rounded-full bg-[#111111] text-white font-serif font-bold flex items-center justify-center">
                        {activeTestimonial.clientName
                          .split(' ')
                          .map((p) => p[0])
                          .join('')
                          .slice(0, 2)
                          .toUpperCase()}
                      </div>
                      <div>
                        <div className="text-sm font-bold text-[#111111]">
                          {activeTestimonial.clientName}
                        </div>
                        <div className="text-xs text-[#777777]">
                          {activeTestimonial.clientRole} · {activeTestimonial.projectCategory}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      {Array.from({ length: activeTestimonial.rating }).map((_, idx) => (
                        <Star
                          key={idx}
                          className="w-4 h-4 fill-[#D65F24] text-[#D65F24]"
                        />
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </section>
    </>
  );
};
