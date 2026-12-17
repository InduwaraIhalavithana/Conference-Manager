import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

const badgeVariants = cva("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold", {
  variants: {
    tone: {
      plain: "",
      neutral: "bg-muted text-muted-foreground",
      success: "bg-success/15 text-success",
      warning: "bg-warning/15 text-warning",
      danger: "bg-destructive/15 text-destructive",
      info: "bg-primary/12 text-primary",
      "solid-danger": "bg-red-600 text-white",
      attention: "bg-amber-400 text-black",
      strong: "bg-slate-700 text-white",
      ended: "bg-slate-500/15 text-slate-600 dark:text-slate-300",
    },
  },
  defaultVariants: { tone: "neutral" },
})

/** A small status pill. The tone sets the colours; add `className` for spacing only. */
function Badge({ tone, className, ...props }: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return <span data-slot="badge" className={cn(badgeVariants({ tone }), className)} {...props} />
}

type BadgeTone = NonNullable<VariantProps<typeof badgeVariants>["tone"]>

export { Badge, badgeVariants, type BadgeTone }
