import { ChevronDown } from "lucide-react"
import { useEffect, useState, type ReactNode } from "react"

import {
  ANIMAL_CHARACTERS,
  AvatarGlyph,
  HOLIDAY_CHARACTERS,
  PEOPLE_CHARACTERS,
  isFemaleIcon,
  isPixelIcon,
} from "@/components/child-avatar"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import type { AvatarIcon, PixelIcon } from "@/lib/database.types"
import { ORNAMENT_ICONS } from "@/lib/tree-theme"

type PickerProps = {
  value: AvatarIcon
  onChange: (icon: AvatarIcon) => void
  color: string
  disabled?: boolean
  includeIcons?: boolean
  collapsible?: boolean
}

type Gender = "male" | "female"

export function AvatarPicker({
  value,
  onChange,
  color,
  disabled,
  includeIcons = false,
  collapsible = false,
}: PickerProps) {
  const [gender, setGender] = useState<Gender>(
    isFemaleIcon(value) ? "female" : "male"
  )
  const [tapped, setTapped] = useState<string | null>(null)

  useEffect(() => {
    if (!tapped) return
    const timer = window.setTimeout(() => setTapped(null), 2200)
    return () => window.clearTimeout(timer)
  }, [tapped])

  function option(key: AvatarIcon, label: string) {
    const selected = value === key
    return (
      <div className="relative" key={key}>
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                aria-label={label}
                aria-pressed={selected}
                className={`flex size-12 items-center justify-center rounded-lg border ${selected ? "border-accent-red ring-2 ring-accent-red/30" : "border-border"}`}
                disabled={disabled}
                onClick={() => {
                  setTapped(key)
                  onChange(key)
                }}
                style={{ backgroundColor: color }}
                type="button"
              />
            }
          >
            <AvatarGlyph
              className={isPixelIcon(key) ? "size-8" : "size-5 text-white"}
              icon={key}
            />
          </TooltipTrigger>
          <TooltipContent className="max-md:hidden">{label}</TooltipContent>
        </Tooltip>
        {tapped === key && (
          <span
            aria-hidden="true"
            className="picker-tap-label pointer-events-none absolute top-full left-1/2 z-20 mt-1 rounded-md bg-lighter-black px-2 py-1 text-xs font-medium whitespace-nowrap text-white md:hidden"
          >
            {label}
          </span>
        )}
      </div>
    )
  }

  const people = PEOPLE_CHARACTERS.map((item) => ({
    key: (gender === "female" ? `${item.value}-f` : item.value) as PixelIcon,
    label: item.label,
  }))

  return (
    <div className="space-y-4">
      {includeIcons && (
        <Group collapsible={collapsible} title="Icons">
          {(Object.keys(ORNAMENT_ICONS) as (keyof typeof ORNAMENT_ICONS)[]).map(
            (key) => option(key, key.replace("-", " "))
          )}
        </Group>
      )}
      <div className="space-y-3">
        <p className="text-sm font-semibold text-lighter-black">Characters</p>
        <Group collapsible={collapsible} title="Holiday" nested>
          {HOLIDAY_CHARACTERS.map((item) => option(item.value, item.label))}
        </Group>
        <Group collapsible={collapsible} title="Animals" nested>
          {ANIMAL_CHARACTERS.map((item) => option(item.value, item.label))}
        </Group>
        <Group
          action={
            <Tabs
              onValueChange={(next) => setGender(next as Gender)}
              value={gender}
            >
              <TabsList aria-label="Character gender">
                <TabsTrigger value="male">Male</TabsTrigger>
                <TabsTrigger value="female">Female</TabsTrigger>
              </TabsList>
            </Tabs>
          }
          collapsible={collapsible}
          nested
          title="People & jobs"
        >
          {people.map((item) =>
            option(
              item.key,
              `${item.label} (${gender === "female" ? "female" : "male"})`
            )
          )}
        </Group>
      </div>
    </div>
  )
}

function Group({
  title,
  children,
  action,
  nested,
  collapsible,
}: {
  title: string
  children: ReactNode
  action?: ReactNode
  nested?: boolean
  collapsible?: boolean
}) {
  const grid = <div className="flex flex-wrap gap-2 pb-1">{children}</div>
  if (collapsible) {
    return (
      <details className="group rounded-lg border border-border">
        <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-2 px-3 text-sm font-semibold text-lighter-black [&::-webkit-details-marker]:hidden">
          {title}
          <ChevronDown
            aria-hidden="true"
            className="size-4 transition-transform group-open:rotate-180"
          />
        </summary>
        <div className="space-y-2 border-t border-border p-3">
          {action}
          {grid}
        </div>
      </details>
    )
  }
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p
          className={
            nested
              ? "text-xs font-semibold tracking-wide text-muted-foreground uppercase"
              : "text-sm font-semibold text-lighter-black"
          }
        >
          {title}
        </p>
        {action}
      </div>
      {grid}
    </div>
  )
}
