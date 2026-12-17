import * as React from "react"
import { cn } from "cn"

const FILL = {
  brand: "bg-gradient-to-r from-brand to-brand-2",
  success: "bg-gradient-to-r from-emerald-500 to-teal-500",
} as const

type ProgressProps = Omit<React.ComponentProps<"div">, "children"> & {
  /** 0-100; anything outside is clamped. */
  value: number
  tone?: keyof typeof FILL
  /** Give the bar an accessible name to announce it as a progress bar; without it the bar is decorative
   *  (the number beside it says the same thing) and hidden from screen readers. */
  label?: string
}

/** A rounded track with a gradient fill, drawn once for the analytics, conference list, dashboard and check-in desk. */
function Progress({ value, tone = "brand", label, className, ...props }: ProgressProps) {
  const pct = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0))
  const a11y = label
    ? { role: "progressbar", "aria-label": label, "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": Math.round(pct) }
    : { "aria-hidden": true }
  return (
    <div data-slot="progress" className={cn("h-2 overflow-hidden rounded-full bg-muted", className)} {...a11y} {...props}>
      <div className={cn("h-full rounded-full transition-all duration-500", FILL[tone])} style={{ width: `${pct}%` }} />
    </div>
  )
}

export { Progress }
