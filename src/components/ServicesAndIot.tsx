import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  Cpu,
  Gamepad2,
  Globe,
  Smartphone,
  Sparkles,
  X,
  Radio,
  Wifi,
  Gauge,
} from 'lucide-react';
import { DETAILED_SERVICES, type DetailedServiceItem } from '../data/studioData';
import type { ServiceType } from '../lib/firebase';

interface ServicesAndIotProps {
  onRequestQuoteForService: (service: ServiceType, prefillNote?: string) => void;
}

const ServiceIcon: React.FC<{ name: DetailedServiceItem['iconName']; className?: string }> = ({
  name,
  className,
}) => {
  switch (name) {
    case 'gamepad':
      return <Gamepad2 className={className} />;
    case 'globe':
      return <Globe className={className} />;
    case 'smartphone':
      return <Smartphone className={className} />;
    case 'cpu':
      return <Cpu className={className} />;
    default:
      return <Sparkles className={className} />;
  }
};

export const ServicesAndIot: React.FC<ServicesAndIotProps> = ({
  onRequestQuoteForService,
}) => {
  const [selectedService, setSelectedService] = useState<DetailedServiceItem | null>(null);

  return (
    <>
      {/* Detailed Services Section */}
      <section id="services" className="py-12 sm:py-18 lg:py-24 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-8">
          <div className="flex items-end justify-between gap-4 mb-7 sm:mb-12">
            <div className="max-w-2xl">
              <p className="text-xs sm:text-sm font-semibold text-[#D65F24] mb-2">Core Engineering Domains</p>
              <h2 className="font-serif text-3xl sm:text-5xl font-bold text-[#111111] tracking-tight leading-[1.12]">
                Our <span className="italic text-[#D65F24]">Services</span>
              </h2>
              <p className="mt-2.5 sm:mt-4 text-sm sm:text-base text-[#777777] leading-relaxed">
                Specialized development services across web, 3D games, mobile apps, IoT hardware, and AI.
              </p>
            </div>
            <span className="md:hidden text-[11px] font-semibold text-[#D65F24] whitespace-nowrap pb-1">
              Swipe →
            </span>
          </div>

          {/* Horizontal snap-swipe deck on mobile; Asymmetric Editorial Grid on tablet/desktop */}
          <div className="flex overflow-x-auto snap-x snap-mandatory no-scrollbar gap-4 -mx-4 px-4 pb-2 md:mx-0 md:px-0 md:pb-0 md:grid md:grid-cols-2 lg:grid-cols-6 md:gap-6">
            {DETAILED_SERVICES.map((svc, idx) => {
              const spanClass = idx < 2 ? 'lg:col-span-3' : 'lg:col-span-2';
              return (
                <article
                  key={svc.id}
                  className={`${spanClass} min-w-[84vw] sm:min-w-[340px] md:min-w-0 snap-start shrink-0 md:shrink bg-[#F8F7F5] rounded-2xl border border-neutral-200/80 p-5 sm:p-7 flex flex-col justify-between hover:border-[#D65F24]/60 transition-colors`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-4 mb-4 sm:mb-6">
                      <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-white border border-neutral-200 text-[#D65F24] flex items-center justify-center">
                        <ServiceIcon name={svc.iconName} className="w-5 h-5 sm:w-6 sm:h-6" />
                      </div>
                      <span className="font-mono text-xs font-semibold text-[#777777]">
                        {svc.index}
                      </span>
                    </div>

                    <h3 className="font-serif text-xl sm:text-2xl font-bold text-[#111111]">
                      {svc.title}
                    </h3>
                    <p className="mt-2 sm:mt-3 text-xs sm:text-sm text-[#525252] leading-relaxed">
                      {svc.description}
                    </p>

                    <ul className="mt-4 sm:mt-6 space-y-2">
                      {svc.features.map((feat) => (
                        <li
                          key={feat}
                          className="flex items-center gap-2 text-xs sm:text-sm font-medium text-[#171717]"
                        >
                          <Check className="w-4 h-4 text-[#D65F24] shrink-0" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-6 sm:mt-8 pt-4 border-t border-neutral-200/80 flex items-center justify-between gap-4">
                    <button
                      type="button"
                      onClick={() => setSelectedService(svc)}
                      className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#111111] hover:text-[#D65F24] transition-colors cursor-pointer"
                    >
                      <span>Learn More</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onRequestQuoteForService(svc.serviceOption)}
                      className="text-xs font-semibold text-[#D65F24] hover:underline cursor-pointer"
                    >
                      Request Quote
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* Dedicated Smart IoT Hardware & Automation Spotlight (#iot nav destination) */}
      <section id="iot" className="py-12 sm:py-18 lg:py-24 bg-[#F8F7F5] border-y border-neutral-200/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-xs sm:text-sm font-semibold text-[#008A3E] mb-2">
                Hardware Meets Cloud Software
              </p>
              <h2 className="font-serif text-2xl sm:text-4xl font-bold text-[#111111] leading-[1.14]">
                Smart <span className="italic text-[#D65F24]">IoT Systems</span> &amp; Embedded Automation.
              </h2>
              <p className="mt-3 text-sm sm:text-base text-[#525252] leading-relaxed">
                From Arduino and ESP32 prototypes to real-time cloud dashboards, DEVELOPERS STUDIO bridges physical sensors, automated relays, and mobile monitoring.
              </p>

              <div className="mt-5 flex overflow-x-auto snap-x snap-mandatory no-scrollbar gap-3 -mx-4 px-4 pb-1 sm:mx-0 sm:px-0 sm:pb-0 sm:grid sm:grid-cols-3 sm:gap-4">
                <div className="min-w-[200px] sm:min-w-0 snap-start shrink-0 bg-white rounded-xl border border-neutral-200 p-3.5 sm:p-4">
                  <Cpu className="w-5 h-5 text-[#D65F24] mb-2" />
                  <h3 className="text-xs sm:text-sm font-bold text-[#111111]">ESP32 &amp; Arduino</h3>
                  <p className="mt-1 text-xs text-[#777777] leading-relaxed">
                    Custom C/C++ firmware with low-power sleep &amp; OTA updates.
                  </p>
                </div>
                <div className="min-w-[200px] sm:min-w-0 snap-start shrink-0 bg-white rounded-xl border border-neutral-200 p-3.5 sm:p-4">
                  <Radio className="w-5 h-5 text-[#00B050] mb-2" />
                  <h3 className="text-xs sm:text-sm font-bold text-[#111111]">Sensor Fusion</h3>
                  <p className="mt-1 text-xs text-[#777777] leading-relaxed">
                    Environmental, motion, power, and relay control modules.
                  </p>
                </div>
                <div className="min-w-[200px] sm:min-w-0 snap-start shrink-0 bg-white rounded-xl border border-neutral-200 p-3.5 sm:p-4">
                  <Wifi className="w-5 h-5 text-[#111111] mb-2" />
                  <h3 className="text-xs sm:text-sm font-bold text-[#111111]">Live Telemetry</h3>
                  <p className="mt-1 text-xs text-[#777777] leading-relaxed">
                    Web &amp; mobile control panels synced over Wi-Fi / MQTT.
                  </p>
                </div>
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-3.5">
                <button
                  type="button"
                  onClick={() =>
                    onRequestQuoteForService(
                      'IoT Systems',
                      'Interested in a custom ESP32 / Arduino IoT automation prototype with a web/mobile telemetry dashboard.'
                    )
                  }
                  className="inline-flex items-center gap-2 px-5 sm:px-6 py-3 rounded-full bg-[#111111] hover:bg-[#D65F24] text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
                >
                  <span>Build an IoT Prototype</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#777777]">
                  <Gauge className="w-4 h-4 text-[#00B050]" />
                  Hardware + Firmware + Dashboard
                </span>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="h-full min-h-[210px] sm:min-h-[300px] rounded-2xl overflow-hidden border border-neutral-200 bg-neutral-900">
                <img
                  src="/src/assets/images/iot_esp32_hardware_1796979269015.jpg"
                  alt="ESP32 and Arduino smart IoT hardware prototype engineered by DEVELOPERS STUDIO"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Service Detail Modal (Bottom sheet on mobile, centered dialog on desktop) */}
      {selectedService && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={selectedService.title}
          className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setSelectedService(null)}
        >
          <div
            className="bg-white rounded-t-3xl sm:rounded-2xl border-t sm:border border-neutral-200 max-w-lg w-full max-h-[88dvh] overflow-y-auto p-5 sm:p-7 pb-7 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sm:hidden w-10 h-1 rounded-full bg-neutral-300 mx-auto mb-4" aria-hidden="true" />
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 rounded-xl bg-[#D65F24]/10 text-[#D65F24] flex items-center justify-center shrink-0">
                  <ServiceIcon name={selectedService.iconName} className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-mono text-[#777777]">Service {selectedService.index}</p>
                  <h3 className="font-serif text-xl sm:text-2xl font-bold text-[#111111] truncate">
                    {selectedService.title}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedService(null)}
                aria-label="Close service details"
                className="w-10 h-10 rounded-xl hover:bg-neutral-100 flex items-center justify-center text-neutral-600 cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="mt-4 text-sm text-[#525252] leading-relaxed">
              {selectedService.description}
            </p>

            <div className="mt-4 p-4 rounded-xl bg-[#F8F7F5] border border-neutral-200/80 space-y-2 text-xs">
              <div>
                <span className="font-semibold text-[#111111]">Best suited for: </span>
                <span className="text-[#525252]">{selectedService.idealFor}</span>
              </div>
              <div>
                <span className="font-semibold text-[#111111]">Typical cadence: </span>
                <span className="text-[#D65F24] font-semibold">{selectedService.deliverableTimeline}</span>
              </div>
            </div>

            <div className="mt-5">
              <h4 className="text-xs font-semibold text-[#777777] mb-2.5">What we build</h4>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {selectedService.features.map((feat) => (
                  <li key={feat} className="flex items-center gap-2 text-sm text-[#171717]">
                    <Check className="w-4 h-4 text-[#D65F24] shrink-0" />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-6 grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2.5 sm:gap-3 pb-safe">
              <button
                type="button"
                onClick={() => setSelectedService(null)}
                className="min-h-[44px] px-4 py-2.5 rounded-xl border border-neutral-200 text-sm font-semibold text-neutral-700 hover:bg-neutral-50 cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  const opt = selectedService.serviceOption;
                  setSelectedService(null);
                  onRequestQuoteForService(opt);
                }}
                className="min-h-[44px] px-4 sm:px-5 py-2.5 rounded-xl bg-[#D65F24] hover:bg-[#B94E1A] text-white text-xs sm:text-sm font-semibold cursor-pointer truncate"
              >
                Get Quote
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
