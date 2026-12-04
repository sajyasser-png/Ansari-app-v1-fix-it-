import type { SuggestedTopic } from './types';

export const SURAH_NAMES = [
  'Al-Fatihah', 'Al-Baqarah', "Ali 'Imran", 'An-Nisa', "Al-Ma'idah",
  "Al-An'am", "Al-A'raf", 'Al-Anfal', 'At-Tawbah', 'Yunus',
  'Hud', 'Yusuf', "Ar-Ra'd", 'Ibrahim', 'Al-Hijr',
  'An-Nahl', 'Al-Isra', 'Al-Kahf', 'Maryam', 'Taha',
  'Al-Anbya', 'Al-Hajj', "Al-Mu'minun", 'An-Nur', 'Al-Furqan',
  "Ash-Shu'ara", 'An-Naml', 'Al-Qasas', "Al-'Ankabut", 'Ar-Rum',
  'Luqman', 'As-Sajdah', 'Al-Ahzab', 'Saba', 'Fatir',
  'Ya-Sin', 'As-Saffat', 'Sad', 'Az-Zumar', 'Ghafir',
  'Fussilat', 'Ash-Shuraa', 'Az-Zukhruf', 'Ad-Dukhan', 'Al-Jathiyah',
  'Al-Ahqaf', 'Muhammad', 'Al-Fath', 'Al-Hujurat', 'Qaf',
  'Adh-Dhariyat', 'At-Tur', 'An-Najm', 'Al-Qamar', 'Ar-Rahman',
  "Al-Waqi'ah", 'Al-Hadid', 'Al-Mujadila', 'Al-Hashr', 'Al-Mumtahanah',
  'As-Saf', "Al-Jumu'ah", 'Al-Munafiqun', 'At-Taghabun', 'At-Talaq',
  'At-Tahrim', 'Al-Mulk', 'Al-Qalam', 'Al-Haqqah', "Al-Ma'arij",
  'Nuh', 'Al-Jinn', 'Al-Muzzammil', 'Al-Muddaththir', 'Al-Qiyamah',
  'Al-Insan', 'Al-Mursalat', 'An-Naba', "An-Nazi'at", "'Abasa",
  'At-Takwir', 'Al-Infitar', 'Al-Mutaffifin', 'Al-Inshiqaq', 'Al-Buruj',
  'At-Tariq', "Al-A'la", 'Al-Ghashiyah', 'Al-Fajr', 'Al-Balad',
  'Ash-Shams', 'Al-Layl', 'Ad-Duhaa', 'Ash-Sharh', 'At-Tin',
  "Al-'Alaq", 'Al-Qadr', 'Al-Bayyinah', 'Az-Zalzalah', "Al-'Adiyat",
  "Al-Qari'ah", 'At-Takathur', "Al-'Asr", 'Al-Humazah', 'Al-Fil',
  'Quraysh', "Al-Ma'un", 'Al-Kawthar', 'Al-Kafirun', 'An-Nasr',
  'Al-Masad', 'Al-Ikhlas', 'Al-Falaq', 'An-Nas',
] as const;

export function surahName(n: number): string | undefined {
  return Number.isInteger(n) && n >= 1 && n <= SURAH_NAMES.length
    ? SURAH_NAMES[n - 1]
    : undefined;
}

/**
 * Find surah number (1-114) from a partial or full transliterated name.
 */
export function findSurahNumber(query: string): number | null {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/^surah?\s+/i, '')
      .replace(/['’`-]/g, '')
      .replace(/^al\s?|^an\s?|^as\s?|^ar\s?|^at\s?|^ad\s?|^az\s?|^ash\s?/i, '')
      .replace(/\s+/g, '')
      .trim();

  const target = norm(query);
  if (target.length < 3) return null;

  for (let i = 0; i < SURAH_NAMES.length; i++) {
    const candidate = norm(SURAH_NAMES[i]);
    if (candidate === target || target.includes(candidate) || candidate.includes(target)) {
      return i + 1;
    }
  }
  return null;
}

/**
 * Tabular (Kuwaiti) Islamic calendar Hijri year, ported from Ansari frontend.
 */
export function hijriYear(date: Date = new Date()): number {
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const day = date.getDate();

  const shift = Math.floor((month - 14) / 12);
  const jd =
    Math.floor((1461 * (year + 4800 + shift)) / 4) +
    Math.floor((367 * (month - 2 - 12 * shift)) / 12) -
    Math.floor((3 * Math.floor((year + 4900 + shift) / 100)) / 4) +
    day -
    32075;

  const elapsed = jd - 1948440 + 10632;
  const cycles = Math.floor((elapsed - 1) / 10631);
  let remainder = elapsed - 10631 * cycles + 354;
  const yearInCycle =
    Math.floor((10985 - remainder) / 5316) *
      Math.floor((50 * remainder) / 17719) +
    Math.floor(remainder / 5670) * Math.floor((43 * remainder) / 15238);
  remainder =
    remainder -
    Math.floor((30 - yearInCycle) / 15) *
      Math.floor((17719 * yearInCycle) / 50) -
    Math.floor(yearInCycle / 16) * Math.floor((15238 * yearInCycle) / 43) +
    29;

  return 30 * cycles + yearInCycle - 30;
}

export const SUGGESTED_TOPICS: SuggestedTopic[] = [
  {
    topic: 'To get you started',
    questions: [
      'How do I perform wudu correctly?',
      'Is investing in cryptocurrency permissible in Islam?',
      'What’s one small step I can take to strengthen my faith?',
    ],
  },
  {
    topic: "Qur'an",
    questions: [
      'What is the meaning of Surah Al-Fatihah?',
      'How should I begin memorising the Qur’an?',
    ],
  },
  {
    topic: 'Everyday life',
    questions: [
      'What does Islam say about kindness to parents?',
      'How do I give zakat, and who is eligible to receive it?',
    ],
  },
];
