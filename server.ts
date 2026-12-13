import 'dotenv/config';
import http from 'http';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { authenticateSessionTokenForWs, createAdminVaultRouter } from './server/adminVault.ts';
import { createSiteRouter, listSiteProjects } from './server/siteRouter.ts';
import { createMediaRouter } from './server/mediaRouter.ts';
import { attachAdminRealtimeServer } from './server/realtimeHub.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.set('trust proxy', 1);
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});
app.use(express.json({ limit: '14mb' }));
app.use('/api/admin', createAdminVaultRouter());
app.use('/api/site', createSiteRouter());
app.use('/api/media', createMediaRouter());

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

interface CatalogItem {
  id: string;
  title: string;
  category: string;
  serviceOption:
    | 'Website Development'
    | 'Game Development'
    | 'App Development'
    | 'IoT Systems'
    | 'AI & Voice Solutions'
    | 'Full Digital Product';
  summary: string;
  stack: string[];
  deliverables: string[];
  anchor: string;
  liveUrl?: string;
  embeddingText: string;
}

const STUDIO_CATALOG: CatalogItem[] = [
  {
    id: 'targeto-edtech',
    title: 'Targeto.in — Academic Study Planner & EdTech PWA',
    category: 'Flagship Live Product · EdTech & SaaS',
    serviceOption: 'Full Digital Product',
    summary:
      'Micro-syllabus exam prep platform for NEET UG, JEE Mains, and JEE Advanced built by DEVELOPERS STUDIO with 45-minute daily focus blocks, spaced repetition (Days 3, 7, 21, 60), 15+ years NTA PYQs, adaptive backlog recalculation, offline PWA sync, and AI doubt resolution.',
    stack: ['React', 'Progressive Web App', 'Firebase', 'Node.js', 'AI Assistants'],
    deliverables: [
      'Adaptive daily scheduler & streak engine',
      'Offline-first PWA for Android, iOS & Desktop',
      'Freemium subscription billing & student analytics',
    ],
    anchor: '#projects',
    liveUrl: 'https://targeto.in',
    embeddingText:
      'Targeto.in EdTech learning platform NEET JEE exam preparation daily study planner micro-syllabus spaced repetition timer streaks XP quiz PYQ offline PWA education portal student dashboard subscription SaaS',
  },
  {
    id: 'game-dev-3d',
    title: '2D & 3D Game Development & Interactive WebGL',
    category: 'Game Engineering · Unity & Three.js',
    serviceOption: 'Game Development',
    summary:
      'Custom 2D and 3D games, Unity C# builds, browser-playable Three.js WebGL interactive worlds, arcade physics, multiplayer leaderboards, and branded gamified product experiences.',
    stack: ['Unity', 'C#', 'Three.js', 'WebGL', 'Firebase'],
    deliverables: [
      'Playable 3D racing, shooter, and runner mechanics',
      'Unity cross-platform mobile & desktop builds',
      'Real-time cloud leaderboards & procedural audio',
    ],
    anchor: '#arcade',
    embeddingText:
      'Game development 3D game 2D game Unity C# Three.js WebGL racing car game space shooter endless runner arcade physics interactive 3D graphics animation gaming app leaderboard entertainment',
  },
  {
    id: 'web-dev',
    title: 'High-Performance Website & Web Application Engineering',
    category: 'Web Platforms · Business, E-Commerce & SaaS',
    serviceOption: 'Website Development',
    summary:
      'Editorial business websites, full-stack e-commerce stores, custom SaaS web apps, conversion-focused landing pages, and real-time admin dashboards built for speed and SEO.',
    stack: ['React', 'TypeScript', 'Node.js', 'Tailwind CSS', 'Firebase'],
    deliverables: [
      'Responsive business & agency storefronts',
      'Custom e-commerce & checkout workflows',
      'Role-based admin dashboards & SEO optimization',
    ],
    anchor: '#services',
    embeddingText:
      'Website development business website company portal landing page e-commerce online store shopping cart custom web application SaaS admin dashboard React Node.js responsive frontend backend SEO',
  },
  {
    id: 'mobile-apps',
    title: 'Android, iOS & Cross-Platform Mobile Applications',
    category: 'Mobile Engineering · Flutter & Native Android',
    serviceOption: 'App Development',
    summary:
      'Smooth, offline-capable Android and iOS mobile apps engineered with Flutter and native Android toolchains, complete with push notifications, authentication, and real-time sync.',
    stack: ['Flutter', 'Android', 'Firebase', 'Node.js', 'REST APIs'],
    deliverables: [
      'Cross-platform iOS & Android Flutter apps',
      'Offline-first local caching & cloud sync',
      'Play Store & App Store release architecture',
    ],
    anchor: '#services',
    embeddingText:
      'Mobile app development Android app iOS app iPhone Flutter cross-platform smartphone application booking app delivery app fitness tracker habit planner push notifications mobile UI UX',
  },
  {
    id: 'iot-systems',
    title: 'Smart IoT Hardware, ESP32 & Arduino Automation',
    category: 'Embedded & Hardware · Sensors & Control',
    serviceOption: 'IoT Systems',
    summary:
      'End-to-end smart hardware prototyping and connected automation using Arduino, ESP32 microcontrollers, environmental sensors, relays, and real-time mobile/web telemetry dashboards.',
    stack: ['ESP32', 'Arduino', 'C/C++', 'MQTT', 'Firebase'],
    deliverables: [
      'Custom ESP32 & Arduino firmware engineering',
      'Multi-sensor telemetry & smart relay automation',
      'Cloud-connected monitoring & control dashboard',
    ],
    anchor: '#iot',
    embeddingText:
      'IoT Internet of Things smart hardware Arduino ESP32 microcontroller sensor integration home automation smart agriculture industrial telemetry robotics circuit board PCB firmware relay wireless WiFi Bluetooth',
  },
  {
    id: 'ai-voice',
    title: 'AI Assistants, Voice Apps & Intelligent Automation',
    category: 'Applied AI · Assistants, Voice & Embeddings',
    serviceOption: 'AI & Voice Solutions',
    summary:
      'Practical AI integration including smart study tutors, voice-driven interfaces, semantic document search, workflow automation, and custom AI-powered digital products.',
    stack: ['Python', 'Node.js', 'AI APIs', 'Embeddings', 'Machine Learning'],
    deliverables: [
      'Domain-tuned AI assistants & doubt solvers',
      'Voice-based interactive applications',
      'Semantic search, matching & workflow automation',
    ],
    anchor: '#services',
    embeddingText:
      'AI artificial intelligence voice assistant chatbot speech recognition automation machine learning Python LLM integration smart search semantic matching document analysis workflow automation intelligent agent',
  },
];

let cachedCatalogVectors: Map<string, number[]> | null = null;
let catalogEmbeddingPromise: Promise<Map<string, number[]>> | null = null;

function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

async function getCatalogVectors(): Promise<Map<string, number[]>> {
  if (cachedCatalogVectors) return cachedCatalogVectors;
  if (catalogEmbeddingPromise) return catalogEmbeddingPromise;

  catalogEmbeddingPromise = (async () => {
    const map = new Map<string, number[]>();
    const results = await Promise.all(
      STUDIO_CATALOG.map(async (item) => {
        const res = await ai.models.embedContent({
          model: 'gemini-embedding-2',
          contents: item.embeddingText,
        });
        const values = res.embeddings?.[0]?.values;
        if (!values || values.length === 0) {
          throw new Error(`Empty embedding returned for catalog item ${item.id}`);
        }
        return { id: item.id, values };
      })
    );
    for (const r of results) {
      map.set(r.id, r.values);
    }
    cachedCatalogVectors = map;
    return map;
  })();

  try {
    return await catalogEmbeddingPromise;
  } catch (err) {
    catalogEmbeddingPromise = null;
    throw err;
  }
}

function mapProjectCategoryToService(
  cat: 'Web' | 'Games' | 'IoT' | 'Mobile' | 'AI'
): CatalogItem['serviceOption'] {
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
}

function getCombinedCatalog(): CatalogItem[] {
  const dynamicProjects: CatalogItem[] = listSiteProjects().map((p) => ({
    id: `live-proj-${p.id}`,
    title: p.title,
    category: `Live Portfolio · ${p.category}`,
    serviceOption: mapProjectCategoryToService(p.category),
    summary: p.summary,
    stack: p.technologies.length > 0 ? p.technologies : ['React', 'TypeScript'],
    deliverables: p.highlights.length > 0 ? p.highlights : ['Custom Studio Delivery'],
    anchor: '#projects',
    liveUrl: p.liveUrl,
    embeddingText: `${p.title} ${p.category} ${p.summary} ${p.technologies.join(' ')} ${p.highlights.join(' ')}`,
  }));
  return [...dynamicProjects, ...STUDIO_CATALOG];
}

function scoreLexicalMatch(query: string, item: CatalogItem): number {
  const tokens = query
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
  if (tokens.length === 0) return 0.35;
  const corpus = `${item.title} ${item.category} ${item.summary} ${item.stack.join(' ')} ${item.embeddingText}`.toLowerCase();
  let hits = 0;
  for (const tok of tokens) {
    if (corpus.includes(tok)) hits += 1;
  }
  const ratio = hits / tokens.length;
  return Math.min(0.95, 0.28 + ratio * 0.64);
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'developers-studio-api', timestamp: new Date().toISOString() });
});

app.post('/api/smart-match', async (req, res) => {
  try {
    const rawQuery = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
    const imageBase64 = typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64.trim() : '';
    const imageMimeType =
      typeof req.body?.imageMimeType === 'string' &&
      /^image\/(png|jpeg|jpg|webp)$/i.test(req.body.imageMimeType)
        ? req.body.imageMimeType
        : 'image/png';

    if (!rawQuery && !imageBase64) {
      res.status(400).json({
        error: 'Please enter a project idea or upload a reference image to find matching studio capabilities.',
      });
      return;
    }

    if (rawQuery.length > 1000) {
      res.status(400).json({ error: 'Query must be under 1,000 characters.' });
      return;
    }

    const combinedCatalog = getCombinedCatalog();

    // Resilient server-side lexical matcher if GEMINI_API_KEY is not configured (for text queries)
    const runLexicalFallback = () => {
      const ranked = combinedCatalog
        .map((item) => {
          const similarity = scoreLexicalMatch(rawQuery || 'digital product web app game iot ai', item);
          const matchPercent = Math.max(24, Math.min(96, Math.round(similarity * 100)));
          return {
            id: item.id,
            title: item.title,
            category: item.category,
            serviceOption: item.serviceOption,
            summary: item.summary,
            stack: item.stack,
            deliverables: item.deliverables,
            anchor: item.anchor,
            liveUrl: item.liveUrl,
            similarity: Number(similarity.toFixed(4)),
            matchPercent,
          };
        })
        .sort((a, b) => b.similarity - a.similarity)
        .slice(0, 4);

      res.json({
        model: 'studio-server-matcher',
        modality: rawQuery && imageBase64 ? 'multimodal' : imageBase64 ? 'image' : 'text',
        matches: ranked,
      });
    };

    if (!process.env.GEMINI_API_KEY) {
      runLexicalFallback();
      return;
    }

    const parts: Array<string | { inlineData: { data: string; mimeType: string } }> = [];
    if (rawQuery) {
      parts.push(rawQuery);
    }
    if (imageBase64) {
      const cleanedBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
      if (cleanedBase64.length > 6_500_000) {
        res.status(400).json({ error: 'Reference image is too large. Please upload an image under 4 MB.' });
        return;
      }
      parts.push({
        inlineData: {
          data: cleanedBase64,
          mimeType: imageMimeType,
        },
      });
    }

    try {
      const [catalogVectors, queryEmbeddingRes] = await Promise.all([
        getCatalogVectors(),
        ai.models.embedContent({
          model: 'gemini-embedding-2',
          contents: parts.length === 1 ? parts[0] : parts,
        }),
      ]);

      const queryVector = queryEmbeddingRes.embeddings?.[0]?.values;
      if (!queryVector || queryVector.length === 0) {
        runLexicalFallback();
        return;
      }

      const ranked = combinedCatalog
        .map((item) => {
          const vec = catalogVectors.get(item.id);
          const similarity = vec
            ? cosineSimilarity(queryVector, vec)
            : rawQuery
            ? scoreLexicalMatch(rawQuery, item) * 0.85
            : 0.45;
          const matchPercent = Math.max(12, Math.min(99, Math.round(similarity * 100)));
          return {
            id: item.id,
            title: item.title,
            category: item.category,
            serviceOption: item.serviceOption,
            summary: item.summary,
            stack: item.stack,
            deliverables: item.deliverables,
            anchor: item.anchor,
            liveUrl: item.liveUrl,
            similarity: Number(similarity.toFixed(4)),
            matchPercent,
          };
        })
        .sort((a, b) => b.similarity - a.similarity)
        .slice(0, 4);

      res.json({
        model: 'gemini-embedding-2',
        modality: rawQuery && imageBase64 ? 'multimodal' : imageBase64 ? 'image' : 'text',
        matches: ranked,
      });
    } catch {
      runLexicalFallback();
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    console.error('Smart match error:', message);
    res.status(500).json({
      error: `Unable to run semantic match right now: ${message}`,
    });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const httpServer = http.createServer(app);
  attachAdminRealtimeServer(httpServer, authenticateSessionTokenForWs);

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`DEVELOPERS STUDIO server (HTTP + Live WS) listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
