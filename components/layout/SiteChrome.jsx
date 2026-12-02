'use client';

import { usePathname } from 'next/navigation';
import Header from '@/components/layout/Header';
import Footer from '@/components/layout/Footer';
import AnnouncementBar from '@/components/layout/AnnouncementBar';
import WhatsAppFab from '@/components/layout/WhatsAppFab';
import Chatbot from '@/components/layout/Chatbot';
import ScrollProgress from '@/components/layout/ScrollProgress';

export default function SiteChrome({ children }) {
  const pathname = usePathname();
  const inWorkspace = pathname === '/portal' || pathname.startsWith('/portal/');

  return (
    <>
      {!inWorkspace && <>
        <ScrollProgress />
        <AnnouncementBar />
        <Header />
      </>}
      <main id="main" className={inWorkspace ? 'min-h-screen' : 'min-h-[60vh]'}>{children}</main>
      {!inWorkspace && <>
        <Footer />
        <WhatsAppFab />
        <Chatbot />
      </>}
    </>
  );
}
