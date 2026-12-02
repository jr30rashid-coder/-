using System;
using System.Collections.Generic;
using UnityEngine;

namespace MonsterHunt.Core
{
    [Serializable]
    public sealed class SaveGameData
    {
        public int schemaVersion = 1;
        public int revision;
        public string createdUtc;
        public string updatedUtc;
        public double totalPlaySeconds;
        public string installedContentVersion = string.Empty;
        public PlayerSaveData player = new PlayerSaveData();
        public PlayerSettingsSaveData settings = new PlayerSettingsSaveData();
        public List<InventoryStackSaveData> inventory = new List<InventoryStackSaveData>();
        public List<string> worldFlags = new List<string>();
    }

    [Serializable]
    public sealed class PlayerSaveData
    {
        public bool hasSavedTransform;
        public Vector3 position;
        public Vector3 eulerAngles;
        public int currentHealth = 100;
        public int maxHealth = 100;
        public float currentStamina = 100f;
        public float maxStamina = 100f;
    }

    [Serializable]
    public sealed class PlayerSettingsSaveData
    {
        [Range(30, 60)] public int targetFrameRate = 60;
        [Range(0f, 1f)] public float masterVolume = 1f;
        public bool leftHandedControls;
    }

    [Serializable]
    public sealed class InventoryStackSaveData
    {
        public string itemId = string.Empty;
        public int quantity;
    }

    [Serializable]
    public sealed class SaveEnvelope
    {
        public int schemaVersion;
        public string sha256;
        public string payload;
    }
}