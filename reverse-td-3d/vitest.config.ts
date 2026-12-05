import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "jsdom",
    globals: true,
    include: ["tests/unit/**/*.test.ts"],
    coverage: {
      provider: "v8",
      reporter: ["text", "html", "json-summary"],
      reportsDirectory: "coverage",
      include: [
        "src/utils/**/*.ts",
        "src/world/heightfield.ts",
        "src/materials/proceduralPixels.ts",
        "src/materials/ProceduralTextureFactory.ts",
        "src/materials/textures.ts",
        "src/entities/poseMath.ts",
        "src/entities/meshBuilder.ts",
        "src/entities/ContactShadows.ts",
        "src/gameplay/astar.ts",
        "src/gameplay/simulation.ts",
        "src/gameplay/bot.ts",
        "src/gameplay/BattleRenderer.ts",
        "src/camera/**/*.ts",
        "src/save/**/*.ts",
        "src/ads/**/*.ts",
        "src/audio/**/*.ts",
        "src/ui/showcaseUrl.ts",
        "src/i18n/**/*.ts",
        "src/config/**/*.ts"
      ],
      thresholds: {
        lines: 80,
        functions: 80,
        branches: 80,
        statements: 80
      }
    }
  }
});
