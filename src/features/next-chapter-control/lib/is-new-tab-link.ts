export function IsNewTabLink(element: Element): boolean {
  return (
    element instanceof HTMLAnchorElement &&
    element.target.toLowerCase() === '_blank'
  );
}
