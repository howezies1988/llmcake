import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { AgentPreview } from "@/components/AgentPreview";
import type { LiveAvatarProps } from "@/components/LiveAvatarProvider";
import baseCss from "./index.css?inline";
import quietCss from "../../shared/quietTheme.css?inline";
const css = baseCss + quietCss;

export type EmbeddedOptions = Omit<LiveAvatarProps, "children" | "controlled" | "embedded">;

let fontsLoaded = false;
function loadFonts(styleText: string) {
  if (fontsLoaded || typeof document.fonts === "undefined" || typeof FontFace === "undefined") return;
  fontsLoaded = true;
  // Font faces declared inside a shadow root do not apply in every browser.
  const faces = styleText.match(/@font-face\s*\{[^}]*\}/g) || [];
  const style = document.createElement("style");
  style.dataset.liveAvatarFonts = "true";
  style.textContent = faces.join("\n");
  document.head.append(style);
}

export function mountLiveAvatar(host: HTMLElement, initial: EmbeddedOptions) {
  const shadow = host.shadowRoot || host.attachShadow({ mode: "open" });
  shadow.replaceChildren();
  const style = document.createElement("style");
  style.textContent = css
    .replace(/:root/g, ":host")
    .replace(/body\.arcade-home/g, ".live-avatar-embed") +
    ":host{display:block;width:100%;min-width:0;--font-sans:'SF Pro Text',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif}.live-avatar-embed{color:#f6ebd4;font-family:'SF Pro Text',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;text-align:left}.live-avatar-embed :is(*):not(.font-mono,code,pre,kbd,samp,code *,pre *,kbd *),.live-avatar-embed *::before,.live-avatar-embed *::after{font-family:'SF Pro Text',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif !important}.live-avatar-embed :is(button,a):is(.primary,.btn-primary,.toy-btn),.live-avatar-embed :is(button,a):is(.primary,.btn-primary,.toy-btn) span{font-family:'Pixelify Sans',sans-serif !important}";
  const mount = document.createElement("div");
  mount.className = "live-avatar-embed";
  shadow.append(style, mount);
  host.dispatchEvent(new Event("llmcake:shadow-root", { bubbles: true, composed: true }));
  loadFonts(css);

  let options = initial;
  let listener: ((next: EmbeddedOptions) => void) | null = null;
  function Root() {
    const [current, setCurrent] = useState(initial);
    useEffect(() => {
      listener = setCurrent;
      setCurrent(options);
      return () => { listener = null; };
    }, []);
    return <AgentPreview {...current} controlled embedded />;
  }
  const root = createRoot(mount);
  root.render(<Root />);
  return {
    update(next: EmbeddedOptions) {
      options = next;
      listener?.(next);
    },
    unmount() {
      root.unmount();
      shadow.replaceChildren();
    },
  };
}
