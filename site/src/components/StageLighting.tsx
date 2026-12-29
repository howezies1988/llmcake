import { lightsFromLayout, projectLightStyle, visibleStageLights, type StageLight } from "@/domain/timeOfDay";

export function StageLighting({
  layout,
  pieces,
}: {
  layout?: { lights?: StageLight[] } | null;
  pieces: { id?: string }[];
}) {
  const lights = visibleStageLights(lightsFromLayout(layout ?? undefined), pieces);
  return (
    <div className="stage-tod-layer" data-testid="stage-tod-layer" aria-hidden="true">
      <div className="stage-tod-scrim" />
      {lights.map((light, index) => (
        <div
          key={`${light.id || light.kind}-${index}`}
          className="stage-tod-halo"
          data-kind={light.kind}
          style={projectLightStyle(light)}
        />
      ))}
    </div>
  );
}
