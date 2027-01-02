import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = { title: { default: 'DWMS', template: '%s | DWMS' }, description: 'Daily Work Management System', robots: { index: false } };
export const viewport: Viewport = { themeColor: '#171717', viewportFit: 'cover' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
