'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { NAV_DISABLED_BADGE, NAV_SECTIONS, NAV_SETTINGS } from '@tcc/config/navigation';
import { SITE_PWA_SHORT_NAME } from '@tcc/config/site_metadata';
import { SHELL } from '@tcc/config/ui_config';
import { themeColor, themeFont } from '@/lib/theme-vars';
import { Icon } from '../ui/icons';

function RailItem({
  href,
  label,
  icon,
  enabled,
  active,
}: {
  href: string;
  label: string;
  icon: string;
  enabled: boolean;
  active: boolean;
}) {
  const content = (
    <span
      className="tcc-rail-item flex h-10 w-10 items-center justify-center rounded-md"
      data-active={active || undefined}
      data-disabled={!enabled || undefined}
    >
      <Icon name={icon} size={SHELL.railIconSize} />
    </span>
  );
  const title = enabled ? label : `${label} — ${NAV_DISABLED_BADGE}`;
  return enabled ? (
    <Link href={href} title={title} aria-label={label} aria-current={active ? 'page' : undefined}>
      {content}
    </Link>
  ) : (
    <span title={title} aria-label={title} aria-disabled="true">
      {content}
    </span>
  );
}

export function LeftRail() {
  const pathname = usePathname();
  return (
    <nav
      className="flex shrink-0 flex-col items-center gap-1 border-r py-2"
      style={{
        width: SHELL.railWidth,
        borderColor: themeColor('border'),
        background: themeColor('background'),
      }}
    >
      <div
        className="mb-2 text-[10px] font-bold tracking-[0.2em]"
        style={{ color: themeColor('accent'), fontFamily: themeFont('data') }}
      >
        {SITE_PWA_SHORT_NAME}
      </div>
      {NAV_SECTIONS.map((s) => (
        <RailItem
          key={s.id}
          href={s.href}
          label={s.label}
          icon={s.icon}
          enabled={s.enabled}
          active={pathname.startsWith(s.href)}
        />
      ))}
      <div className="flex-1" />
      <RailItem
        href={NAV_SETTINGS.href}
        label={NAV_SETTINGS.label}
        icon={NAV_SETTINGS.icon}
        enabled
        active={pathname.startsWith(NAV_SETTINGS.href)}
      />
    </nav>
  );
}
