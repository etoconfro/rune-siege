import { simToWorld, type SimPos } from "../shared/grid";

export function facing(from: SimPos, to: SimPos, previous: number) {
  const a = simToWorld(from),
    b = simToWorld(to);
  return a.x === b.x && a.z === b.z ? previous : Math.atan2(b.x - a.x, b.z - a.z);
}
