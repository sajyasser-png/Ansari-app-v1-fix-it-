import { lookup } from 'dns/promises';
import net from 'net';
import { Type, type FunctionDeclaration, type Tool } from '@google/genai';
import type { AnsariToolName, DocumentBlock } from './types';
import { findSurahNumber, surahName } from './surah-names';
import { VERIFIED_HADITH_CORPUS, VERIFIED_MAWSUAH_CORPUS } from './knowledge-corpus';

export type { AnsariToolName };

export interface ToolResult {
  content: string;
  documents: DocumentBlock[];
  isDegraded?: boolean;
}

const FETCH_TIMEOUT_MS = 8500;
const WEB_FETCH_MAX_BYTES = 250 * 1024;
const WEB_FETCH_MAX_REDIRECTS = 3;

async function fetchJsonWithTimeout<T>(url: string, init?: RequestInit): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

function tokenize(query: string): string[] {
  return query
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s:]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

function stripHtml(html: string): string {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractHtmlTitle(html: string): string | null {
  const match = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  if (!match) return null;
  const cleaned = stripHtml(match[1]);
  return cleaned.length > 0 ? cleaned.slice(0, 140) : null;
}

/**
 * Checks whether an IPv4 or IPv6 address belongs to a private, loopback, link-local,
 * carrier-grade NAT, or otherwise non-public network range.
 */
function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase();
  if (!ip) return true;

  // Handle IPv4-mapped IPv6 addresses (e.g. ::ffff:127.0.0.1)
  if (ip.startsWith('::ffff:')) {
    const mapped = ip.slice(7);
    if (net.isIPv4(mapped)) {
      return isPrivateOrReservedIp(mapped);
    }
  }

  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a === 192 && b === 0) return true; // IETF protocol / TEST-NET-1
    if (a >= 224) return true; // Multicast & reserved
    return false;
  }

  if (net.isIPv6(ip)) {
    if (ip === '::' || ip === '::1') return true;
    if (ip.startsWith('fc') || ip.startsWith('fd')) return true; // fc00::/7 ULA
    if (ip.startsWith('fe8') || ip.startsWith('fe9') || ip.startsWith('fea') || ip.startsWith('feb')) {
      return true; // fe80::/10 link-local
    }
    if (ip.startsWith('ff')) return true; // Multicast
    return false;
  }

  return true;
}

async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Invalid URL format.');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only http and https URLs are permitted.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('URLs containing credentials are not permitted.');
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host === 'metadata' ||
    host === 'metadata.google.internal' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.arpa')
  ) {
    throw new Error('Private or internal hostnames are not permitted.');
  }

  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw new Error('Private or loopback IP addresses are not permitted.');
    }
    return parsed;
  }

  const records = await lookup(host, { all: true });
  if (!records || records.length === 0) {
    throw new Error('Hostname could not be resolved.');
  }
  for (const record of records) {
    if (isPrivateOrReservedIp(record.address)) {
      throw new Error('Target resolves to a private or reserved network address.');
    }
  }

  return parsed;
}

async function readBoundedText(res: Response, maxBytes: number): Promise<string> {
  if (!res.body) {
    const txt = await res.text();
    return txt.slice(0, maxBytes);
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    const remaining = maxBytes - total;
    if (remaining <= 0) {
      await reader.cancel().catch(() => null);
      break;
    }
    if (value.byteLength > remaining) {
      chunks.push(value.subarray(0, remaining));
      total += remaining;
      await reader.cancel().catch(() => null);
      break;
    }
    chunks.push(value);
    total += value.byteLength;
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(merged);
}

/**
 * Live cached Nawawi 40 & Hadith Qudsi 40 collections from FawazAhmed0 Hadith CDN (Arabic + English).
 */
interface CachedCdnHadith {
  lkId: string;
  collection: string;
  book: string;
  grade: string;
  ar: string;
  en: string;
  url: string;
}

let cachedCdnHadiths: CachedCdnHadith[] | null = null;
let cdnFetchPromise: Promise<CachedCdnHadith[]> | null = null;

async function getLiveCdnHadiths(): Promise<CachedCdnHadith[]> {
  if (cachedCdnHadiths) return cachedCdnHadiths;
  if (cdnFetchPromise) return cdnFetchPromise;

  cdnFetchPromise = (async () => {
    const loaded: CachedCdnHadith[] = [];
    const sets = [
      {
        eng: 'https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions/eng-nawawi.min.json',
        ara: 'https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions/ara-nawawi.min.json',
        collection: 'Forty Hadith of an-Nawawi',
        prefix: 'nawawi',
        slug: 'nawawi40',
      },
      {
        eng: 'https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions/eng-qudsi.min.json',
        ara: 'https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions/ara-qudsi.min.json',
        collection: 'Forty Hadith Qudsi',
        prefix: 'qudsi',
        slug: 'qudsi40',
      },
    ];

    await Promise.all(
      sets.map(async (s) => {
        try {
          const [engData, araData] = await Promise.all([
            fetchJsonWithTimeout<{ hadiths?: Array<{ hadithnumber: number; text: string }> }>(s.eng),
            fetchJsonWithTimeout<{ hadiths?: Array<{ hadithnumber: number; text: string }> }>(s.ara),
          ]);
          const araMap = new Map<number, string>();
          for (const h of araData.hadiths ?? []) {
            araMap.set(h.hadithnumber, h.text);
          }
          for (const h of engData.hadiths ?? []) {
            if (!h.text?.trim()) continue;
            loaded.push({
              lkId: `${s.prefix}_${h.hadithnumber}`,
              collection: s.collection,
              book: `Hadith ${h.hadithnumber}`,
              grade: 'Classical Authentic Collection (Imam an-Nawawi / Qudsi)',
              ar: araMap.get(h.hadithnumber) ?? '',
              en: h.text.trim(),
              url: `https://sunnah.com/${s.slug}:${h.hadithnumber}`,
            });
          }
        } catch {
          // Graceful degradation if CDN is unavailable
        }
      }),
    );

    if (loaded.length > 0) {
      cachedCdnHadiths = loaded;
    }
    cdnFetchPromise = null;
    return loaded;
  })();

  return cdnFetchPromise;
}

/**
 * Unified Gemini Flash tool suite combining built-in Google Search & URL Context
 * with Ansari's custom function tools (Qur'an, Hadith, Tafsir, Mawsuah, and web_fetch).
 */
export function getAnsariGeminiTools(options?: {
  includeGoogleSearch?: boolean;
  includeUrlContext?: boolean;
}): Tool[] {
  const declarations: FunctionDeclaration[] = [
    {
      name: 'search_quran',
      description:
        'Search the Holy Quran for verses related to a topic, keyword, Surah name, or Surah:Ayah reference (e.g. "2:255", "Al-Fatihah", "patience", "wudu", "zakat"). Returns authentic Uthmani Arabic text and Saheeh International English translation.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          query: {
            type: Type.STRING,
            description:
              'The search query in English or Arabic, or a Surah:Ayah reference like "5:6" or "1:1". Be specific.',
          },
        },
        required: ['query'],
      },
    },
    {
      name: 'search_hadith',
      description:
        'Search authentic Sunni Hadith collections (Sahih al-Bukhari, Sahih Muslim, Sunan Abi Dawud, Forty Hadith an-Nawawi, Forty Hadith Qudsi) for prophetic traditions related to a topic. Returns Arabic text, English translation, collection, grade, and LK id.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          query: {
            type: Type.STRING,
            description: 'The search query in English or Arabic. Be specific about the topic.',
          },
        },
        required: ['query'],
      },
    },
    {
      name: 'search_tafsir_encyclopedia',
      description:
        'Search Qur’anic exegesis (Tafsir Ibn Kathir) for scholarly commentary on specific verses or topics. Pass a Surah:Ayah reference (e.g. "1:1", "2:255") or topic.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          query: {
            type: Type.STRING,
            description:
              'A verse reference (e.g. "1:1" or "2:255") or specific Qur’anic topic to retrieve Tafsir for.',
          },
        },
        required: ['query'],
      },
    },
    {
      name: 'search_mawsuah',
      description:
        'Search the Encyclopedia of Islamic Jurisprudence (Al-Mawsuah Al-Fiqhiyyah) for Islamic legal rulings (fiqh), worship practices, halal/haram matters, and positions of the four Sunni schools of thought.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          query: {
            type: Type.STRING,
            description:
              'The fiqh topic in English or Arabic (e.g. "wudu", "zakat", "cryptocurrency", "parents").',
          },
        },
        required: ['query'],
      },
    },
    {
      name: 'web_search',
      description:
        'Search the live web for current information, contemporary scholarly articles, websites, or public facts when built-in search is unavailable or when specific web URLs are needed.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          query: {
            type: Type.STRING,
            description: 'The web search query in English or Arabic.',
          },
        },
        required: ['query'],
      },
    },
    {
      name: 'web_fetch',
      description:
        'Fetch and extract clean text content from a public http/https webpage URL (for reading documentation, fatwa articles, news pages, or links shared by the user).',
      parameters: {
        type: Type.OBJECT,
        properties: {
          url: {
            type: Type.STRING,
            description: 'The full public http:// or https:// URL to fetch and read.',
          },
        },
        required: ['url'],
      },
    },
  ];

  const tools: Tool[] = [];
  if (options?.includeGoogleSearch !== false) {
    tools.push({ googleSearch: {} });
  }
  if (options?.includeUrlContext === true) {
    tools.push({ urlContext: {} });
  }
  tools.push({ functionDeclarations: declarations });
  return tools;
}

/**
 * 1. SEARCH QURAN — Live Quran.com v4 + AlQuran Cloud API (Uthmani Arabic + Saheeh International).
 */
async function searchQuran(query: string): Promise<ToolResult> {
  try {
    const refMatch = /(\d{1,3})\s*:\s*(\d{1,3})/.exec(query);
    if (refMatch) {
      const surah = Number(refMatch[1]);
      const ayah = Number(refMatch[2]);
      if (surah >= 1 && surah <= 114 && ayah >= 1) {
        const res = await fetchJsonWithTimeout<{
          data?: Array<{ text: string; edition?: { identifier: string } }>;
        }>(`https://api.alquran.cloud/v1/ayah/${surah}:${ayah}/editions/quran-uthmani,en.sahih`);
        const ar = res.data?.find((d) => d.edition?.identifier === 'quran-uthmani')?.text;
        const en = res.data?.find((d) => d.edition?.identifier === 'en.sahih')?.text;
        if (ar || en) {
          return {
            content: `Retrieved Qur'an ${surah}:${ayah}.`,
            documents: [
              {
                type: 'document',
                title: `Quran ${surah}:${ayah}`,
                context: 'Retrieved from the Holy Quran',
                citations: { enabled: true },
                source: {
                  type: 'text',
                  media_type: 'text/plain',
                  data: JSON.stringify({ ar: ar ?? '', en: en ?? '' }),
                },
              },
            ],
          };
        }
      }
    }

    if (/kursi|الكرسي/i.test(query)) {
      return searchQuran('2:255');
    }
    const surahNum = findSurahNumber(query);
    if (surahNum) {
      const res = await fetchJsonWithTimeout<{
        data?: Array<{
          edition?: { identifier: string };
          ayahs?: Array<{ numberInSurah: number; text: string }>;
        }>;
      }>(`https://api.alquran.cloud/v1/surah/${surahNum}/editions/quran-uthmani,en.sahih?limit=7`);
      const arAyahs = res.data?.find((d) => d.edition?.identifier === 'quran-uthmani')?.ayahs ?? [];
      const enAyahs = res.data?.find((d) => d.edition?.identifier === 'en.sahih')?.ayahs ?? [];
      const docs: DocumentBlock[] = arAyahs.slice(0, 7).map((a, idx) => ({
        type: 'document',
        title: `Quran ${surahNum}:${a.numberInSurah}`,
        context: 'Retrieved from the Holy Quran',
        citations: { enabled: true },
        source: {
          type: 'text',
          media_type: 'text/plain',
          data: JSON.stringify({
            ar: a.text,
            en: enAyahs[idx]?.text ?? '',
          }),
        },
      }));
      if (docs.length > 0) {
        return {
          content: `Retrieved opening verses of Surah ${surahName(surahNum) ?? surahNum}.`,
          documents: docs,
        };
      }
    }

    const topicVerseMap: Array<{ re: RegExp; refs: string[] }> = [
      { re: /wudu|ablution|الوضوء|وضوء/i, refs: ['5:6', '4:43'] },
      { re: /parents|mother|father|الوالدين|الأم/i, refs: ['17:23', '17:24', '31:14', '31:15'] },
      { re: /zakat|charity|alms|الزكاة|صدقة/i, refs: ['9:60', '2:43', '9:103'] },
      { re: /riba|interest|usury|crypto|finance|trade|الربا|بيع|تجارة/i, refs: ['2:275', '2:278', '4:29'] },
      { re: /fasting|ramadan|sawm|الصوم|رمضان/i, refs: ['2:183', '2:185'] },
      { re: /fatihah|fatiha|الفاتحة/i, refs: ['1:1', '1:2', '1:5', '1:6'] },
      { re: /patience|hardship|trial|grief|anxiety|stress|suffering|الصبر|الابتلاء/i, refs: ['2:153', '2:155', '94:5', '94:6', '13:28'] },
      { re: /faith|iman|strengthen|heart|remembrance|dhikr|إيمان|ذكر/i, refs: ['13:28', '8:2', '2:286'] },
      { re: /memor|hifz|quran|recit|حفظ|القرآن/i, refs: ['54:17', '73:4', '15:9'] },
      { re: /marriage|nikah|spouse|wife|husband|الزواج|النكاح/i, refs: ['30:21', '4:19', '2:187'] },
      { re: /repent|tawbah|forgiv|mercy|توبة|مغفرة|رحمة/i, refs: ['39:53', '25:70', '66:8'] },
      { re: /prayer|salah|khushu|الصلاة|خشوع/i, refs: ['23:1', '23:2', '29:45', '2:45'] },
    ];

    for (const entry of topicVerseMap) {
      if (entry.re.test(query)) {
        const fetched = await Promise.all(
          entry.refs.slice(0, 4).map(async (ref) => {
            try {
              const res = await fetchJsonWithTimeout<{
                data?: Array<{ text: string; edition?: { identifier: string } }>;
              }>(`https://api.alquran.cloud/v1/ayah/${ref}/editions/quran-uthmani,en.sahih`);
              const ar = res.data?.find((d) => d.edition?.identifier === 'quran-uthmani')?.text;
              const en = res.data?.find((d) => d.edition?.identifier === 'en.sahih')?.text;
              if (!ar && !en) return null;
              return {
                type: 'document' as const,
                title: `Quran ${ref}`,
                context: 'Retrieved from the Holy Quran',
                citations: { enabled: true },
                source: {
                  type: 'text' as const,
                  media_type: 'text/plain' as const,
                  data: JSON.stringify({ ar: ar ?? '', en: en ?? '' }),
                },
              };
            } catch {
              return null;
            }
          }),
        );
        const docs = fetched.filter((d): d is NonNullable<typeof d> => d !== null);
        if (docs.length > 0) {
          return { content: 'Please see the Quran verses below.', documents: docs };
        }
      }
    }

    // Live multi-word full-text search via Quran.com API v4 (English and Arabic)
    try {
      const qcomUrl = `https://api.quran.com/api/v4/search?q=${encodeURIComponent(query.trim())}&size=5`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
      const qcomRes = await fetch(qcomUrl, { signal: controller.signal });
      clearTimeout(timer);

      if (qcomRes.ok && qcomRes.status !== 204) {
        const qcomData = (await qcomRes.json()) as {
          search?: {
            results?: Array<{
              verse_key?: string;
              text?: string;
              translations?: Array<{ text?: string }>;
            }>;
          };
        };
        const qcomResults = (qcomData.search?.results ?? [])
          .filter((r) => typeof r.verse_key === 'string' && /^\d{1,3}:\d{1,3}$/.test(r.verse_key))
          .slice(0, 4);

        if (qcomResults.length > 0) {
          const docs = (
            await Promise.all(
              qcomResults.map(async (r) => {
                const ref = r.verse_key!;
                try {
                  const pair = await fetchJsonWithTimeout<{
                    data?: Array<{ text: string; edition?: { identifier: string } }>;
                  }>(`https://api.alquran.cloud/v1/ayah/${ref}/editions/quran-uthmani,en.sahih`);
                  const ar =
                    pair.data?.find((d) => d.edition?.identifier === 'quran-uthmani')?.text ??
                    stripHtml(r.text ?? '');
                  const en =
                    pair.data?.find((d) => d.edition?.identifier === 'en.sahih')?.text ??
                    stripHtml(r.translations?.[0]?.text ?? '');
                  return {
                    type: 'document' as const,
                    title: `Quran ${ref}`,
                    context: 'Retrieved from the Holy Quran',
                    citations: { enabled: true },
                    source: {
                      type: 'text' as const,
                      media_type: 'text/plain' as const,
                      data: JSON.stringify({ ar, en }),
                    },
                  };
                } catch {
                  const ar = stripHtml(r.text ?? '');
                  const en = stripHtml(r.translations?.[0]?.text ?? '');
                  if (!ar && !en) return null;
                  return {
                    type: 'document' as const,
                    title: `Quran ${ref}`,
                    context: 'Retrieved from the Holy Quran',
                    citations: { enabled: true },
                    source: {
                      type: 'text' as const,
                      media_type: 'text/plain' as const,
                      data: JSON.stringify({ ar, en }),
                    },
                  };
                }
              }),
            )
          ).filter((d): d is NonNullable<typeof d> => d !== null);

          if (docs.length > 0) {
            return { content: 'Please see the Quran verses below.', documents: docs };
          }
        }
      }
    } catch {
      // Fall through to AlQuran Cloud keyword search
    }

    // Secondary literal keyword fallback via AlQuran Cloud
    const isArabicQuery = /[\u0600-\u06FF]/.test(query);
    const searchEdition = isArabicQuery ? 'quran-simple-clean' : 'en.sahih';
    const candidateTerms = [
      query.trim().split(/\s+/).slice(0, 2).join(' '),
      ...tokenize(query)
        .filter((w) => w.length >= 4)
        .sort((a, b) => b.length - a.length)
        .slice(0, 2),
    ].filter((t, i, arr) => t.length >= 2 && arr.indexOf(t) === i);

    for (const term of candidateTerms) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
      const rawRes = await fetch(
        `https://api.alquran.cloud/v1/search/${encodeURIComponent(term)}/all/${searchEdition}`,
        { signal: controller.signal },
      );
      clearTimeout(timer);
      if (rawRes.status === 404 || rawRes.status === 204) {
        continue;
      }
      if (!rawRes.ok) {
        throw new Error(`HTTP ${rawRes.status}`);
      }
      const searchRes = (await rawRes.json()) as {
        data?: {
          matches?: Array<{
            numberInSurah: number;
            text: string;
            surah: { number: number };
          }>;
        };
      };

      const matches = searchRes.data?.matches?.slice(0, 4) ?? [];
      if (matches.length > 0) {
        const docs = (
          await Promise.all(
            matches.map(async (m) => {
              const ref = `${m.surah.number}:${m.numberInSurah}`;
              try {
                const pair = await fetchJsonWithTimeout<{
                  data?: Array<{ text: string; edition?: { identifier: string } }>;
                }>(`https://api.alquran.cloud/v1/ayah/${ref}/editions/quran-uthmani,en.sahih`);
                const ar = pair.data?.find((d) => d.edition?.identifier === 'quran-uthmani')?.text ?? '';
                const en = pair.data?.find((d) => d.edition?.identifier === 'en.sahih')?.text ?? m.text;
                return {
                  type: 'document' as const,
                  title: `Quran ${ref}`,
                  context: 'Retrieved from the Holy Quran',
                  citations: { enabled: true },
                  source: {
                    type: 'text' as const,
                    media_type: 'text/plain' as const,
                    data: JSON.stringify({ ar, en }),
                  },
                };
              } catch {
                return null;
              }
            }),
          )
        ).filter((d): d is NonNullable<typeof d> => d !== null);

        if (docs.length > 0) {
          return { content: 'Please see the Quran verses below.', documents: docs };
        }
      }
    }

    return {
      content:
        'No exact Quran verses matched that keyword; try a specific Surah:Ayah reference or core term.',
      documents: [],
    };
  } catch {
    return {
      content: 'Quran search could not complete for this query.',
      documents: [],
      isDegraded: true,
    };
  }
}

/**
 * 2. SEARCH HADITH — Verified Sunni corpus + live Nawawi 40 & Hadith Qudsi 40 CDN.
 */
async function searchHadith(query: string): Promise<ToolResult> {
  const tokens = tokenize(query);
  const cdnEntries = await getLiveCdnHadiths().catch(() => [] as CachedCdnHadith[]);

  const scoredPrimary = VERIFIED_HADITH_CORPUS.map((entry) => {
    const haystack = [entry.collection, entry.book, entry.en, entry.ar, ...entry.keywords]
      .join(' ')
      .toLowerCase();
    let score = 0;
    for (const token of tokens) {
      if (entry.keywords.some((k) => k.toLowerCase() === token)) score += 7;
      else if (
        entry.keywords.some(
          (k) => k.toLowerCase().includes(token) || token.includes(k.toLowerCase()),
        )
      ) {
        score += 4;
      } else if (haystack.includes(token)) {
        score += 2;
      }
    }
    return {
      lkId: entry.lkId,
      collection: entry.collection,
      book: entry.book,
      grade: entry.grade,
      ar: entry.ar,
      en: entry.en,
      url: entry.url,
      score,
    };
  });

  const scoredCdn = cdnEntries.map((entry) => {
    const haystack = `${entry.collection} ${entry.en} ${entry.ar}`.toLowerCase();
    let score = 0;
    for (const token of tokens) {
      if (token.length >= 3 && haystack.includes(token)) score += 3;
    }
    return { ...entry, score };
  });

  const combined = [...scoredPrimary, ...scoredCdn]
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score);

  const deduped: typeof combined = [];
  const seenSnippet = new Set<string>();
  for (const item of combined) {
    const key = item.en.slice(0, 50).toLowerCase();
    if (!seenSnippet.has(key)) {
      seenSnippet.add(key);
      deduped.push(item);
    }
    if (deduped.length >= 4) break;
  }

  if (deduped.length === 0) {
    return {
      content:
        'No matching hadith found in the indexed corpus for this exact query. Rely only on verified references.',
      documents: [],
    };
  }

  return {
    content: 'Please see the verified hadith results below.',
    documents: deduped.map((entry) => ({
      type: 'document',
      title: `${entry.collection} - ${entry.book} (LK id ${entry.lkId})`,
      context: 'Retrieved from Hadith Collection',
      citations: { enabled: true },
      source: {
        type: 'text',
        media_type: 'text/plain',
        data: JSON.stringify({
          lk_id: entry.lkId,
          collection: entry.collection,
          book: entry.book,
          ar: entry.ar,
          en: entry.en,
          grade_en: entry.grade,
          url: entry.url,
        }),
      },
    })),
  };
}

/**
 * 3. SEARCH TAFSIR — Live Quran.com API v4 Tafsir Ibn Kathir (Abridged).
 */
async function searchTafsir(query: string): Promise<ToolResult> {
  let targetAyah: string | null = null;
  const refMatch = /(\d{1,3})\s*:\s*(\d{1,3})/.exec(query);
  if (refMatch) {
    targetAyah = `${Number(refMatch[1])}:${Number(refMatch[2])}`;
  } else if (/kursi|الكرسي/i.test(query)) {
    targetAyah = '2:255';
  } else if (/fatihah|fatiha|الفاتحة/i.test(query)) {
    targetAyah = '1:1';
  } else if (/wudu|ablution|الوضوء/i.test(query)) {
    targetAyah = '5:6';
  } else if (/parents|الوالدين/i.test(query)) {
    targetAyah = '17:23';
  } else if (/zakat|الزكاة/i.test(query)) {
    targetAyah = '9:60';
  } else if (/riba|interest|الربا/i.test(query)) {
    targetAyah = '2:275';
  } else if (/fasting|ramadan|الصوم|رمضان/i.test(query)) {
    targetAyah = '2:183';
  } else if (/patience|hardship|trial|الصبر/i.test(query)) {
    targetAyah = '2:153';
  } else {
    const surahNum = findSurahNumber(query);
    if (surahNum) {
      targetAyah = `${surahNum}:1`;
    }
  }

  if (!targetAyah) {
    const qResult = await searchQuran(query);
    const firstTitle = qResult.documents[0]?.title;
    const m = firstTitle ? /Quran (\d+:\d+)/.exec(firstTitle) : null;
    if (m) targetAyah = m[1];
  }

  if (!targetAyah) {
    return {
      content:
        'No specific verse found for Tafsir lookup. Pass a Surah:Ayah reference like "1:1" or "2:255".',
      documents: [],
    };
  }

  try {
    const res = await fetchJsonWithTimeout<{
      tafsir?: {
        resource_name?: string;
        text?: string;
      };
    }>(`https://api.quran.com/api/v4/tafsirs/169/by_ayah/${targetAyah}`);

    const cleanText = stripHtml(res.tafsir?.text ?? '');
    if (!cleanText) {
      return { content: `No Tafsir text returned for ${targetAyah}.`, documents: [] };
    }

    const excerpt = cleanText.length > 1800 ? `${cleanText.slice(0, 1800)}…` : cleanText;
    const [sNum] = targetAyah.split(':').map(Number);
    const sLabel = surahName(sNum)
      ? `Surah ${surahName(sNum)} (${targetAyah})`
      : `Qur'an ${targetAyah}`;

    return {
      content: `Retrieved Tafsir Ibn Kathir for ${sLabel}.`,
      documents: [
        {
          type: 'document',
          title: `Tafsir Ibn Kathir — ${sLabel}`,
          context: 'Retrieved from Tafsir Encyclopedia (Ibn Kathir)',
          citations: { enabled: true },
          source: {
            type: 'text',
            media_type: 'text/plain',
            data: JSON.stringify({
              ayah: targetAyah,
              chapter: sLabel,
              en: excerpt,
            }),
          },
        },
      ],
    };
  } catch {
    return {
      content: 'Tafsir search is temporarily unavailable for this query.',
      documents: [],
      isDegraded: true,
    };
  }
}

/**
 * 4. SEARCH MAWSUAH — Structured Al-Mawsuah Al-Fiqhiyyah Al-Kuwaitiyyah corpus.
 */
async function searchMawsuah(query: string): Promise<ToolResult> {
  const tokens = tokenize(query);
  const scored = VERIFIED_MAWSUAH_CORPUS.map((entry) => {
    const haystack = [entry.chapter, entry.titleEn, entry.en, entry.ar, ...entry.keywords]
      .join(' ')
      .toLowerCase();
    let score = 0;
    for (const token of tokens) {
      if (entry.keywords.some((k) => k.toLowerCase() === token)) score += 6;
      else if (
        entry.keywords.some(
          (k) => k.toLowerCase().includes(token) || token.includes(k.toLowerCase()),
        )
      ) {
        score += 3;
      } else if (haystack.includes(token)) {
        score += 2;
      }
    }
    return { entry, score };
  })
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);

  if (scored.length === 0) {
    return {
      content:
        'No exact Mawsuah entry matched this query. Answer using classical Sunni jurisprudence principles and note any scholarly differences clearly.',
      documents: [],
    };
  }

  return {
    content:
      'Please see the Encyclopedia of Islamic Jurisprudence (Al-Mawsuah Al-Fiqhiyyah) entries below.',
    documents: scored.map(({ entry }) => ({
      type: 'document',
      title: `Mawsuah Al-Fiqhiyyah, Volume ${entry.volume}, Page ${entry.page}`,
      context: 'Encyclopedia of Islamic Jurisprudence (Al-Mawsuah Al-Fiqhiyyah)',
      citations: { enabled: true },
      source: {
        type: 'text',
        media_type: 'text/plain',
        data: JSON.stringify({
          chapter: entry.chapter,
          ar: entry.ar,
          en: entry.en,
        }),
      },
    })),
  };
}

/**
 * 5. WEB SEARCH — Live web search via DuckDuckGo HTML endpoint + Wikipedia API fallback.
 */
async function searchWebLive(query: string): Promise<ToolResult> {
  const results: Array<{ title: string; url: string; snippet: string }> = [];

  // Primary: DuckDuckGo HTML search (no API key required)
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    const res = await fetch(
      `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`,
      {
        signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; AnsariSearch/1.0)',
          Accept: 'text/html',
        },
      },
    );
    clearTimeout(timer);

    if (res.ok) {
      const html = await readBoundedText(res, WEB_FETCH_MAX_BYTES);
      const linkRe =
        /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
      const snippetRe =
        /<a[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>|<div[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/div>/gi;

      const snippets: string[] = [];
      let sMatch: RegExpExecArray | null;
      while ((sMatch = snippetRe.exec(html)) !== null && snippets.length < 6) {
        snippets.push(stripHtml(sMatch[1] || sMatch[2] || ''));
      }

      let lMatch: RegExpExecArray | null;
      let idx = 0;
      while ((lMatch = linkRe.exec(html)) !== null && results.length < 5) {
        const rawHref = lMatch[1];
        const title = stripHtml(lMatch[2]);
        let finalUrl = rawHref;

        // Unwrap DuckDuckGo redirect links (?uddg=...)
        try {
          const parsedHref = new URL(rawHref, 'https://duckduckgo.com');
          const uddg = parsedHref.searchParams.get('uddg');
          if (uddg) finalUrl = uddg;
          const validated = new URL(finalUrl);
          if (validated.protocol !== 'https:' && validated.protocol !== 'http:') {
            idx++;
            continue;
          }
          finalUrl = validated.toString();
        } catch {
          idx++;
          continue;
        }

        if (title) {
          results.push({
            title,
            url: finalUrl,
            snippet: snippets[idx] || title,
          });
        }
        idx++;
      }
    }
  } catch {
    // Fall through to Wikipedia live search
  }

  // Fallback: Live Wikipedia OpenSearch/Query API (Arabic or English based on query script)
  if (results.length === 0) {
    try {
      const wikiHost = /[\u0600-\u06FF]/.test(query) ? 'ar.wikipedia.org' : 'en.wikipedia.org';
      const data = await fetchJsonWithTimeout<{
        query?: {
          search?: Array<{ title: string; snippet: string; pageid: number }>;
        };
      }>(
        `https://${wikiHost}/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
          query,
        )}&srlimit=4&format=json`,
      );
      for (const item of data.query?.search ?? []) {
        results.push({
          title: item.title,
          url: `https://${wikiHost}/wiki/${encodeURIComponent(item.title.replace(/\s+/g, '_'))}`,
          snippet: stripHtml(item.snippet || ''),
        });
      }
    } catch {
      // Ignore
    }
  }

  if (results.length === 0) {
    return {
      content: 'No web search results returned for this query.',
      documents: [],
    };
  }

  return {
    content: `Found ${results.length} live web results for "${query}".`,
    documents: results.map((r) => {
      let domain = 'web';
      try {
        domain = new URL(r.url).hostname;
      } catch {
        // Keep fallback
      }
      return {
        type: 'document' as const,
        title: r.title,
        context: 'Web Search Grounding',
        citations: { enabled: true },
        source: {
          type: 'text' as const,
          media_type: 'text/plain' as const,
          data: JSON.stringify({
            url: r.url,
            domain,
            en: r.snippet,
          }),
        },
      };
    }),
  };
}

/**
 * 6. WEB FETCH — SSRF-hardened live webpage fetcher & plain-text extractor.
 */
async function fetchWebPage(rawUrl: string): Promise<ToolResult> {
  try {
    let currentUrl = await assertSafePublicUrl(rawUrl);
    let response: Response | null = null;

    for (let hop = 0; hop <= WEB_FETCH_MAX_REDIRECTS; hop++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
      try {
        const res = await fetch(currentUrl.toString(), {
          method: 'GET',
          redirect: 'manual',
          signal: controller.signal,
          headers: {
            Accept: 'text/html, text/plain, application/json;q=0.9',
            'User-Agent': 'AnsariWebFetch/1.0 (+https://ansari.chat)',
          },
        });

        if (res.status >= 300 && res.status < 400) {
          const location = res.headers.get('location');
          if (!location || hop === WEB_FETCH_MAX_REDIRECTS) {
            throw new Error(`Redirect limit exceeded (${res.status}).`);
          }
          const resolvedRedirect = new URL(location, currentUrl).toString();
          currentUrl = await assertSafePublicUrl(resolvedRedirect);
          continue;
        }

        response = res;
        break;
      } finally {
        clearTimeout(timer);
      }
    }

    if (!response) {
      return {
        content: 'Unable to fetch webpage.',
        documents: [],
        isDegraded: true,
      };
    }

    if (!response.ok) {
      return {
        content: `Webpage returned HTTP ${response.status}.`,
        documents: [],
        isDegraded: true,
      };
    }

    const contentType = response.headers.get('content-type') || '';
    if (
      contentType &&
      !/text\/|application\/json|application\/xml|application\/xhtml/i.test(contentType)
    ) {
      return {
        content: `Unsupported content type (${contentType}) for text extraction.`,
        documents: [],
      };
    }

    const rawBody = await readBoundedText(response, WEB_FETCH_MAX_BYTES);
    const pageTitle = extractHtmlTitle(rawBody) || currentUrl.hostname;
    const cleanText = /json/i.test(contentType) ? rawBody.trim() : stripHtml(rawBody);
    const excerpt =
      cleanText.length > 4000 ? `${cleanText.slice(0, 4000)}…` : cleanText;

    if (!excerpt) {
      return {
        content: `Fetched ${currentUrl.toString()} but no readable text was found.`,
        documents: [],
      };
    }

    return {
      content: `Fetched webpage "${pageTitle}" (${currentUrl.hostname}).`,
      documents: [
        {
          type: 'document',
          title: pageTitle,
          context: 'Fetched Web Page',
          citations: { enabled: true },
          source: {
            type: 'text',
            media_type: 'text/plain',
            data: JSON.stringify({
              url: currentUrl.toString(),
              domain: currentUrl.hostname,
              en: excerpt,
            }),
          },
        },
      ],
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to fetch webpage.';
    return {
      content: `web_fetch could not retrieve the URL: ${msg}`,
      documents: [],
      isDegraded: true,
    };
  }
}

export async function runIslamicTool(
  name: string,
  args: Record<string, unknown>,
): Promise<ToolResult> {
  if (name === 'web_fetch') {
    const url = typeof args.url === 'string' ? args.url.trim() : '';
    if (!url) {
      return { content: 'Empty URL provided to web_fetch.', documents: [] };
    }
    return fetchWebPage(url);
  }

  const query = typeof args.query === 'string' ? args.query.trim() : '';
  if (!query) {
    return { content: 'Empty search query.', documents: [] };
  }

  switch (name) {
    case 'search_quran':
      return searchQuran(query);
    case 'search_hadith':
      return searchHadith(query);
    case 'search_tafsir_encyclopedia':
      return searchTafsir(query);
    case 'search_mawsuah':
      return searchMawsuah(query);
    case 'web_search':
      return searchWebLive(query);
    default:
      return { content: `Unknown tool: ${name}`, documents: [] };
  }
}
