# `@kite9/test-template`

A simple `testTemplatePack` for Kite9 diagrams. `src/pack.ts` registers
the diagram tags and their model types and painters. `src/templates/`
defines each tag's shadow-DOM chrome and styles. Layout paint (`applyLayout`)
lives in `@kite9/templating`.

The unit tests stay here: they check model serialization, layout sizing, and
shadow painting using the shared scenes and data in [`@kite9/preview`](../kite9-preview).
Preview also owns the Playwright harnesses and functional suites.

```bash
pnpm --filter @kite9/test-template test
pnpm --filter @kite9/test-template test:coverage
pnpm --filter @kite9/test-template build
```
