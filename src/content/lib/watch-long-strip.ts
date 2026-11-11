import { IsLongStrip, type PageScanner } from '@/features/page-scanner';

type StripScanner = {
  ReadSurveyLayout: (
    viewport_top_px: number
  ) => Pick<ReturnType<PageScanner['ReadSurveyLayout']>, 'page_spans'>;
  Subscribe: PageScanner['Subscribe'];
};

export function WatchLongStrip(
  scanner: StripScanner,
  OnLongStrip: () => void
): () => void {
  function CheckPages(): void {
    if (IsLongStrip(scanner.ReadSurveyLayout(0).page_spans)) OnLongStrip();
  }

  const StopWatching = scanner.Subscribe(CheckPages);

  CheckPages();

  return StopWatching;
}
