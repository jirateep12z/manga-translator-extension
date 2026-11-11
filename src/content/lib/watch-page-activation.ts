import { IsPageActive, type PublicSettings } from '@/features/settings';
import {
  IsPublicSettings,
  IsSettingsChangedMessage
} from './is-settings-changed-message';

export type PageActivationDependencies = {
  hostname: string;
  RequestPublicSettings: () => Promise<unknown>;
  AddSettingsListener: (Listener: (message: unknown) => void) => () => void;
  OnActiveChange: (is_active: boolean) => void;
};

export function WatchPageActivation(
  dependencies: PageActivationDependencies
): () => void {
  let is_active = false;
  let has_seen_broadcast = false;
  let is_stopped = false;

  const ApplyPublicSettings = (public_settings: PublicSettings) => {
    const next_is_active = IsPageActive(public_settings, dependencies.hostname);

    if (next_is_active === is_active) return;

    is_active = next_is_active;
    console.info('[content] page-activation', {
      outcome: next_is_active ? 'active' : 'inactive'
    });
    dependencies.OnActiveChange(next_is_active);
  };

  const RemoveListener = dependencies.AddSettingsListener(message => {
    if (is_stopped || !IsSettingsChangedMessage(message)) return;

    has_seen_broadcast = true;
    ApplyPublicSettings(message.public_settings);
  });

  const HandleReply = (response: unknown) => {
    if (is_stopped || has_seen_broadcast) return;

    if (!IsPublicSettings(response)) {
      console.warn('[content] get-settings', { outcome: 'invalid' });

      return;
    }

    ApplyPublicSettings(response);
  };

  const LogRequestFailure = (error: unknown) => {
    console.warn('[content] get-settings', { outcome: 'failed', error });
  };

  dependencies
    .RequestPublicSettings()
    .then(HandleReply, LogRequestFailure)
    .catch((error: unknown) => {
      console.error('[content] page-activation', { outcome: 'failed', error });
    });

  return () => {
    is_stopped = true;
    RemoveListener();
  };
}
