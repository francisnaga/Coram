import type { Metadata, Viewport } from 'next';
import './globals.css';
import Providers from '@/components/Providers';

export const metadata: Metadata = {
  title: { default: 'Coram', template: '%s · Coram' },
  description: 'Matters, diary, tasks and clients for legal chambers.',
  appleWebApp: { capable: true, title: 'Coram', statusBarStyle: 'default' },
};

export const viewport: Viewport = {
  width: 'device-width',
  themeColor: '#f7f9ff',
  initialScale: 1,
  viewportFit: 'cover',
  interactiveWidget: 'resizes-content',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
