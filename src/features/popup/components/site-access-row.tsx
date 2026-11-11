import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { SWITCH_ON_CLASS_NAME } from '@/constants/switch-style';

const SITE_ACCESS_SWITCH_ID = 'site-access-switch';

type SiteAccessRowProps = {
  hostname: string;
  is_site_enabled: boolean;
  is_extension_enabled: boolean;
  OnSiteEnabledChange: (is_enabled: boolean) => void;
};

export function SiteAccessRow({
  hostname,
  is_site_enabled,
  is_extension_enabled,
  OnSiteEnabledChange
}: SiteAccessRowProps) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <Label
          htmlFor={SITE_ACCESS_SWITCH_ID}
          className="min-w-0 truncate text-sm font-medium"
        >
          {hostname}
        </Label>
        <Switch
          id={SITE_ACCESS_SWITCH_ID}
          aria-label={`Run on ${hostname}`}
          checked={is_site_enabled}
          className={SWITCH_ON_CLASS_NAME}
          onCheckedChange={OnSiteEnabledChange}
        />
      </div>
      {is_extension_enabled ? null : (
        <p className="text-muted-foreground text-xs">
          Turned off on all sites. Turn it on in the Settings tab.
        </p>
      )}
    </div>
  );
}
