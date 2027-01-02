import { lightsFromLayout, projectFloorPoolStyle, projectLightStyle, visibleStageLights, type StageLight } from "@/domain/timeOfDay";

export function StageLighting({
  layout,
  pieces,
  layer = "all",
}: {
  layout?: { lights?: StageLight[] } | null;
  pieces: { id?: string }[];
  layer?: "all" | "halos" | "scrim";
}) {
  const lights = visibleStageLights(lightsFromLayout(layout ?? undefined), pieces);
  const hearthLights = lights.filter((light) => light.kind === "hearth");
  const showHalos = layer !== "scrim";
  const showScrim = layer !== "halos";
  return (
    <>
      {showHalos ? (
        <div className="stage-tod-halo-layer" data-testid="stage-tod-halo-layer" aria-hidden="true">
          {lights.map((light, index) => (
            <div
              key={`${light.id || light.kind}-${index}`}
              className="stage-tod-halo"
              data-kind={light.kind}
              style={projectLightStyle(light)}
            />
          ))}
          {hearthLights.map((light, index) => (
            <div
              key={`pool-${light.id || light.kind}-${index}`}
              className="stage-tod-floor-pool"
              data-kind="hearth"
              style={projectFloorPoolStyle(light)}
            />
          ))}
        </div>
      ) : null}
      {showScrim ? (
        <div className="stage-tod-layer" data-testid="stage-tod-layer" aria-hidden="true">
          <div className="stage-tod-scrim" />
        </div>
      ) : null}
    </>
  );
}
