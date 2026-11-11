import type { VisibilityTarget } from './reveal-preload-pages';

export function WatchTabShown(
  document_ref: VisibilityTarget,
  OnShown: () => void
): () => void {
  const StopWatching = () =>
    document_ref.removeEventListener('visibilitychange', HandleChange);

  function HandleChange(): void {
    if (document_ref.visibilityState !== 'visible') return;

    StopWatching();
    OnShown();
  }

  document_ref.addEventListener('visibilitychange', HandleChange);

  return StopWatching;
}
