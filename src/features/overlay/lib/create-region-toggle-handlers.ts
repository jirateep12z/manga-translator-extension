import type { KeyboardEvent, MouseEvent } from 'react';

type ShadowRootWithSelection = ShadowRoot & {
  getSelection?: () => Selection | null;
};

function ReadSelection(element: HTMLElement): Selection | null {
  const root = element.getRootNode();

  if (root instanceof ShadowRoot) {
    const shadow_root: ShadowRootWithSelection = root;

    if (typeof shadow_root.getSelection === 'function') {
      return shadow_root.getSelection();
    }
  }

  return element.ownerDocument.getSelection();
}

function IsTextSelectedIn(element: HTMLElement): boolean {
  const selection = ReadSelection(element);

  return (
    selection !== null &&
    !selection.isCollapsed &&
    selection.containsNode(element, true)
  );
}

export function CreateRegionToggleHandlers(OnToggle: () => void): {
  HandleClick: (event: MouseEvent<HTMLElement>) => void;
  HandleKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
} {
  return {
    HandleClick(event) {
      event.stopPropagation();

      if (IsTextSelectedIn(event.currentTarget)) return;

      OnToggle();
    },
    HandleKeyDown(event) {
      if (event.key !== 'Enter' && event.key !== ' ') return;

      event.preventDefault();
      event.stopPropagation();
      OnToggle();
    }
  };
}
