import { CATEGORY_LABELS, type Category } from "@/lib/domain";
import { radarLayout, type Point } from "@/lib/radar";
import { cn } from "@/lib/utils";
import type { CategoryTarget } from "@/types";

interface Props {
  targets: Record<Category, CategoryTarget>;
  className?: string;
}

const SIZE = 400;
const PANEL = "#b45f06"; // brand-700
const LINE = "#ffffff";
const CURRENT = "#3c78d8";
const TARGET = "#6aa84f";
const ARROW = "#ffff00";

const points = (list: readonly Point[]) => list.map((p) => `${p.x},${p.y}`).join(" ");

// Static SVG (no hooks), so it renders from Astro without client JS and inside React islands alike.
export default function AssessmentRadar({ targets, className }: Props) {
  const layout = radarLayout(targets, SIZE);
  const { centre, fontSize } = layout;

  return (
    <figure aria-label="Assessment radar" className={cn("w-full [print-color-adjust:exact]", className)}>
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="block h-auto w-full" aria-hidden="true" focusable="false">
        <rect width={SIZE} height={SIZE} fill={PANEL} />

        <g fill="none" stroke={LINE} strokeWidth={2.5}>
          {layout.rings.map((r) => (
            <circle key={r} cx={centre.x} cy={centre.y} r={r} />
          ))}
          {layout.categories.map(({ category, boundary }) => (
            <line key={category} x1={boundary.from.x} y1={boundary.from.y} x2={boundary.to.x} y2={boundary.to.y} />
          ))}
        </g>

        <g fontSize={fontSize.level} fill={LINE}>
          {layout.levelBoxes.map((box) => (
            <g key={box.level}>
              <rect
                x={box.x}
                y={box.y}
                width={box.width}
                height={box.height}
                fill="none"
                stroke={LINE}
                strokeWidth={1}
              />
              <text x={box.x + box.width / 2} y={box.y + box.height / 2} textAnchor="middle" dominantBaseline="central">
                {box.level}
              </text>
            </g>
          ))}
        </g>

        {layout.categories.map(({ category, current, target, arrow }) => (
          <g key={category}>
            {current && <circle cx={current.x} cy={current.y} r={layout.markerRadius.current} fill={CURRENT} />}
            {target && (
              <circle
                cx={target.x}
                cy={target.y}
                r={layout.markerRadius.target}
                fill={TARGET}
                stroke="#38761d"
                strokeWidth={1}
              />
            )}
            {arrow && (
              <>
                <line
                  x1={arrow.from.x}
                  y1={arrow.from.y}
                  x2={arrow.to.x}
                  y2={arrow.to.y}
                  stroke={ARROW}
                  strokeWidth={2.5}
                />
                <polygon points={points(arrow.head)} fill={ARROW} />
              </>
            )}
          </g>
        ))}

        {layout.categories.map(({ category, label, notSet }) => (
          <g key={category} transform={`translate(${label.x} ${label.y}) rotate(${label.rotate})`} fill={LINE}>
            <text textAnchor={label.anchor} fontSize={fontSize.label} fontWeight={700}>
              {CATEGORY_LABELS[category].toUpperCase()}
            </text>
            {notSet && (
              <text textAnchor={label.anchor} y={fontSize.notSet * 1.2} fontSize={fontSize.notSet} fontStyle="italic">
                not set
              </text>
            )}
          </g>
        ))}
      </svg>
      <ul className="sr-only">
        {layout.categories.map(({ category }) => (
          <li key={category}>
            {CATEGORY_LABELS[category]}: current {targets[category].current ?? "not set"}, target{" "}
            {targets[category].target ?? "not set"}
          </li>
        ))}
      </ul>
    </figure>
  );
}
