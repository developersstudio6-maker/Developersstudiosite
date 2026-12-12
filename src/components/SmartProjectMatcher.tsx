import React, { useRef, useState } from 'react';
import {
  Search,
  ImagePlus,
  X,
  ArrowRight,
  Loader2,
  ExternalLink,
  AlertCircle,
} from 'lucide-react';
import type { ServiceType } from '../lib/firebase';

interface SmartMatchResult {
  id: string;
  title: string;
  category: string;
  serviceOption: ServiceType;
  summary: string;
  stack: string[];
  deliverables: string[];
  anchor: string;
  liveUrl?: string;
  similarity: number;
  matchPercent: number;
}

interface SmartProjectMatcherProps {
  onApplyToQuote: (service: ServiceType, description: string) => void;
}

const SAMPLE_PROMPTS = [
  'NEET & JEE exam preparation app with 45-minute daily targets and offline PWA',
  'Interactive 3D car racing game in browser with global leaderboard',
  'ESP32 smart greenhouse sensor automation with remote dashboard',
  'AI voice assistant and modern e-commerce web store for my business',
];

export const SmartProjectMatcher: React.FC<SmartProjectMatcherProps> = ({
  onApplyToQuote,
}) => {
  const [query, setQuery] = useState('');
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageMimeType, setImageMimeType] = useState<string>('image/png');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [matches, setMatches] = useState<SmartMatchResult[]>([]);
  const [lastModality, setLastModality] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/^image\/(png|jpeg|jpg|webp)$/i.test(file.type)) {
      setError('Please upload a PNG, JPG, or WEBP reference image.');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setError('Reference image must be smaller than 4 MB.');
      return;
    }
    setError(null);
    setImageMimeType(file.type);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImagePreview(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const runMatch = async (overrideQuery?: string) => {
    const effectiveQuery = (overrideQuery ?? query).trim();
    if (!effectiveQuery && !imagePreview) {
      setError('Describe your project idea or attach a reference image to run semantic matching.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/smart-match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: effectiveQuery,
          imageBase64: imagePreview || undefined,
          imageMimeType: imagePreview ? imageMimeType : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Could not complete semantic match.');
      }
      setMatches(Array.isArray(data.matches) ? data.matches : []);
      setLastModality(data.modality || 'text');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach matching service.');
      setMatches([]);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runMatch();
  };

  return (
    <section className="py-10 sm:py-16 lg:py-20 bg-white border-b border-neutral-100">
      <div className="max-w-7xl mx-auto px-4 sm:px-8">
        <div className="bg-[#F8F7F5] rounded-2xl border border-neutral-200 p-5 sm:p-10">
          <div className="max-w-3xl">
            <p className="text-xs sm:text-sm font-semibold text-[#D65F24] mb-1.5">
              Semantic &amp; Visual Scope Finder
            </p>
            <h2 className="font-serif text-2xl sm:text-4xl font-bold text-[#111111] leading-tight">
              Match Your Idea to the Right <span className="italic text-[#D65F24]">Studio Stack.</span>
            </h2>
            <p className="mt-2.5 text-xs sm:text-base text-[#525252] leading-relaxed">
              Describe what you want to build—or upload a reference screenshot—and rank the closest DEVELOPERS STUDIO stack &amp; live demos.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="mt-7 space-y-4">
            <div className="flex flex-col md:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-neutral-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  maxLength={500}
                  placeholder="e.g., Build a cross-platform study app with AI doubt solving and offline sync..."
                  className="w-full h-12 pl-11 pr-4 rounded-xl bg-white border border-neutral-300 focus:border-[#D65F24] focus:outline-none text-sm text-[#171717]"
                />
              </div>

              <div className="grid grid-cols-2 md:flex items-center gap-2 sm:gap-2.5 shrink-0">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleImageChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[44px] h-12 px-3 sm:px-4 rounded-xl bg-white border border-neutral-300 hover:border-[#111111] text-xs sm:text-sm font-semibold text-[#171717] inline-flex items-center justify-center gap-1.5 sm:gap-2 cursor-pointer whitespace-nowrap"
                >
                  <ImagePlus className="w-4 h-4 text-[#D65F24] shrink-0" />
                  <span className="truncate">{imagePreview ? 'Change Image' : 'Add Image'}</span>
                </button>

                <button
                  type="submit"
                  disabled={loading}
                  className="min-h-[44px] h-12 px-4 sm:px-6 rounded-xl bg-[#111111] hover:bg-[#D65F24] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 sm:gap-2 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                      <span>Matching...</span>
                    </>
                  ) : (
                    <>
                      <span>Find Match</span>
                      <ArrowRight className="w-4 h-4 shrink-0" />
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Reference Image Preview */}
            {imagePreview && (
              <div className="inline-flex items-center gap-3 bg-white border border-neutral-200 rounded-xl p-2 pr-3">
                <img
                  src={imagePreview}
                  alt="Uploaded project reference"
                  className="w-12 h-12 rounded-lg object-cover border border-neutral-200"
                />
                <div className="text-xs">
                  <div className="font-semibold text-[#111111]">Reference image attached</div>
                  <div className="text-[#777777]">Multimodal embedding active</div>
                </div>
                <button
                  type="button"
                  aria-label="Remove reference image"
                  onClick={() => {
                    setImagePreview(null);
                    if (fileInputRef.current) fileInputRef.current.value = '';
                  }}
                  className="p-1.5 rounded-lg hover:bg-neutral-100 text-neutral-500 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Quick Idea Examples (Horizontal swipe strip on phones to avoid vertical scroll bloat) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] sm:text-xs text-neutral-500">
                <span className="font-medium">Try an example:</span>
                <span className="sm:hidden font-semibold text-[#D65F24]">Swipe →</span>
              </div>
              <div className="flex overflow-x-auto snap-x snap-mandatory no-scrollbar gap-2 -mx-5 px-5 pb-1 sm:mx-0 sm:px-0 sm:pb-0 sm:flex-wrap text-xs text-[#777777]">
                {SAMPLE_PROMPTS.map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => {
                      setQuery(sample);
                      runMatch(sample);
                    }}
                    className="min-w-[240px] max-w-[260px] sm:min-w-0 sm:max-w-none snap-start shrink-0 sm:shrink text-left px-3 py-2 rounded-xl bg-white border border-neutral-200 hover:border-[#D65F24] text-neutral-700 hover:text-[#111111] transition-colors cursor-pointer"
                  >
                    {sample}
                  </button>
                ))}
              </div>
            </div>
          </form>

          {error && (
            <div className="mt-5 p-4 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Ranked Semantic Match Results */}
          {matches.length > 0 && (
            <div className="mt-8 pt-6 border-t border-neutral-200">
              <div className="flex items-center justify-between gap-4 mb-4">
                <h3 className="text-sm font-bold text-[#111111]">
                  Top Matching Studio Capabilities
                </h3>
                <span className="text-xs text-[#777777] font-mono">
                  Cosine Similarity · {lastModality} query
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {matches.map((m, idx) => (
                  <div
                    key={m.id}
                    className={`bg-white rounded-xl border p-5 flex flex-col justify-between ${
                      idx === 0 ? 'border-[#D65F24]' : 'border-neutral-200'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-3 text-xs">
                        <span className="text-[#777777] font-medium">{m.category}</span>
                        <span className="font-mono font-bold text-[#D65F24] tabular-nums">
                          {m.matchPercent}% match
                        </span>
                      </div>
                      <h4 className="font-serif text-xl font-bold text-[#111111] mt-1.5">
                        {m.title}
                      </h4>
                      <p className="mt-2 text-xs sm:text-sm text-[#525252] leading-relaxed">
                        {m.summary}
                      </p>
                      <div className="mt-3 text-xs text-[#777777]">
                        <span className="font-semibold text-[#171717]">Stack: </span>
                        {m.stack.join(' · ')}
                      </div>
                    </div>

                    <div className="mt-5 pt-3.5 border-t border-neutral-100 flex flex-wrap items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() =>
                          onApplyToQuote(
                            m.serviceOption,
                            query.trim()
                              ? `Project Idea: ${query.trim()} (Matched with ${m.title})`
                              : `Interested in ${m.title} (${m.stack.join(', ')})`
                          )
                        }
                        className="text-xs font-semibold text-[#D65F24] hover:text-[#B94E1A] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <span>Pre-fill Quote Form</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>

                      {m.liveUrl ? (
                        <a
                          href={m.liveUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs font-semibold text-[#111111] hover:text-[#D65F24] inline-flex items-center gap-1"
                        >
                          <span>Visit Live Site</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      ) : (
                        <a
                          href={m.anchor}
                          className="text-xs font-semibold text-[#111111] hover:text-[#D65F24]"
                        >
                          Explore Section →
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
