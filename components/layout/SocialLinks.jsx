import { Facebook, Instagram, Linkedin } from 'lucide-react';

const socialLinks = [
  { label: 'Instagram', href: 'https://www.instagram.com/beltussoftwar/?hl=en', Icon: Instagram },
  { label: 'Facebook', href: 'https://www.facebook.com/profile.php?id=61597009988927', Icon: Facebook },
  { label: 'LinkedIn', href: 'https://www.linkedin.com/company/144218201/admin/dashboard/', Icon: Linkedin },
];

export default function SocialLinks({ iconSize = 16 }) {
  return (
    <nav aria-label="Beltus social links" className="flex shrink-0 items-center">
      {socialLinks.map(({ label, href, Icon }) => (
        <a
          key={label}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={label}
          className="group relative grid h-11 w-8 place-items-center rounded-full text-mist-100 transition-colors hover:bg-white/10 hover:text-cyan-300 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cyan-300 sm:w-11"
        >
          <Icon size={iconSize} aria-hidden="true" />
          <span
            aria-hidden="true"
            className="pointer-events-none invisible absolute right-0 top-full z-10 whitespace-nowrap rounded-md border border-white/10 bg-ink-950 px-2 py-1 text-xs font-medium text-white shadow-md group-hover:visible group-focus-visible:visible"
          >
            {label}
          </span>
        </a>
      ))}
    </nav>
  );
}
