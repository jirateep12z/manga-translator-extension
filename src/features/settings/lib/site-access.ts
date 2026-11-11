import {
  MAX_ENABLED_HOSTNAMES,
  MAX_HOSTNAME_LENGTH
} from '../constants/settings';

const HOSTNAME_PROBE_PREFIX = 'http://';

function IsUrlHostname(candidate: string): boolean {
  try {
    return new URL(HOSTNAME_PROBE_PREFIX + candidate).hostname === candidate;
  } catch {
    return false;
  }
}

export function NormalizeHostname(value: unknown): string | null {
  if (typeof value !== 'string') return null;

  const candidate = value.trim().toLowerCase();

  if (candidate.length < 1 || candidate.length > MAX_HOSTNAME_LENGTH) {
    return null;
  }

  return IsUrlHostname(candidate) ? candidate : null;
}

export function ReadEnabledHostnames(value: unknown): string[] {
  if (!Array.isArray(value)) return [];

  const hostnames = value
    .map(NormalizeHostname)
    .filter((hostname): hostname is string => hostname !== null);

  return [...new Set(hostnames)].slice(0, MAX_ENABLED_HOSTNAMES);
}

export function IsSiteEnabled(
  enabled_hostnames: readonly string[],
  hostname: string
): boolean {
  return enabled_hostnames.includes(hostname.toLowerCase());
}

export function IsPageActive(
  public_settings: {
    is_enabled: boolean;
    enabled_hostnames: readonly string[];
  },
  hostname: string
): boolean {
  return (
    public_settings.is_enabled &&
    IsSiteEnabled(public_settings.enabled_hostnames, hostname)
  );
}

export function SetSiteEnabled(
  enabled_hostnames: readonly string[],
  hostname: string,
  is_enabled: boolean
): string[] {
  const normalized_hostname = NormalizeHostname(hostname);

  if (normalized_hostname === null) return [...enabled_hostnames];

  const other_hostnames = enabled_hostnames.filter(
    enabled_hostname => enabled_hostname !== normalized_hostname
  );

  if (!is_enabled) return other_hostnames;

  return enabled_hostnames.includes(normalized_hostname)
    ? [...enabled_hostnames]
    : [...enabled_hostnames, normalized_hostname];
}
