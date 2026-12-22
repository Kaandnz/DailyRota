import type { Metadata, Viewport } from 'next';
import './globals.css';
import { backScript } from '@/hooks/history';
import { themeScript } from '@/hooks/use-device';

const title = 'Rota: paran, planların ve evin tek yerde';
const description =
  'Harcamalarını, faturalarını, işlerini, alışverişini ve ev düzenini Türkçe konuşarak ya da yazarak yönet. İnternet olmadan da çalışır.';
export const metadata: Metadata = {
  metadataBase: new URL('https://dailyrota.web.app'),
  title,
  description,
  applicationName: 'Rota',
  manifest: '/manifest.webmanifest',
  alternates: { canonical: '/' },
  icons: {
    icon: [
      { url: '/favicon.svg', type: 'image/svg+xml' },
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: { url: '/icons/apple-touch-icon.png', sizes: '180x180' },
  },
  appleWebApp: { capable: true, title: 'Rota', statusBarStyle: 'default' },
  formatDetection: { telephone: false },
  openGraph: {
    title,
    description,
    type: 'website',
    locale: 'tr_TR',
    url: '/',
    images: [{ url: '/icons/og.png', width: 1200, height: 630 }],
  },
};
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  interactiveWidget: 'resizes-content',
  themeColor: '#0f4332',
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="tr" suppressHydrationWarning>
      <head>
        <link
          rel="preload"
          href="/fonts/sofia-sans-latin-wght-normal.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        <script dangerouslySetInnerHTML={{ __html: backScript }} />
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
