import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';
import Navbar from '@/components/Navbar';
import PwaManager from '@/components/PwaManager';
import OnboardingTour from '@/components/OnboardingTour';
import LiveTutorial from '@/components/LiveTutorial';
import EmailBindingPrompt from '@/components/EmailBindingPrompt';

const inter = Inter({ subsets: ['latin'], display: 'swap' });

// Apply persisted appearance settings while the document is still being parsed.
// Waiting for Navbar's effect causes a light frame to be painted on slow routes.
const appearanceBootstrap = `
  (() => {
    try {
      const root = document.documentElement;
      root.dataset.theme = localStorage.getItem('starwrite:theme') === 'dark' ? 'dark' : 'light';
      const savedScale = localStorage.getItem('starwrite:font-scale');
      root.dataset.fontScale = savedScale === 'small' || savedScale === 'large' ? savedScale : 'normal';
    } catch (_) {}
  })();
`;

export const metadata: Metadata = {
  title: {
    default: 'StarWrite',
    template: '%s · StarWrite',
  },
  description: '记录灵感、分享创作，与有趣的人交流。',
  applicationName: 'StarWrite',
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [
      { url: '/icon-star-v2-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icon-star-v2-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/apple-touch-icon-star-v2.png', sizes: '180x180', type: 'image/png' }],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'StarWrite',
  },
  formatDetection: {
    telephone: false,
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#f7f6f1',
  colorScheme: 'light',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: appearanceBootstrap }} />
      </head>
      <body className={inter.className}>
        <Navbar />
        <main className="max-w-6xl mx-auto px-4 py-6 animate-fade-in">
          {children}
        </main>
        <PwaManager />
        <EmailBindingPrompt />
        <OnboardingTour />
        <LiveTutorial />
      </body>
    </html>
  );
}
