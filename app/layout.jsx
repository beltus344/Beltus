import './globals.css';
import StoreProvider from '@/redux/StoreProvider';
import MotionPreferences from '@/components/layout/MotionPreferences';
import DateFieldPicker from '@/components/layout/DateFieldPicker';
import SiteChrome from '@/components/layout/SiteChrome';
import CookieConsent from '@/components/privacy/CookieConsent';
import JsonLd from '@/components/seo/JsonLd';
import { organizationSchema, localBusinessSchema, baseUrl } from '@/lib/seo';
import { site } from '@/data/site';

export const metadata = {
  metadataBase: new URL(baseUrl),
  title: {
    default: 'Beltus — Web Development, SEO & Digital Transformation Company in Kolkata',
    template: '%s | Beltus',
  },
  description: site.shortIntro,
  applicationName: 'Beltus',
  authors: [{ name: 'Beltus', url: baseUrl }],
  creator: 'Beltus',
  publisher: 'Beltus',
  formatDetection: { telephone: true, email: true, address: true },
  icons: {
    icon: [{ url: '/logo.png', type: 'image/png' }],
    apple: [{ url: '/logo.png', type: 'image/png' }],
  },
  manifest: '/site.webmanifest',
  openGraph: {
    type: 'website',
    siteName: 'Beltus',
    locale: 'en_IN',
    url: baseUrl,
    title: 'Beltus — Web Development, SEO & Digital Transformation Company in Kolkata',
    description: site.shortIntro,
    images: [{ url: '/og-image.svg', width: 1200, height: 630, alt: 'Beltus — Digital Solutions' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Beltus — Web Development, SEO & Digital Transformation',
    description: site.shortIntro,
    images: ['/og-image.svg'],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1 },
  },
  alternates: { canonical: baseUrl },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#04050A' },
  ],
};

export default function RootLayout({ children }) {
  return (
    <html lang="en-IN" suppressHydrationWarning>
      <body>
        <JsonLd data={[organizationSchema(), localBusinessSchema()]} />
        <StoreProvider>
          <MotionPreferences />
          <DateFieldPicker />
          <a
            href="#main"
            className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[80] focus:rounded-full focus:bg-ink-950 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
          >
            Skip to content
          </a>
          <CookieConsent><SiteChrome>{children}</SiteChrome></CookieConsent>
        </StoreProvider>
      </body>
    </html>
  );
}
