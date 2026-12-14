import Hero from '@/components/sections/Hero';
import HomeLoadingIntro from '@/components/ui/HomeLoadingIntro';
import Marquee from '@/components/sections/Marquee';
import BrandIntro from '@/components/sections/BrandIntro';
import ServicesOverview from '@/components/sections/ServicesOverview';
import WhyChoose from '@/components/sections/WhyChoose';
import TechInnovation from '@/components/sections/TechInnovation';
import FeaturedSolutions from '@/components/sections/FeaturedSolutions';
import SeoShowcase from '@/components/sections/SeoShowcase';
import MarketingShowcase from '@/components/sections/MarketingShowcase';
import WebShowcase from '@/components/sections/WebShowcase';
import Process from '@/components/sections/Process';
import Industries from '@/components/sections/Industries';
import PortfolioPreview from '@/components/sections/PortfolioPreview';
import Testimonials from '@/components/sections/Testimonials';
import Faq from '@/components/sections/Faq';
import CtaBand from '@/components/sections/CtaBand';
import JsonLd from '@/components/seo/JsonLd';
import { baseUrl, faqSchema, organizationSchema, localBusinessSchema, breadcrumbSchema } from '@/lib/seo';
import { faqs } from '@/data/content';

export const metadata = {
  title: {
    absolute: 'Beltus — Web Development, SEO & Digital Transformation Company in Kolkata',
  },
  description:
    'Beltus is a Kolkata-based IT solutions company delivering web design & development, SEO, digital marketing, lead generation and custom SaaS software. Transforming ideas into powerful digital experiences.',
  alternates: { canonical: baseUrl },
};

export default function HomePage() {
  return (
    <>
      <JsonLd
        data={[
          organizationSchema(),
          localBusinessSchema(),
          faqSchema(faqs),
          breadcrumbSchema([{ name: 'Home', path: '/' }]),
        ]}
      />
      <HomeLoadingIntro />
      <Hero />
      <Marquee />
      <BrandIntro />
      <ServicesOverview theme="light" />
      <WhyChoose />
      <TechInnovation />
      <WebShowcase />
      <FeaturedSolutions />
      <SeoShowcase />
      <MarketingShowcase />
      <Process />
      <Industries />
      <PortfolioPreview />
      <Testimonials />
      <Faq />
      <CtaBand />
    </>
  );
}
