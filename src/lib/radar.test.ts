import { describe, expect, it } from "vitest";
import { CATEGORIES, type Category } from "@/lib/domain";
import { RADAR_ORDER, radarLayout, type RadarCategory } from "@/lib/radar";
import type { CategoryTarget } from "@/types";

const SIZE = 400;
const CENTRE = SIZE / 2;

function targets(overrides: Partial<Record<Category, Partial<CategoryTarget>>> = {}): Record<Category, CategoryTarget> {
  return Object.fromEntries(
    CATEGORIES.map((c) => [c, { current: null, target: null, description: "", ...overrides[c] }]),
  ) as Record<Category, CategoryTarget>;
}

function entry(layout: ReturnType<typeof radarLayout>, category: Category): RadarCategory {
  const found = layout.categories.find((c) => c.category === category);
  if (!found) throw new Error(`missing ${category}`);
  return found;
}

function distance(x: number, y: number): number {
  return Math.hypot(x - CENTRE, y - CENTRE);
}

describe("radarLayout", () => {
  it("places categories clockwise from the top at 30° + 60°·i", () => {
    const layout = radarLayout(targets(), SIZE);
    expect(layout.categories.map((c) => c.category)).toEqual([...RADAR_ORDER]);
    expect(layout.categories.map((c) => c.centreAngle)).toEqual([30, 90, 150, 210, 270, 330]);
    // The first boundary is the vertical axis pointing up.
    const quality = entry(layout, "quality");
    expect(quality.boundary.to.x).toBeCloseTo(CENTRE);
    expect(quality.boundary.to.y).toBeCloseTo(CENTRE - layout.outerRadius);
    // Efficiency (90°) lies straight to the right.
    const efficiency = entry(radarLayout(targets({ efficiency: { current: 2 } }), SIZE), "efficiency");
    expect(efficiency.current?.y).toBeCloseTo(CENTRE);
    expect(efficiency.current?.x).toBeGreaterThan(CENTRE);
  });

  it("puts level n in the middle of its band", () => {
    const layout = radarLayout(targets({ quality: { current: 1, target: 5 } }), SIZE);
    const band = layout.outerRadius / 5;
    expect(layout.rings).toEqual([1, 2, 3, 4, 5].map((n) => band * n));
    const quality = entry(layout, "quality");
    expect(quality.current && distance(quality.current.x, quality.current.y)).toBeCloseTo(band * 0.5);
    expect(quality.target && distance(quality.target.x, quality.target.y)).toBeCloseTo(band * 4.5);
  });

  it("draws only the current marker when the target is missing", () => {
    const people = entry(radarLayout(targets({ people: { current: 3 } }), SIZE), "people");
    expect(people.current).not.toBeNull();
    expect(people.target).toBeNull();
    expect(people.arrow).toBeNull();
    expect(people.notSet).toBe(false);
  });

  it("draws only the target marker when the current level is missing", () => {
    const people = entry(radarLayout(targets({ people: { target: 4 } }), SIZE), "people");
    expect(people.current).toBeNull();
    expect(people.target).not.toBeNull();
    expect(people.arrow).toBeNull();
    expect(people.notSet).toBe(false);
  });

  it("points the arrow outward for a higher target and inward for a lower one", () => {
    const layout = radarLayout(
      targets({ quality: { current: 2, target: 4 }, technology: { current: 4, target: 2 } }),
      SIZE,
    );
    const up = entry(layout, "quality").arrow;
    const down = entry(layout, "technology").arrow;
    if (!up || !down) throw new Error("expected arrows");
    const [upTip] = up.head;
    const [downTip] = down.head;
    expect(distance(upTip.x, upTip.y)).toBeGreaterThan(distance(up.from.x, up.from.y));
    expect(distance(downTip.x, downTip.y)).toBeLessThan(distance(down.from.x, down.from.y));
    // The tip stops at the edge of the target marker so the arrowhead stays visible.
    const target = entry(layout, "quality").target;
    if (!target) throw new Error("expected target");
    expect(Math.hypot(upTip.x - target.x, upTip.y - target.y)).toBeCloseTo(layout.markerRadius.target);
  });

  it("draws no arrow when current and target are equal", () => {
    const innovation = entry(radarLayout(targets({ innovation: { current: 3, target: 3 } }), SIZE), "innovation");
    expect(innovation.arrow).toBeNull();
    expect(innovation.current).toEqual(innovation.target);
  });

  it("flags a category without levels as not set", () => {
    const operation = entry(radarLayout(targets(), SIZE), "operation");
    expect(operation).toMatchObject({ current: null, target: null, arrow: null, notSet: true });
  });
});
