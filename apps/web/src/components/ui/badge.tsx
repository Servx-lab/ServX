import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { sentence } from "@/components/kit";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-full border border-transparent px-2.5 text-[12.5px] font-medium leading-none transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
  {
    variants: {
      variant: {
        default: "bg-brand text-brand-foreground",
        secondary: "bg-muted text-muted-foreground",
        destructive: "bg-redline/10 text-redline",
        outline: "border-input/60 text-foreground",
        redline: "bg-redline/10 text-redline",
        hold: "bg-hold-mark/10 text-hold",
        approved: "bg-approved/10 text-approved",
        note: "bg-note/10 text-note",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, children, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant }), className)} {...props}>
      {typeof children === "string" ? sentence(children) : children}
    </span>
  );
}

export { Badge, badgeVariants };
