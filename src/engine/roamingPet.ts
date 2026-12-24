import type { Direction } from '../types/avatar';
import type { FurnitureItem, OfficeLayout } from '../types/office';
import { getChairAtTile, isTileSolid, type TilePoint } from './pathfinding';
import type { OfficePetPose } from './officePetSprite';

const routesByLayout = new WeakMap<OfficeLayout, Map<string, TilePoint[]>>();
const STEP_MS = 420;
const walkFrames = ['walk1', 'walk2', 'walk3', 'walk4'] as const;

function getRoute(layout: OfficeLayout, pet: FurnitureItem): TilePoint[] {
  let routes = routesByLayout.get(layout);
  if (!routes) {
    routes = new Map();
    routesByLayout.set(layout, routes);
  }
  const cached = routes.get(pet.id);
  if (cached) return cached;

  const home = { x: Math.round(pet.x), y: Math.round(pet.y) };
  const route: TilePoint[] = [home];
  const canVisit = (point: TilePoint) =>
    !isTileSolid(layout, point.x, point.y) && !getChairAtTile(layout, point.x, point.y);

  if (canVisit(home)) {
    // Traverse the connected walkable floor, backtracking along open tiles at dead ends.
    // This also covers custom rooms and office extensions without hard-coded waypoints.
    const offsets = [[1, 0], [0, 1], [-1, 0], [0, -1]];
    const key = (point: TilePoint) => point.y * layout.width + point.x;
    const visited = new Set([key(home)]);
    const stack = [{ point: home, nextDirection: 0 }];
    while (stack.length > 0) {
      const current = stack[stack.length - 1];
      if (current.nextDirection === offsets.length) {
        stack.pop();
        if (stack.length > 0) route.push(stack[stack.length - 1].point);
        continue;
      }
      const [dx, dy] = offsets[current.nextDirection++];
      const next = { x: current.point.x + dx, y: current.point.y + dy };
      if (!canVisit(next) || visited.has(key(next))) continue;
      visited.add(key(next));
      route.push(next);
      stack.push({ point: next, nextDirection: 0 });
    }
  }

  routes.set(pet.id, route);
  return route;
}

export function getRoamingPetPose(
  layout: OfficeLayout,
  pet: FurnitureItem,
  time: number
): { item: FurnitureItem; bob: number; pose: OfficePetPose } {
  const route = getRoute(layout, pet);
  if (route.length === 1) return { item: pet, bob: 0, pose: 'idle' };

  // Wall-clock timing keeps the same wandering route across connected browsers.
  const step = time / STEP_MS;
  const index = Math.floor(step) % route.length;
  const progress = step % 1;
  const from = route[index];
  const to = route[(index + 1) % route.length];
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dir: Direction = dx > 0 ? 'right' : dx < 0 ? 'left' : dy < 0 ? 'up' : 'down';
  const moving = dx !== 0 || dy !== 0;

  return {
    item: { ...pet, x: from.x + dx * progress, y: from.y + dy * progress, dir },
    bob: moving ? Math.abs(Math.sin(progress * Math.PI * 2)) * 2 : 0,
    pose: moving ? walkFrames[Math.floor(progress * walkFrames.length)] : 'idle',
  };
}
