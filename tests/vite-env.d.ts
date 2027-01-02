/// <reference types="vite/client" />
// Les essais de tests/ qui relisent les jetons CSS (widgetLooks.test.ts) importent src/ui/styles/themeBlocks.ts,
// qui lit tokens.css et directions.css par `?raw` : ce projet (tsconfig.node.json) doit en connaitre les types.
