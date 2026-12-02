using System;
using UnityEngine;

namespace MonsterHunt.Combat
{
    public sealed class CombatTarget : MonoBehaviour, IDamageReceiver
    {
        [SerializeField] private string displayName = "Training Monster";
        [SerializeField, Min(1f)] private float maxHealth = 600f;
        [SerializeField, Min(0f)] private float respawnDelay = 3f;
        [SerializeField] private bool respawnOnDefeat = true;
        [SerializeField] private CombatSettings settings;
        [SerializeField] private GameObject visualRoot;
        [SerializeField] private bool hideVisualOnDefeat = true;
        [SerializeField] private Hitbox[] hitboxes = Array.Empty<Hitbox>();
        [SerializeField] private Color damageNumberColor = new Color(1f, 0.88f, 0.35f);

        private float currentHealth;
        private bool defeated;
        private float respawnAt;
        private Vector3 visualBaseScale = Vector3.one;
        private float hitPulse;

        public event Action<CombatTarget> HealthChanged;
        public event Action<CombatTarget, DamageInfo> HitReceived;
        public event Action<CombatTarget> Defeated;
        public event Action<CombatTarget> Respawned;

        public string DisplayName => displayName;
        public float MaxHealth => maxHealth;
        public float CurrentHealth => currentHealth;
        public float NormalizedHealth => maxHealth > 0f ? Mathf.Clamp01(currentHealth / maxHealth) : 0f;
        public bool IsDefeated => defeated;

        private void Awake()
        {
            currentHealth = maxHealth;
            if (visualRoot != null)
            {
                visualBaseScale = visualRoot.transform.localScale;
            }
        }

        private void Update()
        {
            if (hitPulse > 0f && visualRoot != null)
            {
                hitPulse = Mathf.Max(0f, hitPulse - Time.deltaTime);
                float pulse = Mathf.Sin(hitPulse * 90f) * 0.035f * (hitPulse / 0.12f);
                visualRoot.transform.localScale = visualBaseScale * (1f + pulse);
                if (hitPulse <= 0f)
                {
                    visualRoot.transform.localScale = visualBaseScale;
                }
            }

            if (defeated && respawnOnDefeat && Time.time >= respawnAt)
            {
                Respawn();
            }
        }

        public bool ReceiveDamage(DamageInfo damage)
        {
            if (defeated)
            {
                return false;
            }

            currentHealth = Mathf.Max(0f, currentHealth - Mathf.Max(0f, damage.amount));
            hitPulse = 0.12f;
            DamageNumber.Spawn(damage.point + Vector3.up * 0.35f, damage.amount, damageNumberColor, settings);
            HitReceived?.Invoke(this, damage);
            HealthChanged?.Invoke(this);

            if (currentHealth <= 0f)
            {
                Defeat();
            }

            return true;
        }

        public void ResetTarget()
        {
            defeated = false;
            currentHealth = maxHealth;
            SetHitboxesEnabled(true);
            if (visualRoot != null)
            {
                visualRoot.SetActive(true);
                visualRoot.transform.localScale = visualBaseScale;
            }

            HealthChanged?.Invoke(this);
            Respawned?.Invoke(this);
        }

        private void Defeat()
        {
            defeated = true;
            respawnAt = Time.time + respawnDelay;
            SetHitboxesEnabled(false);
            if (visualRoot != null && hideVisualOnDefeat)
            {
                visualRoot.SetActive(false);
            }

            Defeated?.Invoke(this);
        }

        private void Respawn()
        {
            ResetTarget();
        }

        private void SetHitboxesEnabled(bool enabled)
        {
            for (int i = 0; i < hitboxes.Length; i++)
            {
                if (hitboxes[i] != null)
                {
                    hitboxes[i].SetColliderEnabled(enabled);
                }
            }
        }
    }
}