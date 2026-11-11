import { SeedEnabledHostnames, type Settings } from '@/features/settings';

const LOG_TAG = '[background] seed-enabled-hostnames';

export type InitializeSettingsDependencies = {
  ReadSettings: () => Promise<Settings>;
  WriteSettings: (settings: Settings) => Promise<void>;
  ListBoundHostnames: () => Promise<string[]>;
  RunSerializedSettingsWrite: (Operation: () => Promise<void>) => Promise<void>;
};

export async function InitializeSettings(
  dependencies: InitializeSettingsDependencies
): Promise<void> {
  try {
    await dependencies.RunSerializedSettingsWrite(async () => {
      const settings = await dependencies.ReadSettings();

      if (settings.is_site_list_seeded) {
        await dependencies.WriteSettings(settings);
        console.info(LOG_TAG, {
          outcome: 'already-seeded',
          hostname_count: settings.enabled_hostnames.length
        });

        return;
      }

      const bound_hostnames = await dependencies.ListBoundHostnames();
      const seeded_settings =
        SeedEnabledHostnames(settings, bound_hostnames) ?? settings;

      await dependencies.WriteSettings(seeded_settings);
      console.info(LOG_TAG, {
        outcome: 'seeded',
        hostname_count: seeded_settings.enabled_hostnames.length
      });
    });
  } catch (error) {
    console.error(LOG_TAG, { outcome: 'failed', error });
  }
}
