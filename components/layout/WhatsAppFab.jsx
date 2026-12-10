'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import posthog from 'posthog-js';
import { X } from 'lucide-react';
import { site, whatsappHref } from '@/data/site';
import WhatsAppIcon from '@/components/ui/WhatsAppIcon';

export default function WhatsAppFab() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const onScroll = () => setVisible(window.scrollY > 420);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  return (
    <div className="site-whatsapp fixed z-40 flex flex-col items-end gap-3">
      <AnimatePresence>
        {open ? (
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            className="site-whatsapp-panel overflow-y-auto overscroll-contain rounded-3xl border border-ink-900/10 bg-white shadow-[0_30px_70px_-30px_rgba(6,12,28,0.4)]"
          >
            <div className="bg-gradient-to-br from-electric-600 to-violet-600 px-4 py-3.5 text-white">
              <p className="text-[13.5px] font-semibold">Chat with Beltus</p>
              <p className="mt-0.5 text-[11.5px] text-white/80">Mon – Sat · 10:30 AM – 7:00 PM</p>
            </div>
            <div className="p-4">
              <p className="text-[12.5px] leading-relaxed text-mist-500">
                Tell us about your project on WhatsApp and we&apos;ll get back to you during office hours.
              </p>
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => posthog.capture('whatsapp_chat_clicked', { page_path: pathname })}
                className="mt-3 flex items-center justify-center gap-2 rounded-full bg-[#25D366] px-4 py-2.5 text-[13px] font-semibold text-white transition-transform duration-300 hover:-translate-y-0.5"
              >
                <WhatsAppIcon size={15} /> Start a chat
              </a>
              <a
                href={`tel:${site.phoneHref}`}
                className="mt-2 block text-center text-[12px] font-medium text-mist-500 hover:text-ink-900"
              >
                Or call {site.phoneDisplay}
              </a>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={open ? 'Close WhatsApp chat panel' : 'Open WhatsApp chat panel'}
        aria-expanded={open}
        className={`group relative inline-flex h-[54px] w-[54px] items-center justify-center rounded-full bg-[#25D366] text-white shadow-[0_18px_40px_-14px_rgba(37,211,102,0.75)] transition-all duration-500 ease-premium ${
          visible || open ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-4 opacity-0'
        }`}
      >
        {!open ? (
          <span className="absolute inset-0 animate-pulse-ring rounded-full bg-[#25D366]/50" aria-hidden="true" />
        ) : null}
        {open ? <X size={22} /> : <WhatsAppIcon size={24} />}
      </button>
    </div>
  );
}
