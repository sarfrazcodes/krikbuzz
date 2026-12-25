// Customized shadcn/ui button primitive (Radix Slot + CVA)
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { twMerge } from "tailwind-merge";
import type { ComponentProps } from "react";
const variants = cva(
  "inline-flex items-center justify-center gap-2 rounded-lg font-semibold transition-colors disabled:opacity-55",
  {
    variants: {
      variant: {
        accent: "bg-accent text-ink px-4 hover:brightness-90",
        outline: "border border-line px-3 hover:bg-raised",
        ghost: "hover:text-accent",
      },
    },
    defaultVariants: { variant: "ghost" },
  },
);
export function Button({
  className,
  variant,
  asChild,
  ...props
}: ComponentProps<"button"> &
  VariantProps<typeof variants> & { asChild?: boolean }) {
  const Tag = asChild ? Slot : "button";
  return (
    <Tag className={twMerge(variants({ variant }), className)} {...props} />
  );
}
