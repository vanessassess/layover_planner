import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'GateAway · Layover planner for Schiphol',
  description: 'Find out whether leaving the airport on your layover is worth it, with a timed plan back to your gate.',
};

export const viewport: Viewport = { themeColor: '#F4F0E6' };

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
