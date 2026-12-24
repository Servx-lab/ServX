import { useEffect, useState } from "react";
import type { StageEngine } from "./stage/engine";

const NIGHT = "#000000";
/** How long a device gets to start it, in ms, before it gets the page instead */
const PATIENCE = 4000;

// Every load of the page plays it, but coming back from another page of the app does not
let played = false;

/** Only from the top of the page, and never for people who asked for less motion */
function wanted() {
  return (
    !played &&
    !window.location.hash &&
    window.scrollY < 40 &&
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * Plays "ServX" turning into the server rack. True while the page's own words should wait.
 * Leaving the top of the page, a press or a key brings them in at once and hurries the letters along.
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
    stage.playOpening(() => (played = true), done);
    // A refresh starts at the top: the browser putting back the old position would skip the opening
    const restoring = window.history.scrollRestoration;
    window.history.scrollRestoration = "manual";
    const moved = () => window.scrollY > 40 && skip();
    window.addEventListener("scroll", moved, { passive: true });
    window.addEventListener("pointerdown", skip, { passive: true });
    window.addEventListener("keydown", skip);

    // A tab opened in the background waits until it is looked at
    let late = 0;
    const wait = () => {
      window.clearTimeout(late);
      if (!document.hidden) late = window.setTimeout(() => stage.dropOpening() && done(), PATIENCE);
    };
    wait();
    document.addEventListener("visibilitychange", wait);
    return () => {
      window.history.scrollRestoration = restoring;
      window.clearTimeout(late);
      document.removeEventListener("visibilitychange", wait);
      window.removeEventListener("scroll", moved);
      window.removeEventListener("pointerdown", skip);
      window.removeEventListener("keydown", skip);
    };
  }, [playing, stage]);

  return playing;
}
