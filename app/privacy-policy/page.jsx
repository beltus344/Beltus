import PageHero from '@/components/sections/PageHero';
import JsonLd from '@/components/seo/JsonLd';
import { buildMetadata, breadcrumbSchema } from '@/lib/seo';
import { site } from '@/data/site';

export const metadata = buildMetadata({
  title: 'Privacy Policy',
  description: 'How Beltus collects, uses and protects information submitted through this website.',
  path: '/privacy-policy',
});

const sections = [
  {
    h: 'Who we are',
    p: [
      `This website is operated by ${site.name}, located at ${site.address.full}. You can contact us at ${site.email} or ${site.phoneDisplay}.`,
    ],
  },
  {
    h: 'What information we collect',
    p: [
      'We collect only the information you choose to provide through our contact and newsletter forms: your name, email address, phone number, company name (optional), service of interest, budget range (optional) and your message.',
      'We may also collect anonymised technical information such as page views and referrers through privacy-respecting analytics, in order to understand which pages are useful.',
    ],
  },
  {
    h: 'How we use your information',
    p: [
      'Enquiry details are used solely to respond to your request, prepare a proposal and communicate about the project. Newsletter addresses are used to send occasional articles and updates.',
      'We do not sell, rent or trade your personal information. We do not add you to unrelated marketing lists without your consent.',
    ],
  },
  {
    h: 'Third-party processors',
    p: [
      'Where configured, form submissions may be delivered through an email or webhook provider, and newsletter addresses may be stored with an email marketing platform. These providers process the data on our instructions. Mapping embeds and analytics may set their own cookies under their respective policies.',
    ],
  },
  {
    h: 'Data retention',
    p: [
      'Enquiries are retained for as long as needed to serve the business relationship and for reasonable record-keeping. You may request deletion at any time by writing to us.',
    ],
  },
  {
    h: 'Your rights',
    p: [
      'You can ask us for a copy of the personal data we hold about you, request corrections, or ask us to delete it. Write to us at the email address above and we will respond within a reasonable period.',
    ],
  },
  {
    h: 'Cookies',
    p: [
      'This site uses minimal, functional storage (for example, remembering that you dismissed the hiring banner within a session). Embedded maps and any analytics tooling may set additional cookies.',
    ],
  },
  {
    h: 'Security',
    p: [
      'We use HTTPS, restrict access to submitted data and keep our dependencies patched. No transmission over the internet is completely secure, so please avoid sending sensitive personal or financial details through the contact form.',
    ],
  },
  {
    h: 'Changes to this policy',
    p: [
      'If this policy changes materially, the updated version will be published on this page. This policy was last reviewed in November 2026.',
    ],
  },
];

export default function PrivacyPage() {
  return (
    <>
      <JsonLd
        data={[
          breadcrumbSchema([
            { name: 'Home', path: '/' },
            { name: 'Privacy Policy', path: '/privacy-policy' },
          ]),
        ]}
      />
      <PageHero
        eyebrow="Legal"
        title="Privacy Policy"
        description="What we collect, why we collect it, and how to have it removed. Written in plain language."
        breadcrumbs={[{ name: 'Privacy Policy', path: '/privacy-policy', current: true }]}
      />
      <section className="section bg-white">
        <div className="container-x">
          <div className="mx-auto max-w-3xl">
            {sections.map((s) => (
              <div key={s.h} className="mb-9">
                <h2 className="font-display text-[19px] font-semibold text-ink-900">{s.h}</h2>
                {s.p.map((para) => (
                  <p key={para.slice(0, 24)} className="mt-2.5 text-[14px] leading-relaxed text-mist-500">
                    {para}
                  </p>
                ))}
              </div>
            ))}
            <div className="rounded-2xl border border-ink-900/[0.08] bg-mist-50 p-5">
              <p className="text-[13px] leading-relaxed text-mist-600">
                Questions about this policy? Email{' '}
                <a href={`mailto:${site.email}`} className="font-semibold text-ink-900 underline decoration-dotted">
                  {site.email}
                </a>{' '}
                or call {site.phoneDisplay} (Mon–Sat, 10:30 AM – 7:00 PM).
              </p>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
