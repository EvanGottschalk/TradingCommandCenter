import type { Metadata } from 'next';
import { SETTINGS_TEXT } from '@tcc/config/ui_text';
import { SettingsView } from '@/components/shell/SettingsView';

export const metadata: Metadata = { title: SETTINGS_TEXT.title };

export default function SettingsPage() {
  return <SettingsView />;
}
