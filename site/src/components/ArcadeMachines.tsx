import arcadeMachineSrc from "@/assets/arcade-machine.png";
import { placeArcadeMachines, type ArcadeBox } from "../../../shared/arcadeMachine.js";
import type { FurniturePiece } from "@/adapters/api";
import type { StageLayout } from "@/domain/rooms";

export function ArcadeMachines({
  room,
  layout,
  pieces,
  unlockedCount,
}: {
  room: string;
  layout?: StageLayout | null;
  pieces: FurniturePiece[];
  unlockedCount: number;
}) {
  const machines = placeArcadeMachines({
    room,
    layout: layout ?? (room === "none" ? { avatar: { left: 50, bottom_y: 84 } } : null),
    pieces,
    unlockedCount,
  }) as ArcadeBox[];
  if (!machines.length) return null;
  return (
    <div className="arcade-machine-layer" data-testid="arcade-machine-layer">
      {machines.map((machine) => (
        <div
          key={machine.id}
          className="arcade-machine"
          data-testid={machine.id}
          data-spot={machine.spot}
          style={{
            left: `${machine.left}%`,
            top: `${machine.top}%`,
            width: `${machine.width}%`,
            height: `${machine.height}%`,
          }}
        >
          <span className="arcade-machine-shadow" aria-hidden="true" />
          <img alt="" draggable={false} src={arcadeMachineSrc} />
        </div>
      ))}
    </div>
  );
}
