// Sizes, timings and other UI numbers for the app shell and panel system.

export const SHELL = {
  railWidth: 56, // Left rail width (px)
  railIconSize: 20, // Rail icon size (px)
  topBarHeight: 40, // Section top bar height (px)
} as const;

export const PANEL_CHROME = {
  headerHeight: 30, // Panel header bar (subject/timeframe/link/menu) height (px)
  tabIconSize: 13, // Icon in the dockview tab (px)
  headerIconSize: 14, // Icons in the panel header (px)
  linkDotSize: 10, // Link color dot diameter (px)
  tabsHeight: 30, // dockview tab strip height (px)
  tabFontSize: 12, // dockview tab font size (px)
  gap: 3, // Space between frames (px)
  borderRadius: 4, // Frame corner radius (px)
} as const;

export const MENUS = {
  width: 240, // Default dropdown width (px)
  wideWidth: 300, // Window menu / subject picker width (px)
  itemHeight: 28, // Menu row height (px)
} as const;

export const FLOATING_PANEL = {
  width: 520, // Size of a panel when undocked (px)
  height: 360,
} as const;

// Empty HTML page dockview opens for "Pop Out to New Window" (apps/web/public/popout.html).
export const POPOUT_URL = '/popout.html';

export const PERSISTENCE = {
  autosaveDebounceMs: 400, // Debounce before saving the live (unsaved) layout locally
  serverSaveDebounceMs: 800, // Debounce before syncing saved workspaces/preferences to the server
  storagePrefix: 'tcc:', // localStorage key prefix
} as const;

// Layout undo/redo (Ctrl+Z / Ctrl+Shift+Z) in the panel workspace.
export const LAYOUT_HISTORY = {
  maxSteps: 50, // Oldest layout snapshots are dropped beyond this
} as const;

// Below this width the mobile one-panel-at-a-time view is used instead of docking.
export const MOBILE_BREAKPOINT_PX = 768;

export const DIALOGS = {
  width: 480, // Default dialog width (px)
  wideWidth: 720, // Shortcut editor width (px)
} as const;

export const TOAST = {
  durationMs: 4000, // How long a toast stays visible
} as const;

export const COMMAND_PALETTE = {
  width: 560, // Palette width (px)
  maxResults: 12, // Max results shown per query
} as const;
