declare module "@kite9/preview" {
  import type { LayoutData } from "@kite9/model";
  export function bootScene(
    layout: LayoutData,
    root: Element | null,
  ): void;
}
