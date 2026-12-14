import type { Metadata } from 'next';
import { NAV_SECTIONS } from '@tcc/config/navigation';
import { SectionWorkspace } from '@/components/workspace/SectionWorkspace';

const section = NAV_SECTIONS.find((s) => s.id === 'analysis')!;

export const metadata: Metadata = { title: section.label };

export default function AnalysisPage() {
  return <SectionWorkspace section="analysis" />;
}
