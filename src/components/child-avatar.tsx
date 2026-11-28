import type { ChildIcon } from "@/lib/database.types"

export const CHILD_ICONS: { value: ChildIcon; label: string }[] = [
  { value: "gingerbread-boy", label: "Gingerbread boy" },
  { value: "gingerbread-girl", label: "Gingerbread girl" },
  { value: "snowman", label: "Snowman" },
  { value: "reindeer", label: "Reindeer" },
  { value: "elf", label: "Elf" },
]

const SPRITES: Record<
  ChildIcon,
  { rows: string[]; palette: Record<string, string> }
> = {
  "gingerbread-boy": {
    palette: { b: "#a8602b", w: "#ffffff", d: "#4a2a12", r: "#e63946" },
    rows: [
      "...bbbbb...",
      "..bbbbbbb..",
      "..bdbbbdb..",
      "..bbbbbbb..",
      "..bbdddbb..",
      "...bbbbb...",
      "bbbbwwwbbbb",
      "bbbbbrbbbbb",
      "bbbbwwwbbbb",
      ".bbbbrbbbb.",
      "...bbbbb...",
      "..bbb.bbb..",
      "..bbb.bbb..",
      "..bbb.bbb..",
    ],
  },
  "gingerbread-girl": {
    palette: { b: "#a8602b", w: "#ffffff", d: "#4a2a12", p: "#ff6fa5" },
    rows: [
      "..p.bbb.p..",
      "..pbbbbbp..",
      "..bbbbbbb..",
      "..bdbbbdb..",
      "..bbbbbbb..",
      "..bbdddbb..",
      "bbbbbbbbbbb",
      "bbbbwwwbbbb",
      ".bbbpppbbb.",
      "..bwwwwwb..",
      "..bbbbbbb..",
      "..bbb.bbb..",
      "..bbb.bbb..",
      "..bbb.bbb..",
    ],
  },
  snowman: {
    palette: {
      w: "#ffffff",
      s: "#cfe3ff",
      k: "#222222",
      o: "#ff8a3d",
      r: "#e63946",
      h: "#2b2b2b",
    },
    rows: [
      "...hhhhh...",
      "...hhhhh...",
      "..hhhhhhh..",
      "...wwwww...",
      "..wkwwwkw..",
      "..wwwoowww.",
      "...wwwww...",
      "..rrrrrrr..",
      "..wwwwwww..",
      ".swwkwwwws.",
      ".wwwwwwwww.",
      ".wwwkwwwww.",
      "..wwwwwww..",
      "...sssss...",
    ],
  },
  reindeer: {
    palette: {
      b: "#8a5a2b",
      a: "#5b3a1a",
      n: "#e63946",
      k: "#222222",
      t: "#d9a066",
    },
    rows: [
      "a.a.....a.a",
      "aaa.....aaa",
      ".a.......a.",
      ".bbbbbbbbb.",
      "bbbbbbbbbbb",
      "bbkbbbbbkbb",
      "bbbbbbbbbbb",
      "..bbttttbb.",
      "...bbnnbb..",
      "....bbbb...",
    ],
  },
  elf: {
    palette: {
      g: "#2f9e78",
      r: "#e63946",
      s: "#f2c9a0",
      k: "#222222",
      y: "#ffc94d",
      w: "#ffffff",
    },
    rows: [
      ".......w...",
      "......rr...",
      ".....rrr...",
      "....rrrrr..",
      "...rrrrrrr.",
      "..wwwwwwwww",
      "..ssssssss.",
      ".sskssskss.",
      "..ssssssss.",
      "...sskkss..",
      "..gggggggg.",
      ".ggyggggyg.",
      "..gggggggg.",
      "..gg....gg.",
    ],
  },
}

export function ChildAvatar({
  icon,
  className,
}: {
  icon: ChildIcon
  className?: string
}) {
  const sprite = SPRITES[icon] ?? SPRITES["gingerbread-boy"]
  const width = Math.max(...sprite.rows.map((row) => row.length))
  return (
    <svg
      aria-hidden="true"
      className={className}
      shapeRendering="crispEdges"
      viewBox={`0 0 ${width} ${sprite.rows.length}`}
    >
      {sprite.rows.flatMap((row, y) =>
        Array.from(row).map((cell, x) =>
          sprite.palette[cell] ? (
            <rect
              fill={sprite.palette[cell]}
              height="1"
              key={`${x}-${y}`}
              width="1"
              x={x}
              y={y}
            />
          ) : null
        )
      )}
    </svg>
  )
}
