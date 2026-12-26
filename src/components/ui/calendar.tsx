"use client"

import * as React from "react"
import { cn } from "cn"
import { ChevronDown, ChevronLeft, ChevronRight } from "@/components/icons"
import { DayPicker, getDefaultClassNames, type DayButton, type DropdownProps } from "react-day-picker"

import { buttonVariants } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

function Calendar({ className, classNames, components, ...props }: React.ComponentProps<typeof DayPicker>) {
  const base = getDefaultClassNames()
  const nav = cn(buttonVariants({ variant: "ghost", size: "icon-sm" }), "aria-disabled:opacity-40")

  return (
    <DayPicker
      className={cn("tabular group/calendar [--cell-size:--spacing(10)]", className)}
      classNames={{
        root: cn("w-fit", base.root),
        months: cn("relative flex flex-col gap-6 md:flex-row", base.months),
        month: cn("flex w-full flex-col gap-2", base.month),
        nav: cn("absolute inset-x-0 top-0 flex w-full items-center justify-between", base.nav),
        button_previous: cn(nav, base.button_previous),
        button_next: cn(nav, base.button_next),
        month_caption: cn("flex h-9 w-full items-center justify-center px-10 pointer-coarse:h-11", base.month_caption),
        dropdowns: cn("relative z-10 flex items-center justify-center gap-1", base.dropdowns),
        dropdown_root: base.dropdown_root,
        caption_label: cn("figure text-base select-none first-letter:uppercase", base.caption_label),
        month_grid: cn("w-full border-collapse", base.month_grid),
        weekdays: cn("flex", base.weekdays),
        weekday: cn("flex-1 py-1.5 text-xs font-medium text-muted-foreground select-none", base.weekday),
        week: cn("mt-1 flex w-full", base.week),
        day: cn("group/day relative h-(--cell-size) min-w-0 flex-1 p-0 text-center select-none", base.day),
        range_start: cn("rounded-l-full bg-wash", base.range_start),
        range_middle: cn("bg-wash", base.range_middle),
        range_end: cn("rounded-r-full bg-wash", base.range_end),
        today: base.today,
        outside: cn("text-muted-foreground", base.outside),
        disabled: cn("text-muted-foreground opacity-40", base.disabled),
        hidden: cn("invisible", base.hidden),
        ...classNames,
      }}
      components={{
        Chevron: ({ className, orientation }) => {
          const Icon = orientation === "left" ? ChevronLeft : orientation === "right" ? ChevronRight : ChevronDown
          return <Icon className={cn("size-5", className)} aria-hidden />
        },
        DayButton: CalendarDayButton,
        Dropdown: CalendarDropdown,
        ...components,
      }}
      {...props}
    />
  )
}

/** Mois et année : la liste de l'application, pas celle du navigateur. */
function CalendarDropdown({ options, value, onChange, "aria-label": label, disabled }: DropdownProps) {
  return (
    <Select
      value={String(value)}
      disabled={disabled}
      onValueChange={(v) => onChange?.({ target: { value: v } } as React.ChangeEvent<HTMLSelectElement>)}
    >
      <SelectTrigger size="sm" aria-label={label} className="figure h-9 w-auto border-transparent bg-transparent px-2 text-base hover:bg-accent md:h-9">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options?.map((o) => <SelectItem key={o.value} value={String(o.value)} disabled={o.disabled}>{o.label}</SelectItem>)}
      </SelectContent>
    </Select>
  )
}

function CalendarDayButton({ className, day, modifiers, children, ...props }: React.ComponentProps<typeof DayButton>) {
  const ref = React.useRef<HTMLButtonElement>(null)
  React.useEffect(() => {
    if (modifiers.focused) ref.current?.focus()
  }, [modifiers.focused])
  const edge = modifiers.range_start || modifiers.range_end || (modifiers.selected && !modifiers.range_middle)

  return (
    <button
      ref={ref}
      type="button"
      data-day={day.isoDate}
      className={cn(
        "relative flex size-full items-center justify-center rounded-full text-sm font-medium transition-colors outline-none focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1",
        modifiers.off && "hatch font-normal text-muted-foreground",
        edge ? "bg-coal bg-none font-semibold text-surface" : modifiers.selected ? "rounded-none text-ink" : "hover:bg-secondary",
        className
      )}
      {...props}
    >
      {children}
      {modifiers.today ? <span className={cn("absolute bottom-1.5 left-1/2 h-0.5 w-3.5 -translate-x-1/2 rounded-full", edge ? "bg-brand" : "bg-brand-deep")} aria-hidden /> : null}
    </button>
  )
}

export { Calendar, CalendarDayButton }
