// Minimal line icons (24×24 viewBox, stroke = currentColor). Icon ids are referenced from
// config (navigation.ts, panels.ts).
import type { SVGProps } from 'react';

const PATHS: Record<string, string> = {
  // Rail
  analysis: 'M3 3v18h18 M7 15l4-4 3 3 5-6',
  trade: 'M7 4v16 M17 4v16 M4 8l3-4 3 4 M14 16l3 4 3-4',
  automation: 'M12 3v3 M12 18v3 M3 12h3 M18 12h3 M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8',
  settings:
    'M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6 M19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3.9a7 7 0 0 0-2-1.2L14.2 3h-4.4l-.4 2.6a7 7 0 0 0-2 1.2l-2.3-.9-2 3.4 2 1.5A7 7 0 0 0 5 12a7 7 0 0 0 .1 1.2l-2 1.5 2 3.4 2.3-.9a7 7 0 0 0 2 1.2l.4 2.6h4.4l.4-2.6a7 7 0 0 0 2-1.2l2.3.9 2-3.4-2-1.5c.1-.4.1-.8.1-1.2z',
  // Panels
  pulse: 'M3 12h4l2-6 4 12 2-6h6',
  heatmap: 'M4 4h7v7H4z M13 4h7v7h-7z M4 13h7v7H4z M13 13h7v7h-7z',
  table: 'M4 5h16v14H4z M4 10h16 M4 15h16 M10 5v14',
  chart: 'M4 20V4 M4 20h16 M8 16V9 M12 16V6 M16 16v-5',
  gauge: 'M4 16a8 8 0 1 1 16 0 M12 16l4-5',
  news: 'M5 5h11v14H5z M16 9h3v8a2 2 0 0 1-2 2 M8 9h5 M8 12h5 M8 15h3',
  scorecard: 'M5 4h14v16H5z M8 9h8 M8 13h8 M8 17h5',
  derivatives: 'M4 18c4 0 4-12 8-12s4 12 8 12 M4 12h16',
  breadth: 'M5 20V10 M10 20V6 M15 20v-8 M20 20V4',
  feed: 'M5 6h14 M5 12h14 M5 18h9',
  calendar: 'M5 6h14v14H5z M5 10h14 M9 4v4 M15 4v4',
  alert: 'M12 4l9 16H3z M12 10v4 M12 17v.5',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
  matrix: 'M5 5h4v4H5z M10 5h4v4h-4z M15 5h4v4h-4z M5 10h4v4H5z M10 10h4v4h-4z M5 15h4v4H5z',
  forecast: 'M4 18l5-5 3 3 8-8 M15 8h5v5',
  journal: 'M6 4h11a1 1 0 0 1 1 1v15H7a1 1 0 0 1-1-1z M9 8h6 M9 12h6',
  // UI
  menu: 'M4 7h16 M4 12h16 M4 17h16',
  close: 'M6 6l12 12 M18 6L6 18',
  chevronDown: 'M6 9l6 6 6-6',
  check: 'M5 12l5 5 9-10',
  search: 'M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14 M20 20l-4-4',
  up: 'M12 19V5 M6 11l6-6 6 6',
  down: 'M12 5v14 M6 13l6 6 6-6',
  edit: 'M4 20h4L19 9l-4-4L4 16z M13.5 6.5l4 4',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6',
  eyeOff:
    'M3 3l18 18 M10.6 6.1A10 10 0 0 1 12 6c6 0 10 6 10 6a17 17 0 0 1-3.2 3.8 M6.5 7.5C3.9 9.2 2 12 2 12s4 7 10 7c1.5 0 2.9-.4 4.1-1',
};

export function Icon({
  name,
  size = 16,
  ...rest
}: { name: string; size?: number } & Omit<SVGProps<SVGSVGElement>, 'name'>) {
  const d = PATHS[name] ?? PATHS.table;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      <path d={d} />
    </svg>
  );
}
