import type { Settings } from '../types/settings';
import { ReadEnabledHostnames } from './site-access';

export function SeedEnabledHostnames(
  settings: Settings,
  bound_hostnames: readonly string[]
): Settings | null {
  if (settings.is_site_list_seeded) return null;

  return {
    ...settings,
    enabled_hostnames: ReadEnabledHostnames([
      ...settings.enabled_hostnames,
      ...bound_hostnames
    ]),
    is_site_list_seeded: true
  };
}

export function PreserveSiteListSeeding(
  incoming_settings: Settings,
  stored_settings: Settings
): Settings {
  const is_sender_older_than_seeding =
    stored_settings.is_site_list_seeded &&
    !incoming_settings.is_site_list_seeded;

  return {
    ...incoming_settings,
    enabled_hostnames: is_sender_older_than_seeding
      ? ReadEnabledHostnames([
          ...incoming_settings.enabled_hostnames,
          ...stored_settings.enabled_hostnames
        ])
      : incoming_settings.enabled_hostnames,
    is_site_list_seeded: stored_settings.is_site_list_seeded
  };
}
