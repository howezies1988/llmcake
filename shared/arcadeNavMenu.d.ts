export interface ArcadeNavItem {
  key: string;
  label: string;
  href?: string;
  className?: string;
  attrs?: Record<string, string | number | null | undefined>;
}
export interface ArcadeNavOptions {
  items: ArcadeNavItem[];
  onSelect?: (item: ArcadeNavItem, event: MouseEvent) => void;
  onKeyDown?: (item: ArcadeNavItem, event: KeyboardEvent) => void;
}
export declare function watchNavEscape(close: () => void): () => void;
export declare function mountArcadeNavItems(host: HTMLElement, options: ArcadeNavOptions): {
  update(options: ArcadeNavOptions): void;
  destroy(): void;
};
