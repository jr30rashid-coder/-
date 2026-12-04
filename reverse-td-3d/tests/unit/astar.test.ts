import { describe, expect, it } from "vitest";
import { balanceConfig } from "../../src/config/balance";
import { NavGrid } from "../../src/gameplay/astar";
import { pathCenterZ } from "../../src/world/heightfield";

describe("NavGrid A* pathfinder", () => {
  it("routes cleanly along the road and detours around dynamic road barricades and closed gates", () => {
    const grid = new NavGrid(balanceConfig.navGrid);
    const out = new Float32Array(96);

    const openCount = grid.findPath(-70, pathCenterZ(-70), 45, pathCenterZ(45), out);
    expect(openCount).toBeGreaterThan(0);
    expect(out[(openCount - 1) * 2]).toBeCloseTo(45, 0);

    // وضع متراس في منتصف الطريق عند x = 0 والتأكد من التفاف المسار حوله
    const barricadeZ = pathCenterZ(0);
    grid.syncObstacles([{ x: 0, z: barricadeZ, radius: 5.2 }], 1, null);
    expect(grid.version).toBeGreaterThan(1);

    const detourCount = grid.findPath(-25, pathCenterZ(-25), 25, pathCenterZ(25), out);
    expect(detourCount).toBeGreaterThan(1);
    for (let i = 0; i < detourCount; i++) {
      const wx = out[i * 2] ?? 0;
      const wz = out[i * 2 + 1] ?? 0;
      const col = grid.worldToCol(wx);
      const row = grid.worldToRow(wz);
      expect(grid.isCellBlocked(col, row)).toBe(false);
    }
  });

  it("handles start/goal inside obstacles and closed gate barriers gracefully", () => {
    const grid = new NavGrid(balanceConfig.navGrid);
    grid.syncObstacles([{ x: 10, z: 0, radius: 4 }], 1, 51);
    const out = new Float32Array(64);

    // هدف داخل خلية محجوبة يلتقط أقرب خلية مفتوحة دون تعليق
    const count = grid.findPath(10, 0, 62, pathCenterZ(62), out);
    expect(count).toBeGreaterThan(0);
    // البوابة المغلقة عند x = 51 تمنع العبور الشرقي المباشر إلى x = 62
    const lastX = out[(count - 1) * 2] ?? 0;
    expect(lastX).toBeLessThan(51);
  });
});
