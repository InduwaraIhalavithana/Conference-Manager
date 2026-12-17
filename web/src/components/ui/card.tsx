import * as React from "react"
import { cn } from "cn"

type CardProps<T extends React.ElementType> = { as?: T } & Omit<React.ComponentProps<T>, "as">

/**
 * The surface every panel, list and form sits on: a rounded, bordered `bg-card` box. Render it as another
 * element with `as` ("section", "form", "li", or a component such as `Link`); padding, shadow and hover are
 * given by the caller, and a caller class wins over the base (so `bg-transparent` works for a dashed box).
 */
function Card<T extends React.ElementType = "div">({ as, className, ...props }: CardProps<T>) {
  const Comp: React.ElementType = as ?? "div"
  return <Comp data-slot="card" className={cn("rounded-2xl border bg-card", className)} {...props} />
}

export { Card }
