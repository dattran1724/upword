// Supabase Edge Function: enrich-vocab
// Analyzes TOEIC vocabulary in context using the Gemini API + Free Dictionary API

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

interface EnrichRequestBody {
  word: string;
  context_sentence?: string;
  source_url?: string;
  mode?: "quick" | "example";
}

interface WordFamilyItem {
  word: string;
  pos: string;
  meaning: string;
}

interface GeminiEnrichResult {
  word: string;
  phonetic: string;
  part_of_speech: string;
  meaning_vi: string;
  meanings_vi: string[];
  toeic_context_meaning: string;
  suggested_context_sentence: string;
  word_family: WordFamilyItem[];
  collocations: string[];
  synonyms: string[];
}

class GeminiApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "GeminiApiError";
  }
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Strict JSON schema for Gemini structured outputs
const responseSchema = {
  type: "OBJECT",
  properties: {
    word: {
      type: "STRING",
      description: "Từ vựng chuẩn hóa (dạng nguyên thể nếu là động từ/danh từ số nhiều, giữ nguyên dạng nếu là cụm từ)",
    },
    suggested_context_sentence: {
      type: "STRING",
      description: "Một câu tiếng Anh hoàn chỉnh, tự nhiên, phù hợp ngữ cảnh công sở/TOEIC và bắt buộc chứa từ/cụm từ mục tiêu",
    },
    phonetic: {
      type: "STRING",
      description: "Phiên âm IPA chuẩn Mỹ (ví dụ: /ˈɪmplɪment/)",
    },
    part_of_speech: {
      type: "STRING",
      enum: ["noun", "verb", "adjective", "adverb", "phrase"],
      description: "Loại từ phù hợp nhất trong ngữ cảnh",
    },
    meaning_vi: {
      type: "STRING",
      description: "Nghĩa tiếng Việt phổ biến nhất trong ngữ cảnh được cung cấp",
    },
    meanings_vi: {
      type: "ARRAY",
      items: { type: "STRING" },
      description: "Danh sách đầy đủ các nghĩa tiếng Việt phổ biến, phân biệt theo từ loại và cách dùng; mỗi phần tử là một nghĩa riêng, không gộp nghĩa TOEIC theo câu",
    },
    toeic_context_meaning: {
      type: "STRING",
      description: "Giải thích sắc thái nghĩa chuyên ngành kinh doanh / văn phòng / thương mại thường gặp trong đề thi TOEIC và dịch nghĩa câu context_sentence đi kèm",
    },
    word_family: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          word: { type: "STRING" },
          pos: { type: "STRING" },
          meaning: { type: "STRING" },
        },
        required: ["word", "pos", "meaning"],
      },
      description: "Mảng các từ cùng họ kèm loại từ và nghĩa ngắn",
    },
    collocations: {
      type: "ARRAY",
      items: { type: "STRING" },
      description: "Mảng 3-4 cụm từ đi kèm phổ biến trong TOEIC",
    },
    synonyms: {
      type: "ARRAY",
      items: { type: "STRING" },
      description: "Mảng 2-3 từ đồng nghĩa sát ngữ cảnh",
    },
  },
  required: [
    "word",
    "phonetic",
    "part_of_speech",
    "meaning_vi",
    "meanings_vi",
    "toeic_context_meaning",
    "suggested_context_sentence",
    "word_family",
    "collocations",
    "synonyms",
  ],
};

const quickResponseSchema = {
  type: "OBJECT",
  properties: {
    word: { type: "STRING" },
    meaning_vi: { type: "STRING" },
    suggested_context_sentence: { type: "STRING" },
  },
  required: ["word", "meaning_vi", "suggested_context_sentence"],
};

const exampleResponseSchema = {
  type: "OBJECT",
  properties: {
    word: { type: "STRING" },
    suggested_context_sentence: { type: "STRING" },
  },
  required: ["word", "suggested_context_sentence"],
};

/**
 * Gọi Free Dictionary API để lấy audio url (.mp3)
 */
async function fetchAudioUrl(word: string): Promise<string | null> {
  try {
    const cleanWord = word.trim().split(/\s+/)[0];
    const target = word.includes(" ") ? cleanWord : word.trim();
    const res = await fetch(
      `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(target)}`,
      {
        headers: { Accept: "application/json" },
          signal: AbortSignal.timeout(2500),
      }
    );

    if (!res.ok) return null;
    const data = await res.json();
    if (!Array.isArray(data)) return null;

    for (const entry of data) {
      if (Array.isArray(entry.phonetics)) {
        for (const p of entry.phonetics) {
          if (typeof p.audio === "string" && p.audio.trim().length > 0) {
            let audioUrl = p.audio.trim();
            if (audioUrl.startsWith("//")) {
              audioUrl = `https:${audioUrl}`;
            }
            if (audioUrl.endsWith(".mp3") || audioUrl.includes(".mp3")) {
              return audioUrl;
            }
          }
        }
      }
    }
    return null;
  } catch (err) {
    console.warn("[enrich-vocab] Failed to fetch audio from Dictionary API:", err);
    return null;
  }
}

/**
 * Gọi Gemini API với structured JSON schema
 */
async function callGeminiAnalysis(
  word: string,
  contextSentence: string | undefined,
  apiKey: string,
  mode: "quick" | "example" | "full",
): Promise<GeminiEnrichResult> {
  const prompt = mode === "example"
    ? `Bạn là giáo viên tiếng Anh. Hãy viết đúng một câu ví dụ tiếng Anh ngắn gọn, tự nhiên, phù hợp với từ vựng được cung cấp.
- Từ vựng: "${word}"

Không dùng, suy luận hoặc nhắc đến bất kỳ câu hay bối cảnh nào từ trang web. Câu ví dụ phải chứa chính xác từ vựng mục tiêu.
Chỉ trả về JSON gồm "word" và "suggested_context_sentence".`
    : mode === "quick"
      ? `Bạn là từ điển Anh-Việt. Hãy trả về nghĩa tiếng Việt ngắn gọn, phổ biến nhất của từ tiếng Anh và một ví dụ đơn giản, tự nhiên.
- Từ: "${word}"
${contextSentence ? `- Câu ví dụ có sẵn: "${contextSentence}"` : ""}

Chỉ trả về JSON gồm:
- "word": từ tiếng Anh
- "meaning_vi": một nghĩa tiếng Việt ngắn, trực tiếp
- "suggested_context_sentence": nếu có câu ví dụ, giữ nguyên câu đó; nếu không, tạo một câu tiếng Anh ngắn có chứa từ mục tiêu.`
      : `Bạn là một chuyên gia khảo thí và biên soạn tài liệu TOEIC chuyên sâu.
Hãy tra cứu và phân tích từ vựng tiếng Anh sau đây. Trước tiên liệt kê đầy đủ các nghĩa tiếng Việt thông dụng của từ theo từng từ loại; sau đó phân tích riêng nghĩa phù hợp ngữ cảnh công sở/TOEIC:
- Từ vựng mục tiêu: "${word}"
${contextSentence ? `- Câu ngữ cảnh trích xuất: "${contextSentence}"` : ""}

Yêu cầu phân tích:
1. "word": Từ vựng chuẩn hóa (dạng nguyên thể nếu là động từ chia hoặc danh từ số nhiều, giữ nguyên dạng nếu là cụm từ idioms/collocations).
2. "phonetic": Phiên âm IPA chuẩn Anh - Mỹ (General American).
3. "part_of_speech": Chọn chính xác một trong các giá trị: "noun", "verb", "adjective", "adverb", "phrase".
4. "meanings_vi": Tất cả nghĩa tiếng Việt phổ biến của từ/cụm từ, chia thành từng nghĩa riêng và đánh số hoặc ghi từ loại; không giới hạn ở riêng ngữ cảnh TOEIC, không lặp lại.
5. "meaning_vi": Nghĩa tiếng Việt cốt lõi, ngắn gọn nhất (một nghĩa).
6. "toeic_context_meaning": Giải thích riêng nghĩa của từ trong câu được cung cấp; nếu không có câu thì nêu nghĩa dùng phổ biến trong công sở/TOEIC. Nếu câu là tiếng Anh, thêm bản dịch tiếng Việt đầy đủ.
7. "suggested_context_sentence": Nếu có câu ngữ cảnh, dùng nguyên văn câu đó. Nếu không có câu, tự tạo một câu tiếng Anh tự nhiên phù hợp TOEIC, chứa chính xác từ/cụm từ mục tiêu.
8. "word_family": Danh sách 2-4 từ cùng gốc họ từ (từ, từ loại, nghĩa tiếng Việt).
9. "collocations": 3-4 cụm từ kết hợp tự nhiên thường xuất hiện trong email, hợp đồng hoặc báo cáo TOEIC.
10. "synonyms": 2-3 từ đồng nghĩa có thể thay thế sát ngữ cảnh nhất.`;

  const payload = {
    contents: [
      {
        role: "user",
        parts: [{ text: prompt }],
      },
    ],
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: mode === "quick"
        ? quickResponseSchema
        : mode === "example"
          ? exampleResponseSchema
          : responseSchema,
      temperature: 0.2,
    },
  };

  const candidateModels = ["gemini-3.5-flash-lite", "gemini-3.8-flash"];

  let lastError: Error | null = null;
  const maxAttempts = mode === "full" ? 2 : 1;
  const timeoutMs = mode === "full" ? 12000 : 8000;

  for (const model of candidateModels) {
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(timeoutMs),
        });

        if (!res.ok) {
          const errorText = await res.text();
          lastError = new GeminiApiError(
            `Model ${model} failed (${res.status}): ${errorText}`,
            res.status,
          );
          console.warn(`[enrich-vocab] Model ${model} returned HTTP ${res.status}:`, errorText);

          if (attempt < maxAttempts - 1 && [429, 500, 502, 503, 504].includes(res.status)) {
            const retryAfter = Number(res.headers.get("retry-after"));
            const delayMs = Number.isFinite(retryAfter) && retryAfter > 0
              ? Math.min(retryAfter * 1000, 2000)
              : 800;
            await wait(delayMs);
            continue;
          }
          break;
        }

        const data = await res.json();
        const rawJson = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!rawJson) {
          throw new Error("No text content returned from Gemini response");
        }

        return JSON.parse(rawJson) as GeminiEnrichResult;
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err));
        console.warn(`[enrich-vocab] Exception while querying ${model}:`, err);
        if (attempt < maxAttempts - 1 && !(err instanceof GeminiApiError)) {
          await wait(800);
          continue;
        }
        break;
      }
    }
  }

  throw lastError || new Error("All Gemini models failed to generate content.");
}

serve(async (req: Request) => {
  // 1. Handle CORS preflight
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    // 2. Validate Authorization header
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: "Missing Authorization header" }),
        {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    // 3. Parse and validate JSON request body
    const body: EnrichRequestBody = await req.json();
    const { word, context_sentence, source_url } = body;
    const mode = body.mode === "quick"
      ? "quick"
      : body.mode === "example"
        ? "example"
        : "full";

    if (!word || typeof word !== "string" || !word.trim()) {
      return new Response(
        JSON.stringify({ error: "Property 'word' is required and must be non-empty." }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const trimmedWord = word.trim();
    const geminiApiKey = Deno.env.get("GEMINI_API_KEY");
    if (!geminiApiKey) {
      return new Response(
        JSON.stringify({
          error: "GEMINI_API_KEY chưa được cấu hình trên Supabase Edge Function.",
        }),
        {
          status: 503,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    // Keep pronunciation lookup out of lightweight requests to reduce latency.
    const [geminiResult, audioUrl] = await Promise.all([
      callGeminiAnalysis(
        trimmedWord,
        mode === "example" ? undefined : context_sentence,
        geminiApiKey,
        mode,
      ),
      mode === "full" ? fetchAudioUrl(trimmedWord) : Promise.resolve(null),
    ]);
    const enrichedResult = geminiResult;

    if (
      mode === "example"
      && !enrichedResult.suggested_context_sentence?.toLowerCase().includes(trimmedWord.toLowerCase())
    ) {
      return new Response(
        JSON.stringify({ error: "AI did not return an example containing the selected word." }),
        {
          status: 502,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    const responseData = mode === "example" ? {
      word: enrichedResult.word || trimmedWord,
      context_sentence: enrichedResult.suggested_context_sentence || null,
    } : mode === "quick" ? {
      word: enrichedResult.word || trimmedWord,
      meaning_vi: enrichedResult.meaning_vi,
      context_sentence: enrichedResult.suggested_context_sentence || context_sentence || null,
      source_url: source_url || null,
    } : {
      word: enrichedResult.word || trimmedWord,
      phonetic: enrichedResult.phonetic || null,
      audio_url: audioUrl || null,
      part_of_speech: enrichedResult.part_of_speech || null,
      meaning_vi: enrichedResult.meaning_vi,
      meanings_vi: enrichedResult.meanings_vi?.length
        ? enrichedResult.meanings_vi
        : [enrichedResult.meaning_vi],
      toeic_context_meaning: enrichedResult.toeic_context_meaning,
      context_sentence: enrichedResult.suggested_context_sentence || context_sentence || null,
      source_url: source_url || null,
      word_family: enrichedResult.word_family || [],
      collocations: enrichedResult.collocations || [],
      synonyms: enrichedResult.synonyms || [],
    };

    return new Response(JSON.stringify(responseData), {
      status: 200,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json",
      },
    });
  } catch (error) {
    console.error("[enrich-vocab] Internal Error:", error);
    const status = error instanceof GeminiApiError
      ? error.status === 429 ? 429 : error.status >= 500 ? 503 : 502
      : 500;
    const message = error instanceof GeminiApiError && error.status === 429
      ? "Gemini API is rate-limited or quota is exhausted. Check the API key's quota and billing."
      : error instanceof GeminiApiError && error.status >= 500
        ? "Gemini is temporarily unavailable after trying the configured fallback models. Check provider status and try again later."
        : (error as Error).message || "Internal server error occurred.";
    return new Response(
      JSON.stringify({
        error: message,
      }),
      {
        status,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }
});
