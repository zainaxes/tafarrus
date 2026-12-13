import { GLOBAL_QURAN_LANGUAGE_BY_CODE, type GlobalQuranLanguageCode } from '../../modules/quran/verifiedRegistryShared';
import { readValidatedJsonObject, tadabburError, tadabburJson } from './cors';
import type { TadabburWorkerEnv } from './types';

interface WbwRequestWord {
  position: number;
  arabic: string;
  glossEn?: string;
}

const WBW_CACHE_TTL_SECONDS = 60 * 60 * 24 * 30;
const WBW_CACHE_PREFIX = 'quran_wbw_v3';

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

const NON_LATIN_TARGET_RE: Partial<Record<GlobalQuranLanguageCode, RegExp>> = {
  ar: /[\u0600-\u06FF]/,
  ur: /[\u0600-\u06FF]/,
  dv: /[\u0780-\u07BF]/,
  ru: /[\u0400-\u04FF]/,
  uz: /[\u0400-\u04FF]/,
  tt: /[\u0400-\u04FF]/,
};

const ENGLISH_ECHO_PHRASE_RE =
  /^(?:in\s+(?:the\s+)?name|of\s+allah|the\s+most|most\s+gracious|most\s+merciful|all\s+praises?|lord\s+of|the\s+universe|the\s+book|that|this|these|those|there\s+is\s+no|no\s+doubt|in\s+it|a\s+guidance|for\s+the\s+god[- ]?conscious)$/i;

function normalizeEnglishTokens(s: string): string {
  return s
    .toLowerCase()
    .replace(/[()[\]{}"'.,;:!?]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isBadTargetGloss(
  val: string,
  word: WbwRequestWord,
  targetLang: GlobalQuranLanguageCode
): boolean {
  const trimmed = val.trim();
  if (!trimmed || trimmed.length > 140) return true;
  if (targetLang === 'en') return false;

  const expectedScriptRe = NON_LATIN_TARGET_RE[targetLang];
  if (expectedScriptRe && !expectedScriptRe.test(trimmed)) {
    return true;
  }

  // For Latin-script target languages (ms, tr, id, bs, sq, sw), guard against echoing English glosses
  if (!expectedScriptRe) {
    const cleanVal = normalizeEnglishTokens(trimmed);
    const cleanEn = normalizeEnglishTokens(word.glossEn || '');
    if (cleanEn && cleanVal === cleanEn && cleanVal.length >= 2) {
      return true;
    }
    if (ENGLISH_ECHO_PHRASE_RE.test(cleanVal)) {
      return true;
    }
  }
  return false;
}

function collectValidatedBatch(
  parsed: Record<string, unknown> | null,
  batch: WbwRequestWord[],
  targetLang: GlobalQuranLanguageCode
): Record<string, string> {
  if (!parsed) return {};
  const result: Record<string, string> = {};
  let validCount = 0;
  let rejectedEchoes = 0;
  for (const w of batch) {
    const raw = parsed[String(w.position)];
    if (typeof raw !== 'string' || !raw.trim()) continue;
    if (isBadTargetGloss(raw, w, targetLang)) {
      rejectedEchoes += 1;
      continue;
    }
    validCount += 1;
    result[String(w.position)] = raw.trim();
  }
  // If more entries looked like English echoes than valid translations, reject whole batch so fallback runs
  if (rejectedEchoes > 0 && validCount <= rejectedEchoes) {
    return {};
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
    .map(
      (w) =>
        `pos=${w.position} | ar="${w.arabic}"${
          w.glossEn ? ` | meaning_to_translate="${w.glossEn}"` : ''
        }`
    )
    .join('\n');

  const isArabicMode = args.targetLang === 'ar';
  const systemPrompt = isArabicMode
    ? 'You provide concise Classical Arabic lexical word meanings (معاني المفردات القرآنية) for individual Quranic words. Output ONLY a JSON object mapping each integer word position string (e.g. "1") to a brief 1-5 word Arabic explanation.'
    : `You are a professional Quranic translator producing word-by-word glosses strictly in ${args.langName} (${args.nativeName}, BCP-47 "${args.targetLang}"). Translate EACH word's meaning into ${args.langName} (${args.nativeName}) matching the terminology of the reference ${args.langName} Ayah translation (never shift words if Ayah numbering omits Bismillah). CRITICAL: Do NOT leave words in English unless target language is "en". Output ONLY a JSON object mapping each position string (e.g. "1") to its concise 1-5 word ${args.langName} translation.`;

  const userPrompt = [
    `Target Language: ${args.langName} (${args.nativeName}, code=${args.targetLang})`,
    `Surah ${args.surah}, Ayah ${args.ayah}`,
    args.ayahTranslation ? `Reference ${args.langName} Ayah translation: ${args.ayahTranslation}` : '',
    'Translate each word position below into ' + args.langName + ':',
    wordLines,
    'Return ONLY a JSON object mapping every "pos" key to its ' + args.langName + ' word meaning.',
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
      const collected = collectValidatedBatch(parsed, args.batch, args.targetLang);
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
      const collected = collectValidatedBatch(parsed, args.batch, args.targetLang);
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
