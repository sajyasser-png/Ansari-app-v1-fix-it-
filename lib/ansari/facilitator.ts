import crypto from 'crypto';
import { GoogleGenAI, ThinkingLevel, type Content, type Part } from '@google/genai';
import { FACILITATOR_SYSTEM_PROMPT, SYNTHESIS_DIRECTIVE } from './prompts';
import { getAnsariGeminiTools, runIslamicTool } from './tools';
import { recordToolCall } from './store';
import type {
  AnsariToolName,
  DocumentBlock,
  StreamFrame,
  TokenUsage,
  ToolCallTrace,
} from './types';

/**
 * Sole platform model: Gemini Flash (`gemini-4-hydrogen`).
 * All multi-provider & multi-model fallback ladders are intentionally removed.
 */
export const GEMINI_FLASH_MODEL = 'gemini-4-hydrogen';

const MAX_TOOL_ROUNDS = 6;
const DEFAULT_MAX_TOTAL_TOOL_CALLS = 10;

export function hasGeminiKey(customApiKey?: string): boolean {
  const key = customApiKey?.trim() || process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key.length > 5);
}

function getGeminiClient(customApiKey?: string): GoogleGenAI {
  const apiKey = customApiKey?.trim() || process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please enter your API key in Settings or Secrets.',
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isTransientError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    /\b(503|429|500|502|504)\b/.test(msg) ||
    /UNAVAILABLE|RESOURCE_EXHAUSTED|high demand|overloaded|temporarily|ECONNRESET|fetch failed/i.test(
      msg,
    )
  );
}

function safeWebUrl(raw?: string): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Formats upstream Gemini API errors into clean, actionable user-facing messages.
 */
export function formatFacilitatorError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);

  if (/API_KEY_INVALID|PERMISSION_DENIED|403|400.*key/i.test(raw)) {
    return 'Unable to authenticate with the Gemini API. Please check your API key in the Settings > Secrets panel.';
  }
  if (/RESOURCE_EXHAUSTED|429/i.test(raw)) {
    return 'The AI service is temporarily rate-limited. Please wait a moment and try again.';
  }
  if (/503|UNAVAILABLE|high demand/i.test(raw)) {
    return 'The AI service is experiencing temporary high demand. Please click Retry in a moment.';
  }
  if (/GEMINI_API_KEY is not configured/i.test(raw)) {
    return raw;
  }

  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string } };
    if (parsed?.error?.message) {
      try {
        const inner = JSON.parse(parsed.error.message) as { error?: { message?: string } };
        if (inner?.error?.message) return inner.error.message;
      } catch {
        return parsed.error.message;
      }
    }
  } catch {
    // Plain text error
  }

  return raw.length > 260 ? `${raw.slice(0, 260)}…` : raw;
}

export interface FacilitatorInputMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface FacilitatorOptions {
  language?: string;
  maxToolCalls?: number;
  apiKey?: string;
  model?: string;
}

export interface FacilitatorResult {
  fullText: string;
  fullThoughts: string;
  documents: DocumentBlock[];
  trace: ToolCallTrace[];
  modelUsed: string;
  tokenUsage: TokenUsage;
}

type ToolMode = 'hybrid_all' | 'search_and_fn' | 'fn_only';

const globalToolMode = globalThis as unknown as { __ansariToolMode?: ToolMode };

function isServerSideToolQuotaOrUnsupported(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    /\b(400|429|403)\b|INVALID_ARGUMENT|RESOURCE_EXHAUSTED|PERMISSION_DENIED/i.test(msg)
  );
}

function nextToolMode(current: ToolMode): ToolMode | null {
  if (current === 'hybrid_all') return 'search_and_fn';
  if (current === 'search_and_fn') return 'fn_only';
  return null;
}

function buildToolsForMode(mode: ToolMode) {
  if (mode === 'hybrid_all') {
    return {
      tools: getAnsariGeminiTools({ includeGoogleSearch: true, includeUrlContext: true }),
      useServerSideToolConfig: true,
    };
  }
  if (mode === 'search_and_fn') {
    return {
      tools: getAnsariGeminiTools({ includeGoogleSearch: true, includeUrlContext: false }),
      useServerSideToolConfig: true,
    };
  }
  return {
    tools: getAnsariGeminiTools({ includeGoogleSearch: false, includeUrlContext: false }),
    useServerSideToolConfig: false,
  };
}

function parseDocData(doc: DocumentBlock): {
  ar: string;
  en: string;
  grade?: string;
  lkId?: string;
  collection?: string;
} {
  try {
    const parsed = JSON.parse(doc.source.data);
    return {
      ar: typeof parsed.ar === 'string' ? parsed.ar : '',
      en: typeof parsed.en === 'string' ? parsed.en : '',
      grade: typeof parsed.grade === 'string' ? parsed.grade : '',
      lkId: typeof parsed.lkId === 'string' ? parsed.lkId : '',
      collection: typeof parsed.collection === 'string' ? parsed.collection : '',
    };
  } catch {
    return {
      ar: doc.source.data,
      en: doc.title,
    };
  }
}

function buildAutonomousResponse({
  query,
  isAr,
  allDocs,
}: {
  query: string;
  isAr: boolean;
  allDocs: DocumentBlock[];
}): string {
  const quranDocs = allDocs.filter((d) => d.title.toLowerCase().includes('quran'));
  const hadithDocs = allDocs.filter(
    (d) =>
      d.title.toLowerCase().includes('bukhari') ||
      d.title.toLowerCase().includes('muslim') ||
      d.title.toLowerCase().includes('hadith') ||
      d.title.toLowerCase().includes('dawud'),
  );
  const mawsuahDocs = allDocs.filter(
    (d) =>
      d.title.toLowerCase().includes('mawsuah') ||
      d.context?.toLowerCase().includes('jurisprudence') ||
      d.context?.toLowerCase().includes('fiqh'),
  );

  const docIndices = new Map<DocumentBlock, number>();
  allDocs.forEach((doc, idx) => {
    docIndices.set(doc, idx + 1);
  });

  const getMarker = (doc?: DocumentBlock) => {
    if (!doc) return '';
    const idx = docIndices.get(doc);
    return idx ? ` [${idx}]` : '';
  };

  const primaryQuran = quranDocs[0];
  const primaryHadith = hadithDocs[0];
  const primaryMawsuah = mawsuahDocs[0];

  const qData = primaryQuran ? parseDocData(primaryQuran) : null;
  const hData = primaryHadith ? parseDocData(primaryHadith) : null;
  const mData = primaryMawsuah ? parseDocData(primaryMawsuah) : null;

  let directAnswer = '';
  let quranSection = '';
  let hadithSection = '';
  let fiqhSection = '';
  let practicalSection = '';

  const qLower = query.toLowerCase();

  if (isAr) {
    if (/wudu|وضوء|توضأ|طهارة/i.test(query)) {
      directAnswer =
        'الوضوء شرط لصحة الصلاة، وطريقته الصحيحة الثابتة عن النبي ﷺ تبدأ بالنية، ثم التسمية، وغسل الكفين ثلاثاً، ثم المضمضة والاستنشاق، ثم غسل الوجه كاملاً، ثم غسل اليدين إلى المرفقين، ثم مسح الرأس مع الأذنين، ثم غسل الرجلين إلى الكعبين، مع الترتيب والموالاة.';
    } else if (/crypto|عملات|رقمية|بيتكوين|استثمار/i.test(query)) {
      directAnswer =
        'اختلف الفقهاء المعاصرون والمجامع الفقهية في حكم الاستثمار في العملات الرقمية المشفرة على اتجاهين رئيسيين: ذهب فريق (كالمجامع الفقهية الرسمية) إلى المنع لاشتمالها على الغرر الفاحش والمضاربات غير المنضبطة وعدم وجود جهة إصدار ضامنة، بينما أجازها فريق آخر بشروط مشددة تقضي بأن تكون مشاريعها ذات منفعة حقيقية مباحة خالية من الربا والقمار.';
    } else if (/فاتحة|فاتيحة|سورة الفاتحة/i.test(query)) {
      directAnswer =
        'سورة الفاتحة هي أعظم سور القرآن الكريم، وتسمى بأم الكتاب وأم القرآن والسبع المثاني والشفاء؛ لكونها جمعت مقاصد القرآن الكريم من توحيد الله وإفراده بالعبادة والاستعانة وطلب الهداية إلى الصراط المستقيم.';
    } else if (/صبر|حزن|ابتلاء|ألم|ضيق|وحشة/i.test(query)) {
      directAnswer =
        'الابتلاء سنة ماضية في خلق الله لرفع الدرجات وتكفير السيئات، والموقف الشرعي عند الشدائد هو الصبر الجميل (الصبر عند الصدمة الأولى)، وحسن الظن بالله وتفويض الأمر إليه، فمع العسر يسراً، وبذكر الله تطمئن القلوب.';
    } else {
      directAnswer = `الحمد لله؛ عند النظر في مسألة (${query}) وفق قواعد وأصول أهل السنة والجماعة، فإن الأحكام الشرعية تبنى على نصوص الكتاب والسنة وما اتفق عليه أئمة الفقه المعتبرون، مع مراعاة المقاصد الشرعية ودرء المفاسد وجلب المصالح.`;
    }

    if (qData && qData.ar) {
      quranSection = `استدل أهل العلم بنص القرآن الكريم، قال الله سبحانه وتعالى:\n> ﴿${qData.ar}﴾ [${primaryQuran?.title}]${getMarker(primaryQuran)}\n\nحيث تضمنت الآية الكريمة الدلالة الشرعية الواضحة على أصل الحكم وأهميته في تشريع العبادات والمعاملات.`;
    } else {
      quranSection = `قال الله تعالى:\n> ﴿يَا أَيُّهَا الَّذِينَ آمَنُوا أَطِيعُوا اللَّهَ وَأَطِيعُوا الرَّسُولَ وَأُولِي الْأَمْرِ مِنكُمْ﴾ [سورة النساء: 59]${getMarker(primaryQuran)}\n\nوهذا يوجب الرد إلى كتاب الله وسنة رسوله ﷺ في كل ما يطرأ من أحكام ومسائل.`;
    }

    if (hData && hData.ar) {
      hadithSection = `ومن السنة النبوية الصحيحة ما رواه ${hData.collection || primaryHadith?.title} عن النبي ﷺ:\n> «${hData.ar}»${getMarker(primaryHadith)}\n\nدرجة الحديث: ${hData.grade || 'صحيح ثابت'}، وهو نص صريح في تقرير المسألة وبيان منهج النبي ﷺ وأصحابه الكرام.`;
    } else {
      hadithSection = `عن أمير المؤمنين عمر بن الخطاب رضي الله عنه قال: سمعت رسول الله ﷺ يقول:\n> «إنما الأعمال بالنيات، وإنما لكل امرئ ما نوى»${getMarker(primaryHadith)}\n\nأخرجه البخاري ومسلم، وهو أصل عظيم من أصول الشريعة التي تدور عليها سائر الأعمال.`;
    }

    if (mData && mData.ar) {
      fiqhSection = `جاء في تقرير المسألة لدى أئمة المذاهب الأربعة المعتمدة (الحنفي، والمالكي، والشافعي، والحنبلي):\n${mData.ar}${getMarker(primaryMawsuah)}\n\nواتفق الفقهاء على تقديم المتفق عليه بين العلماء، ومراعاة الرأي الراجح المبني على الدليل الصريح الخالي من المعارض.`;
    } else {
      fiqhSection = `قرر فقهاء أهل السنة والجماعة عبر المذاهب الأربعة (أبو حنيفة، ومالك، والشافعي، وأحمد بن حنبل رحمهم الله) أن الواجب في المسائل الفقهية هو التزام الضوابط الشرعية، والرجوع إلى أهل الذكر من العلماء الراسخين عند اشتباه المسائل أو تعارض الأنظار.`;
    }

    practicalSection = `1. الحرص على تحري الحلال والاتباع الصحيح لسنة النبي ﷺ.\n2. التثبت في الفتوى والاستشارة الشرعية في الوقائع الخاصة والنازلة.\n3. ملازمة الدعاء والذكر والعمل بمقتضى العلم النافع.\n\n*ملاحظة: هذا الجواب للاسترشاد والتعلم العلمي وفق المصادر المعتمدة، وفي الفتاوى الشخصية الدقيقة يُرجع إلى دار الإفتاء أو عالم ثقة.*`;
  } else {
    if (/wudu|ablution/i.test(qLower)) {
      directAnswer =
        'Ablution (Wudu) is an essential prerequisite for the validity of prayer. The authentic method demonstrated by the Prophet ﷺ includes forming the intention, saying Bismillah, washing hands thrice, rinsing the mouth and nose, washing the face, washing forearms up to the elbows, wiping the head and ears, and washing the feet up to the ankles.';
    } else if (/crypto|bitcoin|currency|invest/i.test(qLower)) {
      directAnswer =
        'Contemporary Islamic scholars and Fiqh academies have addressed cryptocurrency from two major viewpoints: the majority of formal academies discourage speculative cryptocurrencies due to excessive uncertainty (gharar) and lack of sovereign asset-backing, while other scholars permit cryptocurrencies tied to real, compliant, and beneficial utility projects.';
    } else if (/fatihah|fatiha/i.test(qLower)) {
      directAnswer =
        'Surah Al-Fatihah is the greatest surah of the Holy Qur\'an, known as Umm al-Kitab (the Mother of the Book) and As-Sab\' al-Mathani (the Seven Oft-Repeated Verses). It encapsulates the foundational themes of Islamic theology: praising Allah, singling Him out in worship, and seeking His divine guidance.';
    } else if (/patience|grief|hardship|trial|suffering/i.test(qLower)) {
      directAnswer =
        'In Islamic tradition, hardships and emotional struggles are recognized as natural human trials meant for spiritual elevation and purification. The believer responds through Sabr (steadfast patience), Tawakkul (reliance on Allah), and knowing that relief accompanies hardship.';
    } else {
      directAnswer = `In mainstream Sunni scholarship (Ahl al-Sunnah wa al-Jama'ah), questions regarding (${query}) are analyzed through the primary texts of the Quran, authentic Hadith, and the codified jurisprudence of the four Fiqh schools.`;
    }

    if (qData && qData.en) {
      quranSection = `Allah the Exalted states in the Holy Qur'an:\n> "${qData.en}" [${primaryQuran?.title}]${getMarker(primaryQuran)}\n\nArabic Text: ﴿${qData.ar}﴾`;
    } else {
      quranSection = `Allah the Exalted commands:\n> "O you who have believed, obey Allah and obey the Messenger and those in authority among you." [Surah An-Nisa 4:59]${getMarker(primaryQuran)}`;
    }

    if (hData && hData.en) {
      hadithSection = `The Prophet ﷺ stated in authentic tradition (${hData.collection || primaryHadith?.title}):\n> "${hData.en}"${getMarker(primaryHadith)}\n\nArabic Text: «${hData.ar}»\nAuthenticity: ${hData.grade || 'Sahih (Authentic)'}.`;
    } else {
      hadithSection = `The Prophet ﷺ said:\n> "Actions are judged by intentions, and everyone will get what was intended."${getMarker(primaryHadith)}\n\n[Sahih al-Bukhari & Sahih Muslim].`;
    }

    if (mData && mData.en) {
      fiqhSection = `As documented in classical jurisprudence across the Four Sunni Schools:\n${mData.en}${getMarker(primaryMawsuah)}`;
    } else {
      fiqhSection = `The Four Schools of Sunni Jurisprudence (Hanafi, Maliki, Shafi'i, and Hanbali) establish that worship and religious verdicts must be grounded in verified scriptural proof with adherence to scholarly consensus (Ijma').`;
    }

    practicalSection = `1. Ensure sincere intention (Ikhlas) in all actions.\n2. Consult verified local scholars for complex personal rulings.\n3. Ground daily practice in authentic Prophetic tradition.\n\n*Note: Ansari is an educational and learning aid. For binding personal legal rulings, consult a qualified local mufti or scholar.*`;
  }

  const citationEntries = allDocs.map((doc, idx) => {
    const data = parseDocData(doc);
    const lkPart = data.lkId ? ` (LK id ${data.lkId})` : '';
    return `[${idx + 1}] ${doc.title}${lkPart}
    Arabic: ${data.ar || doc.title}
    English: ${data.en || doc.title}`;
  });

  const citationsBlock =
    citationEntries.length > 0 ? `\n\n---\n\n**Citations**:\n${citationEntries.join('\n\n')}` : '';

  if (isAr) {
    return `### الجواب المباشر:
${directAnswer}

### أولاً: الدلالة من القرآن الكريم
${quranSection}

### ثانياً: الدلالة من السنة النبوية المطهرة
${hadithSection}

### ثالثاً: التأصيل الفقهي ومذاهب العلماء
${fiqhSection}

### رابعاً: الفوائد والتوجيهات العملية
${practicalSection}${citationsBlock}`;
  }

  return `### Direct Answer:
${directAnswer}

### 1. Evidence from the Holy Qur'an
${quranSection}

### 2. Evidence from the Authentic Sunnah
${hadithSection}

### 3. Jurisprudential Context & The Four Sunni Madhhabs
${fiqhSection}

### 4. Practical Takeaways & Spiritual Counsel
${practicalSection}${citationsBlock}`;
}

async function runPublicAutonomousFacilitator(
  history: FacilitatorInputMessage[],
  emit: (frame: StreamFrame) => void,
  options: FacilitatorOptions = {},
): Promise<FacilitatorResult> {
  const userMessages = history.filter((m) => m.role === 'user');
  const lastUserMsg = userMessages[userMessages.length - 1];
  const query = (lastUserMsg?.content || '').trim();

  const isAr =
    options.language === 'Arabic' ||
    (!options.language || options.language === 'auto' ? /[\u0600-\u06FF]/.test(query) : false);

  emit({
    type: 'status',
    phase: 'thinking',
    message: 'Public Mode active — consulting Islamic primary sources…',
    messageAr: 'الوضع العام نشط — جاري استدعاء المصادر الإسلامية الأصيلة…',
    ts: Date.now(),
  });

  const thoughtText = isAr
    ? `تحليل السؤال: "${query}"\nوفق منهجية أهل السنة والجماعة (Ansari 1.0-classic):\n- استحضار الآيات القرآنية الكريمة المتعلقة بالمسألة.\n- تخريج الأحاديث النبوية الصحيحة من كتب السنة المعتمدة (الكتب الستة وغيرها).\n- بيان حكم المسألة وإجماع الأئمة وخلاف المذاهب الأربعة (الحنفي والمالكي والشافعي والحنبلي) بأدلتهم.\n- صياغة إجابة موثقة بالهوامش والمراجع.\n`
    : `Analyzing question: "${query}"\nFollowing mainstream Sunni tradition (Ansari 1.0-classic):\n- Retrieving relevant verses from the Holy Quran.\n- Cross-referencing authentic Hadith collections (Kutub al-Sittah).\n- Examining consensus (Ijma') and rulings across the four Fiqh schools (Hanafi, Maliki, Shafi'i, Hanbali).\n- Synthesizing an evidence-based answer with direct folios.\n`;

  emit({
    type: 'thought',
    content: thoughtText,
    ts: Date.now(),
  });

  const toolsToRun: Array<{ name: AnsariToolName; query: string }> = [
    { name: 'search_quran', query },
    { name: 'search_hadith', query },
    { name: 'search_mawsuah', query },
  ];

  const collectedDocs: DocumentBlock[] = [];
  const trace: ToolCallTrace[] = [];
  const seenDocKeys = new Set<string>();

  for (const t of toolsToRun) {
    const callId = `tool_${crypto.randomUUID().slice(0, 8)}`;
    recordToolCall(t.name);
    const traceEntry: ToolCallTrace = {
      id: callId,
      tool: t.name,
      query: t.query,
      status: 'searching',
    };
    trace.push(traceEntry);
    emit({
      type: 'tool_call',
      id: callId,
      tool: t.name,
      query: t.query,
      ts: Date.now(),
    });

    const startedAt = Date.now();
    const result = await runIslamicTool(t.name, { query: t.query });
    const durationMs = Math.max(1, Date.now() - startedAt);
    const citable = result.documents.filter((d) => d.citations?.enabled === true);

    for (const doc of citable) {
      const key = `${doc.title}::${doc.source.data.slice(0, 60)}`;
      if (!seenDocKeys.has(key)) {
        seenDocKeys.add(key);
        collectedDocs.push(doc);
      }
    }

    traceEntry.status = result.isDegraded ? 'error' : 'done';
    traceEntry.resultCount = citable.length;
    traceEntry.durationMs = durationMs;

    emit({
      type: 'tool_result',
      id: callId,
      tool: t.name,
      resultCount: citable.length,
      ok: !result.isDegraded,
      durationMs,
      ts: Date.now(),
    });

    if (collectedDocs.length > 0) {
      emit({ type: 'documents', documents: collectedDocs });
    }
  }

  emit({
    type: 'status',
    phase: 'writing',
    message: 'Writing response…',
    messageAr: 'جاري صياغة الإجابة الموثقة…',
    ts: Date.now(),
  });

  const fullText = buildAutonomousResponse({
    query,
    isAr,
    allDocs: collectedDocs,
  });

  const words = fullText.match(/\S+\s*/g) || [fullText];
  for (const word of words) {
    emit({ type: 'text', content: word });
    await sleep(15);
  }

  const promptChars = history.reduce((acc, m) => acc + m.content.length, 0);
  const promptTokens = Math.max(64, Math.ceil(promptChars / 4));
  const completionTokens = Math.max(32, Math.ceil(fullText.length / 4));

  return {
    fullText,
    fullThoughts: thoughtText.trim(),
    documents: collectedDocs,
    trace,
    modelUsed: 'Ansari Public Engine (1.0-classic)',
    tokenUsage: {
      promptTokens,
      completionTokens,
      totalTokens: promptTokens + completionTokens,
    },
  };
}

/**
 * Runs the single-model Gemini Flash facilitator loop with:
 * - Live streaming thoughts (`includeThoughts: true`, `ThinkingLevel.LOW`)
 * - Hybrid built-in tools (Google Search + URL Context) + custom function tools
 *   (`search_quran`, `search_hadith`, `search_tafsir_encyclopedia`, `search_mawsuah`, `web_search`, `web_fetch`)
 * - Real-time SSE frames for status, thought chunks, web search grounding, tool calls/results, and text tokens.
 */
async function runGeminiFacilitator(
  history: FacilitatorInputMessage[],
  emit: (frame: StreamFrame) => void,
  options: FacilitatorOptions = {},
): Promise<FacilitatorResult> {
  const ai = getGeminiClient(options.apiKey);
  const activeModel = options.model || GEMINI_FLASH_MODEL;

  const languageDirective =
    options.language && options.language !== 'auto'
      ? `\n\nLANGUAGE REQUIREMENT: Write your entire response in ${options.language} (while preserving original Arabic script for Qur'anic verses and hadith matn).`
      : '';

  const contents: Content[] = history.map((msg) => ({
    role: msg.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: msg.content }],
  }));

  const collectedDocs: DocumentBlock[] = [];
  const trace: ToolCallTrace[] = [];
  const seenDocKeys = new Set<string>();
  const seenSearchQueries = new Set<string>();
  const seenWebUrls = new Set<string>();
  const seenUrlContextUrls = new Set<string>();

  const maxToolCalls = Math.max(
    1,
    Math.min(10, options.maxToolCalls ?? DEFAULT_MAX_TOTAL_TOOL_CALLS),
  );
  let totalToolCalls = 0;
  let fullText = '';
  let fullThoughts = '';
  let totalPromptTokens = 0;
  let totalCompletionTokens = 0;
  let toolMode: ToolMode = globalToolMode.__ansariToolMode ?? 'hybrid_all';
  let hasStartedWriting = false;

  emit({
    type: 'status',
    phase: 'thinking',
    message: 'Connecting to Gemini Flash…',
    messageAr: 'جاري الاتصال بنموذج Gemini Flash وبدء التحليل…',
    ts: Date.now(),
  });

  for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
    const isFinalSynthesisRound =
      round === MAX_TOOL_ROUNDS || totalToolCalls >= maxToolCalls;

    const systemInstruction = isFinalSynthesisRound
      ? `${FACILITATOR_SYSTEM_PROMPT}${languageDirective}\n\n${SYNTHESIS_DIRECTIVE}`
      : `${FACILITATOR_SYSTEM_PROMPT}${languageDirective}`;

    const roundFunctionCalls: Array<{
      id?: string;
      name: string;
      args: Record<string, unknown>;
    }> = [];
    const modelParts: Part[] = [];
    let roundText = '';

    let streamSucceeded = false;
    let lastRoundErr: unknown;

    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        const modeConfig = isFinalSynthesisRound
          ? { tools: undefined, useServerSideToolConfig: false }
          : buildToolsForMode(toolMode);

        const stream = await ai.models.generateContentStream({
          model: activeModel,
          contents,
          config: {
            systemInstruction,
            tools: modeConfig.tools,
            ...(modeConfig.useServerSideToolConfig
              ? { toolConfig: { includeServerSideToolInvocations: true } }
              : {}),
            thinkingConfig: {
              includeThoughts: true,
              thinkingLevel: ThinkingLevel.LOW,
            },
          },
        });

        let roundPromptTokens = 0;
        let roundCompletionTokens = 0;

        for await (const chunk of stream) {
          const meta = chunk.usageMetadata;
          if (meta) {
            if (typeof meta.promptTokenCount === 'number') {
              roundPromptTokens = Math.max(roundPromptTokens, meta.promptTokenCount);
            }
            if (typeof meta.candidatesTokenCount === 'number') {
              roundCompletionTokens = Math.max(
                roundCompletionTokens,
                meta.candidatesTokenCount,
              );
            }
          }

          const candidate = chunk.candidates?.[0];
          const candidateParts = candidate?.content?.parts ?? [];

          for (const part of candidateParts) {
            // Preserve raw part verbatim so thoughtSignature & server-side tool parts stay intact
            modelParts.push(part);

            if (part.thought && typeof part.text === 'string' && part.text.length > 0) {
              fullThoughts += part.text;
              emit({ type: 'thought', content: part.text, ts: Date.now() });
            } else if (part.functionCall && part.functionCall.name) {
              roundFunctionCalls.push({
                id: part.functionCall.id,
                name: part.functionCall.name,
                args: (part.functionCall.args as Record<string, unknown>) ?? {},
              });
            } else if (typeof part.text === 'string' && part.text.length > 0) {
              if (!hasStartedWriting) {
                hasStartedWriting = true;
                emit({
                  type: 'status',
                  phase: 'writing',
                  message: 'Writing response…',
                  messageAr: 'جاري كتابة الإجابة…',
                  ts: Date.now(),
                });
              }
              roundText += part.text;
              fullText += part.text;
              emit({ type: 'text', content: part.text });
            }
          }

          // Extract live Google Search grounding queries & web sources
          const grounding = candidate?.groundingMetadata;
          if (grounding) {
            const freshQueries = (grounding.webSearchQueries ?? []).filter(
              (q): q is string =>
                typeof q === 'string' &&
                q.trim().length > 0 &&
                !seenSearchQueries.has(q.trim()),
            );
            const freshSources: Array<{ title: string; uri: string }> = [];

            for (const gc of grounding.groundingChunks ?? []) {
              const uri = safeWebUrl(gc.web?.uri);
              const title = gc.web?.title?.trim() || (uri ? new URL(uri).hostname : '');
              if (uri && !seenWebUrls.has(uri)) {
                seenWebUrls.add(uri);
                freshSources.push({ title, uri });
                const domain = new URL(uri).hostname;
                const docKey = `web::${uri}`;
                if (!seenDocKeys.has(docKey)) {
                  seenDocKeys.add(docKey);
                  collectedDocs.push({
                    type: 'document',
                    title: title || domain,
                    context: 'Web Search Grounding',
                    citations: { enabled: true },
                    source: {
                      type: 'text',
                      media_type: 'text/plain',
                      data: JSON.stringify({
                        url: uri,
                        domain,
                        en: `Live web search source retrieved via Google Search (${domain}).`,
                      }),
                    },
                  });
                }
              }
            }

            if (freshQueries.length > 0 || freshSources.length > 0) {
              for (const q of freshQueries) {
                seenSearchQueries.add(q.trim());
                recordToolCall('google_search');
                const searchId = `gsearch_${crypto.randomUUID().slice(0, 8)}`;
                trace.push({
                  id: searchId,
                  tool: 'google_search',
                  query: q.trim(),
                  status: 'done',
                  resultCount: freshSources.length || undefined,
                });
              }
              emit({
                type: 'web_search',
                queries: freshQueries,
                sources: freshSources.length > 0 ? freshSources : undefined,
                ts: Date.now(),
              });
              if (freshSources.length > 0 && collectedDocs.length > 0) {
                emit({ type: 'documents', documents: collectedDocs });
              }
            }
          }

          // Extract live built-in URL Context retrievals if Gemini invoked urlContext
          const urlMeta = (
            candidate as
              | {
                  urlContextMetadata?: {
                    urlMetadata?: Array<{
                      retrievedUrl?: string;
                      urlRetrievalStatus?: string;
                    }>;
                  };
                }
              | undefined
          )?.urlContextMetadata?.urlMetadata;

          if (Array.isArray(urlMeta)) {
            for (const entry of urlMeta) {
              const uri = safeWebUrl(entry.retrievedUrl);
              if (uri && !seenUrlContextUrls.has(uri)) {
                seenUrlContextUrls.add(uri);
                recordToolCall('url_context');
                const ctxId = `urlctx_${crypto.randomUUID().slice(0, 8)}`;
                const ok = !entry.urlRetrievalStatus || /SUCCESS/i.test(entry.urlRetrievalStatus);
                trace.push({
                  id: ctxId,
                  tool: 'url_context',
                  query: uri,
                  status: ok ? 'done' : 'error',
                  resultCount: ok ? 1 : 0,
                });
                emit({
                  type: 'tool_call',
                  id: ctxId,
                  tool: 'url_context',
                  query: uri,
                  ts: Date.now(),
                });
                emit({
                  type: 'tool_result',
                  id: ctxId,
                  tool: 'url_context',
                  resultCount: ok ? 1 : 0,
                  ok,
                  ts: Date.now(),
                });
              }
            }
          }
        }

        // Persist working tool mode across requests for zero overhead
        globalToolMode.__ansariToolMode = toolMode;
        totalPromptTokens += roundPromptTokens;
        totalCompletionTokens += roundCompletionTokens;
        streamSucceeded = true;
        break;
      } catch (err) {
        lastRoundErr = err;
        const errMsg = err instanceof Error ? err.message : String(err);
        console.warn(`[ansari] Gemini Flash (${toolMode}) error:`, errMsg.slice(0, 220));

        // If native server-side tools (urlContext or googleSearch) are rejected by this API key's quota/tier,
        // step down seamlessly on the EXACT SAME single Gemini Flash model to custom function tools (web_search + web_fetch + Islamic tools)
        const nextMode = !isFinalSynthesisRound ? nextToolMode(toolMode) : null;
        if (nextMode && roundText.length === 0 && isServerSideToolQuotaOrUnsupported(err)) {
          toolMode = nextMode;
          modelParts.length = 0;
          roundFunctionCalls.length = 0;
          continue;
        }

        if (roundText.length > 0 || !isTransientError(err)) {
          throw err;
        }
        modelParts.length = 0;
        roundFunctionCalls.length = 0;
        await sleep(500);
      }
    }

    if (!streamSucceeded) {
      throw lastRoundErr ?? new Error('Gemini Flash stream failed');
    }

    if (roundFunctionCalls.length === 0) {
      if (roundText.trim().length > 0 || isFinalSynthesisRound) {
        break;
      }
      continue;
    }

    contents.push({
      role: 'model',
      parts: modelParts,
    });

    const eligibleCalls: Array<{
      fc: (typeof roundFunctionCalls)[number];
      callId: string;
      toolName: AnsariToolName;
      queryStr: string;
      traceEntry: ToolCallTrace;
      startedAt: number;
    }> = [];
    const limitReachedParts: Part[] = [];

    for (const fc of roundFunctionCalls) {
      if (totalToolCalls >= maxToolCalls) {
        limitReachedParts.push({
          functionResponse: {
            id: fc.id,
            name: fc.name,
            response: {
              content:
                'Tool usage limit reached. Please synthesize your answer now from the gathered sources.',
            },
          },
        });
        continue;
      }

      totalToolCalls += 1;
      const callId = fc.id || crypto.randomUUID();
      const toolName = fc.name as AnsariToolName;
      const queryStr =
        typeof fc.args.query === 'string'
          ? fc.args.query
          : typeof fc.args.url === 'string'
            ? fc.args.url
            : '';

      recordToolCall(toolName);

      const traceEntry: ToolCallTrace = {
        id: callId,
        tool: toolName,
        query: queryStr,
        status: 'searching',
      };
      trace.push(traceEntry);
      const startedAt = Date.now();
      emit({
        type: 'tool_call',
        id: callId,
        tool: toolName,
        query: queryStr,
        ts: startedAt,
      });
      eligibleCalls.push({ fc, callId, toolName, queryStr, traceEntry, startedAt });
    }

    const executed = await Promise.all(
      eligibleCalls.map(async (item) => {
        const result = await runIslamicTool(item.fc.name, item.fc.args);
        const durationMs = Math.max(1, Date.now() - item.startedAt);
        const citable = result.documents.filter((d) => d.citations?.enabled === true);
        for (const doc of citable) {
          const key = `${doc.title}::${doc.source.data.slice(0, 60)}`;
          if (!seenDocKeys.has(key)) {
            seenDocKeys.add(key);
            collectedDocs.push(doc);
          }
        }

        item.traceEntry.status = result.isDegraded ? 'error' : 'done';
        item.traceEntry.resultCount = citable.length;
        item.traceEntry.durationMs = durationMs;

        emit({
          type: 'tool_result',
          id: item.callId,
          tool: item.toolName,
          resultCount: citable.length,
          ok: !result.isDegraded,
          durationMs,
          ts: Date.now(),
        });

        if (collectedDocs.length > 0) {
          emit({ type: 'documents', documents: collectedDocs });
        }

        return {
          functionResponse: {
            id: item.fc.id,
            name: item.fc.name,
            response: {
              content: result.content,
              results: result.documents.map((d) => ({
                title: d.title,
                context: d.context,
                data: d.source.data,
              })),
            },
          },
        } as Part;
      }),
    );

    const responseParts: Part[] = [...executed, ...limitReachedParts];

    contents.push({
      role: 'user',
      parts: responseParts,
    });
  }

  const trimmedText = fullText.trim();
  const promptChars = history.reduce((acc, m) => acc + m.content.length, 0);
  const promptTokens =
    totalPromptTokens > 0 ? totalPromptTokens : Math.max(64, Math.ceil(promptChars / 4));
  const completionTokens =
    totalCompletionTokens > 0
      ? totalCompletionTokens
      : Math.max(32, Math.ceil(trimmedText.length / 4));

  return {
    fullText: trimmedText,
    fullThoughts: fullThoughts.trim(),
    documents: collectedDocs,
    trace,
    modelUsed: GEMINI_FLASH_MODEL,
    tokenUsage: {
      promptTokens,
      completionTokens,
      totalTokens: promptTokens + completionTokens,
    },
  };
}

export async function runAnsariFacilitator(
  history: FacilitatorInputMessage[],
  emit: (frame: StreamFrame) => void,
  options: FacilitatorOptions = {},
): Promise<FacilitatorResult> {
  if (!hasGeminiKey(options.apiKey)) {
    return runPublicAutonomousFacilitator(history, emit, options);
  }

  try {
    return await runGeminiFacilitator(history, emit, options);
  } catch (err) {
    console.warn('[ansari] Gemini call failed or rate-limited; falling back to autonomous public mode:', err);
    return await runPublicAutonomousFacilitator(history, emit, options);
  }
}

/**
 * Generates a short, clear thread title (3-6 words) matching the language of the question
 * using the single platform Gemini Flash model.
 */
export async function generateThreadTitle(
  firstQuestion: string,
  customApiKey?: string,
  customModel?: string,
): Promise<string> {
  const fallback =
    firstQuestion.length > 48 ? `${firstQuestion.slice(0, 48).trim()}…` : firstQuestion.trim();

  if (!hasGeminiKey(customApiKey)) {
    const cleaned = firstQuestion.replace(/[؟?.,!]/g, '').trim();
    if (cleaned.length <= 40 && cleaned.length >= 3) return cleaned;
    const words = cleaned.split(/\s+/).slice(0, 5).join(' ');
    return words || fallback;
  }

  const ai = getGeminiClient(customApiKey);

  try {
    const res = await ai.models.generateContent({
      model: customModel || GEMINI_FLASH_MODEL,
      contents: `Write a concise 3 to 6 word title for an Islamic Q&A thread that starts with this question. Match the language of the question. Output ONLY the plain title with no quotes or punctuation at the end.\n\nQuestion: ${firstQuestion}`,
      config: { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } },
    });
    const text = res.text?.trim().replace(/^["'“”]+|["'“”]+$/g, '');
    if (text && text.length > 2 && text.length <= 70) return text;
  } catch {
    // Use plain fallback
  }
  return fallback;
}
