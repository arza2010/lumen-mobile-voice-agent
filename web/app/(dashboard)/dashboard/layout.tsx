import type { Metadata } from 'next';
import { Bricolage_Grotesque } from 'next/font/google';
import { AmbientField } from '@/components/ambient-field';
import './dashboard.css';
import './manager.css';
import { DashNav } from './nav';

const bricolage = Bricolage_Grotesque({
  subsets: ['latin'],
  variable: '--font-bricolage',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Lumen Mobile support desk',
  description: 'Manager dashboard for the Lumen Mobile voice agent (mock data only).',
  robots: { index: false, follow: false },
};

// This is its own root layout, so the dashboard does not inherit the caller screen's chrome.
export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={bricolage.variable}>
      <body className="dash">
        <AmbientField />
        <DashNav />
        {children}
      </body>
    </html>
  );
}
