using UnityEngine;

namespace MonsterHunt.Core
{
    [CreateAssetMenu(fileName = "PhaseOneSettings", menuName = "MonsterHunt/Phase One Settings")]
    public sealed class PhaseOneSettings : ScriptableObject
    {
        [Header("Player Movement")]
        [Min(0.1f)] public float maxMoveSpeed = 6f;
        [Min(0.1f)] public float acceleration = 20f;
        [Min(0.1f)] public float deceleration = 26f;
        [Min(0.1f)] public float rotationSharpness = 14f;
        [Min(0.1f)] public float gravity = 28f;
        [Min(0f)] public float groundedVerticalForce = 2f;

        [Header("Phase 1 Camera")]
        public Vector3 cameraOffset = new Vector3(0f, 5.2f, -7.5f);
        [Min(0.01f)] public float cameraSmoothTime = 0.12f;
        [Min(0f)] public float cameraLookHeight = 1.25f;

        [Header("Offline Systems")]
        [Min(5f)] public float autoSaveIntervalSeconds = 30f;
        public string huntingSceneName = "Hunting";
        public string expectedContentVersion = "1.0.0";
    }
}