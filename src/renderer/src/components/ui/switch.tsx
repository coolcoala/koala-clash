import * as React from "react"
import { Switch as SwitchPrimitive } from "radix-ui"

import { cn } from "@renderer/lib/utils"

function Switch({
  className,
  size = "default",
  ...props
}: React.ComponentProps<typeof SwitchPrimitive.Root> & {
  size?: "sm" | "default"
}) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      data-size={size}
      className={cn(
        "peer group/switch inline-flex shrink-0 items-center rounded-full p-0.5 outline-hidden transition-colors duration-150 ease-[cubic-bezier(0.4,0,0.2,1)] motion-reduce:transition-none disabled:cursor-not-allowed disabled:opacity-50",
        // Off: a grey track; on: the switch blue. Green stays for the connection
        "data-[state=unchecked]:bg-muted-foreground/50 enabled:hover:data-[state=unchecked]:bg-muted-foreground/62",
        "dark:data-[state=unchecked]:bg-foreground/22 dark:enabled:hover:data-[state=unchecked]:bg-foreground/30",
        "data-[state=checked]:bg-switch-on enabled:hover:data-[state=checked]:bg-switch-on-hover",
        // The focus ring is an outline with a gap. It names its style because outline-hidden
        // zeroes --tw-outline-style, and it is important because the unlayered *:focus reset
        // in main.css beats layered utilities
        "focus-visible:outline-2! focus-visible:outline-solid! focus-visible:outline-offset-2 focus-visible:outline-foreground!",
        "data-[size=default]:h-6 data-[size=default]:w-10 data-[size=sm]:h-4 data-[size=sm]:w-7",
        className
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className={cn(
          // One white knob in both states; translate and scale are separate properties in
          // Tailwind v4, so the press scale does not shorten the travel
          "pointer-events-none block rounded-full bg-switch-knob shadow-[0_1px_3px_var(--switch-knob-shadow)] transition-[translate,scale] duration-200 ease-[cubic-bezier(0.4,0,0.2,1)] motion-reduce:transition-none",
          "group-data-[size=default]/switch:size-5 group-data-[size=sm]/switch:size-3",
          "data-[state=checked]:group-data-[size=default]/switch:translate-x-4 data-[state=checked]:group-data-[size=sm]/switch:translate-x-3",
          "group-enabled/switch:group-active/switch:scale-[0.875]"
        )}
      />
    </SwitchPrimitive.Root>
  )
}

export { Switch }
