import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cn } from "cn";
import * as React from "react";

function Card({
  className,
  size = "default",
  orientation = "vertical",
  ...props
}: React.ComponentProps<"div"> & {
  size?: "default" | "sm";
  // responsive: stacked, and horizontal once the card is at least 28rem wide.
  orientation?: "vertical" | "horizontal" | "responsive";
}) {
  return (
    <div
      data-slot="card"
      data-size={size}
      data-orientation={orientation}
      className={cn(
        "group/card relative flex flex-col gap-(--card-spacing) overflow-hidden rounded-xl bg-card py-(--card-spacing) text-sm text-card-foreground ring-1 ring-foreground/10 [--card-media-width:--spacing(40)] [--card-spacing:--spacing(4)] has-data-[slot=card-footer]:pb-0 has-data-[slot=card-link]:isolate has-[[data-slot=card-link]:focus-visible]:ring-3 has-[[data-slot=card-link]:focus-visible]:ring-ring/50 has-[>img:first-child]:pt-0 data-[orientation=horizontal]:ps-(--card-media-width) data-[orientation=responsive]:@container/card data-[orientation=vertical]:has-[>[data-slot=card-media]:first-child]:pt-0 data-[orientation=vertical]:has-[>[data-slot=card-media]:last-child]:pb-0 data-[size=sm]:[--card-spacing:--spacing(3)] data-[size=sm]:has-data-[slot=card-footer]:pb-0 data-[orientation=responsive]:@md/card:*:not-data-[slot=card-media]:ms-(--card-media-width) has-data-[slot=card-link]:**:[a:not([data-slot=card-link]),button]:relative has-data-[slot=card-link]:**:[a:not([data-slot=card-link]),button]:z-2 *:[img:first-child]:rounded-t-xl *:[img:last-child]:rounded-b-xl",
        className,
      )}
      {...props}
    />
  );
}

function CardHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-header"
      className={cn(
        "group/card-header @container/card-header grid auto-rows-min items-start gap-1 rounded-t-xl px-(--card-spacing) has-data-[slot=card-action]:grid-cols-[1fr_auto] has-data-[slot=card-description]:grid-rows-[auto_auto] [.border-b]:pb-(--card-spacing)",
        className,
      )}
      {...props}
    />
  );
}

function CardTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-title"
      className={cn(
        "font-heading text-base leading-snug font-medium group-data-[size=sm]/card:text-sm",
        className,
      )}
      {...props}
    />
  );
}

function CardDescription({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  );
}

function CardAction({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-action"
      className={cn(
        "col-start-2 row-span-2 row-start-1 self-start justify-self-end",
        className,
      )}
      {...props}
    />
  );
}

function CardContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-content"
      className={cn("px-(--card-spacing)", className)}
      {...props}
    />
  );
}

// Bleeds to the card edges. Drops the card padding when it is the first or last part.
// In a horizontal card it fills the start column at full height instead.
// Only responsive cards are @container/card, so the @md/card rules apply only there.
function CardMedia({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-media"
      className={cn(
        "relative overflow-hidden group-data-[orientation=horizontal]/card:absolute group-data-[orientation=horizontal]/card:inset-y-0 group-data-[orientation=horizontal]/card:inset-s-0 group-data-[orientation=horizontal]/card:w-(--card-media-width) @max-md/card:first:-mt-(--card-spacing) @max-md/card:last:-mb-(--card-spacing) @md/card:absolute @md/card:inset-y-0 @md/card:inset-s-0 @md/card:aspect-auto @md/card:w-(--card-media-width) *:[img,video]:size-full *:[img,video]:object-cover",
        className,
      )}
      {...props}
    />
  );
}

// Sits over CardMedia, e.g. a title on a photo. `dark` switches the theme
// tokens inside it, so text and buttons read on the gradient.
function CardOverlay({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-overlay"
      className={cn(
        "dark absolute inset-0 flex flex-col justify-end gap-(--card-spacing) bg-linear-to-t from-black/80 to-transparent py-(--card-spacing) text-foreground",
        className,
      )}
      {...props}
    />
  );
}

// Its ::after covers the whole card, so a click anywhere follows the link.
// Card lifts its other links and buttons above it so they stay clickable.
function CardLink({
  className,
  render,
  ...props
}: useRender.ComponentProps<"a">) {
  return useRender({
    defaultTagName: "a",
    props: mergeProps<"a">(
      {
        className: cn(
          "outline-none after:absolute after:inset-0 after:z-1",
          className,
        ),
      },
      props,
    ),
    render,
    state: {
      slot: "card-link",
    },
  });
}

function CardFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-footer"
      className={cn(
        "flex items-center rounded-b-xl border-t bg-muted/50 p-(--card-spacing)",
        className,
      )}
      {...props}
    />
  );
}

export {
  Card,
  CardHeader,
  CardFooter,
  CardTitle,
  CardAction,
  CardDescription,
  CardContent,
  CardMedia,
  CardOverlay,
  CardLink,
};
