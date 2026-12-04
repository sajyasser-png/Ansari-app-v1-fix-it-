import type { Citation, DocumentBlock, SourceType } from './types';
import { surahName } from './surah-names';

const SUPERSCRIPTS: Record<string, string> = {
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
};

export function toSuperscript(n: number): string {
  return String(n)
    .split('')
    .map((ch) => SUPERSCRIPTS[ch] ?? ch)
    .join('');
}

export function sourceKindLabel(kind: SourceType): string {
  switch (kind) {
    case 'quran':
      return "QUR'AN";
    case 'hadith':
      return 'HADITH';
    case 'tafsir':
      return 'TAFSIR';
    case 'mawsuah':
      return 'JURISPRUDENCE';
    case 'web':
      return 'WEB SOURCE';
    default:
      return 'SOURCE';
  }
}

/**
 * Matches a trailing "**Citations**:" or "## Citations" section heading to the end of content.
 */
export const CITATIONS_SECTION =
  /^[ \t]*(?:#{1,6}[ \t]*)?(?:\*\*|__)?[ \t]*citations[ \t]*:?[ \t]*(?:\*\*|__)?[ \t]*:?[ \t]*$[\s\S]*/im;

export const LK_ID = /\bLK id[ \t]*:?[ \t]*([A-Za-z0-9_-]+)/i;
const ID_PATTERN = LK_ID.source.replace('(', '(?:');
const SEP = '[ \\t]*[,;][ \\t]*';
const LK_ID_BRACKETED = new RegExp(
  `[ \\t]*[(\\[][ \\t]*${ID_PATTERN}(?:${SEP}${ID_PATTERN})*[ \\t]*[)\\]]`,
  'gi',
);
const LK_ID_LOOSE = new RegExp(
  `[ \\t]*[,;—–][ \\t]*${ID_PATTERN}|(?<=[(\\[])[ \\t]*${ID_PATTERN}${SEP}|[ \\t]*${ID_PATTERN}`,
  'gi',
);

const PENDING_MARKER = / ?\[\d*$/;
const PENDING_LK_ID =
  /[ \t]*[(\[,;—–]?[ \t]*\bL(?:K(?:[ \t]+(?:i(?:d(?:[ \t]*:?[ \t]*[A-Za-z0-9_-]*)?)?)?)?)?$/i;
const PENDING_HEADING =
  /(^|\n)[ \t]*(?:#{1,6}[ \t]*)?[*_]{0,2}[ \t]*(?:c(?:i(?:t(?:a(?:t(?:i(?:o(?:n(?:s)?)?)?)?)?)?)?)?)?[ \t]*:?[ \t]*[*_]{0,2}[ \t]*:?$/i;

export function stripInlineCitationMetadata(body: string): string {
  return body.replace(LK_ID_BRACKETED, '').replace(LK_ID_LOOSE, '');
}

export function stripStreamingCitations(raw: string): string {
  const withoutPending = raw.replace(PENDING_LK_ID, '');
  const match = CITATIONS_SECTION.exec(withoutPending);
  const body = match ? withoutPending.slice(0, match.index).trimEnd() : withoutPending;
  return stripInlineCitationMetadata(body)
    .replace(PENDING_MARKER, '')
    .replace(PENDING_HEADING, '$1')
    .trimEnd();
}

export function isMostlyArabic(text: string): boolean {
  const arabic = (text.match(/[\u0600-\u06FF]/g) || []).length;
  const latin = (text.match(/[A-Za-z]/g) || []).length;
  return arabic > latin && arabic > 8;
}

function parseJson(data: string): Record<string, unknown> | null {
  try {
    const val = JSON.parse(data);
    return val && typeof val === 'object' && !Array.isArray(val)
      ? (val as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function asStr(v: unknown): string | undefined {
  if (typeof v === 'string' && v.trim() !== '') return v.trim();
  if (typeof v === 'number') return String(v);
  return undefined;
}

function isSafeHttpUrl(url?: string): string | undefined {
  if (!url) return undefined;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

function classifyDocument(doc: DocumentBlock): SourceType {
  const hint = `${doc.context ?? ''} ${doc.title}`;
  if (/holy quran/i.test(doc.context ?? '') || /^Quran \d/i.test(doc.title)) {
    return 'quran';
  }
  if (/hadith/i.test(doc.context ?? '') || /\(LK id [^)]+\)/i.test(doc.title)) {
    return 'hadith';
  }
  if (/tafsir/i.test(hint)) return 'tafsir';
  if (/jurisprudence|mawsuah|fiqh/i.test(hint)) return 'mawsuah';
  if (/web search|fetched web page|url context/i.test(doc.context ?? '')) return 'web';
  return 'other';
}

function splitChapter(data: string): { chapter?: string; text: string } {
  const m = /^Chapter: ([^\n]*)\n\n([\s\S]*)$/.exec(data);
  return m ? { chapter: m[1].trim() || undefined, text: m[2] } : { text: data };
}

function parseGrades(raw?: string): string[] | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const parts = trimmed
    .split(/\n|(?=\b\d{1,2}[:.)]\s)/)
    .map((s) => s.replace(/^\d{1,2}[:.)]\s*/, '').trim())
    .filter(Boolean);
  return parts.length > 0 ? parts : [trimmed];
}

function documentToCitation(doc: DocumentBlock, marker: number): Citation {
  const sourceType = classifyDocument(doc);
  const json = parseJson(doc.source.data);

  if (sourceType === 'quran') {
    const verseMatch = /^Quran (\d{1,3}):(\d{1,3})$/i.exec(doc.title);
    const surahNum = verseMatch ? Number(verseMatch[1]) : undefined;
    const ayahNum = verseMatch ? Number(verseMatch[2]) : undefined;
    const sName = surahNum ? surahName(surahNum) : undefined;
    const reference =
      surahNum && ayahNum
        ? sName
          ? `Surah ${sName} · ${surahNum}:${ayahNum}`
          : `Qur'an ${surahNum}:${ayahNum}`
        : doc.title;

    return {
      marker,
      sourceType: 'quran',
      reference,
      title: 'The Holy Qur’an (Saheeh International)',
      arabicText: asStr(json?.ar),
      englishText: asStr(json?.en) ?? (!json ? doc.source.data : undefined),
      externalUrl:
        surahNum && ayahNum ? `https://quran.com/${surahNum}/${ayahNum}` : undefined,
      externalLabel: 'Read on Quran.com',
    };
  }

  if (sourceType === 'hadith') {
    const lkMatch = /\(LK id ([^)\s]+)\)/i.exec(doc.title);
    const lkId = asStr(json?.lk_id) ?? lkMatch?.[1];
    const cleanTitle = doc.title.replace(/\s*\(LK id [^)]+\)/i, '').trim();
    const collection = asStr(json?.collection) ?? cleanTitle;
    const grades = parseGrades(asStr(json?.grade_en) ?? asStr(json?.grade));
    const url = asStr(json?.url);

    return {
      marker,
      sourceType: 'hadith',
      reference: cleanTitle || collection,
      title: asStr(json?.book) || doc.context || 'Prophetic Tradition',
      arabicText: asStr(json?.ar),
      englishText: asStr(json?.en) ?? (!json ? doc.source.data : undefined),
      grades,
      lkId,
      externalUrl: url || `https://sunnah.com/search?q=${encodeURIComponent(cleanTitle)}`,
      externalLabel: 'Verify on Sunnah.com',
    };
  }

  if (sourceType === 'tafsir' || sourceType === 'mawsuah') {
    const { chapter, text } = splitChapter(doc.source.data);
    const isArabic = isMostlyArabic(text);
    const arabicFromJson = asStr(json?.ar);
    const englishFromJson = asStr(json?.en);
    const ayahRef = asStr(json?.ayah);

    return {
      marker,
      sourceType,
      reference: doc.title,
      title:
        sourceType === 'tafsir'
          ? 'Tafsir Ibn Kathir · Qur’anic Exegesis'
          : 'Al-Mawsuah Al-Fiqhiyyah · Encyclopedia of Islamic Jurisprudence',
      chapter: chapter ?? asStr(json?.chapter),
      arabicText: arabicFromJson ?? (isArabic ? text : undefined),
      englishText: englishFromJson ?? (!isArabic ? text : undefined),
      externalUrl:
        sourceType === 'tafsir' && ayahRef
          ? `https://quran.com/${ayahRef.replace(':', '/')}/tafsirs/en-tafisr-ibn-kathir`
          : undefined,
      externalLabel: sourceType === 'tafsir' && ayahRef ? 'Read Tafsir on Quran.com' : undefined,
    };
  }

  if (sourceType === 'web') {
    const safeUrl = isSafeHttpUrl(asStr(json?.url));
    const domain = asStr(json?.domain) ?? (safeUrl ? new URL(safeUrl).hostname : undefined);
    const snippet = asStr(json?.en) ?? asStr(json?.excerpt) ?? (!json ? doc.source.data : undefined);
    const arabicSnippet = snippet && isMostlyArabic(snippet) ? snippet : undefined;

    return {
      marker,
      sourceType: 'web',
      reference: doc.title,
      title: domain ? `${doc.context || 'Web Source'} · ${domain}` : doc.context || 'Web Source',
      arabicText: arabicSnippet,
      englishText: arabicSnippet ? undefined : snippet,
      externalUrl: safeUrl,
      externalLabel: domain ? `Visit ${domain}` : 'Open webpage',
    };
  }

  return {
    marker,
    sourceType: 'other',
    reference: doc.title,
    title: doc.context ?? 'Reference',
    englishText: doc.source.data,
  };
}

/**
 * Parse trailing "**Citations**:" entries written by the model, e.g.:
 * [1] Quran 2:255
 * [2] Sahih al-Bukhari ... (LK id 1_1_1_1)
 */
function parseModelCitationEntries(citationsBlock: string): Map<number, string> {
  const map = new Map<number, string>();
  const lines = citationsBlock.split('\n');
  let currentNum: number | null = null;
  let buffer: string[] = [];

  for (const line of lines) {
    const m = /^\s*\[(\d+)\]\s*(.*)$/.exec(line);
    if (m) {
      if (currentNum !== null) {
        map.set(currentNum, buffer.join('\n').trim());
      }
      currentNum = Number(m[1]);
      buffer = [m[2]];
    } else if (currentNum !== null) {
      buffer.push(line);
    }
  }
  if (currentNum !== null) {
    map.set(currentNum, buffer.join('\n').trim());
  }
  return map;
}

function matchEntryToDocIndex(entryText: string, docs: DocumentBlock[]): number | null {
  const lower = entryText.toLowerCase();

  // 1. Exact LK id match for hadith
  const lk = LK_ID.exec(entryText);
  if (lk) {
    const id = lk[1].toLowerCase();
    const idx = docs.findIndex((d) => {
      if (d.title.toLowerCase().includes(id)) return true;
      const parsed = parseJson(d.source.data);
      return asStr(parsed?.lk_id)?.toLowerCase() === id;
    });
    if (idx !== -1) return idx;
  }

  // 2. Quran surah:ayah match
  const verse = /(\d{1,3}):(\d{1,3})/.exec(entryText);
  if (verse) {
    const ref = `${Number(verse[1])}:${Number(verse[2])}`;
    const idx = docs.findIndex(
      (d) =>
        d.title.includes(ref) &&
        (classifyDocument(d) === 'quran' || /tafsir/i.test(lower) === (classifyDocument(d) === 'tafsir')),
    );
    if (idx !== -1) return idx;
    const anyVerseIdx = docs.findIndex((d) => d.title.includes(ref));
    if (anyVerseIdx !== -1) return anyVerseIdx;
  }

  // 3. Volume + Page match for Tafsir / Mawsuah
  const vol = /vol(?:ume)?\.?\s*(\d+)/i.exec(entryText);
  const page = /p(?:age|\.)?\s*(\d+)/i.exec(entryText);
  if (vol && page) {
    const idx = docs.findIndex(
      (d) =>
        new RegExp(`Volume\\s*${vol[1]}\\b`, 'i').test(d.title) &&
        new RegExp(`Page\\s*${page[1]}\\b`, 'i').test(d.title),
    );
    if (idx !== -1) return idx;
  }

  // 4. Title substring match
  const firstLine = entryText.split('\n')[0].toLowerCase();
  const idx = docs.findIndex((d) => {
    const cleanDocTitle = d.title.replace(/\s*\(LK id [^)]+\)/i, '').toLowerCase();
    return cleanDocTitle.length > 4 && (firstLine.includes(cleanDocTitle) || cleanDocTitle.includes(firstLine));
  });
  return idx !== -1 ? idx : null;
}

/**
 * Resolve an assistant message's markdown body and retrieved citable documents into:
 * - `body`: clean markdown with `[N]` markers normalized to 1..K matching `citations`
 * - `citations`: ordered `Citation[]` ready for FootnoteGroup & SourceFolio
 */
export function resolveAnswerCitations(
  rawContent: string,
  documents: DocumentBlock[] = [],
): { body: string; citations: Citation[] } {
  const citableDocs = documents.filter((d) => d.citations?.enabled === true);
  const sectionMatch = CITATIONS_SECTION.exec(rawContent);
  const rawBody = sectionMatch
    ? rawContent.slice(0, sectionMatch.index).trimEnd()
    : rawContent;
  const citationsBlock = sectionMatch ? sectionMatch[0] : '';

  const cleanedBody = stripInlineCitationMetadata(rawBody);

  if (citableDocs.length === 0) {
    // Strip unbacked [N] markers when no sources were retrieved
    return {
      body: cleanedBody.replace(/ ?\[\d+\]/g, ''),
      citations: [],
    };
  }

  const modelEntries = parseModelCitationEntries(citationsBlock);
  const oldToNewMarker = new Map<number, number>();
  const usedDocIndices = new Map<number, number>(); // docIndex -> assigned marker
  const citations: Citation[] = [];

  const assignDoc = (docIdx: number): number => {
    const existing = usedDocIndices.get(docIdx);
    if (existing !== undefined) return existing;
    const marker = citations.length + 1;
    usedDocIndices.set(docIdx, marker);
    citations.push(documentToCitation(citableDocs[docIdx], marker));
    return marker;
  };

  // Map every model citation entry [N] to a retrieved document when possible
  for (const [oldNum, entryText] of modelEntries.entries()) {
    const docIdx = matchEntryToDocIndex(entryText, citableDocs);
    if (docIdx !== null) {
      oldToNewMarker.set(oldNum, assignDoc(docIdx));
    }
  }

  // Rewrite inline [N] markers in body
  const rewrittenBody = cleanedBody.replace(/\[(\d+)\]/g, (_, numStr: string) => {
    const oldNum = Number(numStr);
    const mapped = oldToNewMarker.get(oldNum);
    if (mapped !== undefined) {
      return `[${mapped}]`;
    }
    // If model cited [1]..[M] directly matching doc order without a Citations block
    if (modelEntries.size === 0 && oldNum >= 1 && oldNum <= citableDocs.length) {
      const assigned = assignDoc(oldNum - 1);
      return `[${assigned}]`;
    }
    return '';
  });

  // Also include any remaining retrieved citable documents in the folio deck so
  // readers can inspect every primary source consulted for the answer.
  for (let i = 0; i < citableDocs.length; i++) {
    if (!usedDocIndices.has(i) && citations.length < 10) {
      assignDoc(i);
    }
  }

  return {
    body: rewrittenBody.replace(/[ \t]{2,}/g, ' ').trim(),
    citations,
  };
}
