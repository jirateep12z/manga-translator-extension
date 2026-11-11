export function ObserveDocumentChanges(OnChange: () => void): () => void {
  const observer = new MutationObserver(OnChange);

  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    characterData: true
  });

  return () => observer.disconnect();
}
