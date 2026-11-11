import type { PreloadEndReason } from '@/features/chapter-preload';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  NEXT_CHAPTER_CONTROL_LOG_TAG,
  TEST_HIGHLIGHT_MS
} from '../constants/next-chapter-control';
import { BuildControlSelector } from '../lib/build-control-selector';
import { ReadNormalizedLabel } from '../lib/control-label';
import { FindPickedControl } from '../lib/find-picked-control';
import { ResolveControlProblemText } from '../lib/resolve-control-problem-text';
import {
  RequestControlPick,
  RequestRemoveControlPick,
  RequestSaveControlPick
} from '../services/next-chapter-control-client.service';
import type {
  ControlKind,
  ControlPick,
  ControlProblem
} from '../types/next-chapter-control';

export function UseReaderControl({
  control_kind,
  own_host,
  chapter_url,
  is_expanded,
  end_reason
}: {
  control_kind: ControlKind;
  own_host: Element;
  chapter_url: string;
  is_expanded: boolean;
  end_reason: PreloadEndReason | null;
}) {
  const [pick, set_pick] = useState<ControlPick | null>(null);
  const [is_loaded, set_is_loaded] = useState(false);
  const [own_problem, set_own_problem] = useState<ControlProblem | null>(null);
  const [test_target, set_test_target] = useState<HTMLElement | null>(null);
  const [problem_chapter_url, set_problem_chapter_url] = useState(chapter_url);
  const pick_version_ref = useRef(0);
  const test_timer_ref = useRef<ReturnType<typeof setTimeout> | null>(null);

  const ClearTestHighlight = useCallback(() => {
    if (test_timer_ref.current !== null) clearTimeout(test_timer_ref.current);

    test_timer_ref.current = null;
    set_test_target(null);
  }, []);

  const ReloadPick = useCallback(async (): Promise<ControlPick | null> => {
    pick_version_ref.current += 1;

    const pick_version = pick_version_ref.current;
    const loaded_pick = await RequestControlPick(control_kind);

    if (pick_version === pick_version_ref.current) {
      set_pick(loaded_pick);
      set_is_loaded(true);
    }

    return loaded_pick;
  }, [control_kind]);

  if (problem_chapter_url !== chapter_url) {
    set_problem_chapter_url(chapter_url);
    set_own_problem(null);
    set_test_target(null);
  }

  useEffect(() => {
    void ReloadPick();
  }, [chapter_url, ReloadPick]);

  useEffect(() => {
    if (is_expanded) void ReloadPick();
  }, [is_expanded, ReloadPick]);

  useEffect(() => {
    if (end_reason === 'next-control-missing') void ReloadPick();
  }, [end_reason, ReloadPick]);

  useEffect(() => ClearTestHighlight, [ClearTestHighlight]);

  const SetLocalPick = useCallback((next_pick: ControlPick | null) => {
    pick_version_ref.current += 1;
    set_pick(next_pick);
    set_is_loaded(true);
  }, []);

  const SavePickedElement = useCallback(
    async (element: HTMLElement): Promise<boolean> => {
      set_own_problem(null);

      const selector = BuildControlSelector({
        element,
        root: document,
        own_host
      });

      if (selector === null) {
        set_own_problem('save-failed');
        console.info(NEXT_CHAPTER_CONTROL_LOG_TAG, {
          action: 'pick',
          control_kind,
          outcome: 'no-selector'
        });

        return false;
      }

      const picked: ControlPick = {
        selector,
        label: ReadNormalizedLabel(element)
      };
      const is_saved = await RequestSaveControlPick(control_kind, picked);

      if (is_saved) {
        SetLocalPick(picked);
      } else {
        set_own_problem('save-failed');
      }

      console.info(NEXT_CHAPTER_CONTROL_LOG_TAG, {
        action: 'pick',
        control_kind,
        outcome: is_saved ? 'saved' : 'save-failed'
      });

      return is_saved;
    },
    [control_kind, own_host, SetLocalPick]
  );

  const ReportMissingControl = useCallback(
    () => set_own_problem('test-not-found'),
    []
  );

  const RemovePick = useCallback(async (): Promise<void> => {
    set_own_problem(null);
    ClearTestHighlight();

    const is_removed = await RequestRemoveControlPick(control_kind);

    if (is_removed) SetLocalPick(null);

    console.info(NEXT_CHAPTER_CONTROL_LOG_TAG, {
      action: 'remove',
      control_kind,
      outcome: is_removed ? 'removed' : 'failed'
    });
  }, [control_kind, ClearTestHighlight, SetLocalPick]);

  const TestPick = useCallback(() => {
    set_own_problem(null);
    ClearTestHighlight();

    if (pick === null) return;

    const { element, match_count } = FindPickedControl({
      root: document,
      own_host,
      pick
    });

    console.info(NEXT_CHAPTER_CONTROL_LOG_TAG, {
      action: 'test',
      control_kind,
      outcome: element === null ? 'not-found' : 'found',
      match_count
    });

    if (element === null) {
      set_own_problem('test-not-found');

      return;
    }

    element.scrollIntoView({ block: 'center' });
    set_test_target(element);
    test_timer_ref.current = setTimeout(() => {
      test_timer_ref.current = null;
      set_test_target(null);
    }, TEST_HIGHLIGHT_MS);
  }, [control_kind, pick, own_host, ClearTestHighlight]);

  return {
    pick,
    is_loaded,
    problem_text: ResolveControlProblemText({
      control_kind,
      own_problem,
      is_loaded,
      has_pick: pick !== null,
      end_reason
    }),
    test_target,
    ReloadPick,
    SavePickedElement,
    ReportMissingControl,
    RemovePick,
    TestPick
  };
}
