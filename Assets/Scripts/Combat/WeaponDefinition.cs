using System;
using UnityEngine;

namespace MonsterHunt.Combat
{
    public enum AttackKind
    {
        Light,
        Heavy
    }

    [Serializable]
    public sealed class AttackStep
    {
        public string label = "Attack";
        [Min(0.05f)] public float duration = 0.45f;
        [Min(0f)] public float damage = 20f;
        [Min(0f)] public float staminaCost = 10f;
        [Min(0.1f)] public float range = 2.2f;
        [Min(0f)] public float radius = 0.9f;
        [Range(10f, 360f)] public float hitArc = 100f;
        public float[] hitMoments = { 0.35f };
        [Range(0f, 1f)] public float comboWindowStart = 0.5f;
        [Min(0f)] public float lungeDistance = 0.4f;
        [Min(0f)] public float hitStopDuration = 0.05f;
        [Min(0f)] public float cameraShake = 0.25f;
        [Min(0f)] public float knockback = 1f;
    }

    [CreateAssetMenu(fileName = "Weapon", menuName = "MonsterHunt/Weapon Definition")]
    public sealed class WeaponDefinition : ScriptableObject
    {
        public string weaponId = "weapon";
        public string displayName = "Weapon";
        public Color themeColor = Color.white;
        [Min(0.1f)] public float damageMultiplier = 1f;
        [Range(0.5f, 1.5f)] public float moveSpeedMultiplier = 1f;
        public AttackStep[] lightCombo = Array.Empty<AttackStep>();
        public AttackStep[] heavyCombo = Array.Empty<AttackStep>();

        public AttackStep[] GetCombo(AttackKind kind)
        {
            return kind == AttackKind.Light ? lightCombo : heavyCombo;
        }
    }
}