using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text;
using MonsterHunt.Core;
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
        private const string PlayerPrefabPath = GeneratedRoot + "/Prefabs/Player.prefab";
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
                "This deletes the locally installed content pack and the offline save profile from:\n" + persistentPath + "\n\nUse this only for Phase 1 testing.",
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
                EditorUtility.DisplayProgressBar("MonsterHunt Phase 1", "Preparing folders...", 0.05f);
                CreateFolderStructure();
                ConfigurePlayerSettings();

                EditorUtility.DisplayProgressBar("MonsterHunt Phase 1", "Creating settings and offline content pack...", 0.15f);
                PhaseOneSettings settings = CreateSettingsAsset();
                GenerateOfflineContentPack();

                EditorUtility.DisplayProgressBar("MonsterHunt Phase 1", "Generating UI and materials...", 0.30f);
                circleSprite = CreateCircleSprite();
                Material groundMaterial = CreateMaterial("Ground", new Color(0.20f, 0.32f, 0.22f));
                Material rockMaterial = CreateMaterial("Rock", new Color(0.34f, 0.37f, 0.40f));
                Material bodyMaterial = CreateMaterial("HunterArmor", new Color(0.16f, 0.39f, 0.62f));
                Material clothMaterial = CreateMaterial("HunterCloth", new Color(0.10f, 0.14f, 0.20f));
                Material skinMaterial = CreateMaterial("HunterSkin", new Color(0.78f, 0.57f, 0.40f));
                Material weaponMaterial = CreateMaterial("WeaponSteel", new Color(0.70f, 0.76f, 0.82f));

                EditorUtility.DisplayProgressBar("MonsterHunt Phase 1", "Building procedural player prefab...", 0.45f);
                GameObject playerPrefab = CreatePlayerPrefab(bodyMaterial, clothMaterial, skinMaterial, weaponMaterial);

                EditorUtility.DisplayProgressBar("MonsterHunt Phase 1", "Building boot scene...", 0.60f);
                BuildBootScene(settings);

                EditorUtility.DisplayProgressBar("MonsterHunt Phase 1", "Building hunting scene and mobile controls...", 0.78f);
                BuildHuntingScene(settings, playerPrefab, groundMaterial, rockMaterial);

                EditorBuildSettings.scenes = new[]
                {
                    new EditorBuildSettingsScene(BootScenePath, true),
                    new EditorBuildSettingsScene(HuntingScenePath, true)
                };

                AssetDatabase.SaveAssets();
                AssetDatabase.Refresh();
                EditorSceneManager.OpenScene(BootScenePath);
                EditorUtility.DisplayDialog(
                    "MonsterHunt Phase 1 Ready",
                    "Phase 1 was generated successfully.\n\nPress Play from Boot.unity to test the offline installer, save system, mobile controls, and keyboard/mouse controls.",
                    "OK");
            }
            catch (Exception exception)
            {
                Debug.LogError("MonsterHunt Phase 1 generation failed:\n" + exception);
                EditorUtility.DisplayDialog("MonsterHunt Phase 1 Failed", exception.Message, "OK");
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

        private static GameObject CreatePlayerPrefab(Material bodyMaterial, Material clothMaterial, Material skinMaterial, Material weaponMaterial)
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

            CreateVisualPrimitive(PrimitiveType.Cube, "Blade", weaponPivot.transform, new Vector3(0f, 0.52f, 0f), new Vector3(0.09f, 0.86f, 0.12f), weaponMaterial);
            CreateVisualPrimitive(PrimitiveType.Cube, "Guard", weaponPivot.transform, new Vector3(0f, 0.08f, 0f), new Vector3(0.34f, 0.06f, 0.14f), weaponMaterial);
            CreateVisualPrimitive(PrimitiveType.Cube, "Grip", weaponPivot.transform, new Vector3(0f, -0.15f, 0f), new Vector3(0.07f, 0.28f, 0.07f), clothMaterial);

            SetReference(motor, "inputRouter", inputRouter);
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
            SetReference(persistence, "motor", motor);

            GameObject prefab = PrefabUtility.SaveAsPrefabAsset(root, PlayerPrefabPath);
            UnityEngine.Object.DestroyImmediate(root);
            return prefab;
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

        private static void BuildHuntingScene(PhaseOneSettings settings, GameObject playerPrefab, Material groundMaterial, Material rockMaterial)
        {
            Scene scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            CreateCamera("MainCamera", new Color(0.48f, 0.65f, 0.82f), true);
            CreateDirectionalLight();
            CreateEventSystem();
            CreateHuntingEnvironment(groundMaterial, rockMaterial);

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
            SetReference(motor, "settings", settings);
            SetString(persistence, "contentVersion", settings.expectedContentVersion);

            GameObject cameraObject = GameObject.Find("MainCamera");
            SimpleFollowCamera followCamera = cameraObject.AddComponent<SimpleFollowCamera>();
            SetReference(followCamera, "target", player.transform);
            SetReference(followCamera, "settings", settings);
            SetReference(motor, "movementCamera", cameraObject.transform);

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
            SetRect(controlsHint.rectTransform, new Vector2(1f, 1f), new Vector2(1f, 1f), new Vector2(1f, 1f), new Vector2(880f, 74f), new Vector2(-22f, -22f));

            FloatingJoystick joystick = CreateFloatingJoystick(uiRoot);
            TouchActionButton lightButton = CreateTouchButton("LightAttackButton", "LIGHT", uiRoot, new Vector2(1f, 0f), new Vector2(-145f, 145f), 176f, new Color(0.18f, 0.42f, 0.70f, 0.92f));
            TouchActionButton heavyButton = CreateTouchButton("HeavyAttackButton", "HEAVY", uiRoot, new Vector2(1f, 0f), new Vector2(-345f, 135f), 138f, new Color(0.64f, 0.28f, 0.16f, 0.92f));
            TouchActionButton dodgeButton = CreateTouchButton("DodgeButton", "DODGE", uiRoot, new Vector2(1f, 0f), new Vector2(-150f, 345f), 138f, new Color(0.18f, 0.52f, 0.36f, 0.92f));
            TouchActionButton lockButton = CreateTouchButton("LockOnButton", "LOCK", uiRoot, new Vector2(1f, 0f), new Vector2(-365f, 335f), 116f, new Color(0.44f, 0.32f, 0.64f, 0.92f));
            TouchActionButton itemButton = CreateTouchButton("UseItemButton", "ITEM", uiRoot, new Vector2(1f, 0f), new Vector2(-545f, 135f), 116f, new Color(0.58f, 0.48f, 0.17f, 0.92f));
            TouchActionButton buildButton = CreateTouchButton("BuildInteractButton", "BUILD", uiRoot, new Vector2(1f, 0f), new Vector2(-550f, 325f), 126f, new Color(0.26f, 0.47f, 0.52f, 0.92f));

            SetReference(inputRouter, "movementJoystick", joystick);
            SetReference(inputRouter, "lightAttackButton", lightButton);
            SetReference(inputRouter, "heavyAttackButton", heavyButton);
            SetReference(inputRouter, "dodgeButton", dodgeButton);
            SetReference(inputRouter, "lockOnButton", lockButton);
            SetReference(inputRouter, "useItemButton", itemButton);
            SetReference(inputRouter, "buildInteractButton", buildButton);

            PhaseOneHUD hud = new GameObject("PhaseOneHUD").AddComponent<PhaseOneHUD>();
            SetReference(hud, "inputRouter", inputRouter);
            SetReference(hud, "saveStatusText", saveStatus);
            SetReference(hud, "contentStatusText", contentStatus);
            SetReference(hud, "actionStatusText", actionStatus);
            SetReference(hud, "controlsHintText", controlsHint);

            EditorSceneManager.MarkSceneDirty(scene);
            EditorSceneManager.SaveScene(scene, HuntingScenePath);
        }

        private static void CreateHuntingEnvironment(Material groundMaterial, Material rockMaterial)
        {
            GameObject ground = GameObject.CreatePrimitive(PrimitiveType.Plane);
            ground.name = "HuntingGround";
            ground.transform.position = Vector3.zero;
            ground.transform.localScale = new Vector3(6f, 1f, 6f);
            ground.GetComponent<MeshRenderer>().sharedMaterial = groundMaterial;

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
            }

            CreateBoundary("NorthBoundary", new Vector3(0f, 1f, 29.5f), new Vector3(60f, 2f, 1f), rockMaterial);
            CreateBoundary("SouthBoundary", new Vector3(0f, 1f, -29.5f), new Vector3(60f, 2f, 1f), rockMaterial);
            CreateBoundary("EastBoundary", new Vector3(29.5f, 1f, 0f), new Vector3(1f, 2f, 60f), rockMaterial);
            CreateBoundary("WestBoundary", new Vector3(-29.5f, 1f, 0f), new Vector3(1f, 2f, 60f), rockMaterial);
        }

        private static void CreateBoundary(string name, Vector3 position, Vector3 scale, Material material)
        {
            GameObject boundary = GameObject.CreatePrimitive(PrimitiveType.Cube);
            boundary.name = name;
            boundary.transform.position = position;
            boundary.transform.localScale = scale;
            boundary.GetComponent<MeshRenderer>().sharedMaterial = material;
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