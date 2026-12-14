// User-facing copy for the app shell and panel system.

export const TOP_BAR = {
  workspaceLabel: 'Workspace',
  modifiedHint: 'Modified (unsaved changes to this workspace)',
  windowMenu: 'Window',
  paletteButton: 'Search',
  storageLocalOnly: 'Local only',
  storageLocalOnlyHint:
    'The database is unreachable, so workspaces are saved in this browser only.',
} as const;

export const WORKSPACE_MENU = {
  saveChanges: 'Save Changes to this Workspace',
  saveAsNew: 'Save as New Workspace…',
  resetToSaved: 'Reset to Saved Layout',
  resetToFactory: 'Reset to Factory Layout',
  editWorkspaces: 'Edit Workspaces…',
  saveAsTitle: 'Save as New Workspace',
  nameLabel: 'Name',
  nameDefault: 'New Workspace',
  save: 'Save',
  cancel: 'Cancel',
  editTitle: 'Edit Workspaces',
  editHint:
    'Order sets the Alt+Shift+number shortcut. Hidden workspaces stay saved but leave the menu.',
  moveUp: 'Move up',
  moveDown: 'Move down',
  rename: 'Rename',
  remove: 'Delete',
  show: 'Show in menu',
  done: 'Done',
  nameTaken: 'A workspace with that name already exists.',
  nameRequired: 'Enter a name.',
  cannotDeleteLast: 'At least one workspace must remain.',
} as const;

export const WINDOW_MENU = {
  openHint: 'Opens a new panel next to the active frame',
} as const;

export const PANEL_MENU = {
  title: 'Panel menu',
  undock: 'Undock Panel',
  popOut: 'Pop Out to New Window',
  maximize: 'Maximize Panel',
  restore: 'Restore Panel',
  close: 'Close Panel',
  closeOthers: 'Close Other Panels in Group',
  linkColor: 'Link color',
  timeframe: 'Timeframe',
  popOutBlocked: 'Pop-out was blocked by the browser. Allow pop-ups for this site and try again.',
} as const;

export const PANEL_CHROME_TEXT = {
  closeTab: 'Close',
  subjectMarket: 'Market',
  subjectLabel: 'Subject',
  pickerSearch: 'Type a symbol (e.g. SOL) or group…',
  pickerMarket: 'Whole market',
  pickerGroups: 'Groups',
  pickerAssets: 'Assets',
  pickerUseTyped: 'Use',
  linkedTo: 'Linked:',
  placeholderTitle: 'Coming in Phase',
  placeholderBody:
    'This panel is wired into the workspace (subject, timeframe, link color, docking). Its live content is built in the phase shown above.',
  timeframeLabel: 'Timeframe',
  pickerSearching: 'Searching…',
} as const;

// Price Chart panel (Phase 2).
export const PRICE_CHART_TEXT = {
  loading: 'Loading candles…',
  intervalLabel: 'Interval',
  live: 'Live',
  connecting: 'Connecting…',
  offline: 'Live feed offline',
  offlineHint: 'History only. Start the worker (npm run dev) with Docker running for live prices.',
  stale: 'Showing cached candles (provider unreachable)',
  unknownSymbol: 'No market data for',
  equityKeysHint:
    'US stocks need an Alpaca data key: set ALPACA_API_KEY and ALPACA_API_SECRET in .env, then restart.',
  loadFailed: 'Could not load candles',
  retry: 'Retry',
  noData: 'No candles returned',
  legendOpen: 'O',
  legendHigh: 'H',
  legendLow: 'L',
  legendClose: 'C',
  legendVolume: 'V',
} as const;

export const COMMAND_PALETTE_TEXT = {
  placeholder: 'Jump to an asset or group, open a panel, switch workspace…',
  sectionAssets: 'Send to active panel',
  sectionGroups: 'Groups',
  sectionPanels: 'Open panel',
  sectionWorkspaces: 'Switch workspace',
  noResults: 'No matches',
  sendAsset: 'Show',
} as const;

export const SHORTCUT_EDITOR_TEXT = {
  title: 'Keyboard Shortcuts',
  subtitle: 'Based on Adobe Premiere Pro defaults. Click a shortcut to change it.',
  record: 'Press keys…',
  reset: 'Reset',
  resetAll: 'Reset All to Defaults',
  close: 'Close',
  unassigned: '—',
  conflict: 'Already used by',
  reserved: 'The browser reserves this key; pick another.',
  premiereLabel: 'Premiere:',
  search: 'Search shortcuts…',
} as const;

export const SETTINGS_TEXT = {
  title: 'Settings',
  shortcutsHeading: 'Keyboard shortcuts',
  openShortcutEditor: 'Open Keyboard Shortcuts editor',
  workspacesHeading: 'Workspaces',
  resetAllWorkspaces: 'Reset all workspaces to factory layouts',
  resetAllConfirm: 'Click again to confirm',
  resetDone: 'Workspaces reset.',
} as const;

export const MOBILE_TEXT = {
  choosePanel: 'Panel',
  desktopHint: 'Docking and workspaces editing are available on desktop.',
} as const;

export const EMPTY_WORKSPACE_TEXT = {
  title: 'Empty workspace',
  body: 'Open panels from the Window menu, or press Ctrl+K.',
} as const;
