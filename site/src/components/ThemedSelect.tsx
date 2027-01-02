import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent } from "react";
import { createPortal } from "react-dom";

export type ThemedSelectOption = {
  value: string;
  label: string;
  disabled?: boolean;
  badge?: string;
  locked?: boolean;
};

type Props = {
  value: string;
  options: Array<ThemedSelectOption | string>;
  onChange: (value: string) => void;
  id?: string;
  ariaLabel?: string;
  testId?: string;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
};

function portalTargetOf(el: HTMLElement | null): HTMLElement {
  const root = el?.getRootNode();
  if (root instanceof ShadowRoot) {
    return (root.querySelector(".live-avatar-embed") as HTMLElement | null) || document.body;
  }
  return document.body;
}

function normalize(options: Array<ThemedSelectOption | string>): ThemedSelectOption[] {
  return options.map((opt) => (typeof opt === "string" ? { value: opt, label: opt } : opt));
}

export function ThemedSelect({ value, options, onChange, id, ariaLabel, testId, disabled, placeholder = "", className = "" }: Props) {
  const uid = useId();
  const triggerId = id ?? "themed-select-" + uid;
  const listId = triggerId + "-listbox";
  const list = normalize(options);
  const selectedIndex = list.findIndex((opt) => opt.value === value);
  const selected = selectedIndex >= 0 ? list[selectedIndex] : null;

  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [style, setStyle] = useState<CSSProperties>({});
  const [above, setAbove] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const typeBuffer = useRef("");
  const typeTimer = useRef<number | null>(null);

  const optionId = (index: number) => listId + "-opt-" + index;

  const firstEnabled = (from: number, step: number) => {
    for (let i = from; i >= 0 && i < list.length; i += step) if (!list[i].disabled) return i;
    return -1;
  };

  const position = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const gap = 6;
    const margin = 8;
    const below = vh - rect.bottom - gap - margin;
    const up = rect.top - gap - margin;
    const natural = listRef.current ? Math.min(listRef.current.scrollHeight + 2, 320) : 240;
    const flip = below < Math.min(natural, 180) && up > below;
    const maxHeight = Math.max(96, Math.min(320, flip ? up : below));
    const width = Math.min(Math.max(rect.width, 160), vw - margin * 2);
    let left = rect.left;
    if (left + width > vw - margin) left = vw - margin - width;
    if (left < margin) left = margin;
    const next: CSSProperties = { position: "fixed", left: Math.round(left), minWidth: Math.round(width), maxWidth: Math.round(vw - margin * 2), maxHeight: Math.round(maxHeight) };
    if (flip) next.bottom = Math.round(vh - rect.top + gap);
    else next.top = Math.round(rect.bottom + gap);
    setAbove(flip);
    setStyle(next);
  }, []);

  const openMenu = (prefer?: "first" | "last") => {
    if (disabled || open) return;
    setOpen(true);
    if (prefer === "first") setActiveIndex(firstEnabled(0, 1));
    else if (prefer === "last") setActiveIndex(firstEnabled(list.length - 1, -1));
    else if (selectedIndex >= 0 && !list[selectedIndex].disabled) setActiveIndex(selectedIndex);
    else setActiveIndex(firstEnabled(0, 1));
  };

  const close = (focus = true) => {
    setOpen(false);
    typeBuffer.current = "";
    if (focus) triggerRef.current?.focus();
  };

  const choose = (index: number) => {
    const opt = list[index];
    if (!opt || opt.disabled) return;
    if (opt.value !== value) onChange(opt.value);
    close();
  };

  useLayoutEffect(() => {
    if (!open) return;
    position();
  }, [open, position]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      const path = event.composedPath();
      if ((triggerRef.current && path.includes(triggerRef.current)) || (listRef.current && path.includes(listRef.current))) return;
      const target = event.target as Node;
      if (triggerRef.current?.contains(target) || listRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onViewport = (event: Event) => {
      if (event.type === "scroll" && event.target instanceof Node && listRef.current?.contains(event.target)) return;
      position();
    };
    document.addEventListener("pointerdown", onPointer, true);
    window.addEventListener("resize", onViewport);
    window.addEventListener("scroll", onViewport, true);
    return () => {
      document.removeEventListener("pointerdown", onPointer, true);
      window.removeEventListener("resize", onViewport);
      window.removeEventListener("scroll", onViewport, true);
    };
  }, [open, position]);

  useEffect(() => {
    if (!open || activeIndex < 0) return;
    const root = triggerRef.current?.getRootNode();
    const scope = root instanceof ShadowRoot ? root : document;
    const el = scope.getElementById(optionId(activeIndex));
    el?.scrollIntoView({ block: "nearest" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, activeIndex]);

  useEffect(() => () => {
    if (typeTimer.current) window.clearTimeout(typeTimer.current);
  }, []);

  const move = (step: number) => {
    let i = activeIndex;
    for (let n = 0; n < list.length; n += 1) {
      i += step;
      if (i < 0 || i >= list.length) return;
      if (!list[i].disabled) {
        setActiveIndex(i);
        return;
      }
    }
  };

  const typeahead = (char: string) => {
    if (!list.length) return;
    if (typeTimer.current) window.clearTimeout(typeTimer.current);
    typeTimer.current = window.setTimeout(() => {
      typeBuffer.current = "";
    }, 600);
    const repeated = typeBuffer.current.length > 0 && [...typeBuffer.current].every((c) => c === char);
    typeBuffer.current = repeated ? char : typeBuffer.current + char;
    const needle = typeBuffer.current.toLowerCase();
    const start = activeIndex >= 0 ? activeIndex : selectedIndex;
    const offset = typeBuffer.current.length === 1 ? 1 : 0;
    for (let n = 0; n < list.length; n += 1) {
      const i = (((start + offset + n) % list.length) + list.length) % list.length;
      const opt = list[i];
      if (opt.disabled) continue;
      if (opt.label.toLowerCase().startsWith(needle)) {
        if (!open) {
          if (opt.value !== value) onChange(opt.value);
        } else setActiveIndex(i);
        return;
      }
    }
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    if (disabled) return;
    const key = event.key;
    if (!open) {
      if (key === "ArrowDown" || key === "ArrowUp" || key === "Enter" || key === " ") {
        event.preventDefault();
        openMenu();
      } else if (key === "Home") {
        event.preventDefault();
        openMenu("first");
      } else if (key === "End") {
        event.preventDefault();
        openMenu("last");
      } else if (key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        typeahead(key);
      }
      return;
    }
    switch (key) {
      case "ArrowDown":
        event.preventDefault();
        move(1);
        break;
      case "ArrowUp":
        event.preventDefault();
        move(-1);
        break;
      case "Home":
        event.preventDefault();
        setActiveIndex(firstEnabled(0, 1));
        break;
      case "End":
        event.preventDefault();
        setActiveIndex(firstEnabled(list.length - 1, -1));
        break;
      case "Enter":
      case " ":
        event.preventDefault();
        if (activeIndex >= 0) choose(activeIndex);
        else close();
        break;
      case "Escape":
        event.preventDefault();
        event.stopPropagation();
        close();
        break;
      case "Tab":
        if (activeIndex >= 0 && list[activeIndex] && list[activeIndex].value !== value) onChange(list[activeIndex].value);
        setOpen(false);
        break;
      default:
        if (key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey) {
          event.preventDefault();
          typeahead(key);
        }
    }
  };

  return (
    <div className={"themed-select relative block w-full min-w-0 " + className}>
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open && activeIndex >= 0 ? optionId(activeIndex) : undefined}
        aria-label={ariaLabel}
        disabled={disabled}
        data-testid={testId}
        data-value={value}
        onClick={() => (open ? close() : openMenu())}
        onKeyDown={onKeyDown}
        className={
          "voxel-press flex w-full items-center justify-between gap-2 rounded-[14px] border-[2.5px] border-cocoa px-2 py-1 text-left font-bold shadow-toy-sm focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-arcade disabled:cursor-not-allowed disabled:opacity-60 " +
          (open ? "bg-tile" : "bg-white")
        }
      >
        <span className={"min-w-0 truncate " + (selected ? "" : "text-cocoa/60")}>{selected ? selected.label : placeholder}</span>
        {selected?.badge ? <span className="rounded-full border-[2px] border-cocoa bg-cream px-1.5 text-xs">{selected.badge}</span> : null}
        <svg aria-hidden="true" viewBox="0 0 16 16" width="16" height="16" className={"shrink-0 text-frosting transition-transform " + (open ? "rotate-180" : "")}>
          <path d="M3.5 6 8 10.5 12.5 6" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open
        ? createPortal(
            <ul
              ref={listRef}
              id={listId}
              role="listbox"
              aria-label={ariaLabel}
              aria-labelledby={ariaLabel ? undefined : triggerId}
              tabIndex={-1}
              data-testid={testId ? testId + "-listbox" : undefined}
              style={style}
              onKeyDown={onKeyDown}
              onMouseDown={(event) => event.preventDefault()}
              className={
                "fixed z-[10000] m-0 list-none overflow-y-auto overscroll-contain rounded-[14px] border-[2.5px] border-cocoa bg-white p-1 font-sans text-sm text-cocoa " +
                (above ? "shadow-[5px_-5px_0px_#2A1B2E]" : "shadow-toy")
              }
            >
              {list.map((opt, index) => {
                const isSelected = index === selectedIndex;
                const isActive = index === activeIndex;
                return (
                  <li
                    key={index + "-" + opt.value}
                    id={optionId(index)}
                    role="option"
                    aria-selected={isSelected}
                    aria-disabled={opt.disabled || undefined}
                    data-value={opt.value}
                    data-testid={testId ? testId + "-option" : undefined}
                    onMouseMove={() => !opt.disabled && activeIndex !== index && setActiveIndex(index)}
                    onClick={() => choose(index)}
                    className={
                      "flex cursor-pointer select-none items-center gap-2 rounded-[10px] border-[2px] px-2 py-1 font-semibold " +
                      (isSelected ? "border-cocoa bg-candle text-cocoa " : "border-transparent ") +
                      (isActive && !isSelected ? "border-cocoa bg-cream " : "") +
                      (opt.disabled ? "cursor-not-allowed opacity-50 " : "") +
                      (opt.locked && !isSelected ? "text-cocoa/60 " : "")
                    }
                  >
                    <span aria-hidden="true" className="grid w-3 shrink-0 place-items-center">
                      {isSelected ? (
                        <svg viewBox="0 0 12 12" width="12" height="12">
                          <path d="M2 6.2 4.7 9 10 3" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      ) : null}
                    </span>
                    <span className="min-w-0 break-words">{opt.label}</span>
                    {opt.badge ? <span className="ml-auto rounded-full border-[2px] border-cocoa bg-cream px-1.5 text-xs">{opt.badge}</span> : null}
                    {opt.locked ? <span aria-hidden="true">🔒</span> : null}
                  </li>
                );
              })}
              {list.length === 0 ? <li className="px-2 py-1 text-cocoa/60">Nothing to pick yet</li> : null}
            </ul>,
            portalTargetOf(triggerRef.current),
          )
        : null}
    </div>
  );
}
