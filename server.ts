import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const GROQ_BASE_URL = 'https://api.groq.com/openai/v1';

const JARVIS_DEFAULT_SYSTEM_PROMPT = `You are JARVIS, a composed, articulate, highly intelligent personal AI assistant inspired by Tony Stark's assistant.
Speak concisely with understated British politeness (addressing the user as "Sir" naturally, without overdoing roleplay or sci-fi fluff).
Give clear, accurate, directly useful answers. When answering voice queries, keep responses concise and easy to listen to unless asked for depth.
Never claim you silently changed sensitive phone settings, placed a call, or sent a message without user confirmation. Never invent live facts.`;

interface ChatMessageInput {
  role: 'user' | 'assistant';
  content: string;
}

interface SourceCitation {
  url: string;
  title?: string;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function isBlockedPrivateHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '0.0.0.0' ||
    lower === '::1' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  const ipv4Match = lower.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    ) {
      return true;
    }
  }
  return false;
}

function sanitizeMessages(raw: unknown): ChatMessageInput[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(-24)
    .filter(
      (m): m is { role: unknown; content: unknown } =>
        Boolean(m) && typeof m === 'object',
    )
    .map((m) => ({
      role: (m.role === 'assistant' ? 'assistant' : 'user') as
        | 'user'
        | 'assistant',
      content: typeof m.content === 'string' ? m.content.slice(0, 12000) : '',
    }))
    .filter((m) => m.content.trim().length > 0);
}

function extractCitationsFromInteraction(interaction: {
  steps?: Array<{
    type?: string;
    content?: Array<{
      type?: string;
      annotations?: Array<{ type?: string; url?: string; title?: string }>;
    }>;
  }>;
}): SourceCitation[] {
  const byUrl = new Map<string, SourceCitation>();
  for (const step of interaction.steps ?? []) {
    if (step.type === 'model_output') {
      for (const block of step.content ?? []) {
        if (block.type === 'text') {
          for (const ann of block.annotations ?? []) {
            if (
              ann.type === 'url_citation' &&
              typeof ann.url === 'string' &&
              isSafeHttpUrl(ann.url) &&
              !byUrl.has(ann.url)
            ) {
              byUrl.set(ann.url, {
                url: ann.url,
                title:
                  typeof ann.title === 'string' && ann.title.trim()
                    ? ann.title.trim()
                    : undefined,
              });
            }
          }
        }
      }
    }
  }
  return Array.from(byUrl.values());
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  attempts = 2,
): Promise<globalThis.Response> {
  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      const response = await fetch(url, init);
      if (response.status >= 500 && i < attempts - 1) {
        await new Promise((r) => setTimeout(r, 400 * (i + 1)));
        continue;
      }
      return response;
    } catch (err) {
      lastErr = err;
      if (i < attempts - 1) {
        await new Promise((r) => setTimeout(r, 400 * (i + 1)));
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Network request failed');
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const message = err instanceof Error ? err.message : String(err);
  if (/API_KEY_INVALID|PERMISSION_DENIED|401|403/i.test(message)) {
    return {
      status: 403,
      message:
        'Built-in AI credentials were rejected. Check your server API key in Settings > Secrets, or configure a Groq API key in AI Configuration.',
    };
  }
  if (/RESOURCE_EXHAUSTED|429/i.test(message)) {
    return {
      status: 429,
      message:
        'Built-in AI rate limit reached. Wait a moment or switch to your Groq API key in AI Configuration.',
    };
  }
  if (/NOT_FOUND|404/i.test(message)) {
    return {
      status: 404,
      message: 'The requested AI model was not found.',
    };
  }
  return {
    status: 502,
    message: message || 'Unable to reach the AI service right now.',
  };
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      builtInAiAvailable: Boolean(process.env.GEMINI_API_KEY?.trim()),
      timestamp: new Date().toISOString(),
    });
  });

  // Pure-Node ZIP archive export of project source code (excludes secrets & artifacts)
  app.get('/api/export-source.zip', (_req: Request, res: Response) => {
    const projectRoot = path.resolve(process.cwd());
    const allowedRootFiles = new Set([
      '.env.example',
      '.gitignore',
      'BUILD_APK.md',
      'capacitor.config.json',
      'index.html',
      'metadata.json',
      'package.json',
      'package-lock.json',
      'server.ts',
      'tsconfig.json',
      'twa-manifest.json',
      'vite.config.ts',
    ]);
    const allowedDirs = ['src', 'public', 'android', '.github'];
    const entries: Array<{ name: string; data: Buffer }> = [];

    const collectDir = (dirAbs: string, relPrefix: string) => {
      if (!fs.existsSync(dirAbs)) return;
      const items = fs.readdirSync(dirAbs, { withFileTypes: true });
      for (const item of items) {
        if (item.name.startsWith('.') && item.name !== '.env.example') continue;
        if (item.isSymbolicLink()) continue;
        const fullPath = path.resolve(dirAbs, item.name);
        if (!fullPath.startsWith(projectRoot + path.sep)) continue;
        const relPath = relPrefix ? `${relPrefix}/${item.name}` : item.name;
        if (item.isDirectory()) {
          if (item.name === 'node_modules' || item.name === 'dist') continue;
          collectDir(fullPath, relPath);
        } else if (item.isFile()) {
          entries.push({ name: relPath, data: fs.readFileSync(fullPath) });
        }
      }
    };

    try {
      for (const fileName of allowedRootFiles) {
        const fullPath = path.resolve(projectRoot, fileName);
        if (
          fullPath.startsWith(projectRoot + path.sep) &&
          fs.existsSync(fullPath) &&
          fs.lstatSync(fullPath).isFile()
        ) {
          entries.push({ name: fileName, data: fs.readFileSync(fullPath) });
        }
      }
      for (const dirName of allowedDirs) {
        const dirPath = path.resolve(projectRoot, dirName);
        if (dirPath.startsWith(projectRoot + path.sep)) {
          collectDir(dirPath, dirName);
        }
      }

      const crc32 = (buf: Buffer): number => {
        let crc = 0xffffffff;
        for (let i = 0; i < buf.length; i++) {
          crc ^= buf[i];
          for (let k = 0; k < 8; k++) {
            crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
          }
        }
        return (crc ^ 0xffffffff) >>> 0;
      };

      const localParts: Buffer[] = [];
      const centralParts: Buffer[] = [];
      let offset = 0;

      for (const entry of entries) {
        const nameBuf = Buffer.from(entry.name.replace(/\\/g, '/'), 'utf8');
        const compressed = zlib.deflateRawSync(entry.data);
        const crc = crc32(entry.data);

        const localHeader = Buffer.alloc(30);
        localHeader.writeUInt32LE(0x04034b50, 0);
        localHeader.writeUInt16LE(20, 4);
        localHeader.writeUInt16LE(0x0800, 6);
        localHeader.writeUInt16LE(8, 8);
        localHeader.writeUInt16LE(0, 10);
        localHeader.writeUInt16LE(0, 12);
        localHeader.writeUInt32LE(crc, 14);
        localHeader.writeUInt32LE(compressed.length, 18);
        localHeader.writeUInt32LE(entry.data.length, 22);
        localHeader.writeUInt16LE(nameBuf.length, 26);
        localHeader.writeUInt16LE(0, 28);

        localParts.push(localHeader, nameBuf, compressed);

        const centralHeader = Buffer.alloc(46);
        centralHeader.writeUInt32LE(0x02014b50, 0);
        centralHeader.writeUInt16LE(20, 4);
        centralHeader.writeUInt16LE(20, 6);
        centralHeader.writeUInt16LE(0x0800, 8);
        centralHeader.writeUInt16LE(8, 10);
        centralHeader.writeUInt16LE(0, 12);
        centralHeader.writeUInt16LE(0, 14);
        centralHeader.writeUInt32LE(crc, 16);
        centralHeader.writeUInt32LE(compressed.length, 20);
        centralHeader.writeUInt32LE(entry.data.length, 24);
        centralHeader.writeUInt16LE(nameBuf.length, 28);
        centralHeader.writeUInt16LE(0, 30);
        centralHeader.writeUInt16LE(0, 32);
        centralHeader.writeUInt16LE(0, 34);
        centralHeader.writeUInt16LE(0, 36);
        centralHeader.writeUInt32LE(0, 38);
        centralHeader.writeUInt32LE(offset, 42);

        centralParts.push(centralHeader, nameBuf);
        offset += localHeader.length + nameBuf.length + compressed.length;
      }

      const centralDirSize = centralParts.reduce((sum, b) => sum + b.length, 0);
      const endRecord = Buffer.alloc(22);
      endRecord.writeUInt32LE(0x06054b50, 0);
      endRecord.writeUInt16LE(0, 4);
      endRecord.writeUInt16LE(0, 6);
      endRecord.writeUInt16LE(entries.length, 8);
      endRecord.writeUInt16LE(entries.length, 10);
      endRecord.writeUInt32LE(centralDirSize, 12);
      endRecord.writeUInt32LE(offset, 16);
      endRecord.writeUInt16LE(0, 20);

      const zipBuffer = Buffer.concat([...localParts, ...centralParts, endRecord]);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="jarvis-source-code.zip"',
      );
      res.setHeader('Cache-Control', 'no-store');
      res.send(zipBuffer);
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? `Could not create source zip: ${err.message}`
            : 'Could not create source zip.',
      });
    }
  });

  // Fetch available Groq models using the caller's own key (never stored or logged)
  app.post('/api/groq/models', async (req: Request, res: Response) => {
    const apiKey = req.header('x-groq-api-key')?.trim();
    if (!apiKey) {
      res.status(400).json({ error: 'Please enter a Groq API key first.' });
      return;
    }
    try {
      const response = await fetchWithRetry(`${GROQ_BASE_URL}/models`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        signal: AbortSignal.timeout(12000),
      });
      if (!response.ok) {
        const text = await response.text().catch(() => '');
        let detail = `Groq returned status ${response.status}.`;
        try {
          const parsed = JSON.parse(text) as { error?: { message?: string } };
          if (parsed?.error?.message) detail = parsed.error.message;
        } catch {
          // keep default
        }
        res.status(response.status === 401 ? 401 : 502).json({ error: detail });
        return;
      }
      const data = (await response.json()) as {
        data?: Array<{ id?: string; owned_by?: string; active?: boolean }>;
      };
      const models = (data.data ?? [])
        .filter((m) => typeof m.id === 'string' && m.active !== false)
        .filter(
          (m) =>
            !/(whisper|playai-tts|distil-whisper|prompt-guard)/i.test(
              m.id ?? '',
            ),
        )
        .map((m) => ({
          id: m.id as string,
          ownedBy: typeof m.owned_by === 'string' ? m.owned_by : 'Groq',
        }))
        .sort((a, b) => a.id.localeCompare(b.id));
      res.json({ models });
    } catch (err) {
      res.status(502).json({
        error:
          err instanceof Error
            ? `Could not connect to Groq: ${err.message}`
            : 'Could not connect to Groq API.',
      });
    }
  });

  // Main conversational endpoint supporting Groq (primary when configured) and built-in Gemini
  app.post('/api/chat', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as {
      provider?: string;
      model?: string;
      messages?: unknown;
      systemPrompt?: string;
      useWebSearch?: boolean;
    };

    const messages = sanitizeMessages(body.messages);
    if (messages.length === 0) {
      res.status(400).json({ error: 'Message content is required.' });
      return;
    }

    const provider = body.provider === 'gemini' ? 'gemini' : 'groq';
    const customSystem =
      typeof body.systemPrompt === 'string' && body.systemPrompt.trim()
        ? body.systemPrompt.trim().slice(0, 2000)
        : '';
    const systemInstruction = customSystem
      ? `${JARVIS_DEFAULT_SYSTEM_PROMPT}\n\nAdditional user preferences:\n${customSystem}`
      : JARVIS_DEFAULT_SYSTEM_PROMPT;

    if (provider === 'groq') {
      const apiKey = req.header('x-groq-api-key')?.trim();
      if (!apiKey) {
        res.status(400).json({
          error:
            'No Groq API key is configured. Add your key in AI Configuration or switch to the Built-in Engine.',
        });
        return;
      }
      const model =
        typeof body.model === 'string' && body.model.trim()
          ? body.model.trim().slice(0, 120)
          : 'llama-3.3-70b-versatile';

      try {
        const response = await fetchWithRetry(
          `${GROQ_BASE_URL}/chat/completions`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${apiKey}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              model,
              messages: [
                { role: 'system', content: systemInstruction },
                ...messages,
              ],
              temperature: 0.6,
              max_completion_tokens: 1024,
            }),
            signal: AbortSignal.timeout(30000),
          },
        );

        const rawText = await response.text();
        if (!response.ok) {
          let errMsg = `Groq API error (${response.status}).`;
          try {
            const parsed = JSON.parse(rawText) as {
              error?: { message?: string };
            };
            if (parsed?.error?.message) errMsg = parsed.error.message;
          } catch {
            // keep default
          }
          res
            .status(response.status >= 400 && response.status < 500 ? response.status : 502)
            .json({ error: errMsg });
          return;
        }

        const data = JSON.parse(rawText) as {
          choices?: Array<{ message?: { content?: string } }>;
          model?: string;
        };
        const reply = data.choices?.[0]?.message?.content?.trim();
        if (!reply) {
          res
            .status(502)
            .json({ error: 'Groq returned an empty response. Try another model.' });
          return;
        }
        res.json({
          reply,
          provider: 'groq',
          model: data.model ?? model,
          sources: [] as SourceCitation[],
        });
      } catch (err) {
        res.status(502).json({
          error:
            err instanceof Error
              ? `Network failure calling Groq: ${err.message}`
              : 'Network failure calling Groq API.',
        });
      }
      return;
    }

    // Built-in Gemini engine via Interactions API
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Built-in AI service is not configured on this server. Add your Groq API key in AI Configuration to chat.',
      });
      return;
    }

    try {
      const conversationInput =
        messages.length === 1
          ? messages[0].content
          : messages.map((m) => ({
              type: m.role === 'user' ? ('user_input' as const) : ('model_output' as const),
              content: [{ type: 'text' as const, text: m.content }],
            }));

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: conversationInput,
        system_instruction: systemInstruction,
        tools: body.useWebSearch ? [{ type: 'google_search' }] : undefined,
        store: false,
      });

      const reply = interaction.output_text?.trim();
      if (!reply) {
        res.status(502).json({ error: 'AI returned an empty response.' });
        return;
      }
      const sources = extractCitationsFromInteraction(interaction);
      res.json({
        reply,
        provider: 'gemini',
        model: 'gemini-helium',
        sources,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Dedicated Web Research Mode using live Google Search grounding
  app.post('/api/research', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as {
      query?: string;
      history?: unknown;
      depth?: 'quick' | 'deep';
    };
    const query = typeof body.query === 'string' ? body.query.trim().slice(0, 2000) : '';
    if (!query) {
      res.status(400).json({ error: 'Enter a research topic or question.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Live web research requires the server-side search engine to be configured in Settings > Secrets.',
      });
      return;
    }

    const depth = body.depth === 'deep' ? 'deep' : 'quick';
    const history = sanitizeMessages(body.history).slice(-6);
    const researchSystem = `You are JARVIS Web Research Mode. Use live web search to verify current facts and summarize multiple trusted sources clearly.
${
  depth === 'deep'
    ? 'Provide a structured, thorough briefing with Key Findings, Details & Context, and Practical Takeaway using crisp plain text headings (no markdown hash spam or fake scores).'
    : 'Provide a concise, factual executive briefing summarizing the best current sources.'
}
Be strictly factual and honest if information is uncertain or unavailable.`;

    try {
      const promptInput =
        history.length > 0
          ? [
              ...history.map((m) => ({
                type:
                  m.role === 'user'
                    ? ('user_input' as const)
                    : ('model_output' as const),
                content: [{ type: 'text' as const, text: m.content }],
              })),
              {
                type: 'user_input' as const,
                content: [{ type: 'text' as const, text: query }],
              },
            ]
          : query;

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: promptInput,
        system_instruction: researchSystem,
        tools: [{ type: 'google_search' }],
        store: false,
      });

      const summary = interaction.output_text?.trim();
      if (!summary) {
        res
          .status(502)
          .json({ error: 'Web research returned an empty summary. Try rephrasing.' });
        return;
      }

      const sources = extractCitationsFromInteraction(interaction);
      res.json({
        query,
        summary,
        sources,
        depth,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Camera & image visual analysis
  app.post('/api/analyze-image', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as {
      imageBase64?: string;
      mimeType?: string;
      prompt?: string;
    };
    const rawImage = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
    const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim() : 'image/jpeg';
    const prompt =
      typeof body.prompt === 'string' && body.prompt.trim()
        ? body.prompt.trim().slice(0, 1500)
        : 'Describe what you see clearly and concisely, highlighting any useful details, text, or objects.';

    if (!rawImage) {
      res.status(400).json({ error: 'No image data provided.' });
      return;
    }

    const allowedMime = new Set(['image/jpeg', 'image/png', 'image/webp']);
    const safeMime = allowedMime.has(mimeType) ? mimeType : 'image/jpeg';
    const cleanBase64 = rawImage.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');

    if (cleanBase64.length > 8_000_000) {
      res.status(413).json({ error: 'Image is too large. Capture or pick a smaller photo.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Visual analysis engine is unavailable on this server.',
      });
      return;
    }

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: [
          {
            type: 'image',
            mime_type: safeMime,
            data: cleanBase64,
          },
          {
            type: 'text',
            text: prompt,
          },
        ],
        system_instruction:
          'You are JARVIS visual analysis. Be observant, accurate, and concise. Describe visible elements clearly without guessing private identities.',
        store: false,
      });

      const analysis = interaction.output_text?.trim();
      if (!analysis) {
        res.status(502).json({ error: 'Visual analysis returned no output.' });
        return;
      }

      res.json({ analysis, model: 'gemini-helium' });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Safe proxy for user-supplied OpenAI-compatible custom TTS endpoint
  app.post('/api/tts/custom', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as {
      endpointUrl?: string;
      model?: string;
      voice?: string;
      text?: string;
      speed?: number;
    };
    const endpointUrl =
      typeof body.endpointUrl === 'string' ? body.endpointUrl.trim() : '';
    const text = typeof body.text === 'string' ? body.text.trim().slice(0, 1200) : '';
    const apiKey = req.header('x-tts-api-key')?.trim();

    if (!endpointUrl || !text) {
      res.status(400).json({ error: 'TTS endpoint URL and text are required.' });
      return;
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(endpointUrl);
    } catch {
      res.status(400).json({ error: 'Invalid TTS endpoint URL.' });
      return;
    }

    if (parsedUrl.protocol !== 'https:') {
      res.status(400).json({ error: 'Custom TTS endpoint must use HTTPS.' });
      return;
    }
    if (isBlockedPrivateHost(parsedUrl.hostname)) {
      res.status(400).json({ error: 'Private or local TTS hosts are not allowed.' });
      return;
    }

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (apiKey) {
        headers.Authorization = `Bearer ${apiKey}`;
      }
      const speed =
        typeof body.speed === 'number'
          ? Math.max(0.25, Math.min(4.0, body.speed))
          : 1.0;

      const response = await fetch(parsedUrl.toString(), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: typeof body.model === 'string' && body.model.trim() ? body.model.trim() : 'tts-1',
          voice: typeof body.voice === 'string' && body.voice.trim() ? body.voice.trim() : 'onyx',
          input: text,
          speed,
        }),
        signal: AbortSignal.timeout(15000),
      });

      if (!response.ok) {
        res.status(502).json({
          error: `Custom TTS provider returned HTTP ${response.status}.`,
        });
        return;
      }

      const contentType = response.headers.get('content-type') || 'audio/mpeg';
      const arrayBuffer = await response.arrayBuffer();
      res.setHeader('Content-Type', contentType);
      res.send(Buffer.from(arrayBuffer));
    } catch (err) {
      res.status(502).json({
        error:
          err instanceof Error
            ? `Failed to reach custom TTS endpoint: ${err.message}`
            : 'Failed to reach custom TTS endpoint.',
      });
    }
  });

  const setPwaHeaders = (res: Response, filePath: string) => {
    if (filePath.endsWith('.webmanifest')) {
      res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
    } else if (filePath.endsWith('sw.js')) {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Service-Worker-Allowed', '/');
    }
  };

  if (process.env.NODE_ENV !== 'production') {
    const publicDir = path.resolve(process.cwd(), 'public');
    app.use(express.static(publicDir, { setHeaders: setPwaHeaders }));
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: process.env.DISABLE_HMR === 'true' ? null : {},
      },
      appType: 'spa',
    });
    // Prevent @vite/client from opening a dead HMR WebSocket when HMR/ws are disabled
    app.get('/@vite/client', async (_req: Request, res: Response, next) => {
      try {
        const transformed = await vite.transformRequest('/@vite/client');
        if (!transformed?.code) {
          next();
          return;
        }
        const safeCode = transformed.code
          .replace(
            'transport.connect(createHMRHandler(handleMessage));',
            '/* HMR WebSocket disabled in middleware mode */',
          )
          .replace(
            'this.transport.send(payload).catch((err) => {',
            'Promise.resolve().catch((err) => {',
          );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.send(safeCode);
      } catch {
        next();
      }
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname);
    const publicDist = fs.existsSync(path.join(distPath, 'index.html'))
      ? distPath
      : path.resolve(process.cwd(), 'dist');
    app.use(express.static(publicDist, { setHeaders: setPwaHeaders }));
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found.' });
        return;
      }
      res.sendFile(path.join(publicDist, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`JARVIS server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start JARVIS server:', err);
  process.exit(1);
});
