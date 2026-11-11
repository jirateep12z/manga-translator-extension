const WEB_PROTOCOLS: ReadonlySet<string> = new Set(['http:', 'https:']);

export function ReadHttpUrl(url: string): URL | null {
  try {
    const parsed_url = new URL(url);

    return WEB_PROTOCOLS.has(parsed_url.protocol) ? parsed_url : null;
  } catch {
    return null;
  }
}
