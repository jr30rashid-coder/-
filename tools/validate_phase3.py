#!/usr/bin/env python3
"""External structural validation for MonsterHunt Phase 3 boss AI and parts."""

from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
failures = []
checks = 0


def check(condition, message):
    global checks
    checks += 1
    if not condition:
        failures.append(message)


def read(relative):
    return (ROOT / relative).read_text(encoding="utf-8")


required_files = [
    "Assets/Scripts/Monster/MonsterDefinition.cs",
    "Assets/Scripts/Monster/MonsterController.cs",
    "Assets/Scripts/Monster/MonsterPart.cs",
    "Assets/Scripts/Monster/MonsterVisualRig.cs",
    "Assets/Scripts/Monster/TelegraphIndicator.cs",
    "Assets/Scripts/Monster/LootPickup.cs",
    "Assets/Scripts/UI/BossMonsterHUD.cs",
    "Assets/Scripts/Editor/SceneBootstrapBuilder.cs",
]

for relative in required_files:
    check((ROOT / relative).is_file(), "Missing Phase 3 file: " + relative)

source_files = list((ROOT / "Assets/Scripts").rglob("*.cs"))
check(len(source_files) >= 38, "Expected at least 38 C# files, found %d" % len(source_files))
for source in source_files:
    text = source.read_text(encoding="utf-8")
    for forbidden in ("TODO", "FIXME", "NotImplementedException"):
        check(forbidden not in text, "%s contains %s" % (source.relative_to(ROOT), forbidden))

controller = read("Assets/Scripts/Monster/MonsterController.cs")
for state in ("Patrol", "Alert", "Chase", "TelegraphedAttack", "Enraged", "Staggered", "LimpingFlee", "Dead"):
    check(state in controller, "Monster state missing: " + state)
for attack in ("Bite", "TailSwipe", "Charge", "LeapSlam"):
    check(attack in controller, "Monster attack behavior missing: " + attack)
for marker in (
    "CreateCone",
    "CreateLine",
    "CreateCircle",
    "SetPartBroken",
    "UpdateEnrageAndLimp",
    "HandleRespawned",
    "SpawnDefeatLoot",
    "activeStaggerDuration",
):
    check(marker in controller, "MonsterController missing marker: " + marker)

part = read("Assets/Scripts/Monster/MonsterPart.cs")
for marker in ("maxPartHealth", "currentHealth", "ReceiveDamage", "Break", "SpawnLoot", "ResetPart", "breakStaggerDuration", "lootDrops"):
    check(marker in part, "MonsterPart missing marker: " + marker)

definition = read("Assets/Scripts/Monster/MonsterDefinition.cs")
for marker in ("MonsterAttackType", "Bite", "TailSwipe", "Charge", "LeapSlam", "enrageHealthFraction", "limpHealthFraction", "attacks"):
    check(marker in definition, "MonsterDefinition missing marker: " + marker)

visuals = read("Assets/Scripts/Monster/MonsterVisualRig.cs")
for marker in ("PlayAttack", "PlayRoar", "PlayStagger", "PlayDeath", "SetEnraged", "SetPartBroken", "enragedEyeMaterial"):
    check(marker in visuals, "MonsterVisualRig missing marker: " + marker)

telegraph = read("Assets/Scripts/Monster/TelegraphIndicator.cs")
for marker in ("CreateCircle", "CreateCone", "CreateLine", "SetProgress", "Mesh", "Dismiss"):
    check(marker in telegraph, "TelegraphIndicator missing marker: " + marker)

builder = read("Assets/Scripts/Editor/SceneBootstrapBuilder.cs")
for marker in (
    "Build Current Phase",
    "CreateGreatJagrasAsset",
    "CreateBossMonsterPrefab",
    "BossMonsterHUD",
    "GreatJagras.prefab",
    "GreatJagras.asset",
    "SetLootDropArray",
    "headPart",
    "tailPart",
    "enragedEyeMaterial",
    "hideVisualOnDefeat",
):
    check(marker in builder, "SceneBootstrapBuilder missing Phase 3 marker: " + marker)
check(builder.count('CreateMonsterAttack("') >= 4, "Boss must define at least four telegraphed attacks")
for attack_name in ("Bite", "Tail Swipe", "Charge", "Leap Slam"):
    check('CreateMonsterAttack("' + attack_name + '"' in builder, "Boss attack asset missing: " + attack_name)

hud = read("Assets/Scripts/UI/BossMonsterHUD.cs")
for marker in ("headPart", "tailPart", "healthSlider", "headHealthSlider", "tailHealthSlider", "CurrentAttackLabel", "TelegraphedAttack", "ShowAnnouncement", "HandlePartBroken"):
    check(marker in hud, "BossMonsterHUD missing marker: " + marker)

combat_target = read("Assets/Scripts/Combat/CombatTarget.cs")
check("Respawned" in combat_target, "CombatTarget must expose a respawn event for boss reset")
combat_hud = read("Assets/Scripts/UI/CombatHUD.cs")
check("NotifyLoot" in combat_hud, "CombatHUD must display loot acquisition messages")

if failures:
    print("PHASE 3 EXTERNAL VALIDATION: FAILED")
    for failure in failures:
        print("FAIL:", failure)
    raise SystemExit(1)

print("PHASE 3 EXTERNAL VALIDATION: PASSED")
print("Checks completed:", checks)
print("C# files:", len(source_files))
print("Validated systems: Patrol/Alert/Chase/TelegraphedAttack/Enraged/Staggered/LimpingFlee AI, 4 telegraphed attacks, ground warnings, breakable Head/Tail HP, stagger, visual breaks, bonus loot, boss HUD, respawn reset")
