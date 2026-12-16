# 1 - Panel & Workspace System

**Status:** Built (Phase 1, 2026-12-12). Panel bodies are placeholders ("Coming in Phase N") until their phases land. See §4.9 for where the code lives and §5 for what's still open.
**Reference app:** Adobe Premiere Pro (panel behavior, workspace menu and keyboard shortcuts).

---

## 1. What it is

The Panel & Workspace System is the UI foundation of TradingCommandCenter. Instead of fixed pages, each app section (starting with **Analysis**) is an empty canvas the user fills with **panels**: price charts, sentiment breakdowns, news feeds, forecasts and so on. Panels can be docked, tabbed together, split, resized, floated, popped out to another monitor and maximized. A saved arrangement is a **workspace**, and the user switches workspaces instantly, the same way Premiere Pro users switch between "Editing", "Color" and "Audio".

## 2. Why people use it

- **Day traders watch many things at once.** Different setups need different screens: scanning the market before the open, watching one asset closely during a trade, following news during a volatile event, sizing risk. Workspaces let each job have its own layout, one keystroke away.
- **The same panel type, many subjects.** A trader may want BTC and ETH charts side by side, or one sector's fundamental sentiment on two timeframes next to a single asset's. Because every panel instance has its own subject and timeframe, that works.
- **Keyboard speed.** People who know Premiere Pro already know the shortcuts. Everyone else learns a small, consistent set.
- **Multi-monitor.** Panels can pop out into their own browser windows and stay linked.

## 3. How it works for the user

### 3.1 Panels

Every panel has the same header:

`[type icon] [subject chip ▾] [timeframe chip ▾] [● link color] ............ [☰ panel menu] [×]`

| Element | Behavior |
|---|---|
| Subject chip | What the panel is about: **Market**, a **Group** (e.g. Crypto Majors), or an **Asset** (e.g. SOL). Click to change it with a searchable picker. |
| Timeframe chip | **Scalp** (5m/15m), **Intraday** (1h) or **Swing** (4h/1D). Hidden for panel types where timeframe doesn't apply (e.g. Economic Calendar). |
| Link color dot | None, red, blue, green, yellow or purple. See §3.3. |
| ☰ panel menu | Type-specific settings, plus *Undock Panel*, *Pop Out to New Window*, *Close Panel*, *Close Other Panels in Group*, *Panel Group Settings*. Some types add their own items (e.g. Forecast → *Save to Journal*). |
| × | Close the panel. |

Several panels can share one **frame** as tabs, as in Premiere.

### 3.2 Panel types

| Panel type | Purpose |
|---|---|
| **Market Pulse** | Overall market score (0–100, 50 = neutral) for each timeframe, Crypto and US Equities sub-scores, score sparkline |
| **Group Heatmap** | Groups × timeframes grid colored by score; clicking a cell selects that group |
| **Watchlist / Screener** | Sortable, filterable asset table with price, % change, TA/FA/composite score, relative volume, expected move |
| **Price Chart** | Candles, indicators, key levels, news markers, levels from linked Forecast panels |
| **Technical Sentiment** | TA score and its components (trend, momentum, volume/flow, volatility regime, structure) with indicator readings |
| **Fundamental Sentiment** | FA score and the stories behind it: ± impact, decayed weight, source credibility, how many sources confirm each |
| **Scorecard** | Composite score explained: weighted contributions, confidence, history |
| **Derivatives** | Crypto funding, open interest vs price, basis, liquidations |
| **Breadth** | Group/market participation: % above VWAP/EMAs, advance/decline, dispersion |
| **News Feed** | Live global news stream with Surge Mode Event Cards pinned on top |
| **Economic Calendar** | Upcoming scheduled events with countdowns and expected impact |
| **Alerts / Surge Log** | Surge Mode history with attributed causes; user alerts |
| **Risk / Position Sizer** | Expected move, VaR/CVaR, stop distance → position size |
| **Correlation Matrix** | Rolling correlations across a group or watchlist |
| **Forecast** | Q1–Q4 price-path questions with size-adaptive results |
| **Forecast Journal** | Saved forecasts, their outcomes, personal calibration |

Each panel type gets its own `Features/` document once it is built. This document covers only how panels behave in general.

### 3.3 Link colors

- Panels with the same link color **follow each other's subject**. Clicking ETH in a red-linked Group Heatmap, Screener or News Feed switches every red-linked panel to ETH.
- Panels with **no** color stay on their own subject.
- Only the **subject** is linked, not the timeframe. That lets one link group show the same asset on several timeframes.
- A popped-out panel in another window stays linked.

### 3.4 Docking (Premiere-style)

- **Drag a tab** and drop zones light up: center = add as a tab in that frame; top/bottom/left/right edge = split the frame.
- *Undock Panel* (☰ menu) makes the panel float. (Premiere's Ctrl-drag-to-float isn't supported by dockview; floating panels can be dragged back into the grid.)
- **Pop Out to New Window** moves the panel into its own browser window.
- **Splitters** between frames resize them; each panel type has a minimum size.
- **Maximize:** `` ` `` maximizes the panel under the mouse to fill the section; press again to restore.

### 3.5 Workspaces

A workspace is a saved layout: which panels are open, their subjects, timeframes, link colors, settings and positions.

**Workspace menu** (top bar, mirrors Premiere's Window → Workspaces):
- the list of workspaces (the current one is checked; a • shows unsaved changes);
- *Save Changes to this Workspace*;
- *Save as New Workspace…*;
- *Reset to Saved Layout* (Alt+Shift+0);
- *Reset to Factory Layout* (built-in workspaces only: rebuilds it from `config/workspaces.ts` and saves that);
- *Edit Workspaces…* (rename, reorder, delete, show or hide in the menu; the order sets the Alt+Shift+N numbers).

**Window menu:** lists every panel type and marks the ones already open. Choosing a type opens a **new instance** docked next to the active frame.

**Built-in workspaces** (editable; *Reset to Factory Layout* restores the original):

| Alt+Shift+ | Workspace | Purpose |
|---|---|---|
| 1 | Day Trading | General intraday monitoring: pulse, heatmap, linked chart + sentiment stack, news, risk |
| 2 | Market Scan | Finding what's moving: heatmap, screener, breadth |
| 3 | News Desk | Following news: feed, fundamental sentiment on market/sectors, calendar, surge log |
| 4 | Deep Dive | One asset across timeframes: three charts, three technical sentiments, scorecard, derivatives |
| 5 | Forecasting | Large Forecast panel, linked chart showing levels, Risk / Sizer, Forecast Journal |
| 6 | Risk | Sizer, correlation matrix, screener by expected move |

### 3.6 Keyboard shortcuts

Shortcuts follow **Premiere Pro defaults** wherever a browser allows it. On Mac, Ctrl → Cmd and Alt → Opt.

| Key | TCC action (Premiere meaning) |
|---|---|
| `` ` `` | Maximize/restore panel under mouse (frame under cursor) |
| Shift+`` ` `` | Maximize/restore focused panel (active frame) |
| Ctrl+`` ` `` | Toggle full screen |
| Alt+Shift+1…9 | Switch to workspace 1…9 |
| Alt+Shift+0 | Reset to saved layout |
| Shift+1…9 | Focus panel type: 1 Price Chart, 2 Technical Sentiment, 3 Fundamental Sentiment, 4 Scorecard, 5 News Feed, 6 Group Heatmap, 7 Screener, 8 Forecast, 9 Risk / Sizer. Repeating the key cycles through open instances of that type |
| `=` / `-` / `\` | Price Chart zoom in / out / fit (Timeline zoom) |
| Ctrl+Z / Ctrl+Shift+Z | Undo / redo layout and panel-setting changes |
| Ctrl+Alt+K | Keyboard Shortcuts editor |
| Ctrl+K | Command palette: jump to any asset or group, open panel, run an action, switch workspace; ranked results, recent items (TCC-specific; reworked in Phase 8, see `Features/8 - Observability & Performance.md`) |

Rules:
- Shortcuts don't fire while typing in a text field.
- The `` ` `` key is matched by physical key position, so it works on non-US keyboards.
- Keys the browser reserves (Ctrl+W, Ctrl+N, Ctrl+T, Ctrl+Tab, …) can't be captured; their actions get panel-menu entries and the nearest free key.
- All shortcuts can be remapped in the Keyboard Shortcuts editor.
- **To do in Phase 1:** verify every mapping against Premiere Pro's current default key map on both Windows and Mac.

### 3.7 Mobile

Low priority. Mobile shows one panel at a time, chosen from the current workspace's panels. There is no docking.

## 4. Technical design

### 4.1 Libraries

- **dockview-react** (the `dockview` package no longer ships React bindings): docking layout, tab groups, drop zones, floating groups, pop-out windows, layout serialization to JSON. We use only the free (MIT) features. dockview's `layoutHistory` (undo/redo) is in the paid `dockview-enterprise`, so undo/redo is our own snapshot stack (§4.7).
- **Zustand:** workspace state, link bus, shortcut state.
- **TanStack Query + SSE:** panel data, deduplicated per subject.

### 4.2 Data model

```ts
type PanelTypeId = 'marketPulse' | 'groupHeatmap' | 'screener' | 'priceChart'
  | 'technicalSentiment' | 'fundamentalSentiment' | 'scorecard' | 'derivatives'
  | 'breadth' | 'newsFeed' | 'economicCalendar' | 'alertsSurgeLog'
  | 'riskSizer' | 'correlationMatrix' | 'forecast' | 'forecastJournal';

type Subject =
  | { kind: 'market' }
  | { kind: 'group'; id: string }
  | { kind: 'asset'; symbol: string };

type Timeframe = 'scalp' | 'intraday' | 'swing';

interface PanelInstance {
  id: string;
  type: PanelTypeId;
  subject: Subject;
  timeframe: Timeframe;
  linkColor: LinkColorId | null;
  settings: Record<string, unknown>;   // validated per type (zod schema in the registry)
}

interface Workspace {
  id: string;
  name: string;
  section: 'analysis';                 // future: 'trade' | 'automation'
  order: number;                       // drives Alt+Shift+N
  builtIn: boolean;
  layout: SerializedDockview;          // dockview toJSON()
  panels: PanelInstance[];
  savedAt: string;
}
```

The current workspace exists in two forms: **saved** (from the database) and **live** (edited in the browser). It counts as *modified* when they differ. *Reset to Saved Layout* replaces the live copy with the saved one.

### 4.3 Panel registry

Each panel type registers:
- its config entry in `config/panels.ts`: id, title, icon, Shift+N slot, minimum size, whether timeframe applies, allowed subject kinds, default settings;
- a React component and a settings schema.

The shell knows nothing about specific panel types, so adding a type means adding a registry entry and a component.

### 4.4 Link bus

Each panel's dockview params are the source of truth for its subject. A Zustand store (`link-bus.ts`) remembers each color's current subject. When a linked panel selects a subject, it is written to every panel on that color (`panel.api.updateParameters`). A panel that joins a color adopts that color's subject. Popped-out windows are rendered by the same React tree (dockview portals into the pop-out window), so they share the bus with no extra syncing.

### 4.5 Shortcut layer

- One global `keydown` listener resolves keys through `config/shortcuts.ts`, merged with the user's overrides.
- It is ignored while focus is in an input, textarea or contentEditable.
- Hover tracking keeps a "panel under cursor" reference for `` ` ``.
- The focused panel is tracked for Shift+`` ` `` and the type-specific keys.

### 4.6 Performance

- Panels with the same subject and timeframe share one query key and one SSE subscription.
- Hidden panels (inactive tabs, panels behind a maximized panel) suspend live updates and rendering.
- Live updates are throttled to the frame rate.
- Target: smooth interaction with 15+ live panels open.

### 4.7 Persistence

- Workspaces, the user's shortcut overrides and the current-workspace pointer are stored in Postgres per user (`/api/workspaces`, `/api/preferences`), mirrored to localStorage.
- If the API/database is unreachable, the app keeps working from localStorage and shows a **Local only** chip in the top bar; it switches back once a save succeeds.
- The live (unsaved) layout of each workspace is auto-saved to localStorage, so reloads and switching away don't lose work. "Modified" compares structure and panel settings, not sizes or active tabs.
- Built-in workspaces start with no saved layout; the first time one opens it is built from its recipe and that becomes its saved layout.
- **Undo/redo:** after each change settles (debounced), the layout is snapshotted. Ctrl+Z / Ctrl+Shift+Z step through the snapshots (max `LAYOUT_HISTORY.maxSteps`). History resets when a different workspace is loaded.

### 4.9 Code map

| Path (`apps/web/src/…`) | Role |
|---|---|
| `components/shell/` | `AppShell` (global shortcuts, modals, toast), `LeftRail`, `CommandPalette`, `ShortcutEditor`, `SettingsView`, `PerfOverlay`, `ConnectionBanner` (Phase 8) |
| `components/panels/PanelErrorBoundary.tsx` | Wraps every panel body; a crash shows *Reload panel* in that panel only (Phase 8) |
| `components/workspace/` | `SectionWorkspace` (init + desktop/mobile switch), `DockArea` (dockview host), `TopBar` (Workspace + Window menus), `WorkspaceDialogs`, `MobileWorkspace` |
| `components/panels/` | `PanelFrame` (header + body), `PanelHeader`, `PanelTab`, `SubjectPicker`, `registry.tsx` (`PANEL_BODIES` → add real bodies here), `PlaceholderBody` |
| `lib/workspace/` | `store.ts` (workspaces, modified, undo), `dock.ts` (dockview helpers), `link-bus.ts`, `layout.ts`, `subject.ts`, `storage.ts`, `prefs.ts` |
| `lib/shortcuts/` | `keys.ts` (combo parsing), `bindings.ts` (defaults + overrides), `handler.ts` (actions, cursor tracking, per-window listeners) |
| `app/api/workspaces`, `app/api/preferences` | zod-validated routes over `packages/data/src/repositories.ts` |

### 4.8 Config files

| File | Contents |
|---|---|
| `config/panels.ts` | Panel type registry metadata |
| `config/workspaces.ts` | Built-in workspace layouts |
| `config/shortcuts.ts` | Default key map |
| `config/link_colors.ts` | Link color channels (id, label, color) |
| `config/theme.ts` | Panel chrome colors, drop-zone highlight, splitter styling |
| `config/ui_config.ts` | Sizes, paddings, animation timings for panel chrome |

## 5. Open items

- Verify the shortcut table against Premiere Pro's current defaults (Windows + Mac).
- *Panel Group Settings* (from the ☰ menu spec) is not built yet.
- Pop-out windows: the browser may block them; the user then sees a toast. Not yet tested across multiple monitors.
- Per-type panel settings schemas (zod) arrive with each real panel body.
- Decide whether to offer timeframe linking per panel later.
- Consider a desktop wrapper (Tauri/Electron) later, for exact Premiere shortcut parity and better multi-monitor handling.
