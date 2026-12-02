import { site } from '@/data/site';

export const baseUrl = site.url;

/**
 * Builds a Next.js metadata object with sensible defaults for every page.
 */
export function buildMetadata({
  title,
  description,
  path = '/',
  keywords = [],
  ogType = 'website',
  image = '/og-image.svg',
  noIndex = false,
}) {
  const url = `${baseUrl}${path === '/' ? '' : path}`;
  const fullTitle = title.includes('Beltus') ? title : `${title} | Beltus`;
  const imageUrl = /^https?:\/\//i.test(image) ? image : `${baseUrl}${image}`;

  return {
    // `absolute` bypasses the root layout title template so the suffix is not
    // appended twice.
    title: { absolute: fullTitle },
    description,
    keywords: [
      'Beltus',
      'web development Kolkata',
      'SEO company Kolkata',
      'digital marketing Kolkata',
      'SaaS development India',
      'lead generation',
      ...keywords,
    ],
    alternates: { canonical: url },
    robots: noIndex
      ? { index: false, follow: false }
      : { index: true, follow: true, googleBot: { index: true, follow: true } },
    openGraph: {
      type: ogType,
      title: fullTitle,
      description,
      url,
      siteName: site.name,
      locale: 'en_IN',
      images: [{ url: imageUrl, width: 1200, height: 630, alt: `${site.name} — ${title}` }],
    },
    twitter: {
      card: 'summary_large_image',
      title: fullTitle,
      description,
      images: [imageUrl],
    },
  };
}

export function organizationSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': `${baseUrl}/#organization`,
    name: site.name,
    url: baseUrl,
    email: site.email,
    telephone: site.phoneDisplay,
    description: site.shortIntro,
    address: {
      '@type': 'PostalAddress',
      streetAddress: site.address.street,
      addressLocality: site.address.city,
      addressRegion: site.address.region,
      postalCode: site.address.postalCode,
      addressCountry: site.address.countryCode,
    },
    contactPoint: [
      {
        '@type': 'ContactPoint',
        telephone: site.phoneDisplay,
        email: site.email,
        contactType: 'customer support',
        areaServed: 'IN',
        availableLanguage: ['English', 'Bengali', 'Hindi'],
      },
    ],
    knowsAbout: [
      'Web Design and Development',
      'Search Engine Optimization',
      'Digital Marketing',
      'Lead Generation',
      'SaaS Development',
      'Custom Software Development',
    ],
  };
}

export function localBusinessSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'ProfessionalService',
    '@id': `${baseUrl}/#localbusiness`,
    name: site.name,
    url: baseUrl,
    email: site.email,
    telephone: site.phoneDisplay,
    image: `${baseUrl}/og-image.svg`,
    description: site.shortIntro,
    address: {
      '@type': 'PostalAddress',
      streetAddress: site.address.street,
      addressLocality: site.address.city,
      addressRegion: site.address.region,
      postalCode: site.address.postalCode,
      addressCountry: site.address.countryCode,
    },
    geo: { '@type': 'GeoCoordinates', latitude: 22.6385, longitude: 88.4138 },
    areaServed: [
      { '@type': 'City', name: 'Kolkata' },
      { '@type': 'State', name: 'West Bengal' },
      { '@type': 'Country', name: 'India' },
    ],
    priceRange: '₹₹',
    openingHoursSpecification: [
      {
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
        opens: '10:30',
        closes: '19:00',
      },
    ],
  };
}

export function breadcrumbSchema(items = []) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: `${baseUrl}${item.path}`,
    })),
  };
}

export function serviceSchema({ name, description, path }) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Service',
    name,
    description,
    serviceType: name,
    url: `${baseUrl}${path}`,
    provider: { '@id': `${baseUrl}/#organization` },
    areaServed: { '@type': 'Country', name: 'India' },
  };
}

export function faqSchema(faqs = []) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((item) => ({
      '@type': 'Question',
      name: item.q,
      acceptedAnswer: { '@type': 'Answer', text: item.a },
    })),
  };
}

export function articleSchema({ title, description, path, datePublished, author }) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: title,
    description,
    datePublished,
    dateModified: datePublished,
    author: { '@type': 'Organization', name: author || site.name },
    publisher: { '@id': `${baseUrl}/#organization` },
    mainEntityOfPage: { '@type': 'WebPage', '@id': `${baseUrl}${path}` },
  };
}
