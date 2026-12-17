"use client";

import { type ComponentProps, useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";

/**
 * A nav that scrolls sideways on a phone. It fades the edge where more items are hidden, so the cut-off row
 * reads as "scroll for more", and it brings the current page's link into view when it opens.
 */
export function ScrollStrip({ className, ...props }: ComponentProps<"nav">) {
  const ref = useRef<HTMLElement>(null);
  const [edges, setEdges] = useState({ start: false, end: false });

  useEffect(() => {
    const strip = ref.current;
    if (!strip) return;
    const measure = () => {
      const max = strip.scrollWidth - strip.clientWidth;
      const at = strip.scrollLeft;
      setEdges({ start: max > 1 && at > 1, end: max > 1 && at < max - 1 });
    };
    const current = strip.querySelector<HTMLElement>("[aria-current='page']");
    if (current && strip.scrollWidth > strip.clientWidth) {
      const link = current.getBoundingClientRect();
      const box = strip.getBoundingClientRect();
      strip.scrollLeft += link.left + link.width / 2 - (box.left + box.width / 2);
    }
    measure();
    strip.addEventListener("scroll", measure, { passive: true });
    const observer = new ResizeObserver(measure);
    observer.observe(strip);
    return () => {
      strip.removeEventListener("scroll", measure);
      observer.disconnect();
    };
  }, []);

  return (
    <nav
      ref={ref}
      data-scroll-start={edges.start || undefined}
      data-scroll-end={edges.end || undefined}
      className={cn(
        "overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
        "data-scroll-end:data-scroll-start:[mask-image:linear-gradient(to_right,transparent,#000_1.75rem,#000_calc(100%-1.75rem),transparent)]",
        "data-scroll-end:not-data-scroll-start:[mask-image:linear-gradient(to_right,#000_calc(100%-1.75rem),transparent)]",
        "data-scroll-start:not-data-scroll-end:[mask-image:linear-gradient(to_right,transparent,#000_1.75rem)]",
        className,
      )}
      {...props}
    />
  );
}
