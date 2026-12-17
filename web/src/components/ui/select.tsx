import * as React from "react"
import { cn } from "cn"

/**
 * A native `<select>` with the form look of `Input` (same height, border, focus ring). It stays native on purpose:
 * phones show their own picker, it works inside a plain GET form, and all props (`name`, `value`, `onChange`,
 * `aria-*`, `ref`) are forwarded. Checked in dark theme on Windows Chrome: the popup follows the field's colours.
 * Give it width in the caller (`w-full`, `max-w-md`).
 */
function Select({ className, ...props }: React.ComponentProps<"select">) {
  return (
    <select
      data-slot="select"
      className={cn(
        "h-11 rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive disabled:opacity-50",
        className,
      )}
      {...props}
    />
  )
}

export { Select }
