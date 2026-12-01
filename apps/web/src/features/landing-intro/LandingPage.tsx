import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import Landing from '../auth/Landing';
import { LandingIntro } from './LandingIntro';
import type { Selection } from './Tiles';
import './landing.css';

/** The scroll intro, followed by the original landing page, unchanged. */
const LandingPage = () => {
  const introRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const stopFollowing = useRef<() => void>(() => {});
  const reduced = useReducedMotion();
  const [jump, setJump] = useState<Selection | null>(null);
  const [inIntro, setInIntro] = useState(true);

  useEffect(() => {
    const onScroll = () => {
      const el = introRef.current;
      if (el) setInIntro(el.getBoundingClientRect().bottom > window.innerHeight * 1.1);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  /** Jumps to a section and stays on it while content around it loads and changes height. */
  const goTo = useCallback((section: string | null) => {
    stopFollowing.current();
    const target = section ? document.getElementById(section) : pageRef.current;
    if (!target || !pageRef.current) return;
    const align = () => target.scrollIntoView({ behavior: 'instant' as ScrollBehavior });
    const observer = new ResizeObserver(align);
    // Any input from the visitor hands scrolling straight back to them.
    const inputs = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
    const stop = () => {
      clearTimeout(timer);
      observer.disconnect();
      inputs.forEach((type) => window.removeEventListener(type, stop));
    };
    const timer = setTimeout(stop, 2500);
    inputs.forEach((type) => window.addEventListener(type, stop, { passive: true }));
    observer.observe(pageRef.current);
    stopFollowing.current = stop;
    align();
  }, []);

  useEffect(() => () => stopFollowing.current(), []);

  const select = useCallback((selection: Selection) => {
    if (reduced) goTo(selection.section);
    else setJump(selection);
  }, [goTo, reduced]);

  return (
    <div className={inIntro ? 'intro-active bg-white' : 'bg-white'}>
      {inIntro && (
        <Link to="/auth" className="fixed right-5 top-5 z-40 rounded-full border border-gray-200 bg-white px-5 py-2 text-sm font-bold text-[#0A0A0B] shadow-lg">
          Sign in
        </Link>
      )}

      <div ref={introRef}>
        <LandingIntro onSelect={select} />
      </div>

      {/* Rises over the last screen of the pinned intro, so the scroll never stops. */}
      <div ref={pageRef} className={`relative z-10 bg-white ${reduced ? '' : '-mt-[100vh]'}`}>
        <Landing />
      </div>

      {/* Only the clicked box moves: it grows to full screen, the page jumps underneath, then it fades. */}
      <AnimatePresence>
        {jump && (
          <motion.div
            key={jump.key}
            className="fixed z-[10000]"
            style={{ perspective: 1600 }}
            initial={{ top: jump.rect.top, left: jump.rect.left, width: jump.rect.width, height: jump.rect.height }}
            animate={{ top: 0, left: 0, width: window.innerWidth, height: window.innerHeight }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.8, ease: [0.76, 0, 0.24, 1] }}
            onAnimationComplete={(target) => {
              if ((target as { opacity?: number }).opacity === 0) return;
              goTo(jump.section);
              setJump(null);
            }}
          >
            {jump.image && (
              <div className="h-full w-full bg-white">
                <img src={jump.image} alt="" className="h-full w-full object-contain" />
              </div>
            )}
            {jump.Icon && (
              <motion.div
                className="relative h-full w-full [transform-style:preserve-3d]"
                initial={{ rotateY: 0 }}
                animate={{ rotateY: 180 }}
                transition={{ duration: 0.8, ease: [0.76, 0, 0.24, 1] }}
              >
                <div className="absolute inset-0 flex items-center justify-center bg-white text-[#0A0A0B] [backface-visibility:hidden]">
                  <jump.Icon className="h-2/5 w-2/5" />
                </div>
                <div className="absolute inset-0 flex items-center justify-center bg-white text-[#0A0A0B] [backface-visibility:hidden] [transform:rotateY(180deg)]">
                  <jump.Icon className="h-32 w-32" />
                </div>
              </motion.div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default LandingPage;
