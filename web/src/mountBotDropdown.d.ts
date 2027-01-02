export interface DropdownOption {
  value: string;
  label: string;
  title?: string;
  details?: string;
  image?: string;
}
export interface BotDropdownOptions {
  value: string;
  options: DropdownOption[];
  placeholder?: string;
  onChange: (id: string) => void;
}
export declare function mountBotDropdown(host: HTMLElement, initial: BotDropdownOptions): {
  update(options: BotDropdownOptions): void;
  unmount(): void;
};
