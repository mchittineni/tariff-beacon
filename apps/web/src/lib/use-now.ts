import { useEffect, useState } from "preact/hooks";

/**
 * The current time, updated every minute and when the visitor returns to the page. It starts with
 * the time that the page was built, so that the browser first draws what is already there.
 */
export function useNow(builtAt: string): Date {
  const [now, setNow] = useState(() => new Date(builtAt));
  useEffect(() => {
    const update = () => setNow(new Date());
    update();
    const timer = setInterval(update, 60_000);
    // An installed app can stay open in the background for days.
    document.addEventListener("visibilitychange", update);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  return now;
}
