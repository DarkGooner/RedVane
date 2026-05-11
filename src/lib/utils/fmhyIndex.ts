/**
 * fmhyIndex.ts — TypeScript FMHY Wiki Search
 *
 * Reads pre-cached FMHY wiki markdown files (maintained by fmhy/fmhy_search.py)
 * and performs keyword-based search against them.
 *
 * The Python script handles downloading and caching (TTL = 1 day).
 * This module only reads the cached files and performs search.
 */

import { readFileSync, readdirSync, existsSync } from 'fs';
import path from 'path';

// ── Config ──

const CACHE_DIR = path.resolve(process.cwd(), 'fmhy', '.fmhy_cache');

interface FMHYSearchResult {
  line: string;
  category: string;
  url: string;
  cleanText: string;
}

interface FMHYSearchOutput {
  results: FMHYSearchResult[];
  sections: string[];
  count: number;
}

// ── Wiki chunk definitions (mirrors fmhy_search.py) ──

const WIKI_CHUNKS: { fileName: string; icon: string }[] = [
  { fileName: 'video.md', icon: '📺' },
  { fileName: 'ai.md', icon: '🤖' },
  { fileName: 'mobile.md', icon: '📱' },
  { fileName: 'audio.md', icon: '🎵' },
  { fileName: 'downloading.md', icon: '💾' },
  { fileName: 'educational.md', icon: '🧠' },
  { fileName: 'gaming.md', icon: '🎮' },
  { fileName: 'privacy.md', icon: '📛' },
  { fileName: 'system-tools.md', icon: '💻' },
  { fileName: 'file-tools.md', icon: '🗃️' },
  { fileName: 'internet-tools.md', icon: '🔗' },
  { fileName: 'social-media-tools.md', icon: '💬' },
  { fileName: 'text-tools.md', icon: '📝' },
  { fileName: 'video-tools.md', icon: '📼' },
  { fileName: 'misc.md', icon: '📂' },
  { fileName: 'reading.md', icon: '📗' },
  { fileName: 'torrenting.md', icon: '🌀' },
  { fileName: 'img-tools.md', icon: '📷' },
  { fileName: 'gaming-tools.md', icon: '👾' },
  { fileName: 'linux-macos.md', icon: '🐧🍏' },
  { fileName: 'developer-tools.md', icon: '🖥️' },
  { fileName: 'non-english.md', icon: '🌏' },
  { fileName: 'storage.md', icon: '🗄️' },
  { fileName: 'base64.md', icon: '🔑' },
  { fileName: 'NSFWPiracy.md', icon: '🌶' },
];

// ── In-memory index ──

let _wikiLines: string[] | null = null;
let _loadedAt: number = 0;
const INDEX_TTL_MS = 30 * 60 * 1000; // Re-read files every 30 min in-process

function readCachedFile(fileName: string): string {
  const filePath = path.join(CACHE_DIR, fileName);
  if (!existsSync(filePath)) return '';
  return readFileSync(filePath, 'utf-8');
}

/**
 * Process standard wiki markdown into searchable lines with category pretext.
 * Mirrors addPretext() from fmhy_search.py.
 */
function processWikiChunk(content: string, icon: string, fileName: string): string[] {
  const baseURL = 'https://fmhy.net/';
  const subURL = fileName.replace('.md', '').toLowerCase();
  const isStorage = subURL === 'storage';
  const isNonEnglish = subURL === 'non-english';

  const lines = content.split('\n');
  const modifiedLines: string[] = [];
  let currMdSubheading = '';
  let currSubCat = '';
  let currSubSubCat = '';

  for (const line of lines) {
    if (line.startsWith('#')) {
      if (!isStorage) {
        if (line.startsWith('# ►')) {
          currMdSubheading = '#' + line.replace('# ►', '').trim().replace(/ \/ /g, '-').replace(/ /g, '-').toLowerCase();
          currSubCat = '/ ' + line.replace('# ►', '').trim() + ' ';
          currSubSubCat = '';
        } else if (line.startsWith('## ▷')) {
          if (!isNonEnglish) {
            currMdSubheading = '#' + line.replace('## ▷', '').trim().replace(/ \/ /g, '-').replace(/ /g, '-').toLowerCase();
          }
          currSubSubCat = '/ ' + line.replace('## ▷', '').trim() + ' ';
        }
      } else {
        if (line.startsWith('## ')) {
          currMdSubheading = '#' + line.replace('## ', '').trim().replace(/ \/ /g, '-').replace(/ /g, '-').toLowerCase();
          currSubCat = '/ ' + line.replace('## ', '').trim() + ' ';
          currSubSubCat = '';
        } else if (line.startsWith('### ')) {
          currMdSubheading = '#' + line.replace('### ', '').trim().replace(/ \/ /g, '-').replace(/ /g, '-').toLowerCase();
          currSubSubCat = '/ ' + line.replace('### ', '').trim() + ' ';
        }
      }

      if (currSubCat.includes('http')) currSubCat = '';
      if (currSubSubCat.includes('http')) currSubSubCat = '';
    } else if (/[a-zA-Z]/.test(line)) {
      const preText = `[${icon}${currSubCat}${currSubSubCat}](${baseURL}${subURL}${currMdSubheading}) ► `;
      let cleanLine = line;
      if (cleanLine.startsWith('* ')) cleanLine = cleanLine.slice(2);
      modifiedLines.push(preText + cleanLine);
    }
  }

  return modifiedLines;
}

/**
 * Process NSFWPiracy (from fluffle.cc HTML→MD conversion).
 * These lines don't follow the standard heading format, so we do simpler processing.
 */
function processNSFWChunk(content: string, icon: string): string[] {
  const lines = content.split('\n');
  const modifiedLines: string[] = [];
  let currSection = '';

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    if (trimmed.startsWith('## ')) {
      currSection = trimmed.replace('## ', '').trim();
    } else if (trimmed.startsWith('### ')) {
      currSection = trimmed.replace('### ', '').trim();
    } else if (/[a-zA-Z]/.test(trimmed) && !trimmed.startsWith('setTimeout') && !trimmed.startsWith('function') && !trimmed.startsWith('var ')) {
      let cleanLine = trimmed;
      if (cleanLine.startsWith('* ')) cleanLine = cleanLine.slice(2);
      // Skip navigation / boilerplate lines
      if (cleanLine.startsWith('[new]') || cleanLine.startsWith('[login]') || cleanLine.startsWith('[register]') || cleanLine.startsWith('[Edit]')) continue;
      if (cleanLine.includes('generate_toc') || cleanLine.includes('init_dropdowns') || cleanLine.includes('check_login') || cleanLine.includes('__CF$')) continue;
      if (cleanLine.startsWith('Pub:') || cleanLine.startsWith('---')) continue;

      const prefix = currSection ? `[${icon} / ${currSection}](https://fmhy.net/nsfwpiracy) ► ` : `[${icon}](https://fmhy.net/nsfwpiracy) ► `;
      modifiedLines.push(prefix + cleanLine);
    }
  }

  return modifiedLines;
}

/**
 * Process base64 section. Mirrors extract_base64_sections() from fmhy_search.py.
 */
function processBase64Chunk(content: string): string[] {
  const sections = content.split('***');
  const formattedSections: string[] = [];

  for (const section of sections) {
    let formatted = section.trim();
    if (!formatted) continue;

    // Remove empty lines
    formatted = formatted.split('\n').filter(l => l.trim()).join('\n');
    // Remove heading markers
    formatted = formatted.replace(/#### /g, '');
    // Collapse newlines
    formatted = formatted.replace(/\n\n/g, ' - ').replace(/\n/g, ', ');

    // Decode base64 in backticks
    formatted = formatted.replace(/`([^`]+)`/g, (_match, encoded: string) => {
      try {
        // Fix padding
        const padded = encoded + '='.repeat((4 - (encoded.length % 4)) % 4);
        return Buffer.from(padded, 'base64').toString('utf-8');
      } catch {
        return encoded;
      }
    });

    formattedSections.push('[🔑Base64](https://rentry.co/FMHYBase64) ► ' + formatted);
  }

  return formattedSections;
}

/**
 * Load all wiki lines into memory. Reads from the Python-managed cache.
 */
function loadAllLines(): string[] {
  if (_wikiLines && (Date.now() - _loadedAt) < INDEX_TTL_MS) {
    return _wikiLines;
  }

  if (!existsSync(CACHE_DIR)) {
    console.warn(`[FMHY] Cache directory not found: ${CACHE_DIR}. Run fmhy/fmhy_search.py first.`);
    _wikiLines = [];
    _loadedAt = Date.now();
    return _wikiLines;
  }

  const allLines: string[] = [];

  for (const chunk of WIKI_CHUNKS) {
    const content = readCachedFile(chunk.fileName);
    if (!content || content.length < 10) continue;

    let lines: string[];
    if (chunk.fileName === 'base64.md') {
      lines = processBase64Chunk(content);
    } else if (chunk.fileName === 'NSFWPiracy.md') {
      lines = processNSFWChunk(content, chunk.icon);
    } else {
      lines = processWikiChunk(content, chunk.icon, chunk.fileName);
    }
    allLines.push(...lines);
  }

  _wikiLines = allLines;
  _loadedAt = Date.now();
  console.log(`[FMHY] Loaded ${allLines.length} wiki lines from cache.`);
  return allLines;
}

// ── Search helpers (mirrors fmhy_search.py) ──

const STOP_WORDS = new Set([
  'best',
  'top',
  'free',
  'sites',
  'site',
  'links',
  'link',
  'for',
  'the',
  'a',
  'an',
  'and',
  'or',
  'where',
  'to',
  'can',
  'i',
  'download',
  'streaming',
  'watch',
  'find',
  'list',
  'of',
  'in',
  '2024',
  '2025',
]);

function getWordSet(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[\[\]]/g, ' ')
    .split(/[\s\-_\/]+/)
    .filter((w) => w.length > 0);
}

function normalizeQuery(query: string): string[] {
  return query
    .toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOP_WORDS.has(w));
}

function checkWordForWordMatch(line: string, query: string): boolean {
  const lineWords = getWordSet(line);
  const queryWords = normalizeQuery(query);
  if (queryWords.length === 0) return line.toLowerCase().includes(query.toLowerCase());
  return queryWords.every((qw) => lineWords.includes(qw));
}

function getLinesThatContainAllWords(lines: string[], query: string): string[] {
  const words = normalizeQuery(query);
  if (words.length === 0) {
    const qLower = query.toLowerCase();
    return lines.filter((l) => l.toLowerCase().includes(qLower));
  }

  return lines.filter((line) => {
    const lineLower = line
      .replace('https://www.reddit.com/r/FREEMEDIAHECKYEAH/wiki/', '/')
      .replace('https://fmhy.net/', '/')
      .toLowerCase();
    return words.every((word) => {
      if (lineLower.includes(word)) return true;
      // Simple plural/singular check
      if (word.endsWith('s') && lineLower.includes(word.slice(0, -1))) return true;
      if (!word.endsWith('s') && lineLower.includes(word + 's')) return true;
      return false;
    });
  });
}

function getOnlyFullWordMatches(lines: string[], query: string): string[] {
  return lines.filter(line => checkWordForWordMatch(line, query));
}

function moveBetterMatchesToFront(lines: string[], query: string): string[] {
  const bumped: string[] = [];
  const notBumped: string[] = [];
  for (const line of lines) {
    if (checkWordForWordMatch(line, query)) {
      bumped.push(line);
    } else {
      notBumped.push(line);
    }
  }
  return [...bumped, ...notBumped];
}

function filterLines(lines: string[], query: string): string[] {
  if (query.length <= 2 || (query === query.toUpperCase() && query.length <= 5)) {
    return getOnlyFullWordMatches(lines, query);
  }
  return getLinesThatContainAllWords(lines, query);
}

function extractUrl(line: string): string {
  const match = line.match(/\]\((https?:\/\/[^)]+)\)/);
  return match ? match[1] : 'https://fmhy.net/';
}

function extractCategory(line: string): string {
  const match = line.match(/^\[([^\]]+)\]/);
  return match ? match[1] : 'FMHY';
}

function cleanMarkdownLine(line: string): string {
  return line.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
}

// ── Public API ──

/**
 * Search the FMHY wiki. Returns structured results for the search pipeline.
 */
export function searchFMHY(query: string, maxResults: number = 30): FMHYSearchOutput {
  query = query.trim();
  if (!query) return { results: [], sections: [], count: 0 };

  const allLines = loadAllLines();
  let found = filterLines(allLines, query);

  // If too many results, restrict to full word matches
  if (found.length > 300) {
    found = getOnlyFullWordMatches(found, query);
  }

  found = moveBetterMatchesToFront(found, query);

  // Separate section titles from content lines
  const sections: string[] = [];
  const contentLines: string[] = [];

  for (const line of found) {
    if (line.startsWith('#')) {
      sections.push(line);
    } else {
      contentLines.push(line);
    }
  }

  const results: FMHYSearchResult[] = contentLines.slice(0, maxResults).map(line => ({
    line,
    category: extractCategory(line),
    url: extractUrl(line),
    cleanText: cleanMarkdownLine(line),
  }));

  return {
    results,
    sections,
    count: contentLines.length,
  };
}

/**
 * Multi-query FMHY search — searches multiple queries and deduplicates results.
 * Useful when the researcher generates multiple related queries.
 */
export function searchFMHYMulti(queries: string[], maxResults: number = 30): FMHYSearchOutput {
  const seenLines = new Set<string>();
  const allResults: FMHYSearchResult[] = [];
  const allSections: string[] = [];
  let totalCount = 0;

  for (const query of queries) {
    const result = searchFMHY(query, maxResults);
    totalCount += result.count;

    for (const r of result.results) {
      if (!seenLines.has(r.line)) {
        seenLines.add(r.line);
        allResults.push(r);
      }
    }

    for (const s of result.sections) {
      if (!allSections.includes(s)) {
        allSections.push(s);
      }
    }
  }

  return {
    results: allResults.slice(0, maxResults),
    sections: allSections,
    count: totalCount,
  };
}
