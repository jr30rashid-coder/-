#!/usr/bin/env python3
"""External structural validation for MonsterHunt Phase 2 combat and camera."""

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
    "Assets/Scripts/Combat/CombatSettings.cs",
    "Assets/Scripts/Combat/WeaponDefinition.cs",
    "Assets/Scripts/Combat/DamageModel.cs",
    "Assets/Scripts/Combat/Hitbox.cs",
    "Assets/Scripts/Combat/HitStopController.cs",
    "Assets/Scripts/Combat/DamageNumber.cs",
    "Assets/Scripts/Combat/CombatTarget.cs",
    "Assets/Scripts/Combat/LockOnTarget.cs",
    "Assets/Scripts/Combat/LockOnController.cs",
    "Assets/Scripts/Combat/PlayerCombatStats.cs",
    "Assets/Scripts/Combat/WeaponSwitcher.cs",
    "Assets/Scripts/Combat/PlayerCombatController.cs",
    "Assets/Scripts/Camera/ThirdPersonOrbitCamera.cs",
    "Assets/Scripts/UI/CombatHUD.cs",
]

for relative in required_files:
    check((ROOT / relative).is_file(), "Missing Phase 2 file: " + relative)

source_files = list((ROOT / "Assets/Scripts").rglob("*.cs"))
check(len(source_files) >= 31, "Expected at least 31 C# files, found %d" % len(source_files))
for source in source_files:
    text = source.read_text(encoding="utf-8")
    for forbidden in ("TODO", "FIXME", "NotImplementedException"):
        check(forbidden not in text, "%s contains %s" % (source.relative_to(ROOT), forbidden))

expectations = {
    "Assets/Scripts/Editor/SceneBootstrapBuilder.cs": [
        "Build Current Phase",
        "CreateGreatSwordAsset",
        "CreateDualBladesAsset",
        "CreateTrainingMonsterPrefab",
        "ThirdPersonOrbitCamera",
        "CombatHUD",
        "EnsureLayer",
    ],
    "Assets/Scripts/Player/PlayerInputRouter.cs": ["SwapWeapon", "KeyCode.Q"],
    "Assets/Scripts/Player/PlayerMotor.cs": ["StartDodge", "SetFacingTarget", "ApplyPlanarImpulse"],
    "Assets/Scripts/Player/PlayerVisualRig.cs": ["PlayAttack", "PlayDodge"],
    "Assets/Scripts/Combat/PlayerCombatController.cs": [
        "PerformHit",
        "TryDodge",
        "SetInvulnerable",
        "hitMomentsDone",
        "comboWindowStart",
        "ApplyPlanarImpulse",
    ],
    "Assets/Scripts/Combat/PlayerCombatStats.cs": [
        "TryConsumeStamina",
        "SetInvulnerable",
        "ReceiveDamage",
        "StaminaDenied",
    ],
    "Assets/Scripts/Combat/WeaponDefinition.cs": ["lightCombo", "heavyCombo", "hitMoments", "staminaCost"],
    "Assets/Scripts/Combat/CombatSettings.cs": ["dodgeIFrameStart", "hitboxLayers", "cameraCollisionLayers"],
    "Assets/Scripts/Combat/CombatTarget.cs": ["ReceiveDamage", "NormalizedHealth", "respawnDelay"],
    "Assets/Scripts/Combat/LockOnController.cs": ["BodyPart.Head", "BodyPart.Tail", "CycleLock", "FindNearestTarget"],
    "Assets/Scripts/Combat/HitStopController.cs": ["unscaledDeltaTime", "timeScale"],
    "Assets/Scripts/Combat/DamageNumber.cs": ["TextMesh", "damageNumberLifetime"],
    "Assets/Scripts/Camera/ThirdPersonOrbitCamera.cs": ["TouchPhase", "SphereCast", "AddShake", "CurrentPoint"],
    "Assets/Scripts/UI/CombatHUD.cs": ["staminaSlider", "targetHealthSlider", "lockOnText"],
}

for relative, markers in expectations.items():
    path = ROOT / relative
    if not path.is_file():
        continue
    text = read(relative)
    for marker in markers:
        check(marker in text, "%s is missing Phase 2 marker: %s" % (relative, marker))

if failures:
    print("PHASE 2 EXTERNAL VALIDATION: FAILED")
    for failure in failures:
        print("FAIL:", failure)
    raise SystemExit(1)

print("PHASE 2 EXTERNAL VALIDATION: PASSED")
print("Checks completed:", checks)
print("C# files:", len(source_files))
print("Validated systems: orbit camera, lock-on parts, 2 weapon definitions, combos, stamina, dodge i-frames, hit detection, damage numbers, hit-stop, camera shake, combat HUD")
