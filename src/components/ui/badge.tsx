import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";

const badgeVariants = cva(
  "inline-flex w-fit shrink-0 items-center justify-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[0.6875rem] leading-4 font-medium whitespace-nowrap transition-colors",
  {
    variants: {
      variant: {
        default: "border-transparent bg-neutral-950 text-white",
        secondary: "border-neutral-200/80 bg-neutral-100 text-neutral-700",
        outline: "border-neutral-200 bg-white text-neutral-700",
        success: "border-emerald-200/80 bg-emerald-50 text-emerald-800",
        muted: "border-neutral-200/80 bg-neutral-100/90 text-neutral-600",
      },
    },
    defaultVariants: {
      variant: "secondary",
    },
  }
);

function Badge({
  className,
  variant,
  ...props
}: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return (
    <span
      data-slot="badge"
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  );
}

export { Badge, badgeVariants };
