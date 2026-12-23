import { useEffect, useState } from "react";
import type { StageEngine } from "./stage/engine";

const SEEN = "servx-opening";
const NIGHT = "#000000";

/** Once per tab, only from the top of the page, and never for people who asked for less motion */
function wanted() {
  try {
    return (
      !sessionStorage.getItem(SEEN) &&
      !window.location.hash &&
      window.scrollY < 40 &&
      !document.hidden &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
  } catch {
    return false;
  }
}

/**
 * Plays "ServX" turning into the server rack. True while the page's own words should wait.
 * Any scroll, press or key brings them in at once and hurries the letters along.
 */
export function useOpening(stage: StageEngine) {
  const [playing, setPlaying] = useState(wanted);

  // Matches the script in index.html, so nothing light shows behind the page
  useEffect(() => {
    document.documentElement.style.background = NIGHT;
    return () => void (document.documentElement.style.background = "");
  }, []);

  useEffect(() => {
    if (!playing) return;
    const done = () => setPlaying(false);
    const skip = () => {
      stage.hurryOpening();
      done();
    };
    stage.playOpening(() => {
      try {
        sessionStorage.setItem(SEEN, "1");
      } catch {
        // Private windows can refuse storage: it just plays again next time
      }
    }, done);
    const events = ["wheel", "touchmove", "scroll", "pointerdown", "keydown"] as const;
    events.forEach((type) => window.addEventListener(type, skip, { passive: true }));
    // A device too slow to have started by now gets the page instead
    const late = setTimeout(() => stage.dropOpening() && done(), 2500);
    return () => {
      clearTimeout(late);
      events.forEach((type) => window.removeEventListener(type, skip));
    };
  }, [playing, stage]);

  return playing;
}
