import type { ServiceType, GameId } from '../lib/firebase';

export const STUDIO_CONTACT = {
  brandName: 'DEVELOPERS STUDIO',
  email: 'developersstudios6@gmail.com',
  phoneDisplay: '+91 70063 74040',
  phoneHref: 'tel:+917006374040',
  whatsappBase: 'https://wa.me/917006374040',
  location: 'Punjab, India',
  instagramHandle: 'DEVELOPERS_STUDIO6',
  instagramUrl: 'https://instagram.com/DEVELOPERS_STUDIO6',
  logoUrl: '/assets/aistudio/DS_logo_ab08a578.png',
  targetoBadgeUrl: '/assets/aistudio/DST_LOGO_7a018990.png',
};

export interface ServiceCategoryCardData {
  id: string;
  title: string;
  serviceOption: ServiceType;
  borderColor: string;
  accentBg: string;
  accentText: string;
  metricLabel: string;
  statKey?: 'websitesDelivered' | 'gamesDeveloped' | 'iotProjects' | 'appsDeveloped';
  shortTagline: string;
  iconName: 'gamepad' | 'globe' | 'smartphone' | 'cpu' | 'sparkles';
}

export const HERO_SERVICE_CARDS: ServiceCategoryCardData[] = [
  {
    id: 'game-dev',
    title: 'Game Development',
    serviceOption: 'Game Development',
    borderColor: '#D65F24',
    accentBg: 'bg-[#D65F24]/10',
    accentText: 'text-[#D65F24]',
    metricLabel: '3 Live 3D Demos Below',
    statKey: 'gamesDeveloped',
    shortTagline: '2D, 3D, Unity & interactive WebGL worlds.',
    iconName: 'gamepad',
  },
  {
    id: 'web-dev',
    title: 'Website Development',
    serviceOption: 'Website Development',
    borderColor: '#111111',
    accentBg: 'bg-neutral-900/8',
    accentText: 'text-[#111111]',
    metricLabel: 'Creators of Targeto.in',
    statKey: 'websitesDelivered',
    shortTagline: 'Business sites, SaaS, e-commerce & PWAs.',
    iconName: 'globe',
  },
  {
    id: 'app-dev',
    title: 'App Development',
    serviceOption: 'App Development',
    borderColor: '#2563EB',
    accentBg: 'bg-blue-600/10',
    accentText: 'text-blue-700',
    metricLabel: 'Android, iOS & Cross-Platform',
    statKey: 'appsDeveloped',
    shortTagline: 'Offline-ready Flutter & native mobile builds.',
    iconName: 'smartphone',
  },
  {
    id: 'iot-systems',
    title: 'IoT Systems',
    serviceOption: 'IoT Systems',
    borderColor: '#00B050',
    accentBg: 'bg-[#00B050]/10',
    accentText: 'text-[#008A3E]',
    metricLabel: 'ESP32 & Arduino Hardware',
    statKey: 'iotProjects',
    shortTagline: 'Connected sensors, relays & automation.',
    iconName: 'cpu',
  },
  {
    id: 'ai-voice',
    title: 'AI / Voice Solutions',
    serviceOption: 'AI & Voice Solutions',
    borderColor: '#7C3AED',
    accentBg: 'bg-violet-600/10',
    accentText: 'text-violet-700',
    metricLabel: 'Applied AI Engineering',
    shortTagline: 'AI-powered products and intelligent automation.',
    iconName: 'sparkles',
  },
];

export interface DetailedServiceItem {
  id: string;
  index: string;
  title: string;
  serviceOption: ServiceType;
  description: string;
  features: string[];
  idealFor: string;
  deliverableTimeline: string;
  iconName: 'gamepad' | 'globe' | 'smartphone' | 'cpu' | 'sparkles';
}

export const DETAILED_SERVICES: DetailedServiceItem[] = [
  {
    id: 'svc-games',
    index: '01',
    title: 'Game Development',
    serviceOption: 'Game Development',
    description:
      'Engaging 2D and 3D games engineered for smooth frame pacing, tactile physics, and responsive controls across desktop, mobile, and browser WebGL.',
    features: [
      '2D Game Development',
      '3D Game Development',
      'Unity Development',
      'Interactive Experiences',
    ],
    idealFor: 'Indie studios, interactive brand campaigns, edutainment, and arcade titles.',
    deliverableTimeline: 'Playable prototype in 2–3 weeks',
    iconName: 'gamepad',
  },
  {
    id: 'svc-web',
    index: '02',
    title: 'Website Development',
    serviceOption: 'Website Development',
    description:
      'High-speed websites, full-stack SaaS platforms, and installable PWAs architected with clean typography, strong SEO, and scalable cloud backends.',
    features: [
      'Business Websites',
      'E-commerce Websites',
      'Custom Web Applications',
      'Landing Pages',
      'Admin Dashboards',
    ],
    idealFor: 'Startups, EdTech platforms like Targeto.in, local & global enterprises.',
    deliverableTimeline: 'Production launch in 2–6 weeks',
    iconName: 'globe',
  },
  {
    id: 'svc-apps',
    index: '03',
    title: 'App Development',
    serviceOption: 'App Development',
    description:
      'Reliable mobile applications built for Indian and global bandwidth conditions with offline-first sync, clean navigation, and native performance.',
    features: [
      'Android Applications',
      'iOS Applications',
      'Cross-platform Applications',
      'Custom Mobile Solutions',
    ],
    idealFor: 'Consumer apps, student tools, field operations, and commerce companions.',
    deliverableTimeline: 'Beta build in 4–8 weeks',
    iconName: 'smartphone',
  },
  {
    id: 'svc-iot',
    index: '04',
    title: 'IoT Systems',
    serviceOption: 'IoT Systems',
    description:
      'Complete hardware-to-cloud prototypes connecting Arduino and ESP32 microcontrollers with real-time sensors, relays, and remote web/mobile control panels.',
    features: [
      'Smart Hardware Solutions',
      'Arduino Projects',
      'ESP32 Solutions',
      'Automation Systems',
      'Sensor Integration',
    ],
    idealFor: 'Smart campuses, agriculture monitoring, home automation, and R&D labs.',
    deliverableTimeline: 'Hardware + dashboard prototype in 2–4 weeks',
    iconName: 'cpu',
  },
  {
    id: 'svc-ai',
    index: '05',
    title: 'AI & Voice Solutions',
    serviceOption: 'AI & Voice Solutions',
    description:
      'Practical AI systems that solve real user problems—from academic doubt solvers and semantic search to voice assistants and automated workflows.',
    features: [
      'AI Assistants',
      'Voice-Based Applications',
      'Intelligent Automation',
      'AI Integration',
      'Custom AI Products',
    ],
    idealFor: 'EdTech tutors, support automation, semantic search, and smart voice interfaces.',
    deliverableTimeline: 'Working integration in 1–3 weeks',
    iconName: 'sparkles',
  },
];

export const TARGETO_DETAILS = {
  name: 'TARGETO',
  url: 'https://targeto.in',
  subtitle: 'Daily Study Planner & Exam Prep Platform for NEET UG, JEE Mains & JEE Advanced',
  image: '/src/assets/images/targeto_platform_showcase_1796979270776.jpg',
  description:
    'Created by DEVELOPERS STUDIO, Targeto breaks down the intense 2-year competitive entrance exam syllabus into structured, 45-minute daily focus tasks so students stay consistent without burnout or backlog overwhelm.',
  verifiedMetrics: [
    { value: 25000, suffix: '+', label: 'Enrolled Students', context: 'Targeto.in Verified User Base' },
    { value: 98.4, suffix: '%', decimals: 1, label: 'Task Completion Rate', context: 'Daily 45-Min Focus Blocks' },
    { value: 1200, suffix: '+', label: 'Micro-Syllabus Topics', context: 'Physics, Chem, Bio & Math' },
    { value: 15, suffix: '+ Yrs', label: 'NTA PYQ Mapping', context: 'High-Weightage Chapters First' },
  ],
  coreFeatures: [
    {
      title: 'Micro-Syllabus Breakdown',
      detail:
        'Over 1,200 topics across Physics, Chemistry, Biology, and Mathematics split into structured 45-minute daily focus sessions calibrated to each student’s exam date.',
    },
    {
      title: 'Spaced Repetition Engine',
      detail:
        'Automated review alerts trigger on Days 3, 7, 21, and 60 so formulas, organic reactions, and key biology concepts stay locked in long-term memory.',
    },
    {
      title: 'Past Exam Practice (NTA PYQs)',
      detail:
        'Daily targets connect directly to 15+ years of previous NTA exam questions, prioritizing high-weightage chapters before lower-yield topics.',
    },
    {
      title: 'Adaptive Backlog Management',
      detail:
        'When a student misses a day due to school exams or coaching overload, the scheduling engine recalculates upcoming daily tasks automatically.',
    },
    {
      title: 'Focus & Tracking Tools',
      detail:
        'Built-in 45-minute focus timer with ambient background audio, notification blocking, daily streaks, XP points, and a weak-spot analyzer.',
    },
    {
      title: 'Offline-First Cross-Platform PWA',
      detail:
        'Installable Progressive Web App on Android, iOS, and desktop—check off daily study targets offline and sync automatically once back online.',
    },
  ],
  plans: [
    {
      name: 'Free Plan',
      price: '₹0',
      cadence: 'forever',
      features: [
        'Core progress tracking & study calendar',
        'Daily streak reports & XP tracking',
        'Standard chapterwise past exam questions',
        'Up to 5 AI doubt resolutions per day',
      ],
    },
    {
      name: 'Pro Plan',
      price: '₹149',
      cadence: 'per month',
      highlighted: true,
      features: [
        'Ad-free focused study environment',
        '24/7 AI study help & formula sheet generation',
        'Auto-adjusting adaptive backlog schedules',
        'Mock test error analysis, rank predictions & PDF reports',
      ],
    },
  ],
  technologies: ['React', 'Progressive Web App', 'Node.js', 'Firebase', 'Adaptive Algorithms', 'AI Doubt Engine'],
};

export interface ShowcaseProject {
  id: string;
  title: string;
  category: 'Web' | 'Games' | 'IoT' | 'Mobile' | 'AI';
  statusLabel: string;
  summary: string;
  highlights: string[];
  technologies: string[];
  imageUrl: string;
  liveUrl?: string;
  arcadeGameId?: GameId;
  featured?: boolean;
  isBuiltIn?: boolean;
}

export const BUILTIN_SHOWCASE_PROJECTS: ShowcaseProject[] = [
  {
    id: 'builtin-velocity-drift',
    title: 'Velocity Drift 3D — Interactive WebGL Racer',
    category: 'Games',
    statusLabel: 'Live Playable 3D Demo',
    summary:
      'Browser-native Three.js 3D highway racing demo showcasing composite procedural vehicle geometry, studio PBR reflections, dynamic camera FOV, and cloud leaderboard scoring.',
    highlights: [
      'Multi-part procedural sports car with spinning wheels & lighting',
      'Instanced nocturnal highway guardrails, streetlights & traffic',
      'Keyboard & mobile touch controls with procedural Web Audio SFX',
    ],
    technologies: ['Three.js', 'WebGL', 'TypeScript', 'Firebase Leaderboard'],
    imageUrl: '',
    arcadeGameId: 'velocity-drift',
    featured: true,
    isBuiltIn: true,
  },
  {
    id: 'builtin-starforge',
    title: 'Starforge Interceptor 3D — Orbital Arcade Shooter',
    category: 'Games',
    statusLabel: 'Live Playable 3D Demo',
    summary:
      'Real-time 3D starfighter defense game demonstrating ray-aligned targeting, twin-thruster procedural craft geometry, shield physics, and wave escalation.',
    highlights: [
      'Composite swept-wing starfighter with glass canopy & dual cannons',
      'Incoming drone formations & faceted asteroid field instancing',
      'Combo multiplier scoring synced to Firestore high scores',
    ],
    technologies: ['Three.js', 'TypeScript', 'Web Audio API', 'Firestore'],
    imageUrl: '',
    arcadeGameId: 'starforge-interceptor',
    isBuiltIn: true,
  },
  {
    id: 'builtin-iot-node',
    title: 'Smart ESP32 & Arduino Automation Architecture',
    category: 'IoT',
    statusLabel: 'Studio Engineering Capability',
    summary:
      'Modular hardware-to-cloud blueprint built on ESP32 and Arduino microcontrollers for real-time environmental monitoring, relay switching, and remote web telemetry.',
    highlights: [
      'Multi-sensor telemetry (temperature, humidity, motion, power)',
      'Low-latency Wi-Fi/MQTT control dashboard with alert thresholds',
      'Custom enclosure prototyping & fail-safe local override logic',
    ],
    technologies: ['ESP32', 'Arduino', 'C++ Firmware', 'Firebase Realtime'],
    imageUrl: '/src/assets/images/iot_esp32_hardware_1796979269015.jpg',
    isBuiltIn: true,
  },
  {
    id: 'builtin-mobile-suite',
    title: 'Cross-Platform Flutter & PWA Mobile Engineering',
    category: 'Mobile',
    statusLabel: 'Studio Engineering Capability',
    summary:
      'High-responsiveness mobile applications engineered with Flutter, Android, and installable PWAs for smooth offline operation and synchronized cloud state.',
    highlights: [
      'Single codebase delivery for Android & iOS via Flutter',
      'Offline storage queues with conflict-free background sync',
      'Clean touch-first ergonomics & sub-200ms UI transitions',
    ],
    technologies: ['Flutter', 'Android', 'PWA', 'Firebase Auth'],
    imageUrl: '/src/assets/images/mobile_app_showcase_1796979271122.jpg',
    isBuiltIn: true,
  },
  {
    id: 'builtin-ai-voice',
    title: 'AI Assistants, Voice Flows & Semantic Search',
    category: 'AI',
    statusLabel: 'Live Capability on This Site',
    summary:
      'Applied AI products including Targeto’s AI doubt resolution workflow, multimodal Gemini Embedding-2 project matching, and intelligent voice automation pipelines.',
    highlights: [
      'Multimodal text & image similarity ranking via Gemini Embedding-2',
      'Domain-grounded study & customer support assistants',
      'Voice-driven triggers and structured workflow automation',
    ],
    technologies: ['Python', 'Gemini API', 'Embeddings', 'Node.js'],
    imageUrl: '/src/assets/images/ai_voice_studio_1796979272896.jpg',
    isBuiltIn: true,
  },
];

export const WHY_CHOOSE_US = [
  {
    index: '01',
    title: 'Custom-Built Solutions',
    description:
      'Every architecture, game loop, and hardware board is engineered from first principles for your exact business goal—never a recycled cookie-cutter clone.',
  },
  {
    index: '02',
    title: 'Modern Technology',
    description:
      'Production-proven stacks across React, Node.js, Flutter, Unity, Three.js, ESP32, and applied AI APIs that stay fast and maintainable.',
  },
  {
    index: '03',
    title: 'User-Focused Design',
    description:
      'Interfaces shaped around clarity, speed, and everyday usability—validated at scale by over 25,000 students on Targeto.in.',
  },
  {
    index: '04',
    title: 'Reliable Development',
    description:
      'Disciplined engineering standards, clean security rules, offline resilience, and thorough testing across mobile and desktop viewports.',
  },
  {
    index: '05',
    title: 'Scalable Architecture',
    description:
      'Cloud-native data models and modular codebases ready to grow seamlessly from initial prototype to tens of thousands of daily users.',
  },
  {
    index: '06',
    title: 'Dedicated Support',
    description:
      'Direct communication with the builders in Punjab—transparent progress tracking, WhatsApp responsiveness, and post-launch maintenance.',
  },
];

export interface TechGroup {
  category: string;
  items: { name: string; role: string; mark: string }[];
}

export const TECH_STACK_GROUPS: TechGroup[] = [
  {
    category: 'Frontend',
    items: [
      { name: 'HTML5', role: 'Semantic Markup', mark: 'H5' },
      { name: 'CSS3 / Tailwind', role: 'Design Systems', mark: 'CS' },
      { name: 'JavaScript', role: 'Interactive Web', mark: 'JS' },
      { name: 'React', role: 'Component UI & PWAs', mark: 'Re' },
    ],
  },
  {
    category: 'Backend',
    items: [
      { name: 'Node.js', role: 'APIs & Realtime', mark: 'No' },
      { name: 'Python', role: 'Services & AI', mark: 'Py' },
      { name: 'Firebase', role: 'Auth & Firestore', mark: 'Fb' },
    ],
  },
  {
    category: 'Mobile',
    items: [
      { name: 'Flutter', role: 'Cross-Platform Apps', mark: 'Fl' },
      { name: 'Android', role: 'Native Mobile', mark: 'An' },
    ],
  },
  {
    category: 'Game Development',
    items: [
      { name: 'Unity', role: '2D & 3D Engines', mark: 'Un' },
      { name: 'C#', role: 'Gameplay Systems', mark: 'C#' },
      { name: 'Three.js', role: 'Browser 3D WebGL', mark: '3D' },
    ],
  },
  {
    category: 'IoT & Hardware',
    items: [
      { name: 'Arduino', role: 'Embedded Control', mark: 'Ar' },
      { name: 'ESP32', role: 'Wi-Fi / BLE Telemetry', mark: 'E3' },
    ],
  },
  {
    category: 'AI & Machine Learning',
    items: [
      { name: 'Python', role: 'Data & ML Pipelines', mark: 'Py' },
      { name: 'AI APIs', role: 'Gemini & Voice', mark: 'AI' },
      { name: 'ML Tools', role: 'Embeddings & Search', mark: 'ML' },
    ],
  },
];

export interface TeamMember {
  id: string;
  name: string;
  designation: string;
  bio: string;
  photoUrl: string;
  focus: string;
  socials: { label: string; url: string }[];
}

export const LEADERSHIP_TEAM: TeamMember[] = [
  {
    id: 'anikat',
    name: 'Anikat',
    designation: 'CEO & Founder',
    bio: 'Leading DEVELOPERS STUDIO with a clear vision for building innovative technology, developing impactful products, and creating a strong culture of execution. Focused on strategic leadership, product direction, and turning ideas into reliable digital solutions.',
    photoUrl: '/assets/team/anikat.png',
    focus: 'Vision · Product Strategy · Client Partnerships',
    socials: [
      { label: 'Instagram', url: 'https://instagram.com/DEVELOPERS_STUDIO6' },
      { label: 'Targeto.in', url: 'https://targeto.in' },
    ],
  },
  {
    id: 'obaid-awan',
    name: 'Obaid Awan',
    designation: 'CTO & Lead Developer',
    bio: 'Main programmer architecting core full-stack infrastructure, real-time algorithms, security policies, and micro-target learning engines for Targeto alongside 3D interactive systems and scalable client platforms.',
    photoUrl: '/assets/team/obaid.png',
    focus: 'Full-Stack Architecture · Algorithms · Security',
    socials: [
      { label: 'Targeto.in', url: 'https://targeto.in' },
    ],
  },
  {
    id: 'suhaib-awan',
    name: 'Suhaib Awan',
    designation: 'Chief Operations Officer',
    bio: 'Leading platform operations, strategic workflow management, user growth operations, and partner collaborations to ensure every delivery stays disciplined and on schedule.',
    photoUrl: '/assets/team/suhaib.png',
    focus: 'Operations · Delivery Workflows · Growth',
    socials: [
      { label: 'Instagram', url: 'https://instagram.com/DEVELOPERS_STUDIO6' },
    ],
  },
  {
    id: 'akhil',
    name: 'Akhil',
    designation: 'Chief Financial Officer',
    bio: 'Directing financial planning, resource allocation, financial operations, and budget optimization for DEVELOPERS STUDIO and sustainable product growth.',
    photoUrl: '/assets/team/akhil.png',
    focus: 'Financial Strategy · Resource Allocation',
    socials: [
      { label: 'Instagram', url: 'https://instagram.com/DEVELOPERS_STUDIO6' },
    ],
  },
];

export const WORK_PROCESS_STEPS = [
  {
    step: '01',
    title: 'Discover',
    description:
      'We break down your product goals, target users, technical constraints, and success metrics into a clear execution roadmap.',
  },
  {
    step: '02',
    title: 'Design',
    description:
      'We craft editorial user interfaces, interactive prototypes, database schemas, and hardware or 3D scene blueprints before coding.',
  },
  {
    step: '03',
    title: 'Develop',
    description:
      'Our engineers build, test, and performance-tune your website, game, app, AI workflow, or IoT prototype with transparent milestones.',
  },
  {
    step: '04',
    title: 'Launch',
    description:
      'We deploy to production with SEO, monitoring, and security rules in place—followed by ongoing updates and direct team support.',
  },
];

export const ARCADE_GAMES: {
  id: GameId;
  title: string;
  genre: string;
  tagline: string;
  controlsHint: string;
  accent: string;
}[] = [
  {
    id: 'velocity-drift',
    title: 'Velocity Drift 3D',
    genre: '3D Highway Racer',
    tagline:
      'Weave through night highway traffic, chain near-miss overtakes to charge Nitro Overdrive, and grab shields.',
    controlsHint: 'A/D or ←/→ steer · W/↑/Space Nitro · C camera · P pause · Swipe on mobile',
    accent: '#D65F24',
  },
  {
    id: 'starforge-interceptor',
    title: 'Starforge Interceptor',
    genre: '3D Orbital Shooter',
    tagline:
      'Dodge incoming plasma volleys, grab Triple-Shot & Shield power-ups, and defeat Dreadnought wave bosses.',
    controlsHint: 'A/D or ←/→ strafe · Space/W Fire · C camera · P pause · Drag/Tap on mobile',
    accent: '#2563EB',
  },
  {
    id: 'cyber-runner',
    title: 'Cyber Runner 3D',
    genre: '3D Precision Parkour',
    tagline:
      'Chain jetpack double-jumps over laser fences, slide under overhead gates, and trigger Magnet Core bursts.',
    controlsHint: 'A/D lanes · W/Space Jump (x2 Double Jump) · S/↓ Slide · Swipe on mobile',
    accent: '#00B050',
  },
];
