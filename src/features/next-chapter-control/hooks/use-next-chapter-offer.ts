import { useCallback, useEffect, useState } from 'react';
import { BuildControlSelector } from '../lib/build-control-selector';
import { FindNextChapterOffer } from '../lib/find-next-chapter-offer';
import { ResolveHighlightTarget } from '../lib/resolve-highlight-target';
import type { ControlOffer } from '../types/next-chapter-control';

export function UseNextChapterOffer({
  is_searching,
  chapter_key,
  own_host
}: {
  is_searching: boolean;
  chapter_key: string;
  own_host: Element;
}) {
  const [found_offer, set_found_offer] = useState<ControlOffer | null>(null);
  const [highlighted_offer, set_highlighted_offer] =
    useState<ControlOffer | null>(null);

  const RefreshOffer = useCallback((): ControlOffer | null => {
    const next_offer = FindNextChapterOffer({
      root: document,
      own_host,
      page_hostname: location.hostname,
      BuildSelector: element =>
        BuildControlSelector({ element, root: document, own_host })
    });

    set_found_offer(next_offer);

    return next_offer;
  }, [own_host]);

  useEffect(() => {
    if (!is_searching) return;

    const frame_id = requestAnimationFrame(() => RefreshOffer());

    return () => cancelAnimationFrame(frame_id);
  }, [is_searching, chapter_key, RefreshOffer]);

  const offer = is_searching ? found_offer : null;
  const SetHighlighted = useCallback(
    (is_highlighted: boolean) =>
      set_highlighted_offer(is_highlighted ? offer : null),
    [offer]
  );

  return {
    offer,
    highlight_target: ResolveHighlightTarget(highlighted_offer, offer),
    RefreshOffer,
    SetHighlighted
  };
}
