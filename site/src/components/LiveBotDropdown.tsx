import { useEffect, useRef } from "react";
import type { BotDropdownOptions } from "../../../web/src/mountBotDropdown.js";

export function LiveBotDropdown(props: BotDropdownOptions) {
  const host = useRef<HTMLDivElement>(null);
  const latest = useRef(props);
  const handle = useRef<{ update(options: BotDropdownOptions): void; unmount(): void } | null>(null);
  latest.current = props;

  useEffect(() => {
    let cancelled = false;
    void import("../../../web/src/mountBotDropdown.js").then((module) => {
      if (cancelled || !host.current) return;
      handle.current = module.mountBotDropdown(host.current, latest.current);
    });
    return () => {
      cancelled = true;
      handle.current?.unmount();
      handle.current = null;
    };
  }, []);

  useEffect(() => {
    handle.current?.update(props);
  }, [props]);

  return <div ref={host} data-testid="live-bot-dropdown" />;
}
