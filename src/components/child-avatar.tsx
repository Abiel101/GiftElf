import type { LucideProps } from "lucide-react"

import { ORNAMENT_ICONS } from "@/lib/tree-theme"
import type {
  AvatarIcon,
  BasePixelIcon,
  ChildIcon,
  GenderedPixelIcon,
  PixelIcon,
} from "@/lib/database.types"

type Option<T> = { value: T; label: string }

export const HOLIDAY_CHARACTERS: Option<BasePixelIcon>[] = [
  { value: "gingerbread-boy", label: "Gingerbread boy" },
  { value: "gingerbread-girl", label: "Gingerbread girl" },
  { value: "snowman", label: "Snowman" },
  { value: "reindeer", label: "Reindeer" },
  { value: "elf", label: "Elf" },
  { value: "angel", label: "Angel" },
  { value: "nutcracker", label: "Nutcracker" },
  { value: "grinch", label: "Grinch" },
]

export const ANIMAL_CHARACTERS: Option<BasePixelIcon>[] = [
  { value: "dog", label: "Dog" },
  { value: "cat", label: "Cat" },
  { value: "mouse", label: "Mouse" },
  { value: "fox", label: "Fox" },
  { value: "owl", label: "Owl" },
  { value: "panda", label: "Panda" },
  { value: "bunny", label: "Bunny" },
  { value: "frog", label: "Frog" },
  { value: "penguin", label: "Penguin" },
  { value: "bear", label: "Bear" },
]

export const PEOPLE_CHARACTERS: Option<GenderedPixelIcon>[] = [
  { value: "student", label: "Student" },
  { value: "college-student", label: "College student" },
  { value: "baker", label: "Baker" },
  { value: "engineer", label: "Engineer" },
  { value: "computer-engineer", label: "Computer engineer" },
  { value: "electrical-engineer", label: "Electrical engineer" },
  { value: "mechanic", label: "Mechanic" },
  { value: "scientist", label: "Scientist" },
  { value: "astronaut", label: "Astronaut" },
  { value: "firefighter", label: "Firefighter" },
]

export const CHILD_ICONS: Option<PixelIcon>[] = [
  ...HOLIDAY_CHARACTERS,
  ...ANIMAL_CHARACTERS,
  ...PEOPLE_CHARACTERS.flatMap((option) => [
    option,
    {
      value: `${option.value}-f` as PixelIcon,
      label: `${option.label} (female)`,
    },
  ]),
]

export function getAvatarLabel(icon: AvatarIcon) {
  const character = CHILD_ICONS.find((option) => option.value === icon)
  if (character) return character.label.replace(/ \(female\)$/, "")

  return icon
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ")
}

export function isPixelIcon(icon: string): icon is PixelIcon {
  return CHILD_ICONS.some((option) => option.value === icon)
}

export function isFemaleIcon(icon: string) {
  return icon.endsWith("-f")
}

type Sprite = { rows: string[]; palette: Record<string, string> }

// Adds long hair (and a bow) around the face of a male sprite.
function femaleVariant(sprite: Sprite): Sprite {
  const grid = sprite.rows.map((row) => Array.from(row))
  const first = grid.findIndex((row) => row.includes("s"))
  let last = first
  while (last + 1 < grid.length && grid[last + 1].includes("s")) last++
  for (let y = first; y <= Math.min(last + 2, grid.length - 1); y++) {
    const cells = grid[y]
    const left = cells.findIndex((cell) => cell !== ".")
    const right =
      cells.length - 1 - [...cells].reverse().findIndex((cell) => cell !== ".")
    if (left > 0) cells[left - 1] = "Q"
    if (right < cells.length - 1) cells[right + 1] = y === first ? "P" : "Q"
  }
  return {
    palette: { ...sprite.palette, Q: "#7a4a24", P: "#ff6fa5" },
    rows: grid.map((row) => row.join("")),
  }
}

const SPRITES: Record<BasePixelIcon, Sprite> = {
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
  student: {
    palette: {
      h: "#4a2a12",
      s: "#f2c9a0",
      k: "#222222",
      b: "#4f8cff",
      r: "#e63946",
      n: "#1d3557",
    },
    rows: [
      "...hhhhh...",
      "..hhhhhhh..",
      "..hsssssh..",
      "..sksssks..",
      "..sssssss..",
      "...sssss...",
      "..bbbbbbb..",
      ".bbbbbbbbb.",
      ".bbrrrrrbb.",
      ".bbrrrrrbb.",
      "..bbbbbbb..",
      "..nn...nn..",
      "..nn...nn..",
    ],
  },
  "college-student": {
    palette: {
      g: "#2b2b2b",
      y: "#ffd84d",
      h: "#4a2a12",
      s: "#f2c9a0",
      k: "#222222",
      m: "#9b2335",
      w: "#ffffff",
      n: "#1d3557",
    },
    rows: [
      ".ggggggggg.",
      "ggggggggggg",
      "y.hhhhhhh..",
      "y.sksssks..",
      "..sssssss..",
      "...sssss...",
      "..mmmmmmm..",
      ".mmmmmmmmm.",
      ".mmmwwwmmm.",
      ".mmmmmmmmm.",
      "..mmmmmmm..",
      "..nn...nn..",
      "..nn...nn..",
    ],
  },
  firefighter: {
    palette: {
      r: "#d62828",
      y: "#ffd84d",
      s: "#f2c9a0",
      k: "#222222",
      d: "#3b3b3b",
    },
    rows: [
      "...rrrrr...",
      "..rrryrrr..",
      ".rrrrrrrrr.",
      "..sssssss..",
      "..sksssks..",
      "..sssssss..",
      "...sssss...",
      "..rrrrrrr..",
      ".rrryyyrrr.",
      ".rrrrrrrrr.",
      ".rryyyyyrr.",
      "..rrrrrrr..",
      "..dd...dd..",
      "..dd...dd..",
    ],
  },
  grinch: {
    palette: {
      w: "#ffffff",
      r: "#e63946",
      g: "#7cc242",
      y: "#ffd84d",
      k: "#222222",
    },
    rows: [
      "........w..",
      ".....rrrrw.",
      "...rrrrrr..",
      "..wwwwwwww.",
      "..ggggggg..",
      "..gyrgyrg..",
      "..ggggggg..",
      "...gkkkg...",
      "...ggggg...",
      "..ggggggg..",
      ".gggwwwggg.",
      ".gggwwwggg.",
      "..ggg.ggg..",
      "..ggg.ggg..",
    ],
  },
  dog: {
    palette: {
      b: "#c68642",
      d: "#7a4a1e",
      w: "#ffffff",
      k: "#222222",
      p: "#ff8fa3",
    },
    rows: [
      "...........",
      "dd.......dd",
      "ddbbbbbbbdd",
      "ddbbbbbbbdd",
      "ddbkbbbkbdd",
      "ddbbbbbbbdd",
      ".bbbwwwbbb.",
      ".bbwwkwwbb.",
      "..bbwpwbb..",
      "...bbbbb...",
      "..bbbbbbb..",
      ".bbbbbbbbb.",
      "..bb...bb..",
    ],
  },
  cat: {
    palette: {
      o: "#f0a04b",
      d: "#c77a2b",
      p: "#ff8fa3",
      g: "#3db58a",
      w: "#ffffff",
    },
    rows: [
      "oo.......oo",
      "opo.....opo",
      "ooooooooooo",
      "oogooooogoo",
      "ooooooooooo",
      "oooowpwoooo",
      ".ooooooooo.",
      "..ooooooo..",
      ".ooodddooo.",
      ".ooooooooo.",
      "..oo...oo..",
    ],
  },
  mouse: {
    palette: { g: "#a0a4ab", p: "#ff9fb2", k: "#222222", w: "#ffffff" },
    rows: [
      ".ggg...ggg.",
      "gpppg.gpppg",
      "gpppgggpppg",
      ".ggggggggg.",
      ".ggkgggkgg.",
      ".ggggggggg.",
      "..gggpggg..",
      "...ggggg...",
      "..ggggggg..",
      ".gggwwwggg.",
      ".ggggggggg.",
      "..gg...gg..",
    ],
  },
  fox: {
    palette: { o: "#e8772e", w: "#ffffff", k: "#222222" },
    rows: [
      "oo.......oo",
      "ooo.....ooo",
      "ooooooooooo",
      "ookoooookoo",
      "owwooooowwo",
      ".wwwwkwwww.",
      "..wwwwwww..",
      "...wwwww...",
      "..ooooooo..",
      ".ooooooooo.",
      ".ooowwwooo.",
      "..oo...oo..",
    ],
  },
  owl: {
    palette: {
      b: "#8a5a2b",
      t: "#d9a066",
      w: "#ffffff",
      y: "#ffc94d",
      k: "#222222",
    },
    rows: [
      "bb.......bb",
      "bbbbbbbbbbb",
      "bwwwbbbwwwb",
      "bwkwbbbwkwb",
      "bwwwbbbwwwb",
      "bbbbbybbbbb",
      "bbtttttttbb",
      "bbtbtbtbtbb",
      "bbtttttttbb",
      ".bbtttttbb.",
      "..bbbbbbb..",
      "..yy...yy..",
    ],
  },
  panda: {
    palette: { w: "#ffffff", k: "#222222" },
    rows: [
      "kk.......kk",
      "kkk.....kkk",
      ".wwwwwwwww.",
      "wwkkwwwkkww",
      "wwkkwwwkkww",
      "wwwwwkwwwww",
      ".wwwwwwwww.",
      "..wwwwwww..",
      ".kkwwwwwkk.",
      ".kkwwwwwkk.",
      "..wwwwwww..",
      "..kk...kk..",
    ],
  },
  bunny: {
    palette: { w: "#f4f4f4", p: "#ffb3c6", k: "#222222" },
    rows: [
      "..ww...ww..",
      "..wpw.wpw..",
      "..wpw.wpw..",
      "..wpw.wpw..",
      ".wwwwwwwww.",
      ".wkwwwwwkw.",
      ".wwwwpwwww.",
      "..wwwwwww..",
      "...wwwww...",
      "..wwwwwww..",
      ".wwwwwwwww.",
      "..ww...ww..",
    ],
  },
  frog: {
    palette: { g: "#4caf50", d: "#2e7d32", w: "#ffffff", k: "#222222" },
    rows: [
      ".www...www.",
      ".wkw...wkw.",
      "ggggggggggg",
      "ggggdgdgggg",
      "ggggggggggg",
      "gkgggggggkg",
      ".gkkkkkkkg.",
      "..ggggggg..",
      ".ggggggggg.",
      ".gggwwwggg.",
      ".gggwwwggg.",
      "ggg.....ggg",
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
  const sprite = isFemaleIcon(icon)
    ? femaleVariant(SPRITES[icon.slice(0, -2) as BasePixelIcon])
    : (SPRITES[icon as BasePixelIcon] ?? SPRITES["gingerbread-boy"])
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
