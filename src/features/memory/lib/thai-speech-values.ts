import type {
  AddressTerm,
  SpeechProfile,
  SpeechValue
} from '@/services/database';

const THAI_LETTER_PATTERN = /\p{Script=Thai}/u;
const THAI_PRONOUN_TEXT_PATTERN = /^[\p{Script=Thai}\s\p{Cf}]+$/u;
const ALTERNATIVE_SEPARATOR = '/';

export function IsThaiPronounText(text: string): boolean {
  return THAI_LETTER_PATTERN.test(text) && THAI_PRONOUN_TEXT_PATTERN.test(text);
}

export function IsThaiSpeechText(text: string): boolean {
  return (
    THAI_LETTER_PATTERN.test(text) && !text.includes(ALTERNATIVE_SEPARATOR)
  );
}

export function IsUsableEndingText(text: string): boolean {
  return text === '' || IsThaiSpeechText(text);
}

function KeepUsableValue(
  value: SpeechValue | null,
  IsUsableText: (text: string) => boolean
): SpeechValue | null {
  if (value === null || value.origin === 'user') return value;

  return IsUsableText(value.text) ? value : null;
}

function IsUsableAddressTerm(address_term: AddressTerm): boolean {
  return address_term.origin === 'user' || IsThaiSpeechText(address_term.term);
}

export function KeepUsableThaiSpeech(profile: SpeechProfile): SpeechProfile {
  const self_pronoun = KeepUsableValue(profile.self_pronoun, IsThaiPronounText);
  const sentence_ending = KeepUsableValue(
    profile.sentence_ending,
    IsUsableEndingText
  );
  const address_terms = profile.address_terms.filter(IsUsableAddressTerm);
  const is_unchanged =
    self_pronoun === profile.self_pronoun &&
    sentence_ending === profile.sentence_ending &&
    address_terms.length === profile.address_terms.length;

  return is_unchanged
    ? profile
    : { ...profile, self_pronoun, sentence_ending, address_terms };
}
