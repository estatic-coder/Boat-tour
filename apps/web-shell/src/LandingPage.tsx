import React, { useEffect, useState } from 'react';
import type { LanguageCode, TourSummary } from '@excursions/shared-types';
import {
  Button,
  CopperButton,
  DecisionReceipt,
  DESTINATION_ARTWORK,
  DotField,
  FloatingStatusCard,
  GhostButton,
  GlassCard,
  HealthChip,
  HorizonGlow,
  Icon,
  MiniBoatCanvas,
  Modal,
  PerspectiveCarousel,
  SimulationBadge,
  StatusChip,
} from '@excursions/ui-kit';

interface LandingPageProps {
  tours: TourSummary[];
  fetchError: string | null;
  onRetryTours: () => void;
  language: LanguageCode;
  onLanguageChange: (lang: LanguageCode) => void;
  onNavigate: (to: string) => void;
  onOpenConciergeResults?: (query: string) => void;
}

const COPY: Record<
  LanguageCode,
  {
    eyebrow: string;
    h1Line1: string;
    h1Line2: string;
    subhead: string;
    ctaPrimary: string;
    ctaSecondary: string;
    conciergePlaceholder: string;
    conciergeCta: string;
    howEyebrow: string;
    howTitle: string;
    steps: Array<{ title: string; desc: string; icon: 'qr' | 'bus' | 'rain' }>;
    wgEyebrow: string;
    wgTitle: string;
    wgCopy: string;
    destEyebrow: string;
    destTitle: string;
    trustTitle: string;
    langTitle: string;
    faqTitle: string;
    closingTitle: string;
    closingSub: string;
  }
> = {
  en: {
    eyebrow: 'TIDEWATCH · COPPER HORIZON V3',
    h1Line1: 'One pass for every',
    h1Line2: 'Kerala excursion.',
    subhead:
      'Verified boat seats, live waterway pickup tracking, and weather-safe one-tap rebooking in one calm pass.',
    ctaPrimary: 'Book a tour',
    ctaSecondary: 'See live pickup demo',
    conciergePlaceholder: 'Ask our concierge: "Alleppey sunset boat under ₹2,000 in Malayalam"',
    conciergeCta: 'Explore matches',
    howEyebrow: 'THREE CALM STEPS',
    howTitle: 'Zero jetty confusion, zero weather stress.',
    steps: [
      {
        title: 'Book',
        desc: 'Atomic seat hold, instant HMAC + Ed25519 QR pass cached offline on your phone.',
        icon: 'qr',
      },
      {
        title: 'Track',
        desc: 'Follow your boat along real backwater & hill routes with 5-minute arrival voice alerts.',
        icon: 'bus',
      },
      {
        title: 'Stay safe',
        desc: 'Explainable AI weather risk engine pauses unsafe sailings and unlocks one-tap swap or refund.',
        icon: 'rain',
      },
    ],
    wgEyebrow: 'WEATHER GUARD · F1 · F2 · F3',
    wgTitle: 'Weather cancellations become one tap.',
    wgCopy:
      'Every decision pairs deterministic Open-Meteo marine/hill thresholds with a plain-language reason and a SHA-256 verifiable Decision Receipt. Guests are never auto-moved without tapping confirm.',
    destEyebrow: 'CURATED KERALA ROUTES',
    destTitle: 'Three signature regions, live health scores.',
    trustTitle: 'Built for reliability in peak monsoon & harbour rush',
    langTitle: 'Accessible in four native scripts',
    faqTitle: 'Frequently asked questions',
    closingTitle: 'Set sail with certainty.',
    closingSub: 'Launch the live Alleppey booking flow or inspect the live waterway simulator in under 30 seconds.',
  },
  ml: {
    eyebrow: 'കേരള ടൂറുകൾ · തത്സമയ പാസ്',
    h1Line1: 'ഓരോ കേരള യാത്രയ്ക്കും',
    h1Line2: 'ഒരൊറ്റ സ്മാർട്ട് പാസ്.',
    subhead:
      'ഉറപ്പുള്ള ബോട്ട് സീറ്റുകളും ലൈവ് പിക്കപ്പ് മാപ്പും കാലാവസ്ഥാ സുരക്ഷാ റീബുക്കിംഗും ഒരിടത്ത്.',
    ctaPrimary: 'ടൂർ ബുക്ക് ചെയ്യുക',
    ctaSecondary: 'ലൈവ് പിക്കപ്പ് കാണുക',
    conciergePlaceholder: 'ചോദിക്കുക: "ആലപ്പുഴ ഹൗസ്ബോട്ട് വൈകുന്നേരം സീറ്റ്"',
    conciergeCta: 'ടൂറുകൾ കാണുക',
    howEyebrow: 'മൂന്ന് ഘട്ടങ്ങൾ',
    howTitle: 'യാത്ര സുരക്ഷിതവും സുതാര്യവുമാണ്.',
    steps: [
      {
        title: 'ബുക്ക് ചെയ്യുക',
        desc: 'ഉടനടി QR ബോർഡിംഗ് പാസ് നേടുക, ഓഫ്‌ലൈനിലും ലഭ്യം.',
        icon: 'qr',
      },
      {
        title: 'ട്രാക്ക് ചെയ്യുക',
        desc: 'ബോട്ടിന്റെ തത്സമയ സ്ഥാനം കാണുക, എത്തുന്നതിന് 5 മിനിറ്റ് മുൻപ് കോൾ അലേർട്ട്.',
        icon: 'bus',
      },
      {
        title: 'സുരക്ഷിതം',
        desc: 'കനത്ത മഴയുണ്ടായാൽ ഒറ്റ ടാപ്പിൽ തീയതി മാറ്റുകയോ റീഫണ്ട് നേടുകയോ ചെയ്യാം.',
        icon: 'rain',
      },
    ],
    wgEyebrow: 'വെതർ ഗാർഡ്',
    wgTitle: 'കാലാവസ്ഥാ മാറ്റങ്ങളിൽ ഉടനടി പരിഹാരം.',
    wgCopy:
      'കൃത്യമായ കാറ്റും മഴയും പരിശോധിച്ചാണ് യാത്രകൾ തീരുമാനിക്കുന്നത്. നിങ്ങളുടെ സമ്മതമില്ലാതെ ഒരു മാറ്റവും നടപ്പിലാക്കില്ല.',
    destEyebrow: 'കേരള റൂട്ടുകൾ',
    destTitle: 'പ്രധാന വിനോദസഞ്ചാര കേന്ദ്രങ്ങൾ',
    trustTitle: 'സുരക്ഷിത യാത്രയ്ക്കുള്ള തത്സമയ സംവിധാനം',
    langTitle: 'നാല് ഭാഷകളിൽ ലഭ്യം',
    faqTitle: 'പതിവ് ചോദ്യങ്ങൾ',
    closingTitle: 'ആത്മവിശ്വാസത്തോടെ യാത്ര തുടങ്ങൂ.',
    closingSub: 'ആലപ്പുഴ, മൂന്നാർ, തിരുവനന്തപുരം യാത്രകൾ ഉടൻ ബുക്ക് ചെയ്യൂ.',
  },
  hi: {
    eyebrow: 'केरल एक्सकर्शन · लाइव पास',
    h1Line1: 'हर केरल सफ़र के लिए',
    h1Line2: 'बस एक स्मार्ट पास।',
    subhead:
      'कन्फर्म बोट सीटें, लाइव पिकअप मैप और खराब मौसम में एक-टैप रिशेड्यूल या रिफंड।',
    ctaPrimary: 'टूर बुक करें',
    ctaSecondary: 'लाइव पिकअप देखें',
    conciergePlaceholder: 'पूछें: "अलप्पुझा बैकवाटर बोट हिंदी गाइड के साथ"',
    conciergeCta: 'टूर खोजें',
    howEyebrow: 'तीन आसान कदम',
    howTitle: 'न पिकअप की उलझन, न मौसम का तनाव।',
    steps: [
      {
        title: 'बुक करें',
        desc: 'तुरंत QR बोर्डिंग पास पाएं जो ऑफ़लाइन भी काम करता है।',
        icon: 'qr',
      },
      {
        title: 'ट्रैक करें',
        desc: 'जेट्टी से बोट की लाइव लोकेशन देखें और 5 मिनट पहले वॉइस अलर्ट पाएं।',
        icon: 'bus',
      },
      {
        title: 'सुरक्षित रहें',
        desc: 'तेज़ हवा या बारिश में एक टैप से वैकल्पिक समय चुनें या रिफंड लें।',
        icon: 'rain',
      },
    ],
    wgEyebrow: 'वेदर गार्ड · F1 · F2 · F3',
    wgTitle: 'मौसम रद्दीकरण अब सिर्फ़ एक टैप दूर।',
    wgCopy:
      'हर निर्णय सत्यापित मौसम आंकड़ों और क्रिप्टोग्राफ़िक Decision Receipt पर आधारित है। आपकी अनुमति के बिना कभी बुकिंग नहीं बदली जाती।',
    destEyebrow: 'केरल के प्रमुख गंतव्य',
    destTitle: 'लाइव हेल्थ स्कोर के साथ चुनिंदा रूट',
    trustTitle: 'मानसून और पीक सीजन में भरोसेमंद संचालन',
    langTitle: 'चार भाषाओं में सुलभ',
    faqTitle: 'अक्सर पूछे जाने वाले सवाल',
    closingTitle: 'निश्चिंत होकर सफ़र शुरू करें।',
    closingSub: 'आज की उपलब्ध सीटें देखें या लाइव बोट सिम्युलेटर आज़माएं।',
  },
  fr: {
    eyebrow: 'EXCURSIONS KERALA · PASS HORIZON V3',
    h1Line1: 'Un seul pass pour chaque',
    h1Line2: 'excursion au Kerala.',
    subhead:
      'Places vérifiées, suivi nautique en direct et report météo en un geste avec remboursement instantané.',
    ctaPrimary: 'Réserver un tour',
    ctaSecondary: 'Voir le suivi en direct',
    conciergePlaceholder: 'Demandez : « Croisière Alleppey en français avec prise en charge »',
    conciergeCta: 'Explorer',
    howEyebrow: 'TROIS ÉTAPES SIMPLES',
    howTitle: 'Zéro doute à l’embarcadère.',
    steps: [
      {
        title: 'Réserver',
        desc: 'Billet QR chiffré et mis en cache hors ligne instantanément.',
        icon: 'qr',
      },
      {
        title: 'Suivre',
        desc: 'Position du bateau mise à jour le long du canal avec alerte vocale à 5 min.',
        icon: 'bus',
      },
      {
        title: 'Rester serein',
        desc: 'L’agent météo propose un créneau alternatif ou un remboursement en un clic.',
        icon: 'rain',
      },
    ],
    wgEyebrow: 'GARDE MÉTÉO · F1 · F2 · F3',
    wgTitle: 'Les annulations météo se règlent en un tap.',
    wgCopy:
      'Chaque décision combine des seuils maritimes vérifiés et un reçu décisionnel chaîné SHA-256. Aucun client n’est déplacé sans validation.',
    destEyebrow: 'ITINÉRAIRES AU KERALA',
    destTitle: 'Trois régions phares, indice de santé en direct.',
    trustTitle: 'Fiabilité mesurée en mousson comme en haute saison',
    langTitle: 'Disponible en quatre écritures',
    faqTitle: 'Questions fréquentes',
    closingTitle: 'Embarquez en toute confiance.',
    closingSub: 'Parcourez les départs du jour ou lancez la démo nautique en direct.',
  },
};

const CONCIERGE_SAMPLES: Array<{ lang: LanguageCode; label: string; query: string }> = [
  { lang: 'en', label: 'EN · Alleppey sunset boat', query: 'Alleppey boat before 6 PM with open seats' },
  { lang: 'ml', label: 'ML · ആലപ്പുഴ ബോട്ട്', query: 'ആലപ്പുഴ' },
  { lang: 'hi', label: 'HI · मुन्नार ट्रेक', query: 'मुन्नार' },
  { lang: 'fr', label: 'FR · Marche à Trivandrum', query: 'Trivandrum' },
];

const FAQ_ITEMS = [
  {
    q: 'How does Weather Guard protect me without moving my booking automatically?',
    a: 'You can pre-pick a fallback preference while checking out (F2), or stay flexible. If deterministic thresholds are breached (e.g., wind > 30 km/h on Vembanad Lake), the agent sends you a clear one-tap choice: Reschedule or Full Refund. Nothing executes until you tap confirm.',
  },
  {
    q: 'Does my QR boarding pass work when mobile signal drops on the backwaters?',
    a: 'Yes. Your PWA service worker caches your active tickets and boarding-pass metadata offline, while guide devices verify offline Ed25519 QR signatures (F8) and queue sync on reconnect.',
  },
  {
    q: 'Can I preview arrival voice alerts without giving a real phone number?',
    a: 'Yes. Phone numbers and voice consent are completely optional and unchecked by default. In demo/SIMULATION mode, arrival call transcripts appear safely in-app without placing live carrier calls.',
  },
];

export const LandingPage: React.FC<LandingPageProps> = ({
  tours,
  fetchError,
  onRetryTours,
  language,
  onLanguageChange,
  onNavigate,
  onOpenConciergeResults,
}) => {
  const t = COPY[language] ?? COPY.en;
  const [pointer, setPointer] = useState({ x: 0, y: 0 });
  const [conciergeInput, setConciergeInput] = useState('');
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [wgPreviewAction, setWgPreviewAction] = useState<'none' | 'reschedule' | 'refund'>('none');
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (mq) {
      setReducedMotion(mq.matches);
      const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
      mq.addEventListener?.('change', onChange);
      return () => mq.removeEventListener?.('change', onChange);
    }
  }, []);

  const submitConcierge = (e: React.FormEvent) => {
    e.preventDefault();
    const q = conciergeInput.trim() || 'Alleppey';
    if (onOpenConciergeResults) {
      onOpenConciergeResults(q);
    } else {
      onNavigate(`/tours?q=${encodeURIComponent(q)}`);
    }
  };

  const regionStats = [
    {
      id: 'Alleppey',
      title: 'Alleppey Backwaters',
      subtitle: 'Houseboat channels, Punnamada jetty & Kumarakom',
      img: DESTINATION_ARTWORK.alleppey,
      count: tours.filter((x) => x.locationName.toLowerCase().includes('alleppey')).length || 2,
      score: 12,
      verdict: 'GO' as const,
    },
    {
      id: 'Munnar',
      title: 'Munnar Tea Highlands',
      subtitle: 'Eravikulam cloud ridge trails & cardamom valleys',
      img: DESTINATION_ARTWORK.munnar,
      count: tours.filter((x) => x.locationName.toLowerCase().includes('munnar')).length || 2,
      score: 48,
      verdict: 'WATCH' as const,
    },
    {
      id: 'Trivandrum',
      title: 'Trivandrum Heritage & Coast',
      subtitle: 'East Fort walks, Chalai spice bazaar & Kovalam surf',
      img: DESTINATION_ARTWORK.trivandrum,
      count: tours.filter((x) => x.locationName.toLowerCase().includes('trivandrum')).length || 2,
      score: 15,
      verdict: 'GO' as const,
    },
  ];

  return (
    <div
      className="relative w-full overflow-x-clip bg-[var(--bg-base)] text-[var(--text-primary)]"
      onPointerMove={(e) => {
        if (reducedMotion || window.innerWidth < 768) return;
        const x = (e.clientX / window.innerWidth - 0.5) * 2;
        const y = (e.clientY / window.innerHeight - 0.5) * 2;
        setPointer({ x, y });
      }}
    >
      {/* Non-blocking error/retry banner if initial /tours fetch timed out during loader */}
      {fetchError && (
        <div role="alert" className="relative z-20 max-w-5xl mx-auto mt-3 px-4">
          <div className="rounded-2xl border border-[var(--risk-border)] bg-[var(--risk-surface)] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs sm:text-sm text-[var(--risk)] font-semibold">
              <Icon name="alert" className="w-4 h-4 shrink-0" />
              <span>Initial tour sync paused: {fetchError}</span>
            </div>
            <Button size="sm" variant="secondary" onClick={onRetryTours}>
              Retry fetch
            </Button>
          </div>
        </div>
      )}

      {/* 1. HERO (Fits Whole Initial Viewport) */}
      <section className="relative min-h-[calc(100svh-64px)] flex flex-col justify-between pt-2 pb-2 sm:pt-3 sm:pb-3 ch-vertical-grid">
        <div className="ch-film-grain" />
        <DotField reducedMotion={reducedMotion} />

        {/* Tilted Perspective Card Strip */}
        <div className="relative z-10 w-full opacity-90">
          <PerspectiveCarousel pointerOffset={pointer} reducedMotion={reducedMotion} />
        </div>

        {/* Hero Copy + CTAs + Concierge */}
        <div className="relative z-20 max-w-4xl mx-auto px-4 sm:px-6 text-center mt-1 sm:mt-2">
          <div className="inline-flex flex-wrap items-center justify-center gap-2 mb-2">
            <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-[var(--accent-hover)] font-semibold">
              {t.eyebrow}
            </span>
            <SimulationBadge mode="SIMULATION" label="SIMULATION · DEMO DATA" />
          </div>

          <h1 className="font-display-italic font-bold text-3xl sm:text-5xl xl:text-[3.5rem] leading-[1.03] tracking-tight text-[var(--text-primary)] drop-shadow-[0_10px_30px_rgba(11,8,7,0.85)]">
            <span className="block">{t.h1Line1}</span>
            <span className="block text-[var(--accent-hover)]">{t.h1Line2}</span>
          </h1>

          <p className="mt-2.5 max-w-2xl mx-auto text-xs sm:text-base text-[var(--text-secondary)] leading-relaxed">
            {t.subhead}
          </p>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
            <CopperButton size="md" onClick={() => onNavigate('/tours')}>
              <Icon name="compass" className="w-4 h-4" />
              <span>{t.ctaPrimary}</span>
            </CopperButton>
            <GhostButton size="md" onClick={() => onNavigate('/pickup')}>
              <Icon name="bus" className="w-4 h-4 text-[var(--accent-hover)]" />
              <span>{t.ctaSecondary}</span>
            </GhostButton>
          </div>

          {/* F5 AI Concierge Search Bar */}
          <GlassCard strong className="mt-4 p-2 sm:p-2.5 max-w-2xl mx-auto text-left">
            <form onSubmit={submitConcierge} className="flex flex-col sm:flex-row gap-2">
              <div className="flex-1 flex items-center gap-2.5 px-3">
                <Icon name="sparkles" className="w-4 h-4 text-[var(--accent-hover)] shrink-0" />
                <label htmlFor="hero-concierge" className="sr-only">
                  AI Concierge tour query
                </label>
                <input
                  id="hero-concierge"
                  value={conciergeInput}
                  onChange={(e) => setConciergeInput(e.target.value)}
                  placeholder={t.conciergePlaceholder}
                  className="w-full bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none min-h-[38px]"
                />
              </div>
              <CopperButton type="submit" size="sm">
                {t.conciergeCta}
              </CopperButton>
            </form>
            <div className="mt-1.5 pt-1.5 border-t border-[var(--border-soft)] flex flex-wrap items-center gap-1.5 px-1">
              <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)] mr-1">
                F5 Concierge:
              </span>
              {CONCIERGE_SAMPLES.map((sample) => (
                <button
                  key={sample.lang}
                  type="button"
                  onClick={() => {
                    onLanguageChange(sample.lang);
                    setConciergeInput(sample.query);
                  }}
                  className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--bg-glass)] border border-[var(--border-soft)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent)] ch-ease min-h-[28px]"
                >
                  {sample.label}
                </button>
              ))}
            </div>
          </GlassCard>
        </div>

        {/* Bottom Horizon Arc + Rotating Floating Status Card */}
        <div className="relative z-10 mt-2 pt-2">
          <div className="relative z-20 px-4 mb-[-20px]">
            <FloatingStatusCard />
          </div>
          <HorizonGlow className="w-full" />
        </div>
      </section>

      {/* 2. LIVE SHEET STRIP */}
      <section id="live-pickup" className="max-w-[1440px] mx-auto px-4 sm:px-8 py-14 sm:py-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-5 space-y-3">
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[var(--accent-hover)] font-semibold">
              WATERWAY TRACKING · F10 &amp; F11
            </p>
            <h2 className="font-display-italic font-bold text-2xl sm:text-4xl text-[var(--text-primary)]">
              Watch the jetty arrival before stepping outside.
            </h2>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              Boats stream GPS waypoints every 3 seconds along real Kerala waterway curves. Five minutes from your dock, guests who opt in receive native-script arrival alerts.
            </p>
            <div className="pt-2">
              <GhostButton size="md" onClick={() => onNavigate('/pickup')}>
                Open full live pickup map →
              </GhostButton>
            </div>
          </div>
          <div className="lg:col-span-7">
            <MiniBoatCanvas />
          </div>
        </div>
      </section>

      {/* 3. HOW IT WORKS */}
      <section id="how-it-works" className="max-w-[1440px] mx-auto px-4 sm:px-8 py-12 sm:py-16">
        <div className="text-center max-w-2xl mx-auto mb-10">
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[var(--accent-hover)] font-semibold">
            {t.howEyebrow}
          </p>
          <h2 className="font-display-italic font-bold text-2xl sm:text-4xl text-[var(--text-primary)] mt-2">
            {t.howTitle}
          </h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {t.steps.map((step, i) => (
            <GlassCard key={step.title} className="p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div className="w-11 h-11 rounded-2xl bg-[rgba(232,116,59,0.16)] border border-[var(--accent)]/40 text-[var(--accent-hover)] flex items-center justify-center">
                  <Icon name={step.icon} className="w-5 h-5" />
                </div>
                <span className="font-mono text-xs text-[var(--text-muted)]">0{i + 1}</span>
              </div>
              <h3 className="font-display-italic text-xl font-bold text-[var(--text-primary)]">
                {step.title}
              </h3>
              <p className="text-sm text-[var(--text-secondary)] leading-relaxed">{step.desc}</p>
            </GlassCard>
          ))}
        </div>
      </section>

      {/* 4. WEATHER GUARD SPLIT SHOWCASE */}
      <section className="max-w-[1440px] mx-auto px-4 sm:px-8 py-12 sm:py-18">
        <GlassCard className="p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-6 space-y-4">
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[var(--accent-hover)] font-semibold">
              {t.wgEyebrow}
            </p>
            <h2 className="font-display-italic font-bold text-2xl sm:text-4xl text-[var(--text-primary)]">
              {t.wgTitle}
            </h2>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">{t.wgCopy}</p>
            <div className="flex flex-wrap gap-3 pt-1">
              <GhostButton size="md" onClick={() => setReceiptOpen(true)}>
                <Icon name="shield" className="w-4 h-4 text-[var(--go)]" />
                <span>Inspect sample Decision Receipt (F3)</span>
              </GhostButton>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="rounded-3xl border border-[var(--risk-border)] bg-[var(--bg-raised)] p-5 space-y-4 shadow-[var(--shadow-glow)]">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <StatusChip label="WEATHER THRESHOLD BREACHED" tone="rose" />
                <SimulationBadge mode="SIMULATION" label="SIMULATION · SAMPLE" />
              </div>
              <div>
                <h3 className="font-display-italic font-bold text-lg text-[var(--text-primary)]">
                  Alleppey Morning Backwater Cruise paused
                </h3>
                <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-1">
                  Forecast marine wind reached <strong className="text-[var(--risk)]">38 km/h</strong> above the 30 km/h small-vessel limit. Choose how you want to proceed:
                </p>
              </div>
              <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-glass)] p-3.5 flex items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-mono uppercase text-[var(--go)]">Recommended Fallback · F2</p>
                  <p className="text-sm font-bold text-[var(--text-primary)]">14:30 Punnamada Covered Houseboat</p>
                  <p className="text-xs text-[var(--text-muted)]">8 seats left · Same language (EN / ML)</p>
                </div>
                <StatusChip label="Health 92" tone="emerald" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <CopperButton
                  size="md"
                  className="w-full"
                  onClick={() => setWgPreviewAction('reschedule')}
                >
                  Reschedule to 14:30
                </CopperButton>
                <GhostButton
                  size="md"
                  className="w-full"
                  onClick={() => setWgPreviewAction('refund')}
                >
                  Full instant refund
                </GhostButton>
              </div>
              {wgPreviewAction !== 'none' && (
                <p className="text-xs text-[var(--go)] font-semibold bg-[var(--go-surface)] border border-[var(--go-border)] rounded-xl px-3 py-2">
                  Preview: Guest tapped "{wgPreviewAction === 'reschedule' ? 'Reschedule' : 'Refund'}" — action executes strictly on explicit user confirmation.
                </p>
              )}
            </div>
          </div>
        </GlassCard>
      </section>

      {/* 5. DESTINATIONS */}
      <section id="destinations" className="max-w-[1440px] mx-auto px-4 sm:px-8 py-12 sm:py-16">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[var(--accent-hover)] font-semibold">
              {t.destEyebrow}
            </p>
            <h2 className="font-display-italic font-bold text-2xl sm:text-4xl text-[var(--text-primary)] mt-1">
              {t.destTitle}
            </h2>
          </div>
          <GhostButton size="sm" onClick={() => onNavigate('/tours')}>
            View all departures →
          </GhostButton>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {regionStats.map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => onNavigate(`/tours?location=${encodeURIComponent(d.id)}`)}
              className="group text-left rounded-3xl overflow-hidden border border-[var(--border-soft)] bg-[var(--bg-raised)] hover:border-[var(--accent)] ch-ease flex flex-col"
            >
              <div className="relative h-52 overflow-hidden">
                <img
                  src={d.img}
                  alt={d.title}
                  loading="lazy"
                  className="w-full h-full object-cover group-hover:scale-105 ch-ease"
                />
                <div
                  className="absolute inset-0"
                  style={{
                    background: 'linear-gradient(180deg, rgba(11,8,7,0.1) 0%, rgba(11,8,7,0.88) 100%)',
                  }}
                />
                <div className="absolute top-3 left-3">
                  <HealthChip score={d.score} verdict={d.verdict} />
                </div>
                <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between gap-2">
                  <h3 className="font-display-italic text-xl font-bold text-[var(--text-primary)]">
                    {d.title}
                  </h3>
                  <span className="font-mono text-xs px-2.5 py-1 rounded-full bg-[var(--bg-glass-strong)] text-[var(--accent-hover)] border border-[var(--border-soft)]">
                    {d.count} tours
                  </span>
                </div>
              </div>
              <div className="p-4 text-xs text-[var(--text-secondary)]">{d.subtitle}</div>
            </button>
          ))}
        </div>
      </section>

      {/* 6. TRUST BAND & 7. LANGUAGES */}
      <section className="max-w-[1440px] mx-auto px-4 sm:px-8 py-12 space-y-10">
        <GlassCard className="p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-6">
            <h2 className="font-display-italic font-bold text-xl sm:text-2xl text-[var(--text-primary)]">
              {t.trustTitle}
            </h2>
            <SimulationBadge mode="SIMULATION" label="DEMO DATA" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
            <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-raised)] p-5">
              <p className="font-mono text-3xl font-bold text-[var(--go)]">100%</p>
              <p className="text-xs text-[var(--text-secondary)] mt-1">
                Seats protected by atomic Redis Lua decrement &amp; booking compensation
              </p>
            </div>
            <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-raised)] p-5">
              <p className="font-mono text-3xl font-bold text-[var(--accent-hover)]">4 Scripts</p>
              <p className="text-xs text-[var(--text-secondary)] mt-1">
                English, Malayalam (മലയാളം), Hindi (हिन्दी), French across UI &amp; voice alerts
              </p>
            </div>
            <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-raised)] p-5">
              <p className="font-mono text-3xl font-bold text-[var(--watch)]">8 sec</p>
              <p className="text-xs text-[var(--text-secondary)] mt-1">
                Median Weather Guard swap from advisory receipt to new confirmed QR pass
              </p>
            </div>
          </div>
        </GlassCard>

        {/* Native-Script Language Switcher */}
        <div id="languages" className="text-center space-y-4">
          <h2 className="font-display-italic font-bold text-xl sm:text-2xl text-[var(--text-primary)]">
            {t.langTitle}
          </h2>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {(
              [
                { code: 'en', label: 'English' },
                { code: 'ml', label: 'മലയാളം' },
                { code: 'hi', label: 'हिन्दी' },
                { code: 'fr', label: 'Français' },
              ] as const
            ).map((lang) => {
              const active = language === lang.code;
              return (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => onLanguageChange(lang.code)}
                  className={`px-4 py-2.5 rounded-2xl text-sm font-semibold min-h-[44px] border ch-ease ${
                    active
                      ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)] shadow-[var(--shadow-glow)]'
                      : 'ch-glass text-[var(--text-primary)] border-[var(--border-soft)] hover:border-[var(--accent)]'
                  }`}
                >
                  {lang.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 8. FAQ + CLOSING CTA + FOOTER */}
      <section id="faq" className="max-w-4xl mx-auto px-4 sm:px-6 py-12 space-y-4">
        <h2 className="font-display-italic font-bold text-2xl sm:text-3xl text-[var(--text-primary)] text-center mb-6">
          {t.faqTitle}
        </h2>
        {FAQ_ITEMS.map((item, idx) => {
          const isOpen = openFaq === idx;
          return (
            <GlassCard key={item.q} className="overflow-hidden">
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpenFaq(isOpen ? null : idx)}
                className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left min-h-[52px]"
              >
                <span className="font-semibold text-sm sm:text-base text-[var(--text-primary)]">
                  {item.q}
                </span>
                <span className="font-mono text-lg text-[var(--accent-hover)] shrink-0">
                  {isOpen ? '−' : '+'}
                </span>
              </button>
              {isOpen && (
                <div className="px-5 pb-5 text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed border-t border-[var(--border-soft)] pt-3">
                  {item.a}
                </div>
              )}
            </GlassCard>
          );
        })}
      </section>

      <section className="relative pt-14 pb-12 overflow-hidden">
        <div className="relative z-10 max-w-3xl mx-auto px-4 text-center space-y-5">
          <h2 className="font-display-italic font-bold text-3xl sm:text-5xl text-[var(--text-primary)]">
            {t.closingTitle}
          </h2>
          <p className="text-sm sm:text-base text-[var(--text-secondary)]">{t.closingSub}</p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <CopperButton size="lg" onClick={() => onNavigate('/tours')}>
              {t.ctaPrimary}
            </CopperButton>
            <GhostButton size="lg" onClick={() => onNavigate('/guide')}>
              Open Guide Console
            </GhostButton>
          </div>
        </div>
        <HorizonGlow className="mt-6" />
      </section>

      <footer className="border-t border-[var(--border-soft)] bg-[var(--bg-raised)] py-6 px-4 text-center">
        <p className="text-xs text-[var(--text-muted)]">
          TideWatch · Copper Horizon V3 · Seeded demo data · SIMULATION labelled where active
        </p>
      </footer>

      <Modal
        open={receiptOpen}
        onClose={() => setReceiptOpen(false)}
        title="Sample Decision Receipt · F3"
      >
        <DecisionReceipt
          decisionId="rec-demo-v3-alleppey"
          agentMode="SIMULATION"
          action="RECOMMENDED"
          hash="7a4c9f82e1b30d5894f6e2041bc5a7882f9d33e470c994a24f501881ec49c2f1"
          prevHash="e9f4120c774b8c3b95d21a8b099f331201a7c45e80b4d12f0048a290b9a13c18"
          chainVerified
          rationale="Marine gusts measured at 38 km/h against 30 km/h safety limit on Punnamada — North Canal; recommending suspension and pre-filled 14:30 Lagoon Cruise."
        />
      </Modal>
    </div>
  );
};
