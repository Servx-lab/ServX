// Adapted from ReUI "Scrollspy" (https://reui.io/docs/scrollspy), MIT © 2025 Keenthemes Inc.
// See THIRD_PARTY_NOTICES.md. Changes from the original:
// - trimmed to the page's own scroll (no targetRef or scroll-area viewport)
// - measures sections against the page, not their offsetParent, so a framed layout lands exactly
// - marks nothing while the reader is above the first section, instead of the first anchor
// - sets aria-current="location" beside data-active, and moves focus to the section it scrolls to
// - removes its click listeners on cleanup (the original removed new, never-added functions)
// - leaves the URL hash alone unless `history` is set
import type { ReactNode } from "react";
import { useCallback, useEffect, useRef } from "react";

type ScrollspyProps = {
  children: ReactNode;
  className?: string;
  /** Height of whatever sticks to the top of the page, in px */
  offset?: number;
  smooth?: boolean;
  history?: boolean;
  dataAttribute?: string;
  onUpdate?: (id: string | null) => void;
};

const pageTop = (el: HTMLElement) => el.getBoundingClientRect().top + window.scrollY;

export function Scrollspy({
  children,
  className,
  offset = 0,
  smooth = true,
  history = false,
  dataAttribute = "scrollspy",
  onUpdate,
}: ScrollspyProps) {
  const selfRef = useRef<HTMLDivElement>(null);
  const anchorsRef = useRef<HTMLElement[]>([]);
  const prevId = useRef<string | null>(null);
  const attr = `data-${dataAttribute}-anchor`;

  const setActive = useCallback(
    (id: string | null) => {
      anchorsRef.current.forEach((a) => {
        if (id && a.getAttribute(attr) === id) {
          a.setAttribute("data-active", "true");
          a.setAttribute("aria-current", "location");
        } else {
          a.removeAttribute("data-active");
          a.removeAttribute("aria-current");
        }
      });
      if (id === prevId.current) return;
      prevId.current = id;
      onUpdate?.(id);
      if (history && id) window.history.replaceState(window.history.state, "", `#${id}`);
    },
    [attr, history, onUpdate],
  );

  const handleScroll = useCallback(() => {
    const anchors = anchorsRef.current;
    if (!anchors.length) return;
    const y = window.scrollY;
    let active: string | null = null;
    let nearest = Infinity;
    anchors.forEach((a) => {
      const id = a.getAttribute(attr);
      const section = id ? document.getElementById(id) : null;
      if (!section) return;
      const top = pageTop(section) - offset;
      // +1: scrollY rounds, so a section scrolled to exactly can sit a fraction below it
      if (top <= y + 1 && y - top < nearest) {
        nearest = y - top;
        active = id;
      }
    });
    // A short last section never reaches the top: at the bottom, it is the one being read
    if (active && window.innerHeight + y >= document.documentElement.scrollHeight - 2) {
      active = anchors[anchors.length - 1].getAttribute(attr);
    }
    setActive(active);
  }, [attr, offset, setActive]);

  useEffect(() => {
    const anchors = Array.from(selfRef.current?.querySelectorAll<HTMLElement>(`[${attr}]`) ?? []);
    anchorsRef.current = anchors;

    const onClick = (event: MouseEvent) => {
      const id = (event.currentTarget as HTMLElement).getAttribute(attr);
      const section = id ? document.getElementById(id) : null;
      if (!section) return;
      event.preventDefault();
      window.scrollTo({ top: pageTop(section) - offset, behavior: smooth ? "smooth" : "auto" });
      // Keep keyboard readers where the link took them
      if (!section.hasAttribute("tabindex")) section.setAttribute("tabindex", "-1");
      section.focus({ preventScroll: true });
      setActive(id);
    };

    anchors.forEach((a) => a.addEventListener("click", onClick));
    window.addEventListener("scroll", handleScroll, { passive: true });
    const first = window.setTimeout(handleScroll, 100);
    return () => {
      anchors.forEach((a) => a.removeEventListener("click", onClick));
      window.removeEventListener("scroll", handleScroll);
      window.clearTimeout(first);
    };
  }, [attr, offset, smooth, handleScroll, setActive]);

  return (
    <div data-slot="scrollspy" className={className} ref={selfRef}>
      {children}
    </div>
  );
}
