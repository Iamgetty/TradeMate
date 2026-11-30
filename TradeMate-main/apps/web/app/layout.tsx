import type { Metadata } from 'next';
import Script from 'next/script';
import './globals.css';
export const metadata: Metadata = {
  title: 'TradeMate — Trade Smart. Trade Direct.',
  description: 'Discover and submit opportunities across ten contract categories, connect with counterparties and agree contracts. Trade Smart. Trade Direct.',
  applicationName: 'TradeMate',
};
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <head>
        <link rel="stylesheet" href="/tm/tm-black-dark.css?v=2" />
        <link rel="stylesheet" href="/tm/tm-uc-fixes.css?v=1" />
        <link rel="stylesheet" href="/tm/tm-light-fixes.css?v=1" />
      </head>
      <body>
        {children}
        <Script src="/tm/boot-gate.js?v=1" strategy="beforeInteractive" />
        <Script src="/tm/home-categories.js?v=2" strategy="beforeInteractive" />
        <Script src="/tm/home-promos.js?v=5" strategy="beforeInteractive" />
        <Script src="/tm/explore-tidy.js?v=1" strategy="beforeInteractive" />
        <Script src="/tm/category-slides.js?v=4" strategy="afterInteractive" />
        <Script src="/tm/remove-default-market.js?v=2" strategy="afterInteractive" />
        <Script src="/tm/profile-photo-preview.js?v=1" strategy="afterInteractive" />
        <Script src="/tm/tm-landing-black.js?v=1" strategy="afterInteractive" />
        <Script src="/tm/tm-black-chrome.js?v=1" strategy="afterInteractive" />
        <Script src="/tm/scout-mobile.js?v=3" strategy="afterInteractive" />
      </body>
    </html>
  );
}
