import { TOD_DOTS, type TodBand } from "@/domain/timeOfDay";

export function TodSwitcher({
  band,
  override,
  label,
  onPick,
}: {
  band: TodBand;
  override: string;
  label: string;
  onPick: (next: string) => void;
}) {
  return (
    <div className="tod-switcher" data-testid="tod-switcher">
      <p className="tod-switcher-label" data-testid="tod-label">
        {label}
      </p>
      <div className="tod-switcher-dots" role="group" aria-label="Time of day preview">
        <button
          className="tod-switcher-auto"
          type="button"
          data-testid="tod-auto"
          aria-pressed={override ? "false" : "true"}
          onClick={() => onPick("")}
        >
          Auto
        </button>
        {TOD_DOTS.map((dot) => (
          <button
            key={dot.id}
            className="tod-switcher-dot"
            type="button"
            data-tod-dot={dot.id}
            data-testid={`tod-${dot.id}`}
            aria-pressed={band === dot.id ? "true" : "false"}
            aria-label={dot.label}
            title={dot.label}
            onClick={() => onPick(dot.id)}
          >
            <span className="tod-switcher-pip" />
            <span className="tod-switcher-dot-label">{dot.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
