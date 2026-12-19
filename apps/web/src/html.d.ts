// HTML that Vue's DOM types don't know yet: the Popover and Interest Invoker APIs, and <search>
import type { FunctionalComponent, HTMLAttributes } from "vue";

declare module "vue" {
  interface HTMLAttributes {
    popover?: "auto" | "manual" | "hint" | "" | boolean;
  }
  interface ButtonHTMLAttributes {
    popovertarget?: string;
    popovertargetaction?: "hide" | "show" | "toggle";
    interestfor?: string;
  }
  // Vue's compiler takes the tags it doesn't know (@vue/shared isHTMLTag) for components: vite.config.ts
  // compiles <search> as an element, and the type check sees it as a component of its attributes
  interface GlobalComponents {
    search: FunctionalComponent<HTMLAttributes>;
  }
}
