'use client';

import { useRef, useState, useSyncExternalStore } from 'react';
import type { DockviewApi, IDockviewPanel } from 'dockview-react';
import { LINK_COLORS, NO_LINK } from '@tcc/config/link_colors';
import { PANEL_TYPES } from '@tcc/config/panels';
import { TIMEFRAMES, type TimeframeId } from '@tcc/config/timeframes';
import { PANEL_CHROME, MENUS } from '@tcc/config/ui_config';
import { PANEL_CHROME_TEXT, PANEL_MENU } from '@tcc/config/ui_text';
import { closeOthersInGroup, popOutPanel, toggleMaximize, undockPanel } from '@/lib/workspace/dock';
import { setPanelLink, setPanelSubject, setPanelTimeframe } from '@/lib/workspace/link-bus';
import { subjectLabel } from '@/lib/workspace/subject';
import type { PanelParams } from '@/lib/workspace/types';
import { useBindingLabel } from '@/lib/shortcuts/bindings';
import { useUiStore } from '@/lib/ui-store';
import { themeColor } from '@/lib/theme-vars';
import { Icon } from '../ui/icons';
import { MenuHeading, MenuItem, MenuSeparator, Popover } from '../ui/Popover';
import { SubjectPicker } from './SubjectPicker';

const linkColorValue = (id: PanelParams['linkColor']) =>
  LINK_COLORS.find((c) => c.id === id)?.color ?? NO_LINK.color;

function useMaximized(containerApi: DockviewApi) {
  return useSyncExternalStore(
    (cb) => {
      const d = containerApi.onDidMaximizedGroupChange(cb);
      return () => d.dispose();
    },
    () => containerApi.hasMaximizedGroup(),
    () => false,
  );
}

export function PanelHeader({
  panel,
  containerApi,
  params,
}: {
  panel: IDockviewPanel;
  containerApi: DockviewApi;
  params: PanelParams;
}) {
  const type = PANEL_TYPES[params.type];
  const subjectRef = useRef<HTMLButtonElement>(null);
  const tfRef = useRef<HTMLButtonElement>(null);
  const linkRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState<null | 'subject' | 'tf' | 'link' | 'menu'>(null);
  const close = () => setOpen(null);
  const maximized = useMaximized(containerApi);
  const maximizeKey = useBindingLabel('maximizeUnderCursor');
  const showToast = useUiStore((s) => s.showToast);
  const linkColor = linkColorValue(params.linkColor);
  const linkLabel = LINK_COLORS.find((c) => c.id === params.linkColor)?.label ?? NO_LINK.label;

  return (
    <div
      className="flex shrink-0 items-center gap-1.5 border-b px-2 text-[11px]"
      style={{
        height: PANEL_CHROME.headerHeight,
        borderColor: themeColor('border'),
        background: themeColor('surfaceRaised'),
      }}
    >
      {type.subjectChip && (
        <>
          <button
            ref={subjectRef}
            type="button"
            className="tcc-chip flex items-center gap-1 rounded px-1.5 py-0.5"
            title={PANEL_CHROME_TEXT.subjectLabel}
            onClick={() => setOpen(open === 'subject' ? null : 'subject')}
          >
            <span className="font-semibold tracking-wide">{subjectLabel(params.subject)}</span>
            <Icon name="chevronDown" size={11} />
          </button>
          <SubjectPicker
            anchorRef={subjectRef}
            open={open === 'subject'}
            onClose={close}
            type={params.type}
            current={params.subject}
            onPick={(s) => setPanelSubject(containerApi, panel, s)}
          />
        </>
      )}

      {type.usesTimeframe && (
        <>
          <button
            ref={tfRef}
            type="button"
            className="tcc-chip flex items-center gap-1 rounded px-1.5 py-0.5"
            title={PANEL_CHROME_TEXT.timeframeLabel}
            onClick={() => setOpen(open === 'tf' ? null : 'tf')}
          >
            <span>{TIMEFRAMES[params.timeframe].label}</span>
            <Icon name="chevronDown" size={11} />
          </button>
          <Popover anchorRef={tfRef} open={open === 'tf'} onClose={close}>
            {(Object.keys(TIMEFRAMES) as TimeframeId[]).map((id) => (
              <MenuItem
                key={id}
                label={TIMEFRAMES[id].label}
                hint={TIMEFRAMES[id].description}
                checked={params.timeframe === id}
                onSelect={() => {
                  setPanelTimeframe(panel, id);
                  close();
                }}
              />
            ))}
          </Popover>
        </>
      )}

      {type.linkable && (
        <>
          <button
            ref={linkRef}
            type="button"
            className="tcc-icon-button flex items-center rounded p-1"
            title={`${PANEL_CHROME_TEXT.linkedTo} ${linkLabel}`}
            onClick={() => setOpen(open === 'link' ? null : 'link')}
          >
            <span
              className="rounded-full"
              style={{
                width: PANEL_CHROME.linkDotSize,
                height: PANEL_CHROME.linkDotSize,
                background: params.linkColor ? linkColor : 'transparent',
                border: `1.5px solid ${linkColor}`,
                boxShadow: params.linkColor ? `0 0 6px ${linkColor}` : 'none',
              }}
            />
          </button>
          <Popover anchorRef={linkRef} open={open === 'link'} onClose={close} width={MENUS.width}>
            <MenuHeading>{PANEL_MENU.linkColor}</MenuHeading>
            <MenuItem
              label={NO_LINK.label}
              swatch={NO_LINK.color}
              checked={params.linkColor === null}
              onSelect={() => {
                setPanelLink(panel, null);
                close();
              }}
            />
            {LINK_COLORS.map((c) => (
              <MenuItem
                key={c.id}
                label={c.label}
                swatch={c.color}
                checked={params.linkColor === c.id}
                onSelect={() => {
                  setPanelLink(panel, c.id);
                  close();
                }}
              />
            ))}
          </Popover>
        </>
      )}

      <div className="flex-1" />

      <button
        ref={menuRef}
        type="button"
        className="tcc-icon-button rounded p-1"
        title={PANEL_MENU.title}
        aria-label={PANEL_MENU.title}
        onClick={() => setOpen(open === 'menu' ? null : 'menu')}
      >
        <Icon name="menu" size={PANEL_CHROME.headerIconSize} />
      </button>
      <Popover anchorRef={menuRef} open={open === 'menu'} onClose={close} align="end">
        <MenuItem
          label={maximized ? PANEL_MENU.restore : PANEL_MENU.maximize}
          hint={maximizeKey}
          disabled={panel.api.location.type !== 'grid'}
          onSelect={() => {
            toggleMaximize(containerApi, panel);
            close();
          }}
        />
        <MenuItem
          label={PANEL_MENU.undock}
          disabled={panel.api.location.type === 'floating'}
          onSelect={() => {
            undockPanel(containerApi, panel);
            close();
          }}
        />
        <MenuItem
          label={PANEL_MENU.popOut}
          disabled={panel.api.location.type === 'popout'}
          onSelect={() => {
            close();
            void popOutPanel(containerApi, panel).then((ok) => {
              if (!ok) showToast(PANEL_MENU.popOutBlocked);
            });
          }}
        />
        <MenuSeparator />
        <MenuItem
          label={PANEL_MENU.closeOthers}
          disabled={panel.group.panels.length < 2}
          onSelect={() => {
            closeOthersInGroup(panel);
            close();
          }}
        />
        <MenuItem
          label={PANEL_MENU.close}
          onSelect={() => {
            close();
            panel.api.close();
          }}
        />
      </Popover>
    </div>
  );
}
