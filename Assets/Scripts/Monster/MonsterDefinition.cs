using System;
using UnityEngine;

namespace MonsterHunt.Monster
{
    public enum MonsterAttackType
    {
        Bite,
        TailSwipe,
        Charge,
        LeapSlam
    }

    [Serializable]
    public sealed class MonsterAttackDefinition
    {
        public string label = "Attack";
        public MonsterAttackType type;
        [Min(0f)] public float minRange = 0f;
        [Min(0.1f)] public float maxRange = 3f;
        [Min(0f)] public float cooldown = 3f;
        [Min(0.05f)] public float windup = 0.6f;
        [Min(0.05f)] public float activeDuration = 0.25f;
        [Min(0.05f)] public float recovery = 0.6f;
        [Min(0f)] public float damage = 20f;
        [Min(0.1f)] public float radius = 2f;
        [Range(10f, 360f)] public float arc = 90f;
        [Min(0f)] public float moveDistance = 0f;
        [Min(0f)] public float moveSpeed = 0f;
        [Min(0f)] public float leapHeight = 3f;
        [Min(0f)] public float cameraShake = 0.4f;
        public Color telegraphColor = new Color(1f, 0.25f, 0.1f, 0.45f);
    }

    [CreateAssetMenu(fileName = "MonsterDefinition", menuName = "MonsterHunt/Monster Definition")]
    public sealed class MonsterDefinition : ScriptableObject
    {
        public string monsterId = "monster";
        public string displayName = "Monster";
        [Min(1f)] public float maxHealth = 1400f;
        [Min(0.1f)] public float patrolSpeed = 1.6f;
        [Min(0.1f)] public float chaseSpeed = 3.6f;
        [Min(0.1f)] public float enragedSpeedMultiplier = 1.35f;
        [Min(0.1f)] public float turnSharpness = 8f;
        [Min(1f)] public float sightRange = 18f;
        [Range(0f, 360f)] public float sightAngle = 220f;
        [Min(0f)] public float aggroRange = 12f;
        [Min(0f)] public float attackDecisionInterval = 0.35f;
        [Min(0f)] public float globalAttackCooldown = 1.1f;
        [Range(0f, 1f)] public float enrageHealthFraction = 0.55f;
        [Range(0f, 1f)] public float limpHealthFraction = 0.20f;
        [Min(0f)] public float limpDuration = 6f;
        [Min(0f)] public float staggerDuration = 1.4f;
        [Min(0f)] public float roarDuration = 1.3f;
        [Min(0f)] public float patrolRadius = 8f;
        [Min(0f)] public float patrolWaitTime = 1.5f;
        public MonsterAttackDefinition[] attacks = Array.Empty<MonsterAttackDefinition>();
    }
}