import type { Metadata, Viewport } from 'next';
import { Bricolage_Grotesque } from 'next/font/google';
import { AmbientField } from '@/components/ambient-field';
import './caller.css';

const bricolage = Bricolage_Grotesque({
  subsets: ['latin'],
  variable: '--font-bricolage',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Lumen Mobile support line',
  description:
    'Talk to the Lumen Mobile voice support agent. A demo with made-up data and no phone number.',
};

export const viewport: Viewport = { themeColor: '#f2b632' };

// Its own root layout, like the dashboard, so neither screen inherits the other's styles.
export default function CallerLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={bricolage.variable}>
      <body className="caller-root">
        <AmbientField />
        {children}
      </body>
    </html>
  );
}
