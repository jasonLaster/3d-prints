import { useId, useMemo } from "react";
import { layout, type Loops } from "./letters";
import { colors, parts, type Design, type Wood } from "./product";
import { woodTextures } from "./woodTextures";

const path = (loops: Loops) =>
  loops
    .map((loop) => "M" + loop.map((v) => v.map((x) => +x.toFixed(4)).join(" ")).join("L") + "Z")
    .join("");

export function Proof({ design: d }: { design: Design }) {
  const id = useId().replace(/:/g, "");
  const letters = useMemo(() => layout({ name: d.name, length: d.length }), [d.name, d.length]);
  const width = d.length,
    height = d.depth;
  const wood = (w: Wood) => "url(#" + id + w + ")";
  const { inset, legRadius, corner } = parts;
  return (
    <svg
      role="img"
      aria-label={d.name + " stool, top view"}
      viewBox={[-width / 2, -height / 2, width, height].join(" ")}
    >
      <defs>
        {Array.from(new Set([d.top, d.legs, d.wedge, "maple", "sycamore"] as const)).map((w) => {
          const { src, x, y, size } = woodTextures[w];
          return (
            <pattern
              key={w}
              id={id + w}
              patternUnits="objectBoundingBox"
              width="1"
              height="1"
              viewBox={[x, y, size, size].join(" ")}
              preserveAspectRatio="xMidYMid slice"
            >
              <image href={src} width={100} height={100} />
            </pattern>
          );
        })}
      </defs>
      <rect
        x={-width / 2}
        y={-height / 2}
        width={width}
        height={height}
        rx={corner}
        fill={wood(d.top)}
      />
      {[-1, 1].flatMap((x) =>
        [-1, 1].map((y) => (
          <g
            key={x + "_" + y}
            transform={`translate(${x * (width / 2 - inset)} ${y * (height / 2 - inset)})`}
            stroke="#794028"
          >
            <circle r={legRadius} strokeWidth=".028" fill={wood(d.legs)} />
            <rect
              x={-parts.wedgeWidth / 2}
              y={-legRadius + 0.014}
              width={parts.wedgeWidth}
              height={2 * legRadius - 0.028}
              strokeWidth=".012"
              fill={wood(d.wedge)}
            />
          </g>
        )),
      )}
      <rect
        x={-width / 2}
        y={-height / 2}
        width={width}
        height={height}
        rx={corner}
        fill={d.finish === "honey" ? "#a8530c" : "#ffffff"}
        opacity={d.finish === "honey" ? 0.28 : d.finish === "clear" ? 0.2 : 0}
      />
      <g transform="scale(1,-1)" fillRule="evenodd">
        {letters.map((l, i) => (
          <g key={i}>
            <path d={path(l.pocket)} fill="#5b321f" />
            <path
              d={path(l.insert)}
              fill={d.letters[i] === "wood" ? wood("maple") : colors[d.letters[i]].hex}
            />
            {d.medium === "stain" && d.letters[i] !== "wood" && (
              <path
                d={path(l.insert)}
                fill={wood("sycamore")}
                opacity=".2"
                style={{ mixBlendMode: "multiply" }}
              />
            )}
          </g>
        ))}
      </g>
    </svg>
  );
}
