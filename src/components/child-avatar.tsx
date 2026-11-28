import type { LucideProps } from "lucide-react"

import { ORNAMENT_ICONS } from "@/lib/tree-theme"
import type { AvatarIcon, ChildIcon } from "@/lib/database.types"

export const CHILD_ICONS: { value: ChildIcon; label: string }[] = [
  { value: "gingerbread-boy", label: "Gingerbread boy" },
  { value: "gingerbread-girl", label: "Gingerbread girl" },
  { value: "snowman", label: "Snowman" },
  { value: "reindeer", label: "Reindeer" },
  { value: "elf", label: "Elf" },
  { value: "penguin", label: "Penguin" },
  { value: "bear", label: "Bear" },
  { value: "angel", label: "Angel" },
  { value: "nutcracker", label: "Nutcracker" },
  { value: "baker", label: "Baker" },
  { value: "engineer", label: "Engineer" },
  { value: "computer-engineer", label: "Computer engineer" },
  { value: "electrical-engineer", label: "Electrical engineer" },
  { value: "mechanic", label: "Mechanic" },
  { value: "scientist", label: "Scientist" },
  { value: "astronaut", label: "Astronaut" },
]

export function isPixelIcon(icon: string): icon is ChildIcon {
  return CHILD_ICONS.some((option) => option.value === icon)
}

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
  penguin: {
    palette: { k: "#2b2b2b", w: "#ffffff", o: "#ff8a3d", e: "#222222" },
    rows: [
      "...kkkkk...",
      "..kkkkkkk..",
      "..kwekewk..",
      "..kkkokkk..",
      "..kkkkkkk..",
      ".kkwwwwwkk.",
      "kkkwwwwwkkk",
      "kkkwwwwwkkk",
      "kkkwwwwwkkk",
      ".kkwwwwwkk.",
      "..kkkkkkk..",
      "..oo...oo..",
      ".ooo...ooo.",
    ],
  },
  bear: {
    palette: { b: "#9b6a3c", d: "#5b3a1a", t: "#d9a066", k: "#222222" },
    rows: [
      ".bb.....bb.",
      "bbbb...bbbb",
      "bbdbbbbbdbb",
      ".bbbbbbbbb.",
      ".bbkbbbkbb.",
      ".bbbbbbbbb.",
      ".bbtttttbb.",
      ".bbtkkktbb.",
      "..bbtttbb..",
      "...bbbbb...",
      "..bbbbbbb..",
      ".bbbbbbbbb.",
      "..bb...bb..",
    ],
  },
  angel: {
    palette: {
      y: "#ffd84d",
      s: "#f2c9a0",
      w: "#ffffff",
      k: "#222222",
      h: "#ffe9a3",
    },
    rows: [
      "...yyyyy...",
      "..y.....y..",
      "...yyyyy...",
      "...sssss...",
      "..sskskss..",
      "...sssss...",
      "hh.wwwww.hh",
      "hhhwwwwwhhh",
      "hhhwwwwwhhh",
      ".hhwwwwwhh.",
      "...wwwww...",
      "..wwwwwww..",
      "..ww...ww..",
    ],
  },
  nutcracker: {
    palette: {
      r: "#c1121f",
      g: "#d4a017",
      s: "#f2c9a0",
      k: "#222222",
      w: "#ffffff",
      b: "#1d3557",
    },
    rows: [
      "....ggg....",
      "...rrrrr...",
      "..rrrrrrr..",
      "..ggggggg..",
      "..sssssss..",
      "..sksssks..",
      "..sssssss..",
      "..wwwwwww..",
      "..wwwwwww..",
      ".rrrgrgrrr.",
      ".rrrrgrrrr.",
      "..rrrrrrr..",
      "..bb...bb..",
      "..bb...bb..",
    ],
  },
  baker: {
    palette: {
      w: "#ffffff",
      s: "#f2c9a0",
      k: "#222222",
      b: "#9aa0a6",
      d: "#3b3b3b",
    },
    rows: [
      "..wwwwwww..",
      ".wwwwwwwww.",
      ".wwwwwwwww.",
      "..wwwwwww..",
      "..sssssss..",
      "..sksssks..",
      "..sssssss..",
      "...sssss...",
      "..wwwwwww..",
      ".wwwbwbwww.",
      ".wwwwwwwww.",
      ".wwwbwbwww.",
      "..ww...ww..",
      "..dd...dd..",
    ],
  },
  engineer: {
    palette: {
      y: "#ffc94d",
      s: "#f2c9a0",
      k: "#222222",
      o: "#ff8a3d",
      b: "#1d3557",
    },
    rows: [
      "...yyyyy...",
      "..yyyyyyy..",
      ".yyyyyyyyy.",
      "..sssssss..",
      "..sksssks..",
      "..sssssss..",
      "...sssss...",
      "..ooooooo..",
      ".ooyoooyoo.",
      ".ooooooooo.",
      ".ooyoooyoo.",
      "..ooooooo..",
      "..bb...bb..",
      "..bb...bb..",
    ],
  },
  "computer-engineer": {
    palette: {
      h: "#4a2a12",
      s: "#f2c9a0",
      k: "#222222",
      p: "#7c5cff",
      c: "#4de2ff",
      b: "#1d3557",
    },
    rows: [
      "..hhhhhhh..",
      ".hhhhhhhhh.",
      ".hsssssssh.",
      "..sssssss..",
      "..kkkskkk..",
      "..sssssss..",
      "...sssss...",
      "..ppppppp..",
      ".ppppppppp.",
      ".ppcccccpp.",
      ".ppcccccpp.",
      "..ppppppp..",
      "..bb...bb..",
      "..bb...bb..",
    ],
  },
  "electrical-engineer": {
    palette: {
      w: "#ffffff",
      s: "#f2c9a0",
      k: "#222222",
      b: "#2b59c3",
      y: "#ffd84d",
      d: "#3b3b3b",
    },
    rows: [
      "...wwwww...",
      "..wwwwwww..",
      ".wwwwwwwww.",
      "..sssssss..",
      "..sksssks..",
      "..sssssss..",
      "...sssss...",
      "..bbbbbbb..",
      ".bbbbyybbb.",
      ".bbbyybbbb.",
      ".bbbbyybbb.",
      "..bbbbbbb..",
      "..dd...dd..",
      "..dd...dd..",
    ],
  },
  mechanic: {
    palette: {
      c: "#2b59c3",
      s: "#f2c9a0",
      k: "#222222",
      g: "#8a929b",
      w: "#d9dde2",
    },
    rows: [
      "...ccccc...",
      "..ccccccc..",
      "ccccccccccc",
      "..sssssss..",
      "..sksssks..",
      "..sssssss..",
      "...sssss...",
      "..ggggggg..",
      ".ggggggggg.",
      "sgggggggggw",
      ".ggggggggw.",
      "..ggggggg..",
      "..gg...gg..",
      "..kk...kk..",
    ],
  },
  scientist: {
    palette: {
      h: "#cfd3d8",
      g: "#2fd27a",
      s: "#f2c9a0",
      k: "#222222",
      w: "#ffffff",
      f: "#7be0a5",
    },
    rows: [
      "..h.hhh.h..",
      ".hhhhhhhhh.",
      ".hgggggggh.",
      "..sssssss..",
      "..sksssks..",
      "..sssssss..",
      "...sssss...",
      "..wwwwwww..",
      ".wwwwwwwww.",
      "swwwwwwwwwf",
      ".wwwwwwwww.",
      "..wwwwwww..",
      "..ww...ww..",
      "..kk...kk..",
    ],
  },
  astronaut: {
    palette: {
      w: "#ffffff",
      v: "#1d3557",
      s: "#f2c9a0",
      k: "#222222",
      r: "#e63946",
      b: "#4f8cff",
      g: "#8a929b",
    },
    rows: [
      "..wwwwwww..",
      ".wwwwwwwww.",
      ".wvvvvvvvw.",
      ".wvsksksvw.",
      ".wvsssssvw.",
      ".wvvsssvvw.",
      "..wwwwwww..",
      ".wwwwwwwww.",
      ".wwrbwwwww.",
      ".wwwwwwwww.",
      ".wwwwwwwww.",
      "..ww...ww..",
      "..gg...gg..",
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

export function AvatarGlyph({
  icon,
  className,
  ...props
}: { icon: AvatarIcon } & LucideProps) {
  if (isPixelIcon(icon))
    return <ChildAvatar className={className} icon={icon} />
  const Icon = ORNAMENT_ICONS[icon] ?? ORNAMENT_ICONS.gift
  return <Icon aria-hidden="true" className={className} {...props} />
}
