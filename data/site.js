// Single source of truth for publicly displayed Beltus business information.
// Do not add unverified stats, clients or social profiles.

const legalName = 'Beltus India Private Limited';
const building = '26 Chittaranjan Avenue';
const street = `Room No. 02, 3rd Floor, ${building}`;
const city = 'Kolkata';
const region = 'West Bengal';
const postalCode = '700012';
const country = 'India';
const locality = `${city} ${postalCode}`;

export const site = {
  name: 'Beltus',
  legalName,
  tagline: 'Digital Solutions That Move Business Forward',
  shortIntro:
    'Beltus is a Kolkata-based IT solutions and digital transformation company working across web design & development, SEO, digital marketing, lead generation and custom software / SaaS.',
  url: process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, '') || 'https://beltus.in',
  email: 'contact.beltuz@gmail.com',
  phoneDisplay: '+91 94775 42637',
  phoneHref: '+919477542637',
  whatsapp: '919477542637',
  address: {
    building,
    street,
    city,
    region,
    postalCode,
    country,
    countryCode: 'IN',
    full: `${legalName}, ${street}, ${locality}, ${region}, ${country}`,
    mapQuery: `${building}, ${locality}, ${region}, ${country}`,
  },
  hours: [
    { days: 'Monday – Saturday', time: '10:30 AM – 7:00 PM' },
    { days: 'Sunday', time: 'Closed' },
  ],
  hiring: {
    enabled: true,
    label: 'We are hiring',
    roles: [
      'Web Designer & Web Developer',
      'Telecallers & Sales Marketing Executives',
      'Digital Marketing Executives',
    ],
  },
};

// Social links: the live site renders generic href="#" placeholders, so no verified
// profile URLs exist. Featured content is surfaced through email/phone/WhatsApp instead.
export const socials = [];

export const navLinks = [
  { label: 'Home', href: '/' },
  { label: 'About', href: '/about' },
  {
    label: 'Services',
    href: '/services',
    children: [
      {
        label: 'Web Design & Development',
        href: '/services/web-design-development',
        description: 'Static, dynamic, e-commerce & SaaS builds',
        icon: 'Code2',
      },
      {
        label: 'SEO, Keywords & Optimization',
        href: '/services/seo',
        description: 'Enterprise, local and technical SEO',
        icon: 'Search',
      },
      {
        label: 'Digital Marketing',
        href: '/services/digital-marketing',
        description: 'Campaigns, social, PPC and content',
        icon: 'Megaphone',
      },
      {
        label: 'Lead Generation',
        href: '/services/lead-generation',
        description: 'Funnels, automation and geofencing',
        icon: 'Filter',
      },
      {
        label: 'SaaS & Custom Software',
        href: '/services/custom-software',
        description: 'Management systems & business apps',
        icon: 'Boxes',
      },
    ],
  },
  { label: 'Portfolio', href: '/portfolio' },
  { label: 'Blog', href: '/blog' },
  { label: 'Contact', href: '/contact' },
  { label: 'Prices', href: '/prices' },
];

export const footerQuickLinks = [
  { label: 'About Us', href: '/about' },
  { label: 'Our Services', href: '/services' },
  { label: 'Portfolio', href: '/portfolio' },
  { label: 'Blog & Insights', href: '/blog' },
  { label: 'Careers', href: '/careers' },
  { label: 'Contact', href: '/contact' },
];

export const footerServiceLinks = [
  { label: 'Web Design & Development', href: '/services/web-design-development' },
  { label: 'SEO & Search Optimization', href: '/services/seo' },
  { label: 'Digital Marketing', href: '/services/digital-marketing' },
  { label: 'Lead Generation', href: '/services/lead-generation' },
  { label: 'SaaS & Custom Software', href: '/services/custom-software' },
  { label: 'E-commerce Development', href: '/services/web-design-development#ecommerce' },
];

export const legalLinks = [
  { label: 'Privacy Policy', href: '/privacy-policy' },
  { label: 'Terms & Conditions', href: '/terms' },
];

export const mapEmbedSrc = `https://www.google.com/maps?q=${encodeURIComponent(
  site.address.mapQuery
)}&hl=en&z=15&output=embed`;

export const whatsappHref = `https://wa.me/${site.whatsapp}?text=${encodeURIComponent(
  "Hi Beltus, I'd like to discuss a project."
)}`;
