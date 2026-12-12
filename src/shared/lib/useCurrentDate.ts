import { useEffect, useState } from "react";

const MINUTE_MS = 60_000;

export const useCurrentDate = () => {
  const [currentDate, setCurrentDate] = useState(() => new Date());

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "hidden") return;
      const now = new Date();
      setCurrentDate((previous) =>
        Math.floor(previous.getTime() / MINUTE_MS) === Math.floor(now.getTime() / MINUTE_MS)
          ? previous
          : now
      );
    };
    const interval = window.setInterval(refresh, MINUTE_MS);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  return currentDate;
};
