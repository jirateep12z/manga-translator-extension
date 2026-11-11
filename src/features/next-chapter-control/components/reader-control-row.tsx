import { Button } from '@/components/ui/button';
import { Crosshair, Play, X } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';
import {
  ARROW_KEYS_USED_TEXT,
  CONTROL_NAME_BY_KIND,
  NEXT_PAGE_HINT_TEXT,
  SAVE_FAILED_TEXT,
  USE_FOUND_CONTROL_NAME
} from '../constants/next-chapter-control';
import { ListControlActionNames } from '../lib/control-action-names';
import {
  FormatFoundText,
  FormatPreparationText
} from '../lib/format-offer-text';
import { FormatPickStatus } from '../lib/format-pick-status';
import type { ControlKind, ControlPick } from '../types/next-chapter-control';

export function ReaderControlRow({
  control_kind,
  is_focus_pending,
  is_loaded,
  is_run_active,
  pick,
  problem_text,
  offer,
  is_arrow_key_used,
  OnFocusTaken,
  OnPick,
  OnRemove,
  OnTest,
  OnUse,
  OnUseHighlightChange
}: {
  control_kind: ControlKind;
  is_focus_pending: boolean;
  is_loaded: boolean;
  is_run_active: boolean;
  pick: ControlPick | null;
  problem_text: string | null;
  offer: { label: string; preload_chapter_count: number } | null;
  is_arrow_key_used: boolean;
  OnFocusTaken: () => void;
  OnPick: () => void;
  OnRemove: () => void;
  OnTest: () => void;
  OnUse: () => void;
  OnUseHighlightChange: (is_highlighted: boolean) => void;
}) {
  const pick_button_ref = useRef<HTMLButtonElement>(null);
  const status_id = useId();
  const action_names = ListControlActionNames(control_kind);
  const hint_text =
    offer !== null && problem_text !== SAVE_FAILED_TEXT
      ? FormatPreparationText(offer.preload_chapter_count)
      : problem_text;

  useEffect(() => {
    if (!is_focus_pending || pick_button_ref.current === null) return;

    pick_button_ref.current.focus();
    OnFocusTaken();
  }, [is_focus_pending, is_loaded, OnFocusTaken]);

  if (!is_loaded) return null;

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2">
        <p className="min-w-0 text-sm">{CONTROL_NAME_BY_KIND[control_kind]}</p>
        <div className="flex shrink-0 gap-1">
          {offer !== null ? (
            <Button
              size="sm"
              variant="outline"
              aria-label={USE_FOUND_CONTROL_NAME}
              aria-describedby={status_id}
              onBlur={() => OnUseHighlightChange(false)}
              onClick={OnUse}
              onFocus={() => OnUseHighlightChange(true)}
              onPointerEnter={() => OnUseHighlightChange(true)}
              onPointerLeave={() => OnUseHighlightChange(false)}
            >
              Use
            </Button>
          ) : null}
          {pick === null ? (
            <Button
              ref={pick_button_ref}
              size="sm"
              variant="outline"
              disabled={is_run_active}
              aria-label={action_names.pick}
              aria-describedby={status_id}
              onClick={OnPick}
            >
              Pick
            </Button>
          ) : (
            <>
              <Button
                ref={pick_button_ref}
                size="icon-sm"
                variant="ghost"
                disabled={is_run_active}
                aria-label={action_names.pick_again}
                aria-describedby={status_id}
                title={action_names.pick_again}
                onClick={OnPick}
              >
                <Crosshair aria-hidden="true" />
              </Button>
              <Button
                size="icon-sm"
                variant="ghost"
                disabled={is_run_active}
                aria-label={action_names.test}
                aria-describedby={status_id}
                title={action_names.test}
                onClick={OnTest}
              >
                <Play aria-hidden="true" />
              </Button>
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label={action_names.remove}
                aria-describedby={status_id}
                title={action_names.remove}
                onClick={OnRemove}
              >
                <X aria-hidden="true" />
              </Button>
            </>
          )}
        </div>
      </div>
      <p className="text-muted-foreground min-w-0 text-xs wrap-anywhere">
        <span id={status_id}>
          {offer === null
            ? FormatPickStatus(pick)
            : FormatFoundText(offer.label)}
        </span>
        {control_kind === 'next-page' && pick === null
          ? ` · ${is_arrow_key_used ? ARROW_KEYS_USED_TEXT : NEXT_PAGE_HINT_TEXT}`
          : null}
      </p>
      <p
        className={
          hint_text === null ? 'sr-only' : 'text-muted-foreground text-xs'
        }
        aria-live="polite"
      >
        {hint_text ?? ''}
      </p>
    </div>
  );
}
