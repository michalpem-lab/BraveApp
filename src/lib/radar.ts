import type { Category } from "@/lib/domain";
import type { CategoryTarget } from "@/types";

export interface Point {
  x: number;
  y: number;
}

export interface RadarLabel extends Point {
  anchor: "start" | "middle" | "end";
  // Degrees; side labels are drawn vertically like the mockup.
  rotate: number;
}

export interface RadarArrow {
  from: Point;
  // End of the shaft, where the arrowhead's base sits.
  to: Point;
  // Tip followed by the two base corners.
  head: [Point, Point, Point];
}

export interface RadarCategory {
  category: Category;
  current: Point | null;
  target: Point | null;
  arrow: RadarArrow | null;
  notSet: boolean;
  label: RadarLabel;
  // Sector boundary at the start of this category's sector (clockwise), from the centre to the outer ring.
  boundary: { from: Point; to: Point };
  centreAngle: number;
}

export interface RadarLevelBox {
  level: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface RadarLayout {
  size: number;
  centre: Point;
  outerRadius: number;
  // Index 0 is the level 1 ring.
  rings: number[];
  levelBoxes: RadarLevelBox[];
  markerRadius: { current: number; target: number };
  fontSize: { label: number; notSet: number; level: number };
  categories: RadarCategory[];
}

// Clockwise from the top, as in the mockup: the vertical axis splits Operation and Quality.
export const RADAR_ORDER = [
  "quality",
  "efficiency",
  "innovation",
  "people",
  "technology",
  "operation",
] as const satisfies readonly Category[];

const LEVEL_COUNT = 5;
const SECTOR = 360 / RADAR_ORDER.length;

export function polar(centre: Point, radius: number, angleDeg: number): Point {
  const a = (angleDeg * Math.PI) / 180;
  return { x: centre.x + radius * Math.sin(a), y: centre.y - radius * Math.cos(a) };
}

export function levelRadius(level: number, outerRadius: number): number {
  return ((level - 0.5) / LEVEL_COUNT) * outerRadius;
}

function arrowBetween(from: Point, to: Point, startGap: number, endGap: number, headLength: number): RadarArrow {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  const ux = dx / length;
  const uy = dy / length;
  const tip = { x: to.x - ux * endGap, y: to.y - uy * endGap };
  const base = { x: tip.x - ux * headLength, y: tip.y - uy * headLength };
  const half = headLength * 0.6;
  return {
    from: { x: from.x + ux * startGap, y: from.y + uy * startGap },
    to: base,
    head: [tip, { x: base.x - uy * half, y: base.y + ux * half }, { x: base.x + uy * half, y: base.y - ux * half }],
  };
}

export function radarLayout(targets: Record<Category, CategoryTarget>, size: number): RadarLayout {
  const centre = { x: size / 2, y: size / 2 };
  // Leaves room outside the rings for the category labels.
  const outerRadius = size * 0.38;
  const band = outerRadius / LEVEL_COUNT;
  const pad = size * 0.03;
  const fontSize = { label: size * 0.04, notSet: size * 0.026, level: size * 0.03 };
  const markerRadius = { current: size * 0.027, target: size * 0.017 };
  const headLength = size * 0.014;

  // Corners for the diagonal sectors, vertical text on the sides; "not set" goes on the line below (toward the rings).
  const bottom = size - pad - fontSize.notSet * 1.3;
  const top = pad + fontSize.label;
  const labels: Record<(typeof RADAR_ORDER)[number], RadarLabel> = {
    quality: { x: size - pad, y: top, anchor: "end", rotate: 0 },
    efficiency: { x: size - pad - fontSize.label * 0.8, y: centre.y, anchor: "middle", rotate: 90 },
    innovation: { x: size - pad, y: bottom, anchor: "end", rotate: 0 },
    people: { x: pad, y: bottom, anchor: "start", rotate: 0 },
    technology: { x: pad + fontSize.label * 0.8, y: centre.y, anchor: "middle", rotate: -90 },
    operation: { x: pad, y: top, anchor: "start", rotate: 0 },
  };

  const categories = RADAR_ORDER.map((category, i): RadarCategory => {
    const centreAngle = SECTOR / 2 + SECTOR * i;
    const { current: currentLevel, target: targetLevel } = targets[category];
    const current = currentLevel === null ? null : polar(centre, levelRadius(currentLevel, outerRadius), centreAngle);
    const target = targetLevel === null ? null : polar(centre, levelRadius(targetLevel, outerRadius), centreAngle);
    const arrow =
      current && target && currentLevel !== targetLevel
        ? arrowBetween(current, target, markerRadius.current, markerRadius.target, headLength)
        : null;
    return {
      category,
      current,
      target,
      arrow,
      notSet: current === null && target === null,
      label: labels[category],
      boundary: { from: centre, to: polar(centre, outerRadius, SECTOR * i) },
      centreAngle,
    };
  });

  const boxHeight = band * 0.7;
  const levelBoxes = Array.from({ length: LEVEL_COUNT }, (_, i): RadarLevelBox => {
    const level = i + 1;
    return {
      level,
      x: centre.x + size * 0.006,
      y: centre.y - levelRadius(level, outerRadius) - boxHeight / 2,
      width: fontSize.level * 1.2,
      height: boxHeight,
    };
  });

  return {
    size,
    centre,
    outerRadius,
    rings: Array.from({ length: LEVEL_COUNT }, (_, i) => band * (i + 1)),
    levelBoxes,
    markerRadius,
    fontSize,
    categories,
  };
}
