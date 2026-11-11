import { NormalizeText } from '@/lib/normalize-text';
import { TITLE_CUT_PATTERNS } from '../constants/chapter-patterns';
import { TITLE_NOISE_WORDS } from '../constants/series-detection';

const BRACKET_GROUP_PATTERN = /[[(【]([^\])】]{0,40})[\])】]/g;
const BRACKET_TOKEN_SEPARATOR_PATTERN = /[\s/,_-]+/;
const LANGUAGE_TAG_PATTERN = /^[a-z]{2}$/;
const HASH_CHAPTER_BRACKET_CONTENT_PATTERN = /^#\d+(?:\.\d+)?$/;
const SECTION_SEPARATOR_PATTERN = /\s*[|•]\s*/;
const SUBTITLE_SEPARATOR_PATTERN = /\s+[-–—~]\s+/;
const PAGE_NUMBER_PATTERN = /^\d+(?:\s*\/\s*\d+)?$/;
const TOKEN_EDGE_PUNCTUATION_PATTERN = /^[\p{P}\p{S}]+|[\p{P}\p{S}]+$/gu;
const FRAGMENT_EDGE_PATTERN = /^[\s\-–—|:•~,.]+|[\s\-–—|:•~,.]+$/g;

function IsBracketNoiseToken(token: string): boolean {
  return TITLE_NOISE_WORDS.has(token) || LANGUAGE_TAG_PATTERN.test(token);
}

function RemoveNoiseBrackets(text: string): string {
  return text.replace(BRACKET_GROUP_PATTERN, (group, content: string) => {
    if (HASH_CHAPTER_BRACKET_CONTENT_PATTERN.test(content.trim())) return ' ';

    const tokens = content
      .split(BRACKET_TOKEN_SEPARATOR_PATTERN)
      .filter(token => token !== '')
      .map(token => token.toLowerCase());

    return tokens.every(IsBracketNoiseToken) ? ' ' : group;
  });
}

function IsNoiseWord(token: string): boolean {
  return TITLE_NOISE_WORDS.has(
    token.toLowerCase().replace(TOKEN_EDGE_PUNCTUATION_PATTERN, '')
  );
}

type TitleFragment = {
  cleaned_text: string;
  is_meaningful: boolean;
  has_chapter_marker: boolean;
};

function FindChapterMarkerIndex(fragment: string): number | null {
  let marker_index: number | null = null;

  for (const pattern of TITLE_CUT_PATTERNS) {
    const match = pattern.exec(fragment);

    if (match && (marker_index === null || match.index < marker_index)) {
      marker_index = match.index;
    }
  }

  return marker_index;
}

function CutAtChapterMarker(fragment: string): string {
  return fragment.slice(0, FindChapterMarkerIndex(fragment) ?? fragment.length);
}

function CleanFragment(fragment: string): string {
  return CutAtChapterMarker(fragment)
    .split(/\s+/)
    .filter(token => token !== '' && !IsNoiseWord(token))
    .join(' ')
    .replace(FRAGMENT_EDGE_PATTERN, '');
}

function CreateSiteKeys(hostname: string): Set<string> {
  const labels = hostname
    .toLowerCase()
    .replace(/^www\./, '')
    .split('.')
    .filter(label => label !== '');

  return new Set([...labels, labels.join(''), labels.slice(0, -1).join('')]);
}

function ReadTitleFragment(
  raw_fragment: string,
  site_keys: ReadonlySet<string>
): TitleFragment {
  const cleaned_text = CleanFragment(raw_fragment);

  return {
    cleaned_text,
    is_meaningful:
      cleaned_text !== '' &&
      !site_keys.has(NormalizeText(cleaned_text).replace(/\s+/g, '')),
    has_chapter_marker: FindChapterMarkerIndex(raw_fragment) !== null
  };
}

function ReadPrimarySectionFragments(
  raw_title: string,
  hostname: string
): TitleFragment[] {
  const text = raw_title.normalize('NFKC').replace(/\s+/g, ' ').trim();

  if (text === '') return [];

  const site_keys = CreateSiteKeys(hostname);
  const titled_sections = RemoveNoiseBrackets(text)
    .split(SECTION_SEPARATOR_PATTERN)
    .map(section =>
      section
        .split(SUBTITLE_SEPARATOR_PATTERN)
        .map(raw_fragment => ReadTitleFragment(raw_fragment, site_keys))
    )
    .filter(fragments => fragments.some(fragment => fragment.is_meaningful));

  return (
    titled_sections.find(fragments => !IsPageNumberSection(fragments)) ??
    titled_sections[0] ??
    []
  );
}

function IsPageNumberSection(fragments: TitleFragment[]): boolean {
  return (
    !fragments.some(fragment => fragment.has_chapter_marker) &&
    fragments
      .filter(fragment => fragment.is_meaningful)
      .every(fragment => PAGE_NUMBER_PATTERN.test(fragment.cleaned_text))
  );
}

function CleanPrimarySectionFragments(
  raw_title: string,
  hostname: string
): string[] {
  return ReadPrimarySectionFragments(raw_title, hostname)
    .filter(fragment => fragment.is_meaningful)
    .map(fragment => fragment.cleaned_text);
}

function ListSeriesNameFragments(
  raw_title: string,
  hostname: string
): string[] {
  const series_name_fragments: string[] = [];

  for (const fragment of ReadPrimarySectionFragments(raw_title, hostname)) {
    if (fragment.is_meaningful) {
      series_name_fragments.push(fragment.cleaned_text);
    }

    if (fragment.has_chapter_marker && series_name_fragments.length > 0) {
      break;
    }
  }

  return series_name_fragments;
}

export function CleanTitle(raw_title: string, hostname: string): string {
  return CleanPrimarySectionFragments(raw_title, hostname)[0] ?? '';
}

export function FindExactMatchTitle(
  title_candidates: string[],
  hostname: string
): string | null {
  for (const title_candidate of title_candidates) {
    const fragments = ListSeriesNameFragments(title_candidate, hostname);

    if (fragments.length === 0) continue;

    return fragments.length === 1 ? fragments[0] : null;
  }

  return null;
}

export function CleanTitleCandidates(
  title_candidates: string[],
  hostname: string
): string[] {
  const seen_titles = new Set<string>();
  const cleaned_titles: string[] = [];

  for (const title_candidate of title_candidates) {
    const cleaned_title = CleanTitle(title_candidate, hostname);
    const normalized_title = NormalizeText(cleaned_title);

    if (cleaned_title === '' || seen_titles.has(normalized_title)) continue;
    seen_titles.add(normalized_title);
    cleaned_titles.push(cleaned_title);
  }

  return cleaned_titles;
}
