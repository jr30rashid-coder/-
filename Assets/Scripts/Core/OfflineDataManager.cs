using System;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using UnityEngine;

namespace MonsterHunt.Core
{
    /// <summary>
    /// Owns the offline player profile. Saves are JSON documents protected by a
    /// SHA-256 integrity hash and written through a temporary file plus backup.
    /// </summary>
    public sealed class OfflineDataManager : MonoBehaviour
    {
        private const int CurrentSchemaVersion = 1;
        private const string SaveFolderName = "Saves";
        private const string SaveFileName = "profile.json";
        private const string BackupFileName = "profile.backup.json";
        private const string TemporaryFileName = "profile.tmp";

        private static OfflineDataManager instance;
        private PhaseOneSettings settings;
        private float secondsSinceSave;
        private bool isSaving;

        public static OfflineDataManager Instance
        {
            get
            {
                EnsureInstance();
                return instance;
            }
        }

        public SaveGameData Data { get; private set; }
        public string LastLoadStatus { get; private set; }
        public string LastSaveError { get; private set; }
        public DateTime LastSuccessfulSaveUtc { get; private set; }

        public event Action<SaveGameData> BeforeSave;
        public event Action DataLoaded;
        public event Action SaveCompleted;
        public event Action<string> SaveFailed;

        private string SaveDirectory => Path.Combine(Application.persistentDataPath, SaveFolderName);
        private string SavePath => Path.Combine(SaveDirectory, SaveFileName);
        private string BackupPath => Path.Combine(SaveDirectory, BackupFileName);
        private string TemporaryPath => Path.Combine(SaveDirectory, TemporaryFileName);

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.BeforeSceneLoad)]
        private static void InitializeBeforeSceneLoad()
        {
            EnsureInstance();
        }

        public static void EnsureInstance()
        {
            if (instance != null)
            {
                return;
            }

            OfflineDataManager existing = FindObjectOfType<OfflineDataManager>();
            if (existing != null)
            {
                instance = existing;
                return;
            }

            GameObject managerObject = new GameObject("[OfflineDataManager]");
            instance = managerObject.AddComponent<OfflineDataManager>();
        }

        private void Awake()
        {
            if (instance != null && instance != this)
            {
                Destroy(gameObject);
                return;
            }

            instance = this;
            DontDestroyOnLoad(gameObject);
            settings = Resources.Load<PhaseOneSettings>("PhaseOneSettings");
            Load();
        }

        private void Update()
        {
            if (Data == null)
            {
                return;
            }

            Data.totalPlaySeconds += Time.unscaledDeltaTime;
            secondsSinceSave += Time.unscaledDeltaTime;

            float interval = settings != null ? Mathf.Max(5f, settings.autoSaveIntervalSeconds) : 30f;
            if (secondsSinceSave >= interval)
            {
                Save();
            }
        }

        private void OnApplicationPause(bool pauseStatus)
        {
            if (pauseStatus)
            {
                Save();
            }
        }

        private void OnApplicationFocus(bool hasFocus)
        {
            if (!hasFocus)
            {
                Save();
            }
        }

        private void OnApplicationQuit()
        {
            Save();
        }

        public bool Save()
        {
            if (Data == null || isSaving)
            {
                return false;
            }

            isSaving = true;
            try
            {
                BeforeSave?.Invoke(Data);
                Data.updatedUtc = DateTime.UtcNow.ToString("o");
                Data.revision = Mathf.Max(0, Data.revision) + 1;

                string payload = JsonUtility.ToJson(Data);
                SaveEnvelope envelope = new SaveEnvelope
                {
                    schemaVersion = CurrentSchemaVersion,
                    sha256 = ComputeSha256(payload),
                    payload = payload
                };

                Directory.CreateDirectory(SaveDirectory);
                string json = JsonUtility.ToJson(envelope, true);
                File.WriteAllText(TemporaryPath, json, new UTF8Encoding(false));

                if (File.Exists(SavePath))
                {
                    File.Copy(SavePath, BackupPath, true);
                    File.Delete(SavePath);
                }

                File.Move(TemporaryPath, SavePath);
                LastSuccessfulSaveUtc = DateTime.UtcNow;
                LastSaveError = null;
                secondsSinceSave = 0f;
                SaveCompleted?.Invoke();
                return true;
            }
            catch (Exception exception)
            {
                LastSaveError = exception.Message;
                secondsSinceSave = 0f;
                Debug.LogError("Offline save failed: " + exception);
                SaveFailed?.Invoke(exception.Message);
                return false;
            }
            finally
            {
                isSaving = false;
            }
        }

        public void Load()
        {
            SaveGameData loadedData;
            string loadSource;

            if (TryReadSave(SavePath, out loadedData))
            {
                loadSource = "Loaded local profile";
            }
            else if (TryReadSave(BackupPath, out loadedData))
            {
                loadSource = "Recovered profile from backup";
                Debug.LogWarning("The primary save could not be read. The backup save was loaded.");
                try
                {
                    File.Copy(BackupPath, SavePath, true);
                }
                catch (Exception exception)
                {
                    Debug.LogWarning("Unable to restore the primary save from backup: " + exception.Message);
                }
            }
            else
            {
                loadedData = CreateNewSave();
                loadSource = "Created new offline profile";
            }

            Data = loadedData;
            EnsureDataIntegrity();
            LastLoadStatus = loadSource;
            ApplyDeviceSettings();
            secondsSinceSave = 0f;
            DataLoaded?.Invoke();

            if (loadSource == "Created new offline profile")
            {
                Save();
            }
        }

        public void ResetSave()
        {
            try
            {
                if (File.Exists(SavePath)) File.Delete(SavePath);
                if (File.Exists(BackupPath)) File.Delete(BackupPath);
                if (File.Exists(TemporaryPath)) File.Delete(TemporaryPath);
            }
            catch (Exception exception)
            {
                Debug.LogError("Unable to delete the old offline profile: " + exception);
            }

            Data = CreateNewSave();
            LastLoadStatus = "Created new offline profile";
            ApplyDeviceSettings();
            DataLoaded?.Invoke();
            Save();
        }

        private static SaveGameData CreateNewSave()
        {
            string now = DateTime.UtcNow.ToString("o");
            return new SaveGameData
            {
                schemaVersion = CurrentSchemaVersion,
                revision = 0,
                createdUtc = now,
                updatedUtc = now,
                player = new PlayerSaveData(),
                settings = new PlayerSettingsSaveData()
            };
        }

        private void EnsureDataIntegrity()
        {
            if (Data.schemaVersion <= 0)
            {
                Data.schemaVersion = CurrentSchemaVersion;
            }

            if (string.IsNullOrEmpty(Data.createdUtc))
            {
                Data.createdUtc = DateTime.UtcNow.ToString("o");
            }

            if (Data.player == null) Data.player = new PlayerSaveData();
            if (Data.settings == null) Data.settings = new PlayerSettingsSaveData();
            if (Data.inventory == null) Data.inventory = new System.Collections.Generic.List<InventoryStackSaveData>();
            if (Data.worldFlags == null) Data.worldFlags = new System.Collections.Generic.List<string>();

            Data.player.maxHealth = Mathf.Max(1, Data.player.maxHealth);
            Data.player.currentHealth = Mathf.Clamp(Data.player.currentHealth, 0, Data.player.maxHealth);
            Data.player.maxStamina = Mathf.Max(1f, Data.player.maxStamina);
            Data.player.currentStamina = Mathf.Clamp(Data.player.currentStamina, 0f, Data.player.maxStamina);
        }

        private static bool TryReadSave(string path, out SaveGameData data)
        {
            data = null;
            if (!File.Exists(path))
            {
                return false;
            }

            try
            {
                string json = File.ReadAllText(path);
                SaveEnvelope envelope = JsonUtility.FromJson<SaveEnvelope>(json);
                if (envelope == null || envelope.schemaVersion != CurrentSchemaVersion || string.IsNullOrEmpty(envelope.payload))
                {
                    return false;
                }

                string actualHash = ComputeSha256(envelope.payload);
                if (!string.Equals(actualHash, envelope.sha256, StringComparison.OrdinalIgnoreCase))
                {
                    Debug.LogWarning("Save integrity check failed for " + path);
                    return false;
                }

                data = JsonUtility.FromJson<SaveGameData>(envelope.payload);
                return data != null && data.schemaVersion == CurrentSchemaVersion;
            }
            catch (Exception exception)
            {
                Debug.LogWarning("Unable to read save file " + path + ": " + exception.Message);
                return false;
            }
        }

        private static void ApplyDeviceSettings()
        {
            if (instance == null || instance.Data == null || instance.Data.settings == null)
            {
                return;
            }

            int frameRate = instance.Data.settings.targetFrameRate == 30 ? 30 : 60;
            QualitySettings.vSyncCount = 0;
            Application.targetFrameRate = frameRate;
            AudioListener.volume = Mathf.Clamp01(instance.Data.settings.masterVolume);
        }

        private static string ComputeSha256(string value)
        {
            byte[] bytes = Encoding.UTF8.GetBytes(value);
            using (SHA256 sha256 = SHA256.Create())
            {
                byte[] hash = sha256.ComputeHash(bytes);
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