'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import Header from '@/components/layout/Header';
import Footer from '@/components/layout/Footer';
import AnnouncementBar from '@/components/layout/AnnouncementBar';
import WhatsAppFab from '@/components/layout/WhatsAppFab';
import Chatbot from '@/components/layout/Chatbot';
import ScrollProgress from '@/components/layout/ScrollProgress';

export default function SiteChrome({ children }) {
  const pathname = usePathname();
  const inWorkspace = pathname === '/employee-payments' || pathname === '/portal' || pathname.startsWith('/portal/');
  const inAccessFlow = pathname === '/login' || pathname === '/reset-password';

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;

    const root = document.documentElement;
    const updateKeyboardInset = () => {
      const editing = document.activeElement?.matches('input, textarea, [contenteditable="true"]');
      const inset = editing && viewport.scale === 1
        ? Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)
        : 0;
      root.style.setProperty('--keyboard-inset', `${Math.round(inset)}px`);
    };

    viewport.addEventListener('resize', updateKeyboardInset);
    viewport.addEventListener('scroll', updateKeyboardInset);
    return () => {
      viewport.removeEventListener('resize', updateKeyboardInset);
      viewport.removeEventListener('scroll', updateKeyboardInset);
      root.style.removeProperty('--keyboard-inset');
    };
  }, []);

  return (
    <>
      {!inWorkspace && <>
        <ScrollProgress />
        <AnnouncementBar showSocialLinks={pathname === '/'} />
        <Header />
      </>}
      {inWorkspace
        ? <div id="main" tabIndex={-1}>{children}</div>
        : <main id="main" className="min-h-[60vh]">{children}</main>}
      {!inWorkspace && <>
        <Footer />
        <WhatsAppFab />
        {!inAccessFlow && <Chatbot />}
      </>}
    </>
  );
}
