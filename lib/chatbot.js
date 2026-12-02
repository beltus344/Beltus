import { faqs, approach, industries, techStack } from '@/data/content';
import { services } from '@/data/services';
import { projects } from '@/data/projects';
import { site } from '@/data/site';
import { posts } from '@/data/blog';

const stopWords = new Set([
  'a', 'an', 'and', 'are', 'can', 'do', 'does', 'for', 'from', 'how', 'i', 'in', 'is', 'it', 'me',
  'of', 'on', 'or', 'please', 'the', 'there', 'to', 'we', 'what', 'when', 'where', 'which', 'who',
  'with', 'you', 'your', 'about', 'tell', 'more', 'much', 'many', 'get', 'want', 'need', 'would',
]);

const serviceAliases = {
  'web-design-development': ['website', 'web design', 'web development', 'web developer', 'ecommerce', 'e-commerce', 'online store', 'website redesign', 'website build'],
  seo: ['seo', 'search engine', 'google ranking', 'keywords', 'keyword', 'search optimization', 'local seo', 'technical seo', 'search ranking'],
  'digital-marketing': ['digital marketing', 'social media', 'ppc', 'paid ads', 'email marketing', 'content marketing', 'google ads', 'facebook ads', 'youtube'],
  'lead-generation': ['lead generation', 'leads', 'lead gen', 'sales funnel', 'landing page', 'geofencing', 'customer enquiries', 'customer inquiries'],
  'custom-software': ['custom software', 'software', 'saas', 'school management', 'hospital management', 'hotel booking', 'cab booking', 'billing app', 'job portal', 'news portal', 'business app', 'management system'],
};

function normalize(value) {
  return value.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, ' ').replace(/\s+/g, ' ').trim();
}

function hasAny(text, terms) {
  return terms.some((term) => text.includes(term));
}

function bulletList(items) {
  return items.map((item) => `• ${item}`).join('\n');
}

function serviceReply(service) {
  return `${service.title}\n${service.summary}\n\nWe can help with:\n${bulletList(service.highlights.slice(0, 6).map((item) => `${item.label}: ${item.body}`))}\n\nTell us what you’re planning and we can suggest a suitable scope.`;
}

function bestFaq(query) {
  const words = normalize(query).split(' ').filter((word) => word.length > 2 && !stopWords.has(word));
  if (!words.length) return null;

  let best = null;
  let bestScore = 0;
  for (const faq of faqs) {
    const question = normalize(faq.q);
    const score = words.reduce((total, word) => total + (question.includes(word) ? 1 : 0), 0);
    if (score > bestScore) {
      best = faq;
      bestScore = score;
    }
  }
  return bestScore >= Math.min(2, words.length) ? best : null;
}

export function answerBeltusQuestion(rawQuestion) {
  const question = normalize(rawQuestion);

  if (!question) return 'Please type a question about Beltus, our services, or how to get in touch.';

  if (/^(hi|hello|hey|good morning|good afternoon|good evening|namaste)(\b| )/.test(question)) {
    return 'Hello! Welcome to Beltus. I can help with our web design and development, SEO, digital marketing, lead generation, custom software, project process, careers, and contact details. What would you like to know?';
  }

  if (hasAny(question, ['contact', 'email', 'phone', 'call', 'whatsapp', 'address', 'location', 'where are', 'office', 'opening hours', 'working hours', 'business hours', 'open on sunday'])) {
    return `You can reach Beltus by email at ${site.email}, call or WhatsApp ${site.phoneDisplay}, or use the contact form on the website.\n\nOffice: ${site.address.full}\nHours: Monday–Saturday, 10:30 AM–7:00 PM. Sunday: closed. We aim to respond to enquiries within one working day.`;
  }

  if (hasAny(question, ['career', 'careers', 'job opening', 'jobs', 'vacancy', 'vacancies', 'hiring', 'apply for a job', 'send my cv', 'work at beltus'])) {
    return site.hiring.enabled
      ? `Beltus is currently hiring in Kolkata for:\n${bulletList(site.hiring.roles)}\n\nTo apply, email your CV to ${site.email} with the role name in the subject line. More details are on the Careers page.`
      : 'There are no current openings listed on the Beltus website. Please contact us if you would like to share your CV.';
  }

  if (hasAny(question, ['price', 'pricing', 'cost', 'how much', 'budget', 'quote', 'quotation', 'packages', 'package'])) {
    return 'Beltus does not publish fixed prices or packages. Project pricing depends on the scope, page count, custom functionality, integrations, and support needed. The team provides a written scope and cost before work begins, and can phase a project. Share your requirements through the contact form or email us at ' + site.email + ' for a quote.';
  }

  if (hasAny(question, ['how long', 'timeline', 'turnaround', 'when can', 'delivery time', 'deadline', 'launch date'])) {
    return 'A focused brochure or service website usually takes a few weeks after content is approved. Larger custom platforms and management systems are delivered in stages over a longer period. Beltus sets out dates after agreeing the scope, content readiness, and feedback process.';
  }

  if (hasAny(question, ['portfolio', 'past work', 'previous work', 'case study', 'case studies', 'clients', 'client list', 'results', 'projects', 'show me your work'])) {
    const names = projects.slice(0, 6).map((project) => project.title);
    return `The Beltus website presents solution blueprints to show how products can be structured. They are illustrative concepts, not claimed client projects or completed case studies. Examples include:\n${bulletList(names)}\n\nBrowse them on the [Portfolio page](/portfolio). No client names or performance results are published.`;
  }

  const matchingService = services.find((service) => {
    const terms = [service.title.toLowerCase(), service.shortTitle.toLowerCase(), ...(serviceAliases[service.slug] || [])];
    return terms.some((term) => question.includes(normalize(term)));
  });
  if (matchingService) return serviceReply(matchingService);

  if (hasAny(question, ['service', 'services', 'what do you offer', 'what does beltus do', 'how can beltus help', 'what can beltus do', 'offerings'])) {
    return `Beltus offers five core services:\n${bulletList(services.map((service) => `${service.title}: ${service.summary}`))}\n\nExplore the full details on the [Services page](/services).`;
  }

  if (hasAny(question, ['website pages', 'pages on the website', 'pages on this site', 'website sections', 'what pages', 'site navigation', 'navigation', 'what is on the website', 'what can i find on the website', 'tell me about the website'])) {
    return `Here’s what you can find on the Beltus website:\n• [Home](/): an overview of Beltus and its services\n• [About](/about): the company, its values, and approach\n• [Services](/services): web development, SEO, digital marketing, lead generation, and custom software\n• [Portfolio](/portfolio): illustrative solution blueprints\n• [Blog](/blog): practical articles about websites, SEO, marketing, and software\n• [Careers](/careers): current Kolkata openings\n• [Contact](/contact): enquiry form, phone, email, WhatsApp, address, and office hours\n• [Privacy Policy](/privacy-policy) and [Terms](/terms).`;
  }

  if (hasAny(question, ['home page', 'homepage', 'home section'])) {
    return `The [Home page](/) introduces Beltus and its digital services. It covers web design and development, SEO, digital marketing, lead generation, custom software, the project process, industries served, solution blueprints, FAQs, and ways to get in touch.`;
  }

  if (hasAny(question, ['about page', 'company story', 'tell me about beltus', 'about beltus', 'who is beltus', 'company', 'your team', 'mission', 'values'])) {
    return `Beltus is a Kolkata-based IT solutions and digital transformation company. ${site.shortIntro}\n\nIts stated values are inclusivity, integrity, adaptability, excellence, and sustainability. Read more on the [About page](/about).`;
  }

  if (hasAny(question, ['blog', 'articles', 'insights', 'what do you write about'])) {
    return `The [Beltus Blog](/blog) publishes practical articles about web development, SEO, digital marketing, SaaS, automation, and technology. Recent articles include:\n${bulletList(posts.slice(0, 5).map((post) => post.title))}`;
  }

  if (hasAny(question, ['privacy policy', 'privacy', 'personal data', 'terms and conditions', 'terms of use'])) {
    return 'The website explains how enquiry and newsletter information is used in its [Privacy Policy](/privacy-policy). The [Terms and Conditions](/terms) cover website use, project proposals, intellectual property, and other engagement terms.';
  }

  if (hasAny(question, ['process', 'how do you work', 'how does a project', 'project stages', 'workflow', 'methodology'])) {
    return `Beltus projects follow these stages:\n${bulletList(approach.map((stage) => `${stage.title}: ${stage.body}`))}\n\nThe exact scope and schedule are agreed before work begins.`;
  }

  if (hasAny(question, ['support after launch', 'after launch', 'maintenance', 'website support', 'updates after', 'ongoing support'])) {
    return 'Yes. Beltus can agree post-launch support for monitoring, backups, security updates, small changes, and reporting. The exact support scope is documented for each project.';
  }

  if (hasAny(question, ['technology', 'tech stack', 'programming language', 'framework', 'react', 'next.js', 'node.js', 'database'])) {
    return `The published Beltus technology stack includes:\n${bulletList(techStack.map((item) => `${item.name} (${item.group})`))}\n\nThe specific stack is selected to fit the project requirements.`;
  }

  if (hasAny(question, ['industry', 'industries', 'business type', 'businesses do you work', 'who do you work with', 'school', 'hospital', 'hotel', 'retail', 'healthcare', 'education'])) {
    return `The website highlights work for businesses and institutions including:\n${bulletList(industries.map((industry) => `${industry.title}: ${industry.body}`))}`;
  }

  const faq = bestFaq(rawQuestion);
  if (faq) return faq.a;

  return 'I can help with information about Beltus and this website, including the company, services, pricing, project timelines, work process, portfolio, blog, careers, and contact details. You can also ask me about a specific page or service.';
}
