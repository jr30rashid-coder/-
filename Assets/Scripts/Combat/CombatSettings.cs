using UnityEngine;

namespace MonsterHunt.Combat
{
    [CreateAssetMenu(fileName = "CombatSettings", menuName = "MonsterHunt/Combat Settings")]
    public sealed class CombatSettings : ScriptableObject
    {
        [Header("Dodge")]
        [Min(0.1f)] public float dodgeDuration = 0.55f;
        [Min(0.1f)] public float dodgeSpeed = 10f;
        [Min(0f)] public float dodgeStaminaCost = 25f;
        [Min(0f)] public float dodgeIFrameStart = 0.05f;
        [Min(0f)] public float dodgeIFrameDuration = 0.30f;

        [Header("Lock-On")]
        [Min(1f)] public float lockOnMaxDistance = 20f;
        [Min(1f)] public float lockOnBreakDistance = 28f;

        [Header("Hit Detection")]
        public LayerMask hitboxLayers = 1;
        [Range(0f, 1f)] public float hitStopTimeScale = 0.05f;
        [Min(0f)] public float maximumHitStop = 0.15f;

        [Header("Camera Feedback")]
        public LayerMask cameraCollisionLayers = 1;
        [Min(0f)] public float cameraShakeDecay = 1.6f;
        [Min(0f)] public float cameraShakeAmplitude = 0.35f;

        [Header("Damage Numbers")]
        [Min(0.1f)] public float damageNumberLifetime = 0.85f;
        [Min(0f)] public float damageNumberRiseSpeed = 1.4f;
    }
}