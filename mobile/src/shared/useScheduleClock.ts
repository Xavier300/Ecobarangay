import { useEffect, useState } from "react";

// Advance date eligibility even when no database rows change while a screen stays open.
export function useScheduleClock(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);
  return now;
}
