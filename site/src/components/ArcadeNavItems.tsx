import { useEffect, useRef } from "react";
import { mountArcadeNavItems, type ArcadeNavOptions } from "../../../shared/arcadeNavMenu.js";
import "../../../shared/arcadeNavMenu.css";

export function ArcadeNavItems(props: ArcadeNavOptions) {
  const host = useRef<HTMLSpanElement>(null);
  const latest = useRef(props);
  const instance = useRef<ReturnType<typeof mountArcadeNavItems> | null>(null);

  useEffect(() => {
    if (!host.current) return;
    const mounted = mountArcadeNavItems(host.current, latest.current);
    instance.current = mounted;
    return () => {
      mounted.destroy();
      instance.current = null;
    };
  }, []);

  useEffect(() => {
    latest.current = props;
    instance.current?.update(props);
  });

  return <span ref={host} />;
}
