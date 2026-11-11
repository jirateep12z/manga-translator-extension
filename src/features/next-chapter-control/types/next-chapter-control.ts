export type ControlKind = 'next-chapter' | 'next-page';

export type ControlOperation = 'get' | 'save' | 'remove';

export type ControlPick = { selector: string; label: string };

export type StoredControlPick = ControlPick & { picked_at_ms: number };

export type GetControlMessage = {
  action: 'get-next-chapter-control' | 'get-next-page-control';
};

export type SaveControlMessage = {
  action: 'save-next-chapter-control' | 'save-next-page-control';
  selector: string;
  label: string;
};

export type RemoveControlMessage = {
  action: 'remove-next-chapter-control' | 'remove-next-page-control';
};

export type ControlActions = {
  get: GetControlMessage['action'];
  save: SaveControlMessage['action'];
  remove: RemoveControlMessage['action'];
};

export type ControlRequest =
  | {
      action: GetControlMessage['action'] | RemoveControlMessage['action'];
      control_kind: ControlKind;
      operation: 'get' | 'remove';
    }
  | {
      action: SaveControlMessage['action'];
      control_kind: ControlKind;
      operation: 'save';
      pick: ControlPick;
    };

export type GetControlResponse = { pick: ControlPick | null };

export type ControlWriteResponse = { success: boolean };

export type FoundControl = {
  element: HTMLElement | null;
  match_count: number;
  is_unusable: boolean;
};

export type ControlOffer = {
  element: HTMLElement;
  selector: string;
  label: string;
};

export type ControlProblem = 'save-failed' | 'test-not-found';

export type ControlActionNames = {
  pick: string;
  pick_again: string;
  test: string;
  remove: string;
};
