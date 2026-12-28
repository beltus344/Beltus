'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, ChevronDown, LockKeyhole, Menu, X } from 'lucide-react';
import { useDispatch, useSelector } from 'react-redux';
import { closeMobileMenu, toggleMobileMenu, toggleMobileServices } from '@/redux/slices/uiSlice';
import { navLinks, site } from '@/data/site';
import Logo from '@/components/ui/Logo';
import Icon from '@/components/ui/Icon';
import Button from '@/components/ui/Button';

export default function Header() {
  const pathname = usePathname();
  const dispatch = useDispatch();
  const { mobileMenuOpen, servicesMenuOpen } = useSelector((s) => s.ui);
  const [scrolled, setScrolled] = useState(false);
  const [dropdown, setDropdown] = useState(false);
  const closeTimer = useRef(null);
  const menuButton = useRef(null);

  // Hero sections on these routes paint a dark full-bleed backdrop, so the
  // header can start transparent and switch to solid on scroll.
  const heroRoutes = ['/', '/about', '/services', '/portfolio', '/blog', '/contact', '/careers', '/prices'];
  const transparent = heroRoutes.includes(pathname) || pathname.startsWith('/services/') || pathname.startsWith('/portfolio/') || pathname.startsWith('/blog/');

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    dispatch(closeMobileMenu());
    setDropdown(false);
  }, [pathname, dispatch]);

  useEffect(() => {
    if (!mobileMenuOpen) return;

    const body = document.body;
    const previousOverflow = body.style.overflow;
    const closeOnDesktop = () => {
      if (menuButton.current && getComputedStyle(menuButton.current).display === 'none') {
        dispatch(closeMobileMenu());
      }
    };
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') dispatch(closeMobileMenu());
    };

    body.style.overflow = 'hidden';
    window.addEventListener('resize', closeOnDesktop);
    window.addEventListener('keydown', closeOnEscape);
    closeOnDesktop();
    return () => {
      body.style.overflow = previousOverflow;
      window.removeEventListener('resize', closeOnDesktop);
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [dispatch, mobileMenuOpen]);

  const openDropdown = () => {
    clearTimeout(closeTimer.current);
    setDropdown(true);
  };
  const scheduleClose = () => {
    clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setDropdown(false), 140);
  };

  const isActive = (href) =>
    href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`);

  const solid = !transparent || scrolled;

  return (
    <>
      <header
        className={`sticky top-0 z-50 transition-all duration-500 ease-premium ${
          solid
            ? 'border-b border-ink-900/[0.07] bg-white/85 backdrop-blur-xl supports-[backdrop-filter]:bg-white/70'
            : 'border-b border-white/[0.06] bg-transparent'
        }`}
      >
        <div className="container-x min-[1010px]:[--container-gutter:1rem] xl:[--container-gutter:2.5rem]">
          <div className={`flex items-center justify-between gap-3 transition-all duration-500 min-[1010px]:gap-2 xl:gap-4 ${solid ? 'h-[68px]' : 'h-[78px]'}`}>
            <Logo variant={solid ? 'dark' : 'light'} className="min-[1010px]:shrink-0 min-[1010px]:whitespace-nowrap" />

            {/* Desktop nav */}
            <nav aria-label="Primary" className="hidden shrink-0 items-center gap-0.5 whitespace-nowrap min-[1010px]:flex">
              {navLinks.map((link) => {
                const active = isActive(link.href);
                if (link.children) {
                  return (
                    <div
                      key={link.label}
                      className="relative"
                      onPointerEnter={(event) => { if (event.pointerType === 'mouse') openDropdown(); }}
                      onPointerLeave={(event) => { if (event.pointerType === 'mouse') scheduleClose(); }}
                    >
                      <button
                        type="button"
                        aria-expanded={dropdown}
                        aria-haspopup="true"
                        onClick={() => setDropdown((v) => !v)}
                        className={`group relative inline-flex items-center gap-1 rounded-full px-1.5 py-2 text-[13px] font-medium xl:px-3 xl:text-[13.5px] transition-all duration-300 ${
                          solid
                            ? active
                              ? 'bg-ink-900/[0.06] text-ink-900'
                              : 'text-mist-500 hover:bg-ink-900/[0.04] hover:text-ink-900'
                            : active
                              ? 'bg-white/12 text-white'
                              : 'text-mist-300 hover:bg-white/[0.07] hover:text-white'
                        }`}
                      >
                        {link.label}
                        <ChevronDown
                          size={13}
                          className={`transition-transform duration-300 ${dropdown ? 'rotate-180' : ''}`}
                        />
                      </button>

                      <AnimatePresence>
                        {dropdown ? (
                          <motion.div
                            initial={{ opacity: 0, y: 10, scale: 0.985 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0, y: 8, scale: 0.99 }}
                            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                            className="absolute left-1/2 top-full z-50 w-[440px] -translate-x-1/2 pt-3"
                          >
                            <div className="site-services-dropdown overflow-y-auto overscroll-contain rounded-3xl border border-ink-900/[0.08] bg-white p-2.5 shadow-[0_40px_90px_-40px_rgba(6,12,28,0.45)]">
                              {link.children.map((child) => (
                                <Link
                                  key={child.href}
                                  href={child.href}
                                  className="group flex items-start gap-3 rounded-2xl p-3 transition-colors hover:bg-mist-50"
                                >
                                  <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-electric-500/10 to-violet-500/10 text-electric-600 ring-1 ring-inset ring-electric-500/15 transition-transform duration-300 group-hover:-translate-y-0.5">
                                    <Icon name={child.icon} size={17} />
                                  </span>
                                  <span className="min-w-0">
                                    <span className="block text-[13.5px] font-semibold text-ink-900">
                                      {child.label}
                                    </span>
                                    <span className="mt-0.5 block text-[12.5px] leading-snug text-mist-400">
                                      {child.description}
                                    </span>
                                  </span>
                                  <ArrowRight
                                    size={14}
                                    className="ml-auto mt-1 shrink-0 text-mist-300 opacity-0 transition-all duration-300 group-hover:translate-x-0.5 group-hover:opacity-100"
                                  />
                                </Link>
                              ))}
                              <div className="mt-2 flex items-center justify-between rounded-2xl bg-ink-950 px-4 py-3">
                                <p className="text-[12.5px] text-mist-300">
                                  Not sure which service fits?
                                </p>
                                <Link
                                  href="/contact"
                                  className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-cyan-300 hover:text-white"
                                >
                                  Get a free quote <ArrowRight size={13} />
                                </Link>
                              </div>
                            </div>
                          </motion.div>
                        ) : null}
                      </AnimatePresence>
                    </div>
                  );
                }
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    className={`relative rounded-full px-1.5 py-2 text-[13px] font-medium xl:px-3 xl:text-[13.5px] transition-all duration-300 ${
                      solid
                        ? active
                          ? 'bg-ink-900/[0.06] text-ink-900'
                          : 'text-mist-500 hover:bg-ink-900/[0.04] hover:text-ink-900'
                        : active
                          ? 'bg-white/12 text-white'
                          : 'text-mist-300 hover:bg-white/[0.07] hover:text-white'
                    }`}
                  >
                    {link.label}
                  </Link>
                );
              })}
            </nav>

            <div className="hidden shrink-0 items-center gap-2 whitespace-nowrap min-[1010px]:flex">
              <Link
                href="/login"
                aria-current={pathname === '/login' || pathname === '/portal' ? 'page' : undefined}
                className={`group inline-flex h-11 items-center gap-2 rounded-full border px-2.5 text-[13px] font-semibold transition-all duration-300 xl:px-3 ${
                  solid
                    ? pathname === '/login' || pathname === '/portal'
                      ? 'border-electric-500 bg-electric-50 text-electric-800 shadow-[0_10px_25px_-18px_rgba(232,131,78,0.8)]'
                      : 'border-ink-900/10 bg-white/75 text-ink-800 hover:border-electric-500/35 hover:bg-electric-50'
                    : 'border-white/20 bg-white/[0.06] text-white backdrop-blur hover:border-white/35 hover:bg-white/[0.12]'
                }`}
              >
                <LockKeyhole size={15} className="shrink-0 text-electric-500 transition-transform group-hover:scale-105" />
                {pathname === '/login' ? 'Sign in' : 'Access Portal'}
              </Link>
              <Button href="/contact" variant="primary" size="sm" className="h-11 [padding-inline:0.5rem] xl:[padding-inline:1rem]" arrow>
                Get a Free Quote
              </Button>
            </div>

            {/* Mobile trigger */}
            <button
              ref={menuButton}
              type="button"
              onClick={() => dispatch(toggleMobileMenu())}
              aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={mobileMenuOpen}
              className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border transition-colors min-[1010px]:hidden ${
                solid
                  ? 'border-ink-900/10 text-ink-900 hover:bg-mist-50'
                  : 'border-white/20 text-white hover:bg-white/10'
              }`}
            >
              {mobileMenuOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        </div>
      </header>

      <AnimatePresence>
        {mobileMenuOpen ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="fixed inset-0 z-[80] min-[1010px]:hidden"
          >
            <div
              className="absolute inset-0 bg-ink-950/60 backdrop-blur-sm"
              onClick={() => dispatch(closeMobileMenu())}
              aria-hidden="true"
            />
            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
              className="site-drawer-panel absolute inset-y-0 right-0 w-[86%] max-w-[400px] overflow-y-auto overscroll-contain border-l border-white/10 bg-ink-950 text-white"
            >
              <div className="mb-8 flex items-center justify-between">
                <Logo variant="light" />
                <button
                  type="button"
                  onClick={() => dispatch(closeMobileMenu())}
                  aria-label="Close menu"
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/15 text-white"
                >
                  <X size={17} />
                </button>
              </div>

              <nav aria-label="Mobile" className="space-y-1">
                {navLinks.map((link, index) => {
                  if (link.children) {
                    return (
                      <div key={link.label}>
                        <button
                          type="button"
                          onClick={() => dispatch(toggleMobileServices())}
                          aria-expanded={servicesMenuOpen}
                          className="flex w-full items-center justify-between rounded-2xl px-3 py-3.5 text-[15px] font-medium text-mist-100 transition-colors hover:bg-white/[0.06]"
                        >
                          {link.label}
                          <ChevronDown
                            size={16}
                            className={`transition-transform duration-300 ${servicesMenuOpen ? 'rotate-180' : ''}`}
                          />
                        </button>
                        <AnimatePresence initial={false}>
                          {servicesMenuOpen ? (
                            <motion.div
                              initial={{ height: 0, opacity: 0 }}
                              animate={{ height: 'auto', opacity: 1 }}
                              exit={{ height: 0, opacity: 0 }}
                              transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                              className="overflow-hidden"
                            >
                              <div className="ml-2 space-y-0.5 border-l border-white/10 pl-3">
                                {link.children.map((child) => (
                                  <Link
                                    key={child.href}
                                    href={child.href}
                                    className="block rounded-xl px-3 py-2.5 text-[13.5px] text-mist-300 transition-colors hover:bg-white/[0.05] hover:text-white"
                                  >
                                    {child.label}
                                  </Link>
                                ))}
                                <Link
                                  href="/services"
                                  className="block rounded-xl px-3 py-2.5 text-[13px] font-semibold text-cyan-300"
                                >
                                  View all services
                                </Link>
                              </div>
                            </motion.div>
                          ) : null}
                        </AnimatePresence>
                      </div>
                    );
                  }
                  return (
                    <motion.div
                      key={link.href}
                      initial={{ opacity: 0, x: 18 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: 0.06 + index * 0.045, duration: 0.4 }}
                    >
                      <Link
                        href={link.href}
                        className={`block rounded-2xl px-3 py-3.5 text-[15px] font-medium transition-colors hover:bg-white/[0.06] ${
                          isActive(link.href) ? 'text-cyan-300' : 'text-mist-100'
                        }`}
                      >
                        {link.label}
                      </Link>
                    </motion.div>
                  );
                })}
              </nav>

              <div className="mt-8 space-y-3 border-t border-white/10 pt-6">
                <div className="grid grid-cols-2 gap-2.5">
                  <Link
                    href="/login"
                    onClick={() => dispatch(closeMobileMenu())}
                    className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-white/15 bg-white/[0.05] px-3 text-[12.5px] font-semibold text-white transition-colors hover:border-white/30 hover:bg-white/[0.1]"
                  >
                    <LockKeyhole size={14} className="text-electric-300" />
                    {pathname === '/login' ? 'Sign in' : 'Access Portal'}
                  </Link>
                  <Button href="/contact" className="w-full justify-center px-3 text-[12.5px]" arrow>
                    Get a Free Quote
                  </Button>
                </div>
                <p className="pt-2 text-center text-[12px] leading-relaxed text-mist-400">
                  {site.address.full}
                  <br />
                  Mon–Sat: 10:30 AM – 7:00 PM
                </p>
              </div>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </>
  );
}
