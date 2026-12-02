#!/usr/bin/env python3
"""External structural and content validation for MonsterHunt Phase 1."""

import hashlib
import json
import sys
import tempfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
failures = []
checks = 0


def check(condition, message):
    global checks
    checks += 1
    if not condition:
        failures.append(message)


def sha256_bytes(data):
    return hashlib.sha256(data).hexdigest()


def sha256_file(path):
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


required_files = [
    "Assets/Scripts/Core/OfflineDataManager.cs",
    "Assets/Scripts/Core/LocalAssetInstaller.cs",
    "Assets/Scripts/Core/GameContentService.cs",
    "Assets/Scripts/Core/PhaseOneSettings.cs",
    "Assets/Scripts/Core/SaveModels.cs",
    "Assets/Scripts/Core/ContentManifestModels.cs",
    "Assets/Scripts/Player/PlayerInputRouter.cs",
    "Assets/Scripts/Player/PlayerMotor.cs",
    "Assets/Scripts/Player/PlayerVisualRig.cs",
    "Assets/Scripts/Player/PlayerPersistence.cs",
    "Assets/Scripts/Player/SimpleFollowCamera.cs",
    "Assets/Scripts/UI/FloatingJoystick.cs",
    "Assets/Scripts/UI/TouchActionButton.cs",
    "Assets/Scripts/UI/SafeAreaFitter.cs",
    "Assets/Scripts/UI/AssetInstallerView.cs",
    "Assets/Scripts/UI/PhaseOneHUD.cs",
    "Assets/Scripts/Editor/SceneBootstrapBuilder.cs",
    "Assets/StreamingAssets/MonsterHuntPacks/content_manifest.json",
    "Assets/StreamingAssets/MonsterHuntPacks/core_content.zip",
    "Packages/manifest.json",
    "ProjectSettings/ProjectVersion.txt",
]

for relative in required_files:
    check((ROOT / relative).is_file(), "Missing required file: " + relative)

for relative in [
    "Packages/manifest.json",
    "Assets/StreamingAssets/MonsterHuntPacks/content_manifest.json",
    "Assets/MonsterHunt/ContentSource/game_config.json",
    "Assets/MonsterHunt/ContentSource/phase_one_content.json",
]:
    try:
        json.loads((ROOT / relative).read_text(encoding="utf-8"))
        check(True, "")
    except Exception as exc:
        check(False, "Invalid JSON in %s: %s" % (relative, exc))

manifest_path = ROOT / "Assets/StreamingAssets/MonsterHuntPacks/content_manifest.json"
pack_root = manifest_path.parent
manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
check(manifest.get("schemaVersion") == 1, "Unsupported manifest schema")
check(manifest.get("contentVersion") == "1.0.0", "Unexpected content version")
check(len(manifest.get("packs", [])) == 1, "Phase 1 must contain one content pack")

pack_entry = manifest["packs"][0]
pack_path = pack_root / pack_entry["fileName"]
check(pack_path.is_file(), "Content pack is missing")
if pack_path.is_file():
    check(pack_path.stat().st_size == pack_entry["size"], "Content pack size mismatch")
    check(sha256_file(pack_path) == pack_entry["sha256"], "Content pack SHA-256 mismatch")
    with zipfile.ZipFile(pack_path) as archive:
        bad_member = archive.testzip()
        check(bad_member is None, "Corrupt ZIP member: " + str(bad_member))
        names = set(archive.namelist())
        for file_entry in manifest["files"]:
            path = file_entry["path"]
            check(path in names, "Manifest file missing from ZIP: " + path)
            if path in names:
                data = archive.read(path)
                check(len(data) == file_entry["size"], "Extracted size mismatch: " + path)
                check(sha256_bytes(data) == file_entry["sha256"], "Extracted SHA-256 mismatch: " + path)

        with tempfile.TemporaryDirectory(prefix="monsterhunt-phase1-") as temp_dir:
            archive.extractall(temp_dir)
            for file_entry in manifest["files"]:
                extracted = Path(temp_dir) / file_entry["path"]
                check(extracted.is_file(), "Installer simulation did not extract: " + file_entry["path"])
                if extracted.is_file():
                    check(sha256_file(extracted) == file_entry["sha256"], "Installed file hash mismatch: " + file_entry["path"])

source_files = list((ROOT / "Assets/Scripts").rglob("*.cs"))
check(len(source_files) >= 17, "Expected at least 17 C# files, found %d" % len(source_files))
for source in source_files:
    text = source.read_text(encoding="utf-8")
    for forbidden in ("TODO", "FIXME", "NotImplementedException"):
        check(forbidden not in text, "%s contains %s" % (source.relative_to(ROOT), forbidden))

if failures:
    print("PHASE 1 EXTERNAL VALIDATION: FAILED")
    for failure in failures:
        print("FAIL:", failure)
    sys.exit(1)

print("PHASE 1 EXTERNAL VALIDATION: PASSED")
print("Checks completed:", checks)
print("C# files:", len(source_files))
print("Verified content files:", len(manifest["files"]))
