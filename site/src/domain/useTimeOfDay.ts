import { useEffect, useState } from "react";
import { readTodQuery, resolveTod, type TodBand } from "@/domain/timeOfDay";

export function useTimeOfDay() {
  const [override, setOverride] = useState("");
  const [band, setBand] = useState<TodBand>("day");
  const [instant, setInstant] = useState(false);

  useEffect(() => {
    const query = readTodQuery(window.location.search);
    if (query) setOverride(query);
  }, []);

  useEffect(() => {
    const sync = () => setBand(resolveTod(override));
    sync();
    const timer = window.setInterval(sync, 30000);
    return () => window.clearInterval(timer);
  }, [override]);

  function pick(next: string) {
    setOverride(next || "");
    setInstant(true);
    setBand(resolveTod(next || ""));
    window.setTimeout(() => setInstant(false), 40);
  }

  return { band, override, instant, pick };
}
