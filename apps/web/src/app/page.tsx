import { redirect } from 'next/navigation';
import { DEFAULT_SECTION_HREF } from '@tcc/config/navigation';

export default function HomePage() {
  redirect(DEFAULT_SECTION_HREF);
}
