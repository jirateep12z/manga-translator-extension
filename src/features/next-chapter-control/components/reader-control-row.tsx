import { Button } from '@/components/ui/button';
import { Crosshair, Play, X } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';
import {
  CONTROL_NAME_BY_KIND,
  NEXT_PAGE_HINT_TEXT
} from '../constants/next-chapter-control';
import { ListControlActionNames } from '../lib/control-action-names';
import { FormatPickStatus } from '../lib/format-pick-status';
import type { ControlKind, ControlPick } from '../types/next-chapter-control';

export function ReaderControlRow({
  control_kind,
  is_focus_pending,
  is_loaded,
  is_run_active,
  pick,
  problem_text,
  OnFocusTaken,
  OnPick,
  OnRemove,
  OnTest
}: {
  control_kind: ControlKind;
  is_focus_pending: boolean;
  is_loaded: boolean;
  is_run_active: boolean;
  pick: ControlPick | null;
  problem_text: string | null;
  OnFocusTaken: () => void;
  OnPick: () => void;
  OnRemove: () => void;
  OnTest: () => void;
}) {
  const pick_button_ref = useRef<HTMLButtonElement>(null);
  const status_id = useId();
  const action_names = ListControlActionNames(control_kind);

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
        <span id={status_id}>{FormatPickStatus(pick)}</span>
        {control_kind === 'next-page' && pick === null
          ? ` · ${NEXT_PAGE_HINT_TEXT}`
          : null}
      </p>
      <p
        className={
          problem_text === null ? 'sr-only' : 'text-muted-foreground text-xs'
        }
        aria-live="polite"
      >
        {problem_text ?? ''}
      </p>
    </div>
  );
}
