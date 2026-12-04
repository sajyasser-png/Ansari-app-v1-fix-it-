import type { Metadata, Viewport } from 'next';
import Script from 'next/script';
import { ErrorBoundary } from '@/components/ansari/ErrorBoundary';
import { FirebaseProvider } from '@/components/ansari/FirebaseProvider';
import { AuthSheet } from '@/components/ansari/AuthSheet';
import { OfflineIndicator } from '@/components/ansari/PWAControls';
import './globals.css';

export const viewport: Viewport = {
  themeColor: '#CA8A04',
  width: 'device-width',
  initialScale: 1,
};

export const metadata: Metadata = {
  title: "Ansari · Ask about the Qur'an and Sunnah",
  description:
    "Ask Ansari about the Qur'an and Sunnah. Every answer cites its sources, so you can open the original text and verify.",
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Ansari',
  },
  icons: {
    icon: [
      { url: '/favicon.svg', type: 'image/svg+xml' },
      { url: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: '/apple-touch-icon.png',
  },
  openGraph: {
    title: "Ansari · Ask about the Qur'an and Sunnah",
    description:
      "Ask Ansari about the Qur'an and Sunnah. Every answer cites its sources, so you can open the original text and verify.",
    type: 'website',
    images: ['/og-image.png'],
  },
  twitter: {
    card: 'summary_large_image',
    title: "Ansari · Ask about the Qur'an and Sunnah",
    description:
      "Ask Ansari about the Qur'an and Sunnah. Every answer cites its sources, so you can open the original text and verify.",
    images: ['/og-image.png'],
  },
};

const BOOTSTRAP_SCRIPT = `(function() {
  try {
    var saved = localStorage.getItem('ansari-theme');
    var prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    if (saved === 'dark' || (!saved && prefersDark)) {
      document.documentElement.classList.add('dark');
    }
  } catch (e) {}

  var TARGET_SW_VER = 'v4-20261202';
  try {
    var currentVer = localStorage.getItem('ansari-sw-cache-ver');
    if (currentVer !== TARGET_SW_VER) {
      localStorage.setItem('ansari-sw-cache-ver', TARGET_SW_VER);
      if ('caches' in window) {
        caches.keys().then(function(keys) {
          return Promise.all(keys.map(function(k) { return caches.delete(k); }));
        }).catch(function() {});
      }
    }
  } catch (e) {}

  if ('serviceWorker' in navigator) {
    var hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', function() {
      if (!hadController) return;
      try {
        if (sessionStorage.getItem('ansari-sw-reloaded') === TARGET_SW_VER) return;
        sessionStorage.setItem('ansari-sw-reloaded', TARGET_SW_VER);
      } catch (e) {}
      window.location.reload();
    });
    window.addEventListener('load', function() {
      navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then(function(reg) {
        if (!reg) return;
        reg.update().catch(function() {});
        if (reg.waiting) {
          reg.waiting.postMessage({ type: 'SKIP_WAITING' });
        }
      }).catch(function() {});
    });
  }
})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-screen overflow-hidden" suppressHydrationWarning>
        <Script id="ansari-bootstrap" strategy="beforeInteractive">
          {BOOTSTRAP_SCRIPT}
        </Script>
        <ErrorBoundary>
          <FirebaseProvider>
            {children}
            <AuthSheet />
            <OfflineIndicator />
          </FirebaseProvider>
        </ErrorBoundary>
      </body>
    </html>
  );
}
