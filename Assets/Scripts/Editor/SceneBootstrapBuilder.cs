using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text;
using MonsterHunt.Combat;
using MonsterHunt.Core;
using MonsterHunt.Monster;
using MonsterHunt.Player;
using MonsterHunt.UI;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.SceneManagement;
using UnityEngine.UI;

namespace MonsterHunt.Editor
{
    public static class SceneBootstrapBuilder
    {
        private const string GeneratedRoot = "Assets/MonsterHunt";
        private const string SettingsPath = GeneratedRoot + "/Resources/PhaseOneSettings.asset";
        private const string CombatSettingsPath = GeneratedRoot + "/Resources/CombatSettings.asset";
        private const string WeaponFolder = GeneratedRoot + "/Data/Weapons";
        private const string GreatSwordPath = WeaponFolder + "/GreatSword.asset";
        private const string DualBladesPath = WeaponFolder + "/DualBlades.asset";
        private const string MonsterDataFolder = GeneratedRoot + "/Data/Monsters";
        private const string GreatJagrasDefinitionPath = MonsterDataFolder + "/GreatJagras.asset";
        private const string PlayerPrefabPath = GeneratedRoot + "/Prefabs/Player.prefab";
        private const string TrainingMonsterPrefabPath = GeneratedRoot + "/Prefabs/TrainingMonster.prefab";
        private const string BossMonsterPrefabPath = GeneratedRoot + "/Prefabs/GreatJagras.prefab";
        private const string BootScenePath = GeneratedRoot + "/Scenes/Boot.unity";
        private const string HuntingScenePath = GeneratedRoot + "/Scenes/Hunting.unity";
        private const string StreamingPackFolder = "Assets/StreamingAssets/MonsterHuntPacks";
        private const string SourceFolder = GeneratedRoot + "/ContentSource";

        private static Font cachedFont;
        private static Sprite circleSprite;

        [MenuItem("Tools/MonsterHunt/Clear Local Test Data")]
        public static void ClearLocalTestData()
        {
            string persistentPath = Application.persistentDataPath;
            bool confirmed = EditorUtility.DisplayDialog(
                "Clear MonsterHunt Test Data",
                "This deletes the locally installed content pack and the offline save profile from:\n" + persistentPath + "\n\nUse this only for local Phase 1/2/3 testing.",
                "Delete Test Data",
                "Cancel");

            if (!confirmed)
            {
                return;
            }

            string[] generatedFolders =
            {
                "GameContent",
                "GameContent_staging",
                "GameContent_backup",
                "ContentCache",
                "Saves"
            };

            try
            {
                foreach (string folder in generatedFolders)
                {
                    string fullPath = Path.Combine(persistentPath, folder);
                    if (Directory.Exists(fullPath))
                    {
                        Directory.Delete(fullPath, true);
                    }
                }

                EditorUtility.DisplayDialog("Test Data Cleared", "The next Play from Boot.unity will run the first-launch installer again.", "OK");
            }
            catch (Exception exception)
            {
                Debug.LogError("Unable to clear local test data: " + exception);
                EditorUtility.DisplayDialog("Clear Failed", exception.Message, "OK");
            }
        }

        [MenuItem("Tools/MonsterHunt/Open Persistent Data Folder")]
        public static void OpenPersistentDataFolder()
        {
            Directory.CreateDirectory(Application.persistentDataPath);
            EditorUtility.RevealInFinder(Application.persistentDataPath);
        }

        [MenuItem("Tools/MonsterHunt/Build Current Phase")]
        public static void BuildCurrentPhase()
        {
            try
            {
                EditorUtility.DisplayProgressBar("MonsterHunt Phase 3", "Preparing folders and layers...", 0.04f);
                CreateFolderStructure();
                ConfigurePlayerSettings();
                int playerLayer = EnsureLayer("Player");
                int hitboxLayer = EnsureLayer("MonsterHitbox");
                int environmentLayer = EnsureLayer("Environment");

                EditorUtility.DisplayProgressBar("MonsterHunt Phase 3", "Creating settings and offline content pack...", 0.12f);
                PhaseOneSettings settings = CreateSettingsAsset();
                CombatSettings combatSettings = CreateCombatSettingsAsset(hitboxLayer, environmentLayer);
                WeaponDefinition greatSword = CreateGreatSwordAsset();
                WeaponDefinition dualBlades = CreateDualBladesAsset();
                MonsterDefinition greatJagras = CreateGreatJagrasAsset();
                GenerateOfflineContentPack();

                EditorUtility.DisplayProgressBar("MonsterHunt Phase 3", "Generating UI and materials...", 0.26f);
                circleSprite = CreateCircleSprite();
                Material groundMaterial = CreateMaterial("Ground", new Color(0.20f, 0.32f, 0.22f));
                Material rockMaterial = CreateMaterial("Rock", new Color(0.34f, 0.37f, 0.40f));
                Material bodyMaterial = CreateMaterial("HunterArmor", new Color(0.16f, 0.39f, 0.62f));
                Material clothMaterial = CreateMaterial("HunterCloth", new Color(0.10f, 0.14f, 0.20f));
                Material skinMaterial = CreateMaterial("HunterSkin", new Color(0.78f, 0.57f, 0.40f));
                Material weaponMaterial = CreateMaterial("WeaponSteel", new Color(0.70f, 0.76f, 0.82f));
                Material dualBladeMaterial = CreateMaterial("DualBladeSteel", new Color(0.85f, 0.88f, 0.92f));
                Material monsterHideMaterial = CreateMaterial("TrainingHide", new Color(0.46f, 0.28f, 0.18f));
                Material monsterPlateMaterial = CreateMaterial("TrainingPlate", new Color(0.28f, 0.20f, 0.14f));
                Material monsterEyeMaterial = CreateMaterial("TrainingEye", new Color(0.95f, 0.72f, 0.12f));
                Material bossHideMaterial = CreateMaterial("JagrasHide", new Color(0.32f, 0.48f, 0.22f));
                Material bossPlateMaterial = CreateMaterial("JagrasPlate", new Color(0.20f, 0.29f, 0.14f));
                Material bossEyeMaterial = CreateMaterial("JagrasEye", new Color(1f, 0.62f, 0.08f));
                Material bossEnragedEyeMaterial = CreateMaterial("JagrasEnragedEye", new Color(1f, 0.08f, 0.04f));
                Material bossBrokenMaterial = CreateMaterial("JagrasBrokenPart", new Color(0.18f, 0.12f, 0.10f));

                EditorUtility.DisplayProgressBar("MonsterHunt Phase 3", "Building procedural player and weapons...", 0.42f);
                GameObject playerPrefab = CreatePlayerPrefab(
                    bodyMaterial,
                    clothMaterial,
                    skinMaterial,
                    weaponMaterial,
                    dualBladeMaterial,
                    greatSword,
                    dualBlades,
                    combatSettings,
                    playerLayer);

                EditorUtility.DisplayProgressBar("MonsterHunt Phase 3", "Building lock-on training target...", 0.54f);
                GameObject trainingMonsterPrefab = CreateTrainingMonsterPrefab(
                    combatSettings,
                    hitboxLayer,
                    environmentLayer,
                    monsterHideMaterial,
                    monsterPlateMaterial,
                    monsterEyeMaterial);

                EditorUtility.DisplayProgressBar("MonsterHunt Phase 3", "Building giant boss, breakable parts, and telegraphs...", 0.62f);
                GameObject bossMonsterPrefab = CreateBossMonsterPrefab(
                    greatJagras,
                    combatSettings,
                    hitboxLayer,
                    environmentLayer,
                    bossHideMaterial,
                    bossPlateMaterial,
                    bossEyeMaterial,
                    bossEnragedEyeMaterial,
                    bossBrokenMaterial);

                EditorUtility.DisplayProgressBar("MonsterHunt Phase 3", "Building boot scene...", 0.66f);
                BuildBootScene(settings);

                EditorUtility.DisplayProgressBar("MonsterHunt Phase 3", "Building hunting scene, combat HUD, and camera...", 0.80f);
                BuildHuntingScene(
                    settings,
                    combatSettings,
                    playerPrefab,
                    trainingMonsterPrefab,
                    bossMonsterPrefab,
                    groundMaterial,
                    rockMaterial,
                    environmentLayer);

                EditorBuildSettings.scenes = new[]
                {
                    new EditorBuildSettingsScene(BootScenePath, true),
                    new EditorBuildSettingsScene(HuntingScenePath, true)
                };

                AssetDatabase.SaveAssets();
                AssetDatabase.Refresh();
                EditorSceneManager.OpenScene(BootScenePath);
                EditorUtility.DisplayDialog(
                    "MonsterHunt Phase 3 Ready",
                    "Phase 3 was generated successfully.\n\nPress Play from Boot.unity. Hunt the Great Jagras, read its ground telegraphs, dodge all four attacks, break its head and tail, and collect the bonus loot.",
                    "OK");
            }
            catch (Exception exception)
            {
                Debug.LogError("MonsterHunt Phase 3 generation failed:\n" + exception);
                EditorUtility.DisplayDialog("MonsterHunt Phase 3 Failed", exception.Message, "OK");
            }
            finally
            {
                EditorUtility.ClearProgressBar();
            }
        }

        private static void CreateFolderStructure()
        {
            string[] folders =
            {
                "Assets/Scripts/Core",
                "Assets/Scripts/Player",
                "Assets/Scripts/Monster",
                "Assets/Scripts/UI",
                "Assets/Scripts/Inventory",
                "Assets/Scripts/Editor",
                GeneratedRoot + "/Art/Materials",
                GeneratedRoot + "/Art/UI",
                GeneratedRoot + "/ContentSource",
                GeneratedRoot + "/Data/Monsters",
                GeneratedRoot + "/Data/Weapons",
                GeneratedRoot + "/Prefabs",
                GeneratedRoot + "/Resources",
                GeneratedRoot + "/Scenes",
                StreamingPackFolder
            };

            foreach (string folder in folders)
            {
                Directory.CreateDirectory(folder);
            }

            AssetDatabase.Refresh();
        }

        private static void ConfigurePlayerSettings()
        {
            PlayerSettings.companyName = "MonsterHunt";
            PlayerSettings.productName = "Monster Hunt Offline";
            PlayerSettings.defaultInterfaceOrientation = UIOrientation.LandscapeLeft;
            PlayerSettings.allowedOrientationsForLandscapeLeft = true;
            PlayerSettings.allowedOrientationsForLandscapeRight = true;
            PlayerSettings.allowedOrientationsForPortrait = false;
            PlayerSettings.allowedOrientationsForPortraitUpsideDown = false;
            PlayerSettings.Android.forceInternetPermission = false;

            PlayerSettings.SetApplicationIdentifier(BuildTargetGroup.Android, "com.monsterhunt.offline");
        }

        private static PhaseOneSettings CreateSettingsAsset()
        {
            PhaseOneSettings settings = AssetDatabase.LoadAssetAtPath<PhaseOneSettings>(SettingsPath);
            if (settings == null)
            {
                settings = ScriptableObject.CreateInstance<PhaseOneSettings>();
                AssetDatabase.CreateAsset(settings, SettingsPath);
            }

            return settings;
        }

        private static CombatSettings CreateCombatSettingsAsset(int hitboxLayer, int environmentLayer)
        {
            CombatSettings settings = LoadOrCreateAsset<CombatSettings>(CombatSettingsPath);
            settings.hitboxLayers = 1 << hitboxLayer;
            settings.cameraCollisionLayers = 1 << environmentLayer;
            EditorUtility.SetDirty(settings);
            return settings;
        }

        private static WeaponDefinition CreateGreatSwordAsset()
        {
            WeaponDefinition weapon = LoadOrCreateAsset<WeaponDefinition>(GreatSwordPath);
            weapon.weaponId = "great_sword";
            weapon.displayName = "Heavy Great Sword";
            weapon.themeColor = new Color(0.72f, 0.80f, 0.92f);
            weapon.damageMultiplier = 1f;
            weapon.moveSpeedMultiplier = 0.86f;
            weapon.lightCombo = new[]
            {
                CreateAttackStep("Draw Slash", 0.75f, 32f, 12f, 2.6f, 1.1f, 120f, new[] { 0.38f }, 0.50f, 0.7f, 0.055f, 0.28f, 2f),
                CreateAttackStep("Rising Cut", 0.80f, 38f, 14f, 2.7f, 1.15f, 140f, new[] { 0.40f }, 0.52f, 0.6f, 0.065f, 0.32f, 2.5f),
                CreateAttackStep("Crushing Finish", 1.05f, 58f, 20f, 3.0f, 1.3f, 180f, new[] { 0.45f }, 0.60f, 0.9f, 0.090f, 0.45f, 4f)
            };
            weapon.heavyCombo = new[]
            {
                CreateAttackStep("Charged Slash", 1.25f, 70f, 28f, 3.1f, 1.3f, 160f, new[] { 0.52f }, 0.62f, 1.0f, 0.100f, 0.55f, 5f),
                CreateAttackStep("Earthsplitter", 1.50f, 105f, 36f, 3.4f, 1.5f, 220f, new[] { 0.55f }, 0.70f, 1.2f, 0.130f, 0.70f, 7f)
            };
            EditorUtility.SetDirty(weapon);
            return weapon;
        }

        private static WeaponDefinition CreateDualBladesAsset()
        {
            WeaponDefinition weapon = LoadOrCreateAsset<WeaponDefinition>(DualBladesPath);
            weapon.weaponId = "dual_blades";
            weapon.displayName = "Fast Dual Blades";
            weapon.themeColor = new Color(0.35f, 0.85f, 0.95f);
            weapon.damageMultiplier = 1f;
            weapon.moveSpeedMultiplier = 1.12f;
            weapon.lightCombo = new[]
            {
                CreateAttackStep("Twin Fangs", 0.36f, 10f, 6f, 1.9f, 0.8f, 90f, new[] { 0.32f, 0.55f }, 0.45f, 0.25f, 0.025f, 0.12f, 0.5f),
                CreateAttackStep("Cross Cut", 0.38f, 11f, 6f, 1.95f, 0.85f, 100f, new[] { 0.30f, 0.55f }, 0.45f, 0.25f, 0.028f, 0.14f, 0.6f),
                CreateAttackStep("Flurry", 0.42f, 13f, 7f, 2.0f, 0.9f, 110f, new[] { 0.28f, 0.50f, 0.70f }, 0.48f, 0.3f, 0.030f, 0.16f, 0.7f),
                CreateAttackStep("Demon Finish", 0.55f, 20f, 10f, 2.2f, 1.0f, 130f, new[] { 0.30f, 0.50f, 0.70f }, 0.55f, 0.45f, 0.045f, 0.24f, 1.2f)
            };
            weapon.heavyCombo = new[]
            {
                CreateAttackStep("Spinning Edge", 0.60f, 24f, 14f, 2.1f, 1.0f, 180f, new[] { 0.35f, 0.55f, 0.72f }, 0.55f, 0.35f, 0.040f, 0.22f, 1.2f),
                CreateAttackStep("Blade Tempest", 0.75f, 34f, 18f, 2.3f, 1.1f, 240f, new[] { 0.30f, 0.48f, 0.65f }, 0.60f, 0.5f, 0.055f, 0.32f, 1.8f)
            };
            EditorUtility.SetDirty(weapon);
            return weapon;
        }

        private static MonsterDefinition CreateGreatJagrasAsset()
        {
            MonsterDefinition monster = LoadOrCreateAsset<MonsterDefinition>(GreatJagrasDefinitionPath);
            monster.monsterId = "great_jagras";
            monster.displayName = "Great Jagras";
            monster.maxHealth = 1400f;
            monster.patrolSpeed = 1.6f;
            monster.chaseSpeed = 3.6f;
            monster.enragedSpeedMultiplier = 1.35f;
            monster.turnSharpness = 8f;
            monster.sightRange = 18f;
            monster.sightAngle = 220f;
            monster.aggroRange = 11f;
            monster.attackDecisionInterval = 0.35f;
            monster.globalAttackCooldown = 1.1f;
            monster.enrageHealthFraction = 0.55f;
            monster.limpHealthFraction = 0.20f;
            monster.limpDuration = 6f;
            monster.staggerDuration = 1.4f;
            monster.roarDuration = 1.3f;
            monster.patrolRadius = 8f;
            monster.patrolWaitTime = 1.5f;
            monster.attacks = new[]
            {
                CreateMonsterAttack("Bite", MonsterAttackType.Bite, 0f, 3.6f, 1.8f, 0.55f, 0.22f, 0.55f, 22f, 3.2f, 100f, 0f, 0f, 0f, 0.25f, new Color(1f, 0.35f, 0.12f, 0.48f)),
                CreateMonsterAttack("Tail Swipe", MonsterAttackType.TailSwipe, 0f, 4.3f, 3.0f, 0.80f, 0.35f, 0.75f, 28f, 4.1f, 220f, 0f, 0f, 0f, 0.35f, new Color(1f, 0.55f, 0.08f, 0.48f)),
                CreateMonsterAttack("Charge", MonsterAttackType.Charge, 4f, 12f, 6.0f, 1.00f, 0.20f, 0.90f, 34f, 1.5f, 70f, 10f, 9f, 0f, 0.45f, new Color(0.95f, 0.18f, 0.08f, 0.50f)),
                CreateMonsterAttack("Leap Slam", MonsterAttackType.LeapSlam, 5f, 13f, 8.0f, 1.20f, 0.65f, 1.00f, 42f, 3.6f, 360f, 0f, 0f, 4f, 0.80f, new Color(0.85f, 0.10f, 0.05f, 0.55f))
            };
            EditorUtility.SetDirty(monster);
            return monster;
        }

        private static MonsterAttackDefinition CreateMonsterAttack(
            string label,
            MonsterAttackType type,
            float minRange,
            float maxRange,
            float cooldown,
            float windup,
            float activeDuration,
            float recovery,
            float damage,
            float radius,
            float arc,
            float moveDistance,
            float moveSpeed,
            float leapHeight,
            float cameraShake,
            Color telegraphColor)
        {
            return new MonsterAttackDefinition
            {
                label = label,
                type = type,
                minRange = minRange,
                maxRange = maxRange,
                cooldown = cooldown,
                windup = windup,
                activeDuration = activeDuration,
                recovery = recovery,
                damage = damage,
                radius = radius,
                arc = arc,
                moveDistance = moveDistance,
                moveSpeed = moveSpeed,
                leapHeight = leapHeight,
                cameraShake = cameraShake,
                telegraphColor = telegraphColor
            };
        }

        private static AttackStep CreateAttackStep(
            string label,
            float duration,
            float damage,
            float staminaCost,
            float range,
            float radius,
            float hitArc,
            float[] hitMoments,
            float comboWindowStart,
            float lungeDistance,
            float hitStopDuration,
            float cameraShake,
            float knockback)
        {
            return new AttackStep
            {
                label = label,
                duration = duration,
                damage = damage,
                staminaCost = staminaCost,
                range = range,
                radius = radius,
                hitArc = hitArc,
                hitMoments = hitMoments,
                comboWindowStart = comboWindowStart,
                lungeDistance = lungeDistance,
                hitStopDuration = hitStopDuration,
                cameraShake = cameraShake,
                knockback = knockback
            };
        }

        private static T LoadOrCreateAsset<T>(string path) where T : ScriptableObject
        {
            T asset = AssetDatabase.LoadAssetAtPath<T>(path);
            if (asset == null)
            {
                asset = ScriptableObject.CreateInstance<T>();
                AssetDatabase.CreateAsset(asset, path);
            }

            return asset;
        }

        private static int EnsureLayer(string layerName)
        {
            int existing = LayerMask.NameToLayer(layerName);
            if (existing >= 0)
            {
                return existing;
            }

            UnityEngine.Object[] tagManagerAssets = AssetDatabase.LoadAllAssetsAtPath("ProjectSettings/TagManager.asset");
            if (tagManagerAssets == null || tagManagerAssets.Length == 0)
            {
                throw new InvalidOperationException("Unable to load TagManager.asset for layer setup.");
            }

            SerializedObject tagManager = new SerializedObject(tagManagerAssets[0]);
            SerializedProperty layers = tagManager.FindProperty("layers");
            for (int i = 8; i < layers.arraySize; i++)
            {
                SerializedProperty layer = layers.GetArrayElementAtIndex(i);
                if (string.IsNullOrEmpty(layer.stringValue))
                {
                    layer.stringValue = layerName;
                    tagManager.ApplyModifiedPropertiesWithoutUndo();
                    return i;
                }

                if (layer.stringValue == layerName)
                {
                    return i;
                }
            }

            throw new InvalidOperationException("No free user layer is available for " + layerName + ".");
        }

        private static void SetLayerRecursively(GameObject gameObject, int layer)
        {
            gameObject.layer = layer;
            foreach (Transform child in gameObject.transform)
            {
                SetLayerRecursively(child.gameObject, layer);
            }
        }

        private static void GenerateOfflineContentPack()
        {
            string[] sourceFiles =
            {
                "game_config.json",
                "phase_one_content.json",
                "offline_notice.txt"
            };

            string zipPath = Path.Combine(StreamingPackFolder, "core_content.zip");
            if (File.Exists(zipPath))
            {
                File.Delete(zipPath);
            }

            ContentManifest manifest = new ContentManifest
            {
                schemaVersion = 1,
                contentVersion = "1.0.0",
                packs = new List<ContentPackEntry>(),
                files = new List<ContentFileEntry>()
            };

            using (FileStream zipStream = new FileStream(zipPath, FileMode.CreateNew, FileAccess.ReadWrite, FileShare.None))
            using (ZipArchive archive = new ZipArchive(zipStream, ZipArchiveMode.Create))
            {
                foreach (string sourceFile in sourceFiles)
                {
                    string sourcePath = Path.Combine(SourceFolder, sourceFile);
                    if (!File.Exists(sourcePath))
                    {
                        throw new FileNotFoundException("Missing content source file.", sourcePath);
                    }

                    string entryPath = "Data/" + sourceFile;
                    ZipArchiveEntry entry = archive.CreateEntry(entryPath, CompressionLevel.Optimal);
                    using (FileStream sourceStream = new FileStream(sourcePath, FileMode.Open, FileAccess.Read, FileShare.Read))
                    using (Stream entryStream = entry.Open())
                    {
                        sourceStream.CopyTo(entryStream);
                    }

                    manifest.files.Add(new ContentFileEntry
                    {
                        path = entryPath,
                        size = new FileInfo(sourcePath).Length,
                        sha256 = ComputeFileSha256(sourcePath)
                    });
                }
            }

            manifest.packs.Add(new ContentPackEntry
            {
                fileName = "core_content.zip",
                size = new FileInfo(zipPath).Length,
                sha256 = ComputeFileSha256(zipPath)
            });

            string manifestPath = Path.Combine(StreamingPackFolder, "content_manifest.json");
            File.WriteAllText(manifestPath, JsonUtility.ToJson(manifest, true), new UTF8Encoding(false));
            AssetDatabase.Refresh();
        }

private static GameObject CreatePlayerPrefab(
            Material bodyMaterial,
            Material clothMaterial,
            Material skinMaterial,
            Material weaponMaterial,
            Material dualBladeMaterial,
            WeaponDefinition greatSword,
            WeaponDefinition dualBlades,
            CombatSettings combatSettings,
            int playerLayer)
        {
            if (AssetDatabase.LoadAssetAtPath<GameObject>(PlayerPrefabPath) != null)
            {
                AssetDatabase.DeleteAsset(PlayerPrefabPath);
            }

            GameObject root = new GameObject("Player");
            CharacterController controller = root.AddComponent<CharacterController>();
            controller.height = 1.8f;
            controller.radius = 0.35f;
            controller.center = new Vector3(0f, 0.9f, 0f);
            controller.stepOffset = 0.3f;
            controller.slopeLimit = 45f;
            controller.skinWidth = 0.04f;
            controller.minMoveDistance = 0f;

            PlayerMotor motor = root.AddComponent<PlayerMotor>();
            PlayerInputRouter inputRouter = root.AddComponent<PlayerInputRouter>();
            PlayerVisualRig visualRig = root.AddComponent<PlayerVisualRig>();
            PlayerPersistence persistence = root.AddComponent<PlayerPersistence>();
            PlayerCombatStats combatStats = root.AddComponent<PlayerCombatStats>();
            WeaponSwitcher weaponSwitcher = root.AddComponent<WeaponSwitcher>();
            LockOnController lockOn = root.AddComponent<LockOnController>();
            PlayerCombatController combatController = root.AddComponent<PlayerCombatController>();
            HitStopController hitStop = root.AddComponent<HitStopController>();

            GameObject visualRoot = new GameObject("VisualRoot");
            visualRoot.transform.SetParent(root.transform, false);

            GameObject torso = CreateVisualPrimitive(PrimitiveType.Capsule, "Torso", visualRoot.transform, new Vector3(0f, 1.08f, 0f), new Vector3(0.62f, 0.52f, 0.36f), bodyMaterial);
            GameObject head = CreateVisualPrimitive(PrimitiveType.Sphere, "Head", visualRoot.transform, new Vector3(0f, 1.82f, 0f), new Vector3(0.42f, 0.42f, 0.42f), skinMaterial);
            GameObject leftArm = CreateVisualPrimitive(PrimitiveType.Capsule, "LeftArm", visualRoot.transform, new Vector3(-0.46f, 1.16f, 0f), new Vector3(0.16f, 0.36f, 0.16f), clothMaterial);
            GameObject rightArm = CreateVisualPrimitive(PrimitiveType.Capsule, "RightArm", visualRoot.transform, new Vector3(0.46f, 1.16f, 0f), new Vector3(0.16f, 0.36f, 0.16f), clothMaterial);
            GameObject leftLeg = CreateVisualPrimitive(PrimitiveType.Capsule, "LeftLeg", visualRoot.transform, new Vector3(-0.19f, 0.44f, 0f), new Vector3(0.19f, 0.42f, 0.20f), clothMaterial);
            GameObject rightLeg = CreateVisualPrimitive(PrimitiveType.Capsule, "RightLeg", visualRoot.transform, new Vector3(0.19f, 0.44f, 0f), new Vector3(0.19f, 0.42f, 0.20f), clothMaterial);

            leftArm.transform.localRotation = Quaternion.Euler(0f, 0f, -10f);
            rightArm.transform.localRotation = Quaternion.Euler(0f, 0f, 10f);

            GameObject weaponPivot = new GameObject("WeaponPivot");
            weaponPivot.transform.SetParent(visualRoot.transform, false);
            weaponPivot.transform.localPosition = new Vector3(0.50f, 1.12f, 0.05f);
            weaponPivot.transform.localRotation = Quaternion.Euler(0f, 0f, -18f);

            GameObject leftWeaponPivot = new GameObject("LeftWeaponPivot");
            leftWeaponPivot.transform.SetParent(visualRoot.transform, false);
            leftWeaponPivot.transform.localPosition = new Vector3(-0.50f, 1.12f, 0.05f);
            leftWeaponPivot.transform.localRotation = Quaternion.Euler(0f, 0f, 18f);

            GameObject greatSwordVisual = new GameObject("GreatSwordVisual");
            greatSwordVisual.transform.SetParent(weaponPivot.transform, false);
            CreateVisualPrimitive(PrimitiveType.Cube, "GreatBlade", greatSwordVisual.transform, new Vector3(0f, 0.62f, 0f), new Vector3(0.13f, 1.10f, 0.16f), weaponMaterial);
            CreateVisualPrimitive(PrimitiveType.Cube, "GreatGuard", greatSwordVisual.transform, new Vector3(0f, 0.06f, 0f), new Vector3(0.46f, 0.07f, 0.20f), weaponMaterial);
            CreateVisualPrimitive(PrimitiveType.Cube, "GreatGrip", greatSwordVisual.transform, new Vector3(0f, -0.20f, 0f), new Vector3(0.08f, 0.36f, 0.08f), clothMaterial);

            GameObject dualBladesVisual = new GameObject("DualBladesVisual");
            dualBladesVisual.transform.SetParent(weaponPivot.transform, false);
            CreateVisualPrimitive(PrimitiveType.Cube, "RightBlade", dualBladesVisual.transform, new Vector3(0f, 0.38f, 0f), new Vector3(0.07f, 0.62f, 0.10f), dualBladeMaterial);
            CreateVisualPrimitive(PrimitiveType.Cube, "RightGuard", dualBladesVisual.transform, new Vector3(0f, 0.06f, 0f), new Vector3(0.26f, 0.05f, 0.12f), dualBladeMaterial);
            CreateVisualPrimitive(PrimitiveType.Cube, "LeftBlade", dualBladesVisual.transform, new Vector3(-1.0f, 0.38f, 0f), new Vector3(0.07f, 0.62f, 0.10f), dualBladeMaterial);
            CreateVisualPrimitive(PrimitiveType.Cube, "LeftGuard", dualBladesVisual.transform, new Vector3(-1.0f, 0.06f, 0f), new Vector3(0.26f, 0.05f, 0.12f), dualBladeMaterial);

            GameObject attackOrigin = new GameObject("AttackOrigin");
            attackOrigin.transform.SetParent(root.transform, false);
            attackOrigin.transform.localPosition = new Vector3(0f, 1.1f, 0.7f);

            SetReference(motor, "inputRouter", inputRouter);
            SetReference(motor, "weaponSwitcher", weaponSwitcher);
            SetReference(visualRig, "motor", motor);
            SetReference(visualRig, "inputRouter", inputRouter);
            SetReference(visualRig, "visualRoot", visualRoot.transform);
            SetReference(visualRig, "torso", torso.transform);
            SetReference(visualRig, "head", head.transform);
            SetReference(visualRig, "leftArm", leftArm.transform);
            SetReference(visualRig, "rightArm", rightArm.transform);
            SetReference(visualRig, "leftLeg", leftLeg.transform);
            SetReference(visualRig, "rightLeg", rightLeg.transform);
            SetReference(visualRig, "weaponPivot", weaponPivot.transform);
            SetReference(visualRig, "leftWeaponPivot", leftWeaponPivot.transform);
            SetReference(persistence, "motor", motor);
            SetReference(combatStats, "inputRouter", inputRouter);
            SetReference(combatStats, "motor", motor);
            SetObjectArray(weaponSwitcher, "weapons", new UnityEngine.Object[] { greatSword, dualBlades });
            SetObjectArray(weaponSwitcher, "weaponVisualRoots", new UnityEngine.Object[] { greatSwordVisual, dualBladesVisual });
            SetReference(lockOn, "inputRouter", inputRouter);
            SetReference(lockOn, "motor", motor);
            SetReference(lockOn, "player", root.transform);
            SetReference(lockOn, "settings", combatSettings);
            SetReference(combatController, "inputRouter", inputRouter);
            SetReference(combatController, "motor", motor);
            SetReference(combatController, "stats", combatStats);
            SetReference(combatController, "weaponSwitcher", weaponSwitcher);
            SetReference(combatController, "lockOn", lockOn);
            SetReference(combatController, "visualRig", visualRig);
            SetReference(combatController, "settings", combatSettings);
            SetReference(combatController, "attackOrigin", attackOrigin.transform);
            SetLayerMask(combatController, "hitboxLayers", combatSettings.hitboxLayers);
            SetReference(hitStop, "settings", combatSettings);

            SetLayerRecursively(root, playerLayer);
            GameObject prefab = PrefabUtility.SaveAsPrefabAsset(root, PlayerPrefabPath);
            UnityEngine.Object.DestroyImmediate(root);
            return prefab;
        }

        private static GameObject CreateTrainingMonsterPrefab(
            CombatSettings combatSettings,
            int hitboxLayer,
            int environmentLayer,
            Material hideMaterial,
            Material plateMaterial,
            Material eyeMaterial)
        {
            if (AssetDatabase.LoadAssetAtPath<GameObject>(TrainingMonsterPrefabPath) != null)
            {
                AssetDatabase.DeleteAsset(TrainingMonsterPrefabPath);
            }

            GameObject root = new GameObject("TrainingMonster");
            CombatTarget combatTarget = root.AddComponent<CombatTarget>();
            LockOnTarget lockOnTarget = root.AddComponent<LockOnTarget>();

            GameObject visualRoot = new GameObject("VisualRoot");
            visualRoot.transform.SetParent(root.transform, false);

            CreateVisualPrimitive(PrimitiveType.Sphere, "Body", visualRoot.transform, new Vector3(0f, 1.25f, 0f), new Vector3(1.55f, 1.35f, 2.0f), hideMaterial);
            CreateVisualPrimitive(PrimitiveType.Sphere, "Head", visualRoot.transform, new Vector3(0f, 1.75f, 1.25f), new Vector3(0.85f, 0.80f, 0.90f), plateMaterial);
            CreateVisualPrimitive(PrimitiveType.Capsule, "FrontLeftLeg", visualRoot.transform, new Vector3(-0.62f, 0.5f, 0.62f), new Vector3(0.34f, 0.5f, 0.34f), plateMaterial);
            CreateVisualPrimitive(PrimitiveType.Capsule, "FrontRightLeg", visualRoot.transform, new Vector3(0.62f, 0.5f, 0.62f), new Vector3(0.34f, 0.5f, 0.34f), plateMaterial);
            CreateVisualPrimitive(PrimitiveType.Capsule, "BackLeftLeg", visualRoot.transform, new Vector3(-0.62f, 0.5f, -0.62f), new Vector3(0.34f, 0.5f, 0.34f), plateMaterial);
            CreateVisualPrimitive(PrimitiveType.Capsule, "BackRightLeg", visualRoot.transform, new Vector3(0.62f, 0.5f, -0.62f), new Vector3(0.34f, 0.5f, 0.34f), plateMaterial);
            CreateVisualPrimitive(PrimitiveType.Capsule, "TailBase", visualRoot.transform, new Vector3(0f, 1.05f, -1.35f), new Vector3(0.55f, 0.70f, 0.55f), hideMaterial);
            CreateVisualPrimitive(PrimitiveType.Capsule, "TailTip", visualRoot.transform, new Vector3(0f, 0.85f, -2.25f), new Vector3(0.35f, 0.60f, 0.35f), plateMaterial);
            CreateVisualPrimitive(PrimitiveType.Sphere, "LeftEye", visualRoot.transform, new Vector3(-0.24f, 1.90f, 1.93f), new Vector3(0.12f, 0.12f, 0.12f), eyeMaterial);
            CreateVisualPrimitive(PrimitiveType.Sphere, "RightEye", visualRoot.transform, new Vector3(0.24f, 1.90f, 1.93f), new Vector3(0.12f, 0.12f, 0.12f), eyeMaterial);

            GameObject bodyPoint = new GameObject("BodyPoint");
            bodyPoint.transform.SetParent(root.transform, false);
            bodyPoint.transform.localPosition = new Vector3(0f, 1.25f, 0f);
            GameObject headPoint = new GameObject("HeadPoint");
            headPoint.transform.SetParent(root.transform, false);
            headPoint.transform.localPosition = new Vector3(0f, 1.75f, 1.25f);
            GameObject tailPoint = new GameObject("TailPoint");
            tailPoint.transform.SetParent(root.transform, false);
            tailPoint.transform.localPosition = new Vector3(0f, 0.85f, -2.25f);

            Hitbox bodyHitbox = CreateHitbox("BodyHitbox", root.transform, new Vector3(0f, 1.25f, 0f), 1.15f, BodyPart.Body, 1f, combatTarget, hitboxLayer);
            Hitbox headHitbox = CreateHitbox("HeadHitbox", root.transform, new Vector3(0f, 1.75f, 1.25f), 0.58f, BodyPart.Head, 1.35f, combatTarget, hitboxLayer);
            Hitbox tailHitbox = CreateHitbox("TailHitbox", root.transform, new Vector3(0f, 0.95f, -1.95f), 0.68f, BodyPart.Tail, 1.10f, combatTarget, hitboxLayer);

            SetReference(combatTarget, "settings", combatSettings);
            SetReference(combatTarget, "visualRoot", visualRoot);
            SetObjectArray(combatTarget, "hitboxes", new UnityEngine.Object[] { bodyHitbox, headHitbox, tailHitbox });
            SetReference(lockOnTarget, "combatTarget", combatTarget);
            lockOnTarget.Configure("Training Monster", combatTarget, bodyPoint.transform, headPoint.transform, tailPoint.transform);

            SetLayerRecursively(visualRoot, environmentLayer);
            GameObject prefab = PrefabUtility.SaveAsPrefabAsset(root, TrainingMonsterPrefabPath);
            UnityEngine.Object.DestroyImmediate(root);
            return prefab;
        }

        private static GameObject CreateBossMonsterPrefab(
            MonsterDefinition definition,
            CombatSettings combatSettings,
            int hitboxLayer,
            int environmentLayer,
            Material hideMaterial,
            Material plateMaterial,
            Material eyeMaterial,
            Material enragedEyeMaterial,
            Material brokenMaterial)
        {
            if (AssetDatabase.LoadAssetAtPath<GameObject>(BossMonsterPrefabPath) != null)
            {
                AssetDatabase.DeleteAsset(BossMonsterPrefabPath);
            }

            GameObject root = new GameObject("GreatJagras");
            CharacterController characterController = root.AddComponent<CharacterController>();
            characterController.height = 2.6f;
            characterController.radius = 0.85f;
            characterController.center = new Vector3(0f, 1.3f, 0f);
            characterController.stepOffset = 0.45f;
            characterController.slopeLimit = 45f;
            characterController.skinWidth = 0.05f;
            characterController.minMoveDistance = 0f;

            CombatTarget combatTarget = root.AddComponent<CombatTarget>();
            LockOnTarget lockOnTarget = root.AddComponent<LockOnTarget>();
            MonsterController monster = root.AddComponent<MonsterController>();
            MonsterVisualRig visualRig = root.AddComponent<MonsterVisualRig>();

            GameObject visualRoot = new GameObject("VisualRoot");
            visualRoot.transform.SetParent(root.transform, false);

            GameObject body = CreateVisualPrimitive(PrimitiveType.Sphere, "Body", visualRoot.transform, new Vector3(0f, 1.35f, 0f), new Vector3(1.70f, 1.40f, 2.20f), hideMaterial);
            GameObject head = CreateVisualPrimitive(PrimitiveType.Sphere, "Head", visualRoot.transform, new Vector3(0f, 1.80f, 1.45f), new Vector3(0.90f, 0.85f, 1.00f), plateMaterial);
            GameObject jaw = CreateVisualPrimitive(PrimitiveType.Cube, "Jaw", visualRoot.transform, new Vector3(0f, 1.45f, 2.00f), new Vector3(0.65f, 0.20f, 0.65f), hideMaterial);
            GameObject frontLeftLeg = CreateVisualPrimitive(PrimitiveType.Capsule, "FrontLeftLeg", visualRoot.transform, new Vector3(-0.68f, 0.55f, 0.72f), new Vector3(0.36f, 0.55f, 0.36f), plateMaterial);
            GameObject frontRightLeg = CreateVisualPrimitive(PrimitiveType.Capsule, "FrontRightLeg", visualRoot.transform, new Vector3(0.68f, 0.55f, 0.72f), new Vector3(0.36f, 0.55f, 0.36f), plateMaterial);
            GameObject backLeftLeg = CreateVisualPrimitive(PrimitiveType.Capsule, "BackLeftLeg", visualRoot.transform, new Vector3(-0.68f, 0.55f, -0.72f), new Vector3(0.38f, 0.55f, 0.38f), plateMaterial);
            GameObject backRightLeg = CreateVisualPrimitive(PrimitiveType.Capsule, "BackRightLeg", visualRoot.transform, new Vector3(0.68f, 0.55f, -0.72f), new Vector3(0.38f, 0.55f, 0.38f), plateMaterial);
            GameObject tailBase = CreateVisualPrimitive(PrimitiveType.Capsule, "TailBase", visualRoot.transform, new Vector3(0f, 1.10f, -1.55f), new Vector3(0.58f, 0.72f, 0.58f), hideMaterial);
            tailBase.transform.localRotation = Quaternion.Euler(-68f, 0f, 0f);
            GameObject tailTip = CreateVisualPrimitive(PrimitiveType.Capsule, "TailTip", visualRoot.transform, new Vector3(0f, 0.82f, -2.55f), new Vector3(0.36f, 0.66f, 0.36f), plateMaterial);
            tailTip.transform.localRotation = Quaternion.Euler(-72f, 0f, 0f);
            GameObject leftEye = CreateVisualPrimitive(PrimitiveType.Sphere, "LeftEye", head.transform, new Vector3(-0.27f, 0.18f, 0.83f), new Vector3(0.13f, 0.13f, 0.13f), eyeMaterial);
            GameObject rightEye = CreateVisualPrimitive(PrimitiveType.Sphere, "RightEye", head.transform, new Vector3(0.27f, 0.18f, 0.83f), new Vector3(0.13f, 0.13f, 0.13f), eyeMaterial);

            GameObject bodyPoint = new GameObject("BodyPoint");
            bodyPoint.transform.SetParent(root.transform, false);
            bodyPoint.transform.localPosition = new Vector3(0f, 1.35f, 0f);
            GameObject headPoint = new GameObject("HeadPoint");
            headPoint.transform.SetParent(root.transform, false);
            headPoint.transform.localPosition = new Vector3(0f, 1.80f, 1.45f);
            GameObject tailPoint = new GameObject("TailPoint");
            tailPoint.transform.SetParent(root.transform, false);
            tailPoint.transform.localPosition = new Vector3(0f, 0.85f, -2.35f);
            GameObject attackOrigin = new GameObject("AttackOrigin");
            attackOrigin.transform.SetParent(root.transform, false);
            attackOrigin.transform.localPosition = new Vector3(0f, 1.50f, 1.30f);
            GameObject groundPoint = new GameObject("GroundPoint");
            groundPoint.transform.SetParent(root.transform, false);
            groundPoint.transform.localPosition = Vector3.zero;

            MonsterPart headPart = root.AddComponent<MonsterPart>();
            SetString(headPart, "partName", "Head");
            SetEnum(headPart, "bodyPart", (int)BodyPart.Head);
            SetFloat(headPart, "maxPartHealth", 300f);
            SetFloat(headPart, "breakStaggerDuration", 1.8f);
            SetReference(headPart, "combatTarget", combatTarget);
            SetReference(headPart, "monster", monster);
            SetReference(headPart, "lootSpawnPoint", headPoint.transform);
            SetObjectArray(headPart, "partRenderers", new UnityEngine.Object[] { head.GetComponent<Renderer>(), jaw.GetComponent<Renderer>() });
            SetReference(headPart, "brokenMaterial", brokenMaterial);
            SetLootDropArray(headPart, "lootDrops", new[]
            {
                CreateLootDrop("jagras_skull", "Great Jagras Skull", 1, new Color(0.92f, 0.84f, 0.62f))
            });

            MonsterPart tailPart = root.AddComponent<MonsterPart>();
            SetString(tailPart, "partName", "Tail");
            SetEnum(tailPart, "bodyPart", (int)BodyPart.Tail);
            SetFloat(tailPart, "maxPartHealth", 240f);
            SetFloat(tailPart, "breakStaggerDuration", 1.5f);
            SetReference(tailPart, "combatTarget", combatTarget);
            SetReference(tailPart, "monster", monster);
            SetReference(tailPart, "lootSpawnPoint", tailPoint.transform);
            SetObjectArray(tailPart, "partRenderers", new UnityEngine.Object[] { tailBase.GetComponent<Renderer>(), tailTip.GetComponent<Renderer>() });
            SetReference(tailPart, "brokenMaterial", brokenMaterial);
            SetLootDropArray(tailPart, "lootDrops", new[]
            {
                CreateLootDrop("jagras_tail", "Great Jagras Tail", 1, new Color(0.48f, 0.78f, 0.30f))
            });

            Hitbox bodyHitbox = CreateHitbox("BodyHitbox", root.transform, new Vector3(0f, 1.35f, 0f), 1.20f, BodyPart.Body, 1f, combatTarget, hitboxLayer);
            Hitbox headHitbox = CreateHitbox("HeadHitbox", root.transform, new Vector3(0f, 1.80f, 1.45f), 0.62f, BodyPart.Head, 1.35f, headPart, hitboxLayer);
            Hitbox tailHitbox = CreateHitbox("TailHitbox", root.transform, new Vector3(0f, 0.95f, -2.10f), 0.72f, BodyPart.Tail, 1.10f, tailPart, hitboxLayer);

            SetString(combatTarget, "displayName", "Great Jagras");
            SetFloat(combatTarget, "maxHealth", definition.maxHealth);
            SetFloat(combatTarget, "respawnDelay", 10f);
            SetBool(combatTarget, "respawnOnDefeat", true);
            SetBool(combatTarget, "hideVisualOnDefeat", false);
            SetReference(combatTarget, "settings", combatSettings);
            SetReference(combatTarget, "visualRoot", visualRoot);
            SetObjectArray(combatTarget, "hitboxes", new UnityEngine.Object[] { bodyHitbox, headHitbox, tailHitbox });
            SetColor(combatTarget, "damageNumberColor", new Color(1f, 0.76f, 0.28f));
            lockOnTarget.Configure("Great Jagras", combatTarget, bodyPoint.transform, headPoint.transform, tailPoint.transform);

            SetReference(monster, "definition", definition);
            SetReference(monster, "combatTarget", combatTarget);
            SetReference(monster, "visualRig", visualRig);
            SetReference(monster, "lockOnTarget", lockOnTarget);
            SetReference(monster, "attackOrigin", attackOrigin.transform);
            SetReference(monster, "groundPoint", groundPoint.transform);
            SetReference(monster, "headPart", headPart);
            SetReference(monster, "tailPart", tailPart);
            SetLootDropArray(monster, "defeatLoot", new[]
            {
                CreateLootDrop("jagras_scale", "Great Jagras Scale", 2, new Color(0.42f, 0.72f, 0.28f)),
                CreateLootDrop("jagras_claw", "Great Jagras Claw", 1, new Color(0.88f, 0.82f, 0.66f))
            });

            SetReference(visualRig, "visualRoot", visualRoot.transform);
            SetReference(visualRig, "body", body.transform);
            SetReference(visualRig, "head", head.transform);
            SetReference(visualRig, "jaw", jaw.transform);
            SetReference(visualRig, "tailBase", tailBase.transform);
            SetReference(visualRig, "tailTip", tailTip.transform);
            SetObjectArray(visualRig, "legs", new UnityEngine.Object[] { frontLeftLeg.transform, frontRightLeg.transform, backLeftLeg.transform, backRightLeg.transform });
            SetObjectArray(visualRig, "eyeRenderers", new UnityEngine.Object[] { leftEye.GetComponent<Renderer>(), rightEye.GetComponent<Renderer>() });
            SetReference(visualRig, "normalEyeMaterial", eyeMaterial);
            SetReference(visualRig, "enragedEyeMaterial", enragedEyeMaterial);

            SetLayerRecursively(visualRoot, environmentLayer);
            GameObject prefab = PrefabUtility.SaveAsPrefabAsset(root, BossMonsterPrefabPath);
            UnityEngine.Object.DestroyImmediate(root);
            return prefab;
        }

        private static LootDrop CreateLootDrop(string itemId, string displayName, int quantity, Color color)
        {
            return new LootDrop
            {
                itemId = itemId,
                displayName = displayName,
                quantity = quantity,
                color = color
            };
        }

        private static Hitbox CreateHitbox(
            string name,
            Transform parent,
            Vector3 localPosition,
            float radius,
            BodyPart bodyPart,
            float multiplier,
            MonoBehaviour receiver,
            int hitboxLayer)
        {
            GameObject hitboxObject = new GameObject(name);
            hitboxObject.transform.SetParent(parent, false);
            hitboxObject.transform.localPosition = localPosition;
            hitboxObject.layer = hitboxLayer;
            SphereCollider collider = hitboxObject.AddComponent<SphereCollider>();
            collider.radius = radius;
            collider.isTrigger = true;
            Hitbox hitbox = hitboxObject.AddComponent<Hitbox>();
            hitbox.Configure(bodyPart, multiplier, receiver);
            return hitbox;
        }
        private static void BuildBootScene(PhaseOneSettings settings)
        {
            Scene scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            CreateCamera("BootCamera", new Color(0.025f, 0.035f, 0.055f), false);
            CreateEventSystem();

            Transform uiRoot;
            CreateCanvas("BootCanvas", out uiRoot);
            Image background = CreateImage("Background", uiRoot, new Color(0.025f, 0.035f, 0.055f, 1f), null);
            Stretch(background.rectTransform, Vector2.zero, Vector2.one, Vector2.zero, Vector2.zero);

            Text title = CreateText("Title", uiRoot, "MONSTER HUNT", 58, TextAnchor.MiddleCenter, Color.white);
            SetRect(title.rectTransform, new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(900f, 90f), new Vector2(0f, 190f));

            Text subtitle = CreateText("Subtitle", uiRoot, "OFFLINE CONTENT INSTALLER", 24, TextAnchor.MiddleCenter, new Color(0.65f, 0.76f, 0.88f));
            SetRect(subtitle.rectTransform, new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(900f, 45f), new Vector2(0f, 125f));

            Image progressPanel = CreateImage("ProgressPanel", uiRoot, new Color(0.07f, 0.09f, 0.13f, 0.95f), null);
            SetRect(progressPanel.rectTransform, new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(780f, 240f), new Vector2(0f, -30f));

            Slider progressBar = CreateSlider("ProgressBar", progressPanel.transform, new Vector2(650f, 28f), new Vector2(0f, 25f));
            Text statusText = CreateText("Status", progressPanel.transform, "Checking offline content...", 22, TextAnchor.MiddleCenter, new Color(0.86f, 0.90f, 0.95f));
            SetRect(statusText.rectTransform, new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(700f, 65f), new Vector2(0f, -50f));

            Text percentText = CreateText("Percent", progressPanel.transform, "0%", 26, TextAnchor.MiddleCenter, Color.white);
            SetRect(percentText.rectTransform, new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(150f, 45f), new Vector2(0f, 75f));

            RectTransform spinner = CreateSpinner(progressPanel.transform, new Vector2(0f, 75f));

            GameObject errorPanel = CreateImage("ErrorPanel", uiRoot, new Color(0.16f, 0.055f, 0.055f, 0.97f), null).gameObject;
            SetRect(errorPanel.GetComponent<RectTransform>(), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(820f, 250f), new Vector2(0f, -250f));
            Text errorText = CreateText("ErrorText", errorPanel.transform, string.Empty, 20, TextAnchor.UpperCenter, new Color(1f, 0.82f, 0.82f));
            SetRect(errorText.rectTransform, new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(740f, 120f), new Vector2(0f, 35f));
            Button retryButton = CreateButton("RetryButton", errorPanel.transform, "RETRY INSTALL", new Vector2(260f, 62f), new Vector2(0f, -75f));
            errorPanel.SetActive(false);

            GameObject installerObject = new GameObject("LocalAssetInstaller");
            LocalAssetInstaller installer = installerObject.AddComponent<LocalAssetInstaller>();
            AssetInstallerView installerView = installerObject.AddComponent<AssetInstallerView>();
            SetReference(installerView, "progressBar", progressBar);
            SetReference(installerView, "statusText", statusText);
            SetReference(installerView, "percentText", percentText);
            SetReference(installerView, "titleText", title);
            SetReference(installerView, "spinner", spinner);
            SetReference(installerView, "errorPanel", errorPanel);
            SetReference(installerView, "errorText", errorText);
            SetReference(installerView, "retryButton", retryButton);
            SetReference(installer, "installerView", installerView);
            SetString(installer, "mainSceneName", settings.huntingSceneName);
            SetBool(installer, "loadSceneWhenReady", true);

            EditorSceneManager.MarkSceneDirty(scene);
            EditorSceneManager.SaveScene(scene, BootScenePath);
        }

private static void BuildHuntingScene(
            PhaseOneSettings settings,
            CombatSettings combatSettings,
            GameObject playerPrefab,
            GameObject trainingMonsterPrefab,
            GameObject bossMonsterPrefab,
            Material groundMaterial,
            Material rockMaterial,
            int environmentLayer)
        {
            Scene scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            Camera camera = CreateCamera("MainCamera", new Color(0.48f, 0.65f, 0.82f), true);
            CreateDirectionalLight();
            CreateEventSystem();
            CreateHuntingEnvironment(groundMaterial, rockMaterial, environmentLayer);

            GameObject player = PrefabUtility.InstantiatePrefab(playerPrefab) as GameObject;
            if (player == null)
            {
                throw new InvalidOperationException("Unable to instantiate the generated player prefab.");
            }

            player.name = "Player";
            player.transform.SetPositionAndRotation(new Vector3(0f, 0.05f, 0f), Quaternion.identity);
            PlayerMotor motor = player.GetComponent<PlayerMotor>();
            PlayerInputRouter inputRouter = player.GetComponent<PlayerInputRouter>();
            PlayerPersistence persistence = player.GetComponent<PlayerPersistence>();
            PlayerCombatStats combatStats = player.GetComponent<PlayerCombatStats>();
            PlayerCombatController combatController = player.GetComponent<PlayerCombatController>();
            WeaponSwitcher weaponSwitcher = player.GetComponent<WeaponSwitcher>();
            LockOnController lockOn = player.GetComponent<LockOnController>();
            SetReference(motor, "settings", settings);
            SetString(persistence, "contentVersion", settings.expectedContentVersion);

            GameObject trainingMonster = PrefabUtility.InstantiatePrefab(trainingMonsterPrefab) as GameObject;
            if (trainingMonster == null)
            {
                throw new InvalidOperationException("Unable to instantiate the generated training monster prefab.");
            }

            trainingMonster.name = "TrainingMonster";
            trainingMonster.transform.SetPositionAndRotation(new Vector3(-10f, 0f, 8f), Quaternion.identity);

            GameObject bossMonster = PrefabUtility.InstantiatePrefab(bossMonsterPrefab) as GameObject;
            if (bossMonster == null)
            {
                throw new InvalidOperationException("Unable to instantiate the generated boss monster prefab.");
            }

            bossMonster.name = "GreatJagras";
            bossMonster.transform.SetPositionAndRotation(new Vector3(0f, 0f, 10f), Quaternion.Euler(0f, 180f, 0f));
            MonsterController bossController = bossMonster.GetComponent<MonsterController>();
            CombatTarget bossTarget = bossMonster.GetComponent<CombatTarget>();

            ThirdPersonOrbitCamera orbitCamera = camera.gameObject.AddComponent<ThirdPersonOrbitCamera>();
            SetReference(orbitCamera, "target", player.transform);
            SetReference(orbitCamera, "lockOn", lockOn);
            SetReference(orbitCamera, "settings", settings);
            SetReference(orbitCamera, "combatSettings", combatSettings);
            SetReference(motor, "movementCamera", camera.transform);
            SetReference(combatController, "orbitCamera", orbitCamera);

            Transform uiRoot;
            CreateCanvas("HUDCanvas", out uiRoot);

            Image hudPanel = CreateImage("StatusPanel", uiRoot, new Color(0.035f, 0.05f, 0.075f, 0.78f), null);
            SetRect(hudPanel.rectTransform, new Vector2(0f, 1f), new Vector2(0f, 1f), new Vector2(0f, 1f), new Vector2(690f, 130f), new Vector2(22f, -22f));

            Text saveStatus = CreateText("SaveStatus", hudPanel.transform, "Offline profile", 20, TextAnchor.MiddleLeft, Color.white);
            SetRect(saveStatus.rectTransform, new Vector2(0f, 1f), new Vector2(0f, 1f), new Vector2(0f, 1f), new Vector2(650f, 30f), new Vector2(18f, -14f));
            Text contentStatus = CreateText("ContentStatus", hudPanel.transform, "Offline content", 18, TextAnchor.MiddleLeft, new Color(0.64f, 0.82f, 1f));
            SetRect(contentStatus.rectTransform, new Vector2(0f, 1f), new Vector2(0f, 1f), new Vector2(0f, 1f), new Vector2(650f, 28f), new Vector2(18f, -50f));
            Text actionStatus = CreateText("ActionStatus", hudPanel.transform, "Ready", 20, TextAnchor.MiddleLeft, new Color(1f, 0.76f, 0.35f));
            SetRect(actionStatus.rectTransform, new Vector2(0f, 1f), new Vector2(0f, 1f), new Vector2(0f, 1f), new Vector2(650f, 30f), new Vector2(18f, -86f));

            Text controlsHint = CreateText("ControlsHint", uiRoot, string.Empty, 17, TextAnchor.UpperRight, new Color(1f, 1f, 1f, 0.88f));
            SetRect(controlsHint.rectTransform, new Vector2(1f, 1f), new Vector2(1f, 1f), new Vector2(1f, 1f), new Vector2(980f, 74f), new Vector2(-22f, -22f));

            Slider healthSlider = CreateStatusBar("HealthBar", uiRoot, new Vector2(0f, 1f), new Vector2(22f, -168f), new Vector2(380f, 28f), new Color(0.78f, 0.16f, 0.16f));
            Slider staminaSlider = CreateStatusBar("StaminaBar", uiRoot, new Vector2(0f, 1f), new Vector2(22f, -206f), new Vector2(380f, 24f), new Color(0.20f, 0.72f, 0.34f));
            Text healthText = CreateText("HealthText", uiRoot, "HP", 18, TextAnchor.MiddleLeft, Color.white);
            SetRect(healthText.rectTransform, new Vector2(0f, 1f), new Vector2(0f, 1f), new Vector2(0f, 1f), new Vector2(380f, 26f), new Vector2(28f, -169f));
            Text staminaText = CreateText("StaminaText", uiRoot, "ST", 17, TextAnchor.MiddleLeft, Color.white);
            SetRect(staminaText.rectTransform, new Vector2(0f, 1f), new Vector2(0f, 1f), new Vector2(0f, 1f), new Vector2(380f, 24f), new Vector2(28f, -206f));
            Text weaponText = CreateText("WeaponText", uiRoot, "Weapon", 21, TextAnchor.MiddleLeft, new Color(0.92f, 0.86f, 0.62f));
            SetRect(weaponText.rectTransform, new Vector2(0f, 1f), new Vector2(0f, 1f), new Vector2(0f, 1f), new Vector2(620f, 30f), new Vector2(22f, -244f));
            Text lockOnText = CreateText("LockOnText", uiRoot, "LOCK: Off", 20, TextAnchor.MiddleLeft, new Color(0.74f, 0.68f, 1f));
            SetRect(lockOnText.rectTransform, new Vector2(0f, 1f), new Vector2(0f, 1f), new Vector2(0f, 1f), new Vector2(620f, 30f), new Vector2(22f, -278f));
            Text combatStateText = CreateText("CombatStateText", uiRoot, "Ready", 20, TextAnchor.MiddleLeft, new Color(0.65f, 0.95f, 1f));
            SetRect(combatStateText.rectTransform, new Vector2(0f, 1f), new Vector2(0f, 1f), new Vector2(0f, 1f), new Vector2(620f, 30f), new Vector2(22f, -312f));

            Text messageText = CreateText("CombatMessage", uiRoot, string.Empty, 26, TextAnchor.MiddleCenter, new Color(1f, 0.80f, 0.32f));
            SetRect(messageText.rectTransform, new Vector2(0.5f, 0f), new Vector2(0.5f, 0f), new Vector2(0.5f, 0f), new Vector2(900f, 52f), new Vector2(0f, 60f));

            Image targetPanel = CreateImage("TargetPanel", uiRoot, new Color(0.035f, 0.05f, 0.075f, 0.82f), null);
            SetRect(targetPanel.rectTransform, new Vector2(0.5f, 1f), new Vector2(0.5f, 1f), new Vector2(0.5f, 1f), new Vector2(560f, 92f), new Vector2(0f, -22f));
            Text targetName = CreateText("TargetName", targetPanel.transform, "Training Monster", 22, TextAnchor.MiddleCenter, Color.white);
            SetRect(targetName.rectTransform, new Vector2(0.5f, 1f), new Vector2(0.5f, 1f), new Vector2(0.5f, 1f), new Vector2(520f, 30f), new Vector2(0f, -8f));
            Slider targetHealth = CreateStatusBar("TargetHealthBar", targetPanel.transform, new Vector2(0.5f, 1f), new Vector2(0f, -46f), new Vector2(500f, 26f), new Color(0.85f, 0.35f, 0.16f));
            targetPanel.gameObject.SetActive(false);

            Image bossPanel = CreateImage("BossPanel", uiRoot, new Color(0.055f, 0.035f, 0.030f, 0.88f), null);
            SetRect(bossPanel.rectTransform, new Vector2(0.5f, 1f), new Vector2(0.5f, 1f), new Vector2(0.5f, 1f), new Vector2(650f, 150f), new Vector2(0f, -122f));
            Text bossName = CreateText("BossName", bossPanel.transform, "Great Jagras", 24, TextAnchor.MiddleCenter, new Color(1f, 0.82f, 0.48f));
            SetRect(bossName.rectTransform, new Vector2(0.5f, 1f), new Vector2(0.5f, 1f), new Vector2(0.5f, 1f), new Vector2(610f, 28f), new Vector2(0f, -5f));
            Slider bossHealth = CreateStatusBar("BossHealthBar", bossPanel.transform, new Vector2(0.5f, 1f), new Vector2(-300f, -39f), new Vector2(600f, 24f), new Color(0.72f, 0.16f, 0.10f));
            Text bossState = CreateText("BossState", bossPanel.transform, "STATE: Patrol", 19, TextAnchor.MiddleCenter, new Color(1f, 0.72f, 0.42f));
            SetRect(bossState.rectTransform, new Vector2(0.5f, 1f), new Vector2(0.5f, 1f), new Vector2(0.5f, 1f), new Vector2(610f, 24f), new Vector2(0f, -68f));
            Slider headPartHealth = CreateStatusBar("HeadPartHealth", bossPanel.transform, new Vector2(0.5f, 1f), new Vector2(-300f, -96f), new Vector2(280f, 14f), new Color(0.85f, 0.48f, 0.18f));
            Slider tailPartHealth = CreateStatusBar("TailPartHealth", bossPanel.transform, new Vector2(0.5f, 1f), new Vector2(20f, -96f), new Vector2(280f, 14f), new Color(0.45f, 0.72f, 0.24f));
            Text headPartText = CreateText("HeadPartText", bossPanel.transform, "HEAD", 17, TextAnchor.MiddleCenter, Color.white);
            SetRect(headPartText.rectTransform, new Vector2(0.5f, 1f), new Vector2(0.5f, 1f), new Vector2(0.5f, 1f), new Vector2(290f, 24f), new Vector2(-155f, -116f));
            Text tailPartText = CreateText("TailPartText", bossPanel.transform, "TAIL", 17, TextAnchor.MiddleCenter, Color.white);
            SetRect(tailPartText.rectTransform, new Vector2(0.5f, 1f), new Vector2(0.5f, 1f), new Vector2(0.5f, 1f), new Vector2(290f, 24f), new Vector2(155f, -116f));
            Text bossAnnouncement = CreateText("BossAnnouncement", uiRoot, string.Empty, 25, TextAnchor.MiddleCenter, new Color(1f, 0.86f, 0.42f));
            SetRect(bossAnnouncement.rectTransform, new Vector2(0.5f, 1f), new Vector2(0.5f, 1f), new Vector2(0.5f, 1f), new Vector2(940f, 42f), new Vector2(0f, -278f));

            FloatingJoystick joystick = CreateFloatingJoystick(uiRoot);
            TouchActionButton lightButton = CreateTouchButton("LightAttackButton", "LIGHT", uiRoot, new Vector2(1f, 0f), new Vector2(-145f, 145f), 176f, new Color(0.18f, 0.42f, 0.70f, 0.92f));
            TouchActionButton heavyButton = CreateTouchButton("HeavyAttackButton", "HEAVY", uiRoot, new Vector2(1f, 0f), new Vector2(-345f, 135f), 138f, new Color(0.64f, 0.28f, 0.16f, 0.92f));
            TouchActionButton dodgeButton = CreateTouchButton("DodgeButton", "DODGE", uiRoot, new Vector2(1f, 0f), new Vector2(-150f, 345f), 138f, new Color(0.18f, 0.52f, 0.36f, 0.92f));
            TouchActionButton lockButton = CreateTouchButton("LockOnButton", "LOCK", uiRoot, new Vector2(1f, 0f), new Vector2(-365f, 335f), 116f, new Color(0.44f, 0.32f, 0.64f, 0.92f));
            TouchActionButton itemButton = CreateTouchButton("UseItemButton", "ITEM", uiRoot, new Vector2(1f, 0f), new Vector2(-545f, 135f), 116f, new Color(0.58f, 0.48f, 0.17f, 0.92f));
            TouchActionButton buildButton = CreateTouchButton("BuildInteractButton", "BUILD", uiRoot, new Vector2(1f, 0f), new Vector2(-550f, 325f), 126f, new Color(0.26f, 0.47f, 0.52f, 0.92f));
            TouchActionButton swapButton = CreateTouchButton("SwapWeaponButton", "SWAP", uiRoot, new Vector2(1f, 0f), new Vector2(-745f, 145f), 116f, new Color(0.20f, 0.58f, 0.66f, 0.92f));

            SetReference(inputRouter, "movementJoystick", joystick);
            SetReference(inputRouter, "lightAttackButton", lightButton);
            SetReference(inputRouter, "heavyAttackButton", heavyButton);
            SetReference(inputRouter, "dodgeButton", dodgeButton);
            SetReference(inputRouter, "lockOnButton", lockButton);
            SetReference(inputRouter, "useItemButton", itemButton);
            SetReference(inputRouter, "buildInteractButton", buildButton);
            SetReference(inputRouter, "swapWeaponButton", swapButton);

            PhaseOneHUD hud = new GameObject("PhaseOneHUD").AddComponent<PhaseOneHUD>();
            SetReference(hud, "inputRouter", inputRouter);
            SetReference(hud, "saveStatusText", saveStatus);
            SetReference(hud, "contentStatusText", contentStatus);
            SetReference(hud, "actionStatusText", actionStatus);
            SetReference(hud, "controlsHintText", controlsHint);

            CombatHUD combatHUD = new GameObject("CombatHUD").AddComponent<CombatHUD>();
            SetReference(combatHUD, "stats", combatStats);
            SetReference(combatHUD, "combat", combatController);
            SetReference(combatHUD, "weaponSwitcher", weaponSwitcher);
            SetReference(combatHUD, "lockOn", lockOn);
            SetReference(combatHUD, "healthSlider", healthSlider);
            SetReference(combatHUD, "staminaSlider", staminaSlider);
            SetReference(combatHUD, "targetHealthSlider", targetHealth);
            SetReference(combatHUD, "healthText", healthText);
            SetReference(combatHUD, "staminaText", staminaText);
            SetReference(combatHUD, "weaponText", weaponText);
            SetReference(combatHUD, "lockOnText", lockOnText);
            SetReference(combatHUD, "combatStateText", combatStateText);
            SetReference(combatHUD, "targetNameText", targetName);
            SetReference(combatHUD, "messageText", messageText);
            SetReference(combatHUD, "targetPanel", targetPanel.gameObject);

            BossMonsterHUD bossHUD = new GameObject("BossMonsterHUD").AddComponent<BossMonsterHUD>();
            SetReference(bossHUD, "monster", bossController);
            SetReference(bossHUD, "target", bossTarget);
            SetReference(bossHUD, "headPart", bossController.HeadPart);
            SetReference(bossHUD, "tailPart", bossController.TailPart);
            SetReference(bossHUD, "panel", bossPanel.gameObject);
            SetReference(bossHUD, "healthSlider", bossHealth);
            SetReference(bossHUD, "headHealthSlider", headPartHealth);
            SetReference(bossHUD, "tailHealthSlider", tailPartHealth);
            SetReference(bossHUD, "monsterNameText", bossName);
            SetReference(bossHUD, "stateText", bossState);
            SetReference(bossHUD, "headPartText", headPartText);
            SetReference(bossHUD, "tailPartText", tailPartText);
            SetReference(bossHUD, "announcementText", bossAnnouncement);
            SetFloat(bossHUD, "visibilityDistance", 34f);

            EditorSceneManager.MarkSceneDirty(scene);
            EditorSceneManager.SaveScene(scene, HuntingScenePath);
        }

        private static Slider CreateStatusBar(
            string name,
            Transform parent,
            Vector2 anchor,
            Vector2 position,
            Vector2 size,
            Color fillColor)
        {
            GameObject root = new GameObject(name, typeof(RectTransform));
            root.transform.SetParent(parent, false);
            SetRect(root.GetComponent<RectTransform>(), anchor, anchor, new Vector2(0f, 1f), size, position);

            Image background = CreateImage("Background", root.transform, new Color(0.10f, 0.12f, 0.16f, 0.92f), null);
            Stretch(background.rectTransform, Vector2.zero, Vector2.one, Vector2.zero, Vector2.zero);

            GameObject fillArea = new GameObject("FillArea", typeof(RectTransform));
            fillArea.transform.SetParent(root.transform, false);
            Stretch(fillArea.GetComponent<RectTransform>(), Vector2.zero, Vector2.one, new Vector2(3f, 3f), new Vector2(-3f, -3f));

            Image fill = CreateImage("Fill", fillArea.transform, fillColor, null);
            Stretch(fill.rectTransform, Vector2.zero, Vector2.one, Vector2.zero, Vector2.zero);

            Slider slider = root.AddComponent<Slider>();
            slider.minValue = 0f;
            slider.maxValue = 1f;
            slider.value = 1f;
            slider.interactable = false;
            slider.transition = Selectable.Transition.None;
            slider.fillRect = fill.rectTransform;
            slider.targetGraphic = fill;
            slider.direction = Slider.Direction.LeftToRight;
            return slider;
        }
        private static void CreateHuntingEnvironment(Material groundMaterial, Material rockMaterial, int environmentLayer)
        {
            GameObject ground = GameObject.CreatePrimitive(PrimitiveType.Plane);
            ground.name = "HuntingGround";
            ground.transform.position = Vector3.zero;
            ground.transform.localScale = new Vector3(6f, 1f, 6f);
            ground.GetComponent<MeshRenderer>().sharedMaterial = groundMaterial;
            ground.layer = environmentLayer;

            Vector3[] rockPositions =
            {
                new Vector3(-8f, 0.65f, 6f),
                new Vector3(8f, 0.8f, 9f),
                new Vector3(-11f, 0.5f, -7f),
                new Vector3(12f, 0.55f, -6f),
                new Vector3(3f, 0.45f, 16f),
                new Vector3(-16f, 0.9f, 13f),
                new Vector3(17f, 0.7f, 1f)
            };

            for (int i = 0; i < rockPositions.Length; i++)
            {
                GameObject rock = GameObject.CreatePrimitive(i % 2 == 0 ? PrimitiveType.Sphere : PrimitiveType.Cube);
                rock.name = "Rock_" + (i + 1).ToString("00");
                rock.transform.position = rockPositions[i];
                rock.transform.localScale = i % 2 == 0 ? new Vector3(2.1f, 1.3f, 1.8f) : new Vector3(1.6f, 1.1f, 1.5f);
                rock.transform.rotation = Quaternion.Euler(0f, i * 27f, 0f);
            rock.GetComponent<MeshRenderer>().sharedMaterial = rockMaterial;
            rock.layer = environmentLayer;
            }

            CreateBoundary("NorthBoundary", new Vector3(0f, 1f, 29.5f), new Vector3(60f, 2f, 1f), rockMaterial, environmentLayer);
            CreateBoundary("SouthBoundary", new Vector3(0f, 1f, -29.5f), new Vector3(60f, 2f, 1f), rockMaterial, environmentLayer);
            CreateBoundary("EastBoundary", new Vector3(29.5f, 1f, 0f), new Vector3(1f, 2f, 60f), rockMaterial, environmentLayer);
            CreateBoundary("WestBoundary", new Vector3(-29.5f, 1f, 0f), new Vector3(1f, 2f, 60f), rockMaterial, environmentLayer);
        }

        private static void CreateBoundary(string name, Vector3 position, Vector3 scale, Material material, int environmentLayer)
        {
            GameObject boundary = GameObject.CreatePrimitive(PrimitiveType.Cube);
            boundary.name = name;
            boundary.transform.position = position;
            boundary.transform.localScale = scale;
            boundary.GetComponent<MeshRenderer>().sharedMaterial = material;
            boundary.layer = environmentLayer;
        }

        private static Camera CreateCamera(string name, Color backgroundColor, bool perspective)
        {
            GameObject cameraObject = new GameObject(name);
            cameraObject.tag = "MainCamera";
            Camera camera = cameraObject.AddComponent<Camera>();
            camera.clearFlags = CameraClearFlags.SolidColor;
            camera.backgroundColor = backgroundColor;
            camera.orthographic = !perspective;
            if (perspective)
            {
                camera.fieldOfView = 55f;
                camera.nearClipPlane = 0.05f;
                camera.farClipPlane = 180f;
            }

            cameraObject.AddComponent<AudioListener>();
            return camera;
        }

        private static void CreateDirectionalLight()
        {
            GameObject lightObject = new GameObject("Sun");
            Light light = lightObject.AddComponent<Light>();
            light.type = LightType.Directional;
            light.color = new Color(1f, 0.94f, 0.84f);
            light.intensity = 1.15f;
            light.shadows = LightShadows.Soft;
            lightObject.transform.rotation = Quaternion.Euler(48f, -32f, 0f);
            RenderSettings.ambientLight = new Color(0.38f, 0.43f, 0.50f);
        }

        private static void CreateEventSystem()
        {
            if (UnityEngine.Object.FindObjectOfType<EventSystem>() != null)
            {
                return;
            }

            GameObject eventSystem = new GameObject("EventSystem");
            eventSystem.AddComponent<EventSystem>();
            eventSystem.AddComponent<StandaloneInputModule>();
        }

        private static void CreateCanvas(string name, out Transform safeAreaRoot)
        {
            GameObject canvasObject = new GameObject(name, typeof(RectTransform));
            Canvas canvas = canvasObject.AddComponent<Canvas>();
            canvas.renderMode = RenderMode.ScreenSpaceOverlay;
            canvas.pixelPerfect = false;

            CanvasScaler scaler = canvasObject.AddComponent<CanvasScaler>();
            scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
            scaler.referenceResolution = new Vector2(1920f, 1080f);
            scaler.screenMatchMode = CanvasScaler.ScreenMatchMode.MatchWidthOrHeight;
            scaler.matchWidthOrHeight = 0.5f;
            canvasObject.AddComponent<GraphicRaycaster>();

            GameObject safeAreaObject = new GameObject("SafeArea", typeof(RectTransform));
            safeAreaObject.transform.SetParent(canvasObject.transform, false);
            RectTransform safeRect = safeAreaObject.GetComponent<RectTransform>();
            Stretch(safeRect, Vector2.zero, Vector2.one, Vector2.zero, Vector2.zero);
            safeAreaObject.AddComponent<SafeAreaFitter>();
            safeAreaRoot = safeAreaObject.transform;
        }

        private static FloatingJoystick CreateFloatingJoystick(Transform parent)
        {
            Image areaImage = CreateImage("FloatingJoystickArea", parent, new Color(0f, 0f, 0f, 0f), null);
            areaImage.raycastTarget = true;
            Stretch(areaImage.rectTransform, new Vector2(0f, 0f), new Vector2(0.56f, 0.68f), Vector2.zero, Vector2.zero);

            Image background = CreateImage("JoystickBackground", areaImage.transform, new Color(0.10f, 0.15f, 0.22f, 0.72f), circleSprite);
            SetRect(background.rectTransform, new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(200f, 200f), Vector2.zero);
            background.raycastTarget = false;

            Image handle = CreateImage("JoystickHandle", background.transform, new Color(0.86f, 0.92f, 1f, 0.90f), circleSprite);
            SetRect(handle.rectTransform, new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(88f, 88f), Vector2.zero);
            handle.raycastTarget = false;

            FloatingJoystick joystick = areaImage.gameObject.AddComponent<FloatingJoystick>();
            SetReference(joystick, "activationArea", areaImage.rectTransform);
            SetReference(joystick, "background", background.rectTransform);
            SetReference(joystick, "handle", handle.rectTransform);
            SetFloat(joystick, "radius", 80f);
            SetFloat(joystick, "deadZone", 0.1f);
            background.gameObject.SetActive(false);
            return joystick;
        }

        private static TouchActionButton CreateTouchButton(string name, string label, Transform parent, Vector2 anchor, Vector2 position, float diameter, Color color)
        {
            Image image = CreateImage(name, parent, color, circleSprite);
            SetRect(image.rectTransform, anchor, anchor, new Vector2(0.5f, 0.5f), new Vector2(diameter, diameter), position);
            image.raycastTarget = true;

            Text text = CreateText("Label", image.transform, label, Mathf.RoundToInt(diameter * 0.16f), TextAnchor.MiddleCenter, Color.white);
            Stretch(text.rectTransform, Vector2.zero, Vector2.one, new Vector2(8f, 8f), new Vector2(-8f, -8f));

            TouchActionButton button = image.gameObject.AddComponent<TouchActionButton>();
            SetReference(button, "backgroundImage", image);
            SetColor(button, "normalColor", color);
            SetColor(button, "pressedColor", Color.Lerp(color, Color.white, 0.35f));
            return button;
        }

        private static Slider CreateSlider(string name, Transform parent, Vector2 size, Vector2 position)
        {
            GameObject root = new GameObject(name, typeof(RectTransform));
            root.transform.SetParent(parent, false);
            SetRect(root.GetComponent<RectTransform>(), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), size, position);

            Image background = CreateImage("Background", root.transform, new Color(0.15f, 0.18f, 0.23f, 1f), null);
            Stretch(background.rectTransform, Vector2.zero, Vector2.one, Vector2.zero, Vector2.zero);

            GameObject fillArea = new GameObject("FillArea", typeof(RectTransform));
            fillArea.transform.SetParent(root.transform, false);
            Stretch(fillArea.GetComponent<RectTransform>(), Vector2.zero, Vector2.one, new Vector2(4f, 4f), new Vector2(-4f, -4f));

            Image fill = CreateImage("Fill", fillArea.transform, new Color(0.94f, 0.54f, 0.15f, 1f), null);
            Stretch(fill.rectTransform, Vector2.zero, Vector2.one, Vector2.zero, Vector2.zero);

            Slider slider = root.AddComponent<Slider>();
            slider.minValue = 0f;
            slider.maxValue = 1f;
            slider.value = 0f;
            slider.interactable = false;
            slider.transition = Selectable.Transition.None;
            slider.fillRect = fill.rectTransform;
            slider.targetGraphic = fill;
            slider.direction = Slider.Direction.LeftToRight;
            return slider;
        }

        private static Button CreateButton(string name, Transform parent, string label, Vector2 size, Vector2 position)
        {
            Image image = CreateImage(name, parent, new Color(0.75f, 0.30f, 0.16f, 1f), null);
            SetRect(image.rectTransform, new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), size, position);
            Button button = image.gameObject.AddComponent<Button>();
            button.targetGraphic = image;

            Text text = CreateText("Label", image.transform, label, 22, TextAnchor.MiddleCenter, Color.white);
            Stretch(text.rectTransform, Vector2.zero, Vector2.one, Vector2.zero, Vector2.zero);
            return button;
        }

        private static RectTransform CreateSpinner(Transform parent, Vector2 position)
        {
            Image spinnerImage = CreateImage("Spinner", parent, new Color(0.94f, 0.54f, 0.15f, 0.9f), circleSprite);
            SetRect(spinnerImage.rectTransform, new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(32f, 32f), position + new Vector2(-110f, 0f));
            return spinnerImage.rectTransform;
        }

        private static Image CreateImage(string name, Transform parent, Color color, Sprite sprite)
        {
            GameObject gameObject = new GameObject(name, typeof(RectTransform), typeof(CanvasRenderer), typeof(Image));
            gameObject.transform.SetParent(parent, false);
            Image image = gameObject.GetComponent<Image>();
            image.color = color;
            image.sprite = sprite;
            image.raycastTarget = false;
            if (sprite != null)
            {
                image.preserveAspect = true;
            }

            return image;
        }

        private static Text CreateText(string name, Transform parent, string value, int fontSize, TextAnchor alignment, Color color)
        {
            GameObject gameObject = new GameObject(name, typeof(RectTransform), typeof(CanvasRenderer), typeof(Text));
            gameObject.transform.SetParent(parent, false);
            Text text = gameObject.GetComponent<Text>();
            text.font = GetFont();
            text.text = value;
            text.fontSize = fontSize;
            text.alignment = alignment;
            text.color = color;
            text.supportRichText = false;
            text.horizontalOverflow = HorizontalWrapMode.Wrap;
            text.verticalOverflow = VerticalWrapMode.Overflow;
            text.raycastTarget = false;
            return text;
        }

        private static Font GetFont()
        {
            if (cachedFont != null)
            {
                return cachedFont;
            }

            try
            {
                cachedFont = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            }
            catch (ArgumentException)
            {
                cachedFont = Resources.GetBuiltinResource<Font>("Arial.ttf");
            }

            return cachedFont;
        }

        private static Sprite CreateCircleSprite()
        {
            const int size = 128;
            const float radius = 61f;
            string path = GeneratedRoot + "/Art/UI/Circle.png";
            Texture2D texture = new Texture2D(size, size, TextureFormat.RGBA32, false);
            Vector2 center = new Vector2((size - 1) * 0.5f, (size - 1) * 0.5f);

            for (int y = 0; y < size; y++)
            {
                for (int x = 0; x < size; x++)
                {
                    float distance = Vector2.Distance(new Vector2(x, y), center);
                    float alpha = Mathf.Clamp01(radius - distance + 0.5f);
                    texture.SetPixel(x, y, new Color(1f, 1f, 1f, alpha));
                }
            }

            texture.Apply();
            File.WriteAllBytes(path, texture.EncodeToPNG());
            UnityEngine.Object.DestroyImmediate(texture);
            AssetDatabase.ImportAsset(path, ImportAssetOptions.ForceUpdate);

            TextureImporter importer = AssetImporter.GetAtPath(path) as TextureImporter;
            if (importer == null)
            {
                throw new InvalidOperationException("Unable to import the generated circle sprite.");
            }

            importer.textureType = TextureImporterType.Sprite;
            importer.spriteImportMode = SpriteImportMode.Single;
            importer.alphaIsTransparency = true;
            importer.mipmapEnabled = false;
            importer.filterMode = FilterMode.Bilinear;
            importer.wrapMode = TextureWrapMode.Clamp;
            importer.SaveAndReimport();
            return AssetDatabase.LoadAssetAtPath<Sprite>(path);
        }

        private static Material CreateMaterial(string name, Color color)
        {
            string path = GeneratedRoot + "/Art/Materials/" + name + ".mat";
            Material material = AssetDatabase.LoadAssetAtPath<Material>(path);
            Shader shader = Shader.Find("Standard");
            if (shader == null)
            {
                throw new InvalidOperationException("The built-in Standard shader is unavailable.");
            }

            if (material == null)
            {
                material = new Material(shader);
                AssetDatabase.CreateAsset(material, path);
            }
            else
            {
                material.shader = shader;
            }

            material.color = color;
            EditorUtility.SetDirty(material);
            return material;
        }

        private static GameObject CreateVisualPrimitive(PrimitiveType type, string name, Transform parent, Vector3 localPosition, Vector3 localScale, Material material)
        {
            GameObject primitive = GameObject.CreatePrimitive(type);
            primitive.name = name;
            primitive.transform.SetParent(parent, false);
            primitive.transform.localPosition = localPosition;
            primitive.transform.localScale = localScale;
            primitive.GetComponent<MeshRenderer>().sharedMaterial = material;

            Collider collider = primitive.GetComponent<Collider>();
            if (collider != null)
            {
                UnityEngine.Object.DestroyImmediate(collider);
            }

            return primitive;
        }

        private static void SetRect(RectTransform rect, Vector2 anchorMin, Vector2 anchorMax, Vector2 pivot, Vector2 size, Vector2 position)
        {
            rect.anchorMin = anchorMin;
            rect.anchorMax = anchorMax;
            rect.pivot = pivot;
            rect.sizeDelta = size;
            rect.anchoredPosition = position;
        }

        private static void Stretch(RectTransform rect, Vector2 anchorMin, Vector2 anchorMax, Vector2 offsetMin, Vector2 offsetMax)
        {
            rect.anchorMin = anchorMin;
            rect.anchorMax = anchorMax;
            rect.offsetMin = offsetMin;
            rect.offsetMax = offsetMax;
        }

        private static void SetReference(UnityEngine.Object target, string propertyName, UnityEngine.Object value)
        {
            SerializedObject serializedObject = new SerializedObject(target);
            SerializedProperty property = serializedObject.FindProperty(propertyName);
            if (property == null)
            {
                throw new InvalidOperationException("Missing serialized property '" + propertyName + "' on " + target.name + ".");
            }

            property.objectReferenceValue = value;
            serializedObject.ApplyModifiedPropertiesWithoutUndo();
        }

        private static void SetObjectArray(UnityEngine.Object target, string propertyName, UnityEngine.Object[] values)
        {
            SerializedObject serializedObject = new SerializedObject(target);
            SerializedProperty property = serializedObject.FindProperty(propertyName);
            if (property == null || !property.isArray)
            {
                throw new InvalidOperationException("Missing serialized array '" + propertyName + "' on " + target.name + ".");
            }

            property.arraySize = values.Length;
            for (int i = 0; i < values.Length; i++)
            {
                property.GetArrayElementAtIndex(i).objectReferenceValue = values[i];
            }

            serializedObject.ApplyModifiedPropertiesWithoutUndo();
        }

        private static void SetLayerMask(UnityEngine.Object target, string propertyName, LayerMask value)
        {
            SerializedObject serializedObject = new SerializedObject(target);
            SerializedProperty property = serializedObject.FindProperty(propertyName);
            if (property == null)
            {
                throw new InvalidOperationException("Missing serialized property '" + propertyName + "' on " + target.name + ".");
            }

            property.intValue = value.value;
            serializedObject.ApplyModifiedPropertiesWithoutUndo();
        }

        private static void SetString(UnityEngine.Object target, string propertyName, string value)
        {
            SerializedObject serializedObject = new SerializedObject(target);
            SerializedProperty property = serializedObject.FindProperty(propertyName);
            if (property == null)
            {
                throw new InvalidOperationException("Missing serialized property '" + propertyName + "' on " + target.name + ".");
            }

            property.stringValue = value;
            serializedObject.ApplyModifiedPropertiesWithoutUndo();
        }

        private static void SetBool(UnityEngine.Object target, string propertyName, bool value)
        {
            SerializedObject serializedObject = new SerializedObject(target);
            SerializedProperty property = serializedObject.FindProperty(propertyName);
            if (property == null)
            {
                throw new InvalidOperationException("Missing serialized property '" + propertyName + "' on " + target.name + ".");
            }

            property.boolValue = value;
            serializedObject.ApplyModifiedPropertiesWithoutUndo();
        }

        private static void SetFloat(UnityEngine.Object target, string propertyName, float value)
        {
            SerializedObject serializedObject = new SerializedObject(target);
            SerializedProperty property = serializedObject.FindProperty(propertyName);
            if (property == null)
            {
                throw new InvalidOperationException("Missing serialized property '" + propertyName + "' on " + target.name + ".");
            }

            property.floatValue = value;
            serializedObject.ApplyModifiedPropertiesWithoutUndo();
        }

        private static void SetColor(UnityEngine.Object target, string propertyName, Color value)
        {
            SerializedObject serializedObject = new SerializedObject(target);
            SerializedProperty property = serializedObject.FindProperty(propertyName);
            if (property == null)
            {
                throw new InvalidOperationException("Missing serialized property '" + propertyName + "' on " + target.name + ".");
            }

            property.colorValue = value;
            serializedObject.ApplyModifiedPropertiesWithoutUndo();
        }

        private static void SetEnum(UnityEngine.Object target, string propertyName, int value)
        {
            SerializedObject serializedObject = new SerializedObject(target);
            SerializedProperty property = serializedObject.FindProperty(propertyName);
            if (property == null)
            {
                throw new InvalidOperationException("Missing serialized property '" + propertyName + "' on " + target.name + ".");
            }

            property.enumValueIndex = value;
            serializedObject.ApplyModifiedPropertiesWithoutUndo();
        }

        private static void SetLootDropArray(UnityEngine.Object target, string propertyName, LootDrop[] drops)
        {
            SerializedObject serializedObject = new SerializedObject(target);
            SerializedProperty property = serializedObject.FindProperty(propertyName);
            if (property == null || !property.isArray)
            {
                throw new InvalidOperationException("Missing serialized loot array '" + propertyName + "' on " + target.name + ".");
            }

            property.arraySize = drops.Length;
            for (int i = 0; i < drops.Length; i++)
            {
                SerializedProperty element = property.GetArrayElementAtIndex(i);
                element.FindPropertyRelative("itemId").stringValue = drops[i].itemId;
                element.FindPropertyRelative("displayName").stringValue = drops[i].displayName;
                element.FindPropertyRelative("quantity").intValue = drops[i].quantity;
                element.FindPropertyRelative("color").colorValue = drops[i].color;
            }

            serializedObject.ApplyModifiedPropertiesWithoutUndo();
        }

        private static string ComputeFileSha256(string path)
        {
            using (FileStream stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read))
            using (SHA256 sha256 = SHA256.Create())
            {
                byte[] hash = sha256.ComputeHash(stream);
                StringBuilder builder = new StringBuilder(hash.Length * 2);
                for (int i = 0; i < hash.Length; i++)
                {
                    builder.Append(hash[i].ToString("x2"));
                }

                return builder.ToString();
            }
        }
    }
}