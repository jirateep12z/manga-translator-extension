import {
  MAX_INCOMING_TITLE_LENGTH,
  MAX_INCOMING_URL_LENGTH,
  MAX_PAGE_CHAPTER_NUMBER_LENGTH,
  MAX_TITLE_CANDIDATE_LENGTH,
  MAX_TITLE_CANDIDATES
} from '../constants/series-detection';
import type { PageInfo } from '../types/page-info';
import {
  DetectChapterNumber,
  ExtractChapterNumber,
  type DetectedChapterNumber
} from './extract-chapter-number';
import { ExtractJsonLdNames } from './json-ld-names';
import { ExtractUrlSlugTitle } from './series-path-pattern';

export type PageSourceTexts = {
  hostname: string;
  href: string;
  pathname: string;
  json_ld_texts: string[];
  og_title: string | null;
  breadcrumb_texts: string[];
  h1_text: string | null;
  document_title: string;
};

export type LiveChapterNumbers = {
  live_number: string | null;
  title_number: string | null;
};

function NormalizeCandidates(raw_candidates: (string | null)[]): string[] {
  return raw_candidates
    .filter((candidate): candidate is string => candidate !== null)
    .map(candidate => candidate.replace(/\s+/g, ' ').trim())
    .filter(candidate => candidate !== '')
    .map(TruncateTitleCandidate);
}

function CollectTitleCandidates(
  source_texts: PageSourceTexts,
  json_ld_names: string[]
): string[] {
  const title_candidates = NormalizeCandidates([
    ...json_ld_names,
    source_texts.og_title,
    ...[...source_texts.breadcrumb_texts].reverse(),
    source_texts.h1_text,
    source_texts.document_title,
    ExtractUrlSlugTitle(source_texts.pathname)
  ]);

  return [...new Set(title_candidates)].slice(0, MAX_TITLE_CANDIDATES);
}

function ReadLiveChapterTexts(
  source_texts: PageSourceTexts
): (string | null)[] {
  return [
    source_texts.document_title,
    source_texts.h1_text,
    ...[...source_texts.breadcrumb_texts].reverse()
  ];
}

function CollectChapterNumberCandidates(
  source_texts: PageSourceTexts,
  json_ld_names: string[]
): string[] {
  return NormalizeCandidates([
    ...ReadLiveChapterTexts(source_texts),
    source_texts.og_title,
    ...json_ld_names,
    ExtractUrlSlugTitle(source_texts.pathname)
  ]);
}

function CapChapterNumber(chapter_number: string | null): string | null {
  return chapter_number !== null &&
    chapter_number.length <= MAX_PAGE_CHAPTER_NUMBER_LENGTH
    ? chapter_number
    : null;
}

function ReadCappedPathname(source_texts: PageSourceTexts): string {
  return source_texts.pathname.slice(0, MAX_INCOMING_URL_LENGTH);
}

/** Caps code points, and UTF-16 units like the background guard. */
function TruncateTitleCandidate(candidate: string): string {
  const code_points = Array.from(candidate).slice(
    0,
    MAX_TITLE_CANDIDATE_LENGTH
  );

  while (code_points.join('').length > MAX_INCOMING_TITLE_LENGTH) {
    code_points.pop();
  }

  return code_points.join('');
}

function CapPageUrl(href: string): string {
  if (href.length <= MAX_INCOMING_URL_LENGTH) return href;

  return href.split(/[?#]/)[0].slice(0, MAX_INCOMING_URL_LENGTH);
}

export function BuildPageChapterNumber(
  source_texts: PageSourceTexts
): DetectedChapterNumber {
  const detected = DetectChapterNumber(
    ReadCappedPathname(source_texts),
    CollectChapterNumberCandidates(
      source_texts,
      ExtractJsonLdNames(source_texts.json_ld_texts)
    )
  );

  return {
    ...detected,
    chapter_number: CapChapterNumber(detected.chapter_number)
  };
}

export function BuildPageInfo(source_texts: PageSourceTexts): PageInfo {
  const pathname = ReadCappedPathname(source_texts);
  const json_ld_names = ExtractJsonLdNames(source_texts.json_ld_texts);

  return {
    hostname: source_texts.hostname.toLowerCase(),
    url: CapPageUrl(source_texts.href),
    pathname,
    title_candidates: CollectTitleCandidates(source_texts, json_ld_names),
    chapter_number: BuildPageChapterNumber(source_texts).chapter_number
  };
}

export function BuildLiveChapterNumbers(
  source_texts: PageSourceTexts
): LiveChapterNumbers {
  const ReadNumber = (texts: (string | null)[]): string | null =>
    CapChapterNumber(
      ExtractChapterNumber(
        ReadCappedPathname(source_texts),
        NormalizeCandidates(texts)
      )
    );

  return {
    live_number: ReadNumber(ReadLiveChapterTexts(source_texts)),
    title_number: ReadNumber([source_texts.document_title])
  };
}
