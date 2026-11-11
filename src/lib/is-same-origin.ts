export function IsSameOrigin(left_url: string, right_url: string): boolean {
  return (
    URL.canParse(left_url) &&
    URL.canParse(right_url) &&
    new URL(left_url).origin === new URL(right_url).origin
  );
}
