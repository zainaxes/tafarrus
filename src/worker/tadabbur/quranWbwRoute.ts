import { GLOBAL_QURAN_LANGUAGE_BY_CODE, type GlobalQuranLanguageCode } from '../../modules/quran/verifiedRegistryShared';
import { readValidatedJsonObject, tadabburError, tadabburJson } from './cors';
import type { TadabburWorkerEnv } from './types';

interface WbwRequestWord {
  position: number;
  arabic: string;
  glossEn?: string;
}

const WBW_CACHE_TTL_SECONDS = 60 * 60 * 24 * 30;
const WBW_CACHE_PREFIX = 'quran_wbw_v2';

function extractJsonObject(raw: unknown): Record<string, unknown> | null {
  if (!raw) return null;
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  if (typeof raw !== 'string') return null;
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1] : raw;
  const first = candidate.indexOf('{');
  const last = candidate.lastIndexOf('}');
  if (first === -1 || last <= first) return null;
  try {
    const parsed = JSON.parse(candidate.slice(first, last + 1));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

async function callGroqJson(
  apiKey: string,
  model: string,
  messages: Array<{ role: string; content: string }>
): Promise<Record<string, unknown> | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  try {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      signal: ctrl.signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: 0.1,
        max_tokens: 1500,
        response_format: { type: 'json_object' },
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: unknown } }>;
    };
    return extractJsonObject(data?.choices?.[0]?.message?.content);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function collectValidatedBatch(
  parsed: Record<string, unknown> | null,
  batch: WbwRequestWord[]
): Record<string, string> {
  if (!parsed) return {};
  const result: Record<string, string> = {};
  for (const w of batch) {
    const val = parsed[String(w.position)];
    if (typeof val === 'string' && val.trim().length > 0 && val.trim().length <= 140) {
      result[String(w.position)] = val.trim();
    }
  }
  return result;
}

async function runBatchWbwTranslation(
  env: TadabburWorkerEnv,
  args: {
    surah: number;
    ayah: number;
    targetLang: GlobalQuranLanguageCode;
    langName: string;
    nativeName: string;
    ayahTranslation: string;
    batch: WbwRequestWord[];
  }
): Promise<Record<string, string>> {
  const wordLines = args.batch
    .map((w) =>
      JSON.stringify({
        pos: w.position,
        ar: w.arabic,
        ...(w.glossEn ? { en: w.glossEn } : {}),
      })
    )
    .join('\n');

  const isArabicMode = args.targetLang === 'ar';
  const systemPrompt = isArabicMode
    ? 'You provide concise Classical Arabic lexical word meanings (معاني المفردات القرآنية) for individual Quranic words. Output ONLY a JSON object mapping each integer word position string (e.g. "1") to a brief 1-5 word Arabic explanation.'
    : `You provide accurate, scholarly Quran word-by-word translations strictly in ${args.langName} (${args.nativeName}, code "${args.targetLang}"). Translate EACH word token directly from its Arabic form and English gloss ("en") into ${args.langName}; use the Ayah translation only for style/terminology context (never shift or substitute words if Ayah numbering omits Bismillah). NEVER output English unless "${args.targetLang}" is "en". Output ONLY a JSON object mapping each integer word position string (e.g. "1") to its concise 1-5 word ${args.langName} gloss.`;

  const userPrompt = [
    `Surah ${args.surah}, Ayah ${args.ayah}`,
    args.ayahTranslation ? `Reference ${args.langName} Ayah translation: ${args.ayahTranslation}` : '',
    'Words JSON lines:',
    wordLines,
    'Return ONLY JSON like {"1":"...","2":"..."} with no markdown or extra commentary.',
  ]
    .filter(Boolean)
    .join('\n');

  const messages = [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userPrompt },
  ];

  // 1. Prefer Groq 70B JSON mode when GROQ_API_KEY is present for strong 13-language lexical accuracy
  const groqKey = String(env.GROQ_API_KEY || '').trim();
  if (groqKey) {
    for (const model of ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant']) {
      const parsed = await callGroqJson(groqKey, model, messages);
      const collected = collectValidatedBatch(parsed, args.batch);
      if (Object.keys(collected).length > 0) return collected;
    }
  }

  // 2. Fallback to Cloudflare Workers AI (handles both string and pre-parsed object response)
  if (!env.AI || typeof env.AI.run !== 'function') return {};
  for (const model of ['@cf/meta/llama-3.1-8b-instruct-fast', '@cf/meta/llama-3.1-8b-instruct']) {
    try {
      const out = (await env.AI.run(model, {
        messages,
        temperature: 0.1,
        max_tokens: 1500,
      })) as
        | {
            response?: unknown;
            result?: { response?: unknown };
            choices?: Array<{ message?: { content?: unknown } }>;
          }
        | string;
      const rawCandidate =
        typeof out === 'string'
          ? out
          : out?.response ?? out?.result?.response ?? out?.choices?.[0]?.message?.content ?? null;
      const parsed = extractJsonObject(rawCandidate);
      const collected = collectValidatedBatch(parsed, args.batch);
      if (Object.keys(collected).length > 0) return collected;
    } catch {
      // try fallback model
    }
  }
  return {};
}

/**
 * POST /api/tadabbur/quran/wbw
 * Generates & KV-caches word-by-word meanings strictly in the user's selected
 * Quran language (`targetLang`), grounded in the Arabic words, EN lexical gloss,
 * and verified R2 Ayah translation in that language.
 */
export async function handleQuranWbwTranslate(
  request: Request,
  env: TadabburWorkerEnv
): Promise<Response> {
  const bodyResult = await readValidatedJsonObject(request);
  if (!bodyResult.ok) {
    return tadabburError(request, env, bodyResult.status, bodyResult.code, bodyResult.message);
  }
  const body = bodyResult.data;

  const surah = Number(body.surah);
  const ayah = Number(body.ayah);
  const targetLangRaw = String(body.targetLang || '').trim().toLowerCase();
  const ayahTranslation = String(body.ayahTranslation || '').trim().slice(0, 1200);
  const rawWords = Array.isArray(body.words) ? body.words : [];

  if (!Number.isInteger(surah) || surah < 1 || surah > 114) {
    return tadabburError(request, env, 400, 'INVALID_SURAH', 'Invalid surah number (1..114).');
  }
  if (!Number.isInteger(ayah) || ayah < 1 || ayah > 300) {
    return tadabburError(request, env, 400, 'INVALID_AYAH', 'Invalid ayah number.');
  }
  if (!Object.prototype.hasOwnProperty.call(GLOBAL_QURAN_LANGUAGE_BY_CODE, targetLangRaw)) {
    return tadabburError(request, env, 400, 'UNSUPPORTED_LANG', 'Unsupported target language.');
  }
  const targetLang = targetLangRaw as GlobalQuranLanguageCode;
  const langMeta = GLOBAL_QURAN_LANGUAGE_BY_CODE[targetLang];

  const words: WbwRequestWord[] = rawWords
    .map((item): WbwRequestWord | null => {
      if (!item || typeof item !== 'object') return null;
      const obj = item as Record<string, unknown>;
      const position = Number(obj.position);
      const arabic = String(obj.arabic || '').trim();
      const glossEn = typeof obj.glossEn === 'string' ? obj.glossEn.trim() : undefined;
      if (!Number.isInteger(position) || position < 1 || !arabic) return null;
      return { position, arabic, glossEn };
    })
    .filter((w): w is WbwRequestWord => w !== null)
    .slice(0, 160);

  if (words.length === 0) {
    return tadabburError(request, env, 400, 'EMPTY_WORDS', 'At least one word token is required.');
  }

  const cacheKey = `${WBW_CACHE_PREFIX}:${targetLang}:${surah}:${ayah}`;
  if (env.SEARCH_KV) {
    try {
      const cached = (await env.SEARCH_KV.get(cacheKey, 'json')) as Record<string, string> | null;
      if (cached && typeof cached === 'object' && Object.keys(cached).length > 0) {
        return tadabburJson(
          request,
          env,
          { ok: true, surah, ayah, targetLang, meanings: cached, cache_hit: true },
          { cacheControl: 'public, max-age=86400' }
        );
      }
    } catch {
      // fall through on cache miss/error
    }
  }

  const mergedMeanings: Record<string, string> = {};
  const batchSize = 40;
  for (let i = 0; i < words.length; i += batchSize) {
    const batch = words.slice(i, i + batchSize);
    const partial = await runBatchWbwTranslation(env, {
      surah,
      ayah,
      targetLang,
      langName: langMeta.name,
      nativeName: langMeta.nativeName,
      ayahTranslation,
      batch,
    });
    Object.assign(mergedMeanings, partial);
  }

  if (env.SEARCH_KV && Object.keys(mergedMeanings).length >= Math.min(words.length, 2)) {
    try {
      await env.SEARCH_KV.put(cacheKey, JSON.stringify(mergedMeanings), {
        expirationTtl: WBW_CACHE_TTL_SECONDS,
      });
    } catch {
      // non-fatal KV cache write error
    }
  }

  return tadabburJson(
    request,
    env,
    {
      ok: true,
      surah,
      ayah,
      targetLang,
      meanings: mergedMeanings,
      cache_hit: false,
    },
    { cacheControl: 'public, max-age=3600' }
  );
}
