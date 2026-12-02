import PageHero from '@/components/sections/PageHero';
import JsonLd from '@/components/seo/JsonLd';
import { buildMetadata, breadcrumbSchema } from '@/lib/seo';
import { site } from '@/data/site';

export const metadata = buildMetadata({
  title: 'Terms & Conditions',
  description: 'Terms governing the use of the Beltus website and the basis of project engagements.',
  path: '/terms',
});

const sections = [
  {
    h: '1. Acceptance of terms',
    p: [
      `By using this website you agree to these terms. If you do not agree, please discontinue use. The website is operated by ${site.name}, ${site.address.full}.`,
    ],
  },
  {
    h: '2. Website content',
    p: [
      'Content on this site is provided for general information about our services. Articles and guides are educational and do not constitute professional advice for your specific situation.',
      'Solution blueprints published on the portfolio pages are illustrative architectures, clearly labelled as such. They are not presented as completed client projects, and no client names, logos or results are claimed.',
    ],
  },
  {
    h: '3. Enquiries and proposals',
    p: [
      'Submitting an enquiry does not create a contract. Any engagement begins only after a written proposal is agreed and, where applicable, a deposit is received. Scope, deliverables, timeline and payment terms are defined in that proposal.',
    ],
  },
  {
    h: '4. Intellectual property',
    p: [
      'The Beltus name, logo and the design of this website belong to Beltus. Third-party trademarks referenced on this site (for example, technology or platform names) remain the property of their respective owners.',
      'On completion of a paid engagement and settlement of invoices, ownership of the delivered project assets is transferred as defined in the project agreement.',
    ],
  },
  {
    h: '5. Client responsibilities',
    p: [
      'Timely delivery depends on the client providing content, feedback, approvals and access to required accounts. Delays in these inputs may shift the project timeline.',
    ],
  },
  {
    h: '6. Limitations of liability',
    p: [
      'We take care to keep information accurate and services reliable, but we do not warrant that the website will be uninterrupted or error-free. To the extent permitted by law, Beltus is not liable for indirect or consequential loss arising from use of this website.',
    ],
  },
  {
    h: '7. External links',
    p: [
      'This site links to third-party resources. We are not responsible for their content, availability or privacy practices.',
    ],
  },
  {
    h: '8. Governing law',
    p: [
      'These terms are governed by the laws of India, and any dispute is subject to the jurisdiction of the courts of Kolkata, West Bengal.',
    ],
  },
  {
    h: '9. Contact',
    p: [`Questions about these terms can be sent to ${site.email} or raised by phone on ${site.phoneDisplay}.`],
  },
];

export default function TermsPage() {
  return (
    <>
      <JsonLd
        data={[
          breadcrumbSchema([
            { name: 'Home', path: '/' },
            { name: 'Terms & Conditions', path: '/terms' },
          ]),
        ]}
      />
      <PageHero
        eyebrow="Legal"
        title="Terms & Conditions"
        description="The basis on which this website is provided and how project engagements are structured."
        breadcrumbs={[{ name: 'Terms', path: '/terms', current: true }]}
      />
      <section className="section bg-white">
        <div className="container-x">
          <div className="mx-auto max-w-3xl">
            {sections.map((s) => (
              <div key={s.h} className="mb-8">
                <h2 className="font-display text-[18px] font-semibold text-ink-900">{s.h}</h2>
                {s.p.map((para) => (
                  <p key={para.slice(0, 24)} className="mt-2.5 text-[14px] leading-relaxed text-mist-500">
                    {para}
                  </p>
                ))}
              </div>
            ))}
            <p className="text-[12px] text-mist-400">
              Last reviewed: November 2026. Replace or review these terms with qualified legal advice before
              commercial deployment.
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
