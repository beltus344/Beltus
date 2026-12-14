'use client';

import { usePathname } from 'next/navigation';
import BeltusLoading from '@/components/ui/BeltusLoading';
import HomeLoadingIntro from '@/components/ui/HomeLoadingIntro';

export default function Loading() {
  const pathname = usePathname();
  return pathname === '/' ? <HomeLoadingIntro /> : <BeltusLoading />;
}
