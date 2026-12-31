import type { Behaviour, BehaviourContext } from "@kite9/ui";

const STYLE_ATTR = "data-kite9-inspectable";

/**
 * Shadow CSS for inspection chrome — link hit-testing and contradiction
 * highlights. Diagram templates stay unaware.
 */
const INSPECTABLE_CSS = `
.links-layer [data-connection-path],
.links-layer [data-link-id] {
  pointer-events: stroke;
}

.links-layer [data-contradicting="yes"] [data-connection-path] {
  stroke: #ff5956;
  stroke-opacity: 0.5;
}
`;

/** Injects inspection styles into the diagram shadow while active. */
export function createInspectableBehaviour(): Behaviour {
  return {
    id: "inspectable",
    activate(ctx: BehaviourContext): () => void {
      const shadow = (ctx.root as HTMLElement).shadowRoot;
      if (!shadow) return () => {};

      let style = shadow.querySelector(
        `style[${STYLE_ATTR}]`,
      ) as HTMLStyleElement | null;
      if (!style) {
        style = document.createElement("style");
        style.setAttribute(STYLE_ATTR, "");
        style.textContent = INSPECTABLE_CSS;
        shadow.appendChild(style);
      }

      return () => {
        style?.remove();
      };
    },
  };
}
