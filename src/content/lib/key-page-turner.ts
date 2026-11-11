import type { ArrowKey } from './arrow-key';

export type KeyPageTurner = {
  TurnForward: (chapter_key: string) => void;
  TurnBack: (chapter_key: string) => boolean;
};

type ChapterTurns = {
  chapter_key: string;
  forward_key: ArrowKey;
  turn_count: number;
  page_marks_before_turn: readonly string[] | null;
};

const DEFAULT_FORWARD_KEY: ArrowKey = 'ArrowRight';
const OPPOSITE_KEYS: Readonly<Record<ArrowKey, ArrowKey>> = {
  ArrowLeft: 'ArrowRight',
  ArrowRight: 'ArrowLeft'
};

function HasOtherMarks(
  previous_marks: readonly string[],
  current_marks: readonly string[]
): boolean {
  return (
    previous_marks.length !== current_marks.length ||
    previous_marks.some(mark => !current_marks.includes(mark))
  );
}

function CountTurns(
  turns: ChapterTurns,
  current_marks: readonly string[]
): number {
  const has_turned =
    turns.page_marks_before_turn !== null &&
    HasOtherMarks(turns.page_marks_before_turn, current_marks);

  return turns.turn_count + (has_turned ? 1 : 0);
}

export function CreateKeyPageTurner(dependencies: {
  ReadForwardKey: () => ArrowKey | null;
  PressKey: (arrow_key: ArrowKey) => void;
  ReadPageMarks: () => string[];
}): KeyPageTurner {
  let turns: ChapterTurns | null = null;

  return {
    TurnForward: chapter_key => {
      const previous_turns = turns?.chapter_key === chapter_key ? turns : null;
      const page_marks = dependencies.ReadPageMarks();
      const forward_key =
        dependencies.ReadForwardKey() ??
        previous_turns?.forward_key ??
        DEFAULT_FORWARD_KEY;

      turns = {
        chapter_key,
        forward_key,
        turn_count: previous_turns ? CountTurns(previous_turns, page_marks) : 0,
        page_marks_before_turn: page_marks
      };
      dependencies.PressKey(forward_key);
    },
    TurnBack: chapter_key => {
      const turn_count =
        turns?.chapter_key === chapter_key
          ? CountTurns(turns, dependencies.ReadPageMarks())
          : 0;

      if (turns === null || turn_count === 0) {
        turns = null;

        return false;
      }

      turns = {
        ...turns,
        turn_count: turn_count - 1,
        page_marks_before_turn: null
      };
      dependencies.PressKey(OPPOSITE_KEYS[turns.forward_key]);

      return true;
    }
  };
}
