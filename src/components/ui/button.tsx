import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"
import { Slot } from "radix-ui"

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-md border border-transparent text-sm font-semibold whitespace-nowrap no-underline transition-[color,background-color,border-color,transform] duration-150 ease-out outline-none select-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 active:not-aria-[haspopup]:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-brand-deep active:bg-brand-deep",
        dark: "bg-ink text-surface hover:bg-coal",
        outline: "border-border bg-surface text-ink hover:bg-canvas active:bg-hairline",
        secondary: "border-border bg-surface text-ink hover:bg-canvas active:bg-hairline",
        ghost: "text-coal hover:bg-ink/5 hover:text-ink",
        destructive: "border-border bg-surface text-destructive hover:bg-rose",
        link: "text-link underline underline-offset-4",
      },
      size: {
        default: "h-10 gap-2 px-5 pointer-coarse:h-11",
        sm: "h-9 gap-1.5 px-4 pointer-coarse:h-10",
        lg: "h-12 gap-2 rounded-lg px-7 text-base",
        icon: "size-10 pointer-coarse:size-11",
        "icon-sm": "size-9 pointer-coarse:size-11",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot.Root : "button"

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
