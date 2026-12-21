import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Scrollspy } from "./scrollspy";

// Sections start at 1000 and 2000 on the page; the index sticks 42px tall.
const TOPS: Record<string, number> = { one: 1000, two: 2000 };

const setup = () => {
  vi.useFakeTimers();
  for (const [id, top] of Object.entries(TOPS)) {
    const section = document.createElement("section");
    section.id = id;
    section.getBoundingClientRect = () => ({ top: top - window.scrollY }) as DOMRect;
    document.body.appendChild(section);
  }
  Object.defineProperty(document.documentElement, "scrollHeight", { configurable: true, value: 10_000 });
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  render(
    <Scrollspy offset={42} smooth={false}>
      <a href="#one" data-scrollspy-anchor="one">One</a>
      <a href="#two" data-scrollspy-anchor="two">Two</a>
    </Scrollspy>,
  );
  act(() => vi.advanceTimersByTime(150));
};
const scrollTo = (y: number) => {
  Object.defineProperty(window, "scrollY", { configurable: true, value: y });
  fireEvent.scroll(window);
};
const marked = () => document.querySelector("[data-active]")?.textContent ?? null;

afterEach(() => {
  vi.useRealTimers();
  document.querySelectorAll("section").forEach((s) => s.remove());
});

describe("Scrollspy", () => {
  it("marks nothing above the first section, then the section under the index", () => {
    setup();
    expect(marked()).toBeNull();
    scrollTo(1000 - 42);
    expect(marked()).toBe("One");
    expect(screen.getByText("One").getAttribute("aria-current")).toBe("location");
    scrollTo(2100);
    expect(marked()).toBe("Two");
    expect(screen.getByText("One").hasAttribute("aria-current")).toBe(false);
    scrollTo(0);
    expect(marked()).toBeNull();
  });

  it("scrolls a clicked section to just under the index and focuses it", () => {
    setup();
    scrollTo(0);
    fireEvent.click(screen.getByText("Two"));
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 2000 - 42, behavior: "auto" });
    expect(document.activeElement?.id).toBe("two");
    expect(marked()).toBe("Two");
  });
});
