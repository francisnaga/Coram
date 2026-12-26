import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';
import Providers from '@/components/Providers';

// Only downloaded where the system font is not San Francisco.
const inter = Inter({ subsets: ['latin'], variable: '--font-inter', preload: false });

export const metadata: Metadata = {
  title: { default: 'Coram', template: '%s · Coram' },
  description: 'Matters, diary, tasks and clients for legal chambers.',
  appleWebApp: { capable: true, title: 'Coram', statusBarStyle: 'default' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  interactiveWidget: 'resizes-content',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#faf9f5' },
    { media: '(prefers-color-scheme: dark)', color: '#141413' },
  ],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={inter.variable}>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
