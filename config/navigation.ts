// Left-rail sections (apps/web/src/components/shell/LeftRail.tsx).
// There is no Forecast section: forecasting lives in the Forecast / Forecast Journal panels.

export const NAV_SECTIONS = [
  { id: 'analysis', label: 'Analysis', icon: 'analysis', href: '/analysis', enabled: true },
  { id: 'trade', label: 'Trade', icon: 'trade', href: '/trade', enabled: false },
  {
    id: 'automation',
    label: 'Automation',
    icon: 'automation',
    href: '/automation',
    enabled: false,
  },
] as const;

export type SectionId = (typeof NAV_SECTIONS)[number]['id'];

// Section that panel workspaces exist for today.
export const WORKSPACE_SECTIONS = ['analysis'] as const;
export type WorkspaceSectionId = (typeof WORKSPACE_SECTIONS)[number];

// Pinned to the bottom of the rail.
export const NAV_SETTINGS = {
  id: 'settings',
  label: 'Settings',
  icon: 'settings',
  href: '/settings',
} as const;

// Where "/" redirects to.
export const DEFAULT_SECTION_HREF = '/analysis';

// Tooltip/badge for disabled sections.
export const NAV_DISABLED_BADGE = 'Coming soon';
