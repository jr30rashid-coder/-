using System;
using UnityEngine;
using MonsterHunt.Core;
using MonsterHunt.Player;

namespace MonsterHunt.Combat
{
    public sealed class PlayerCombatStats : MonoBehaviour, IDamageReceiver
    {
        [SerializeField] private PlayerInputRouter inputRouter;
        [SerializeField] private PlayerMotor motor;
        [SerializeField] private Transform respawnPoint;
        [SerializeField, Min(1f)] private float maxHealth = 100f;
        [SerializeField, Min(1f)] private float maxStamina = 100f;
        [SerializeField, Min(0f)] private float staminaRegenPerSecond = 28f;
        [SerializeField, Min(0f)] private float staminaRegenDelay = 0.55f;
        [SerializeField, Min(0f)] private float respawnDelay = 2f;

        private OfflineDataManager dataManager;
        private float currentHealth;
        private float currentStamina;
        private float nextStaminaRegenTime;
        private float respawnAt;
        private bool invulnerable;
        private bool dead;
        private bool waitingForRespawn;
        private Vector3 initialPosition;
        private Quaternion initialRotation;

        public event Action StatsChanged;
        public event Action<float> StaminaDenied;
        public event Action<DamageInfo> Damaged;
        public event Action Died;
        public event Action Respawned;

        public float MaxHealth => maxHealth;
        public float CurrentHealth => currentHealth;
        public float NormalizedHealth => maxHealth > 0f ? Mathf.Clamp01(currentHealth / maxHealth) : 0f;
        public float MaxStamina => maxStamina;
        public float CurrentStamina => currentStamina;
        public float NormalizedStamina => maxStamina > 0f ? Mathf.Clamp01(currentStamina / maxStamina) : 0f;
        public bool IsInvulnerable => invulnerable;
        public bool IsDead => dead;

        private void Awake()
        {
            currentHealth = maxHealth;
            currentStamina = maxStamina;
            initialPosition = transform.position;
            initialRotation = transform.rotation;
        }

        private void OnEnable()
        {
            dataManager = OfflineDataManager.Instance;
            dataManager.BeforeSave += CaptureSaveState;
            dataManager.DataLoaded += HandleDataLoaded;
        }

        private void Start()
        {
            RestoreFromSave();
        }

        private void OnDisable()
        {
            if (dataManager != null)
            {
                dataManager.BeforeSave -= CaptureSaveState;
                dataManager.DataLoaded -= HandleDataLoaded;
            }
        }

        private void Update()
        {
            if (waitingForRespawn && Time.time >= respawnAt)
            {
                Respawn();
            }

            if (dead || currentStamina >= maxStamina || Time.time < nextStaminaRegenTime)
            {
                return;
            }

            currentStamina = Mathf.Min(maxStamina, currentStamina + staminaRegenPerSecond * Time.deltaTime);
            StatsChanged?.Invoke();
        }

        public bool TryConsumeStamina(float amount)
        {
            amount = Mathf.Max(0f, amount);
            if (dead || currentStamina + 0.001f < amount)
            {
                StaminaDenied?.Invoke(amount);
                return false;
            }

            currentStamina = Mathf.Max(0f, currentStamina - amount);
            nextStaminaRegenTime = Time.time + staminaRegenDelay;
            StatsChanged?.Invoke();
            return true;
        }

        public void BlockStaminaRegen(float seconds)
        {
            nextStaminaRegenTime = Mathf.Max(nextStaminaRegenTime, Time.time + Mathf.Max(0f, seconds));
        }

        public void SetInvulnerable(bool value)
        {
            invulnerable = value;
        }

        public bool ReceiveDamage(DamageInfo damage)
        {
            if (dead || invulnerable)
            {
                return false;
            }

            currentHealth = Mathf.Max(0f, currentHealth - Mathf.Max(0f, damage.amount));
            nextStaminaRegenTime = Time.time + staminaRegenDelay;
            Damaged?.Invoke(damage);
            StatsChanged?.Invoke();

            if (currentHealth <= 0f)
            {
                Die();
            }

            return true;
        }

        private void Die()
        {
            dead = true;
            waitingForRespawn = true;
            respawnAt = Time.time + respawnDelay;
            invulnerable = true;
            if (inputRouter != null)
            {
                inputRouter.SetInputEnabled(false);
            }

            Died?.Invoke();
        }

        private void Respawn()
        {
            dead = false;
            waitingForRespawn = false;
            invulnerable = false;
            currentHealth = maxHealth;
            currentStamina = maxStamina;

            Vector3 position = respawnPoint != null ? respawnPoint.position : initialPosition;
            Quaternion rotation = respawnPoint != null ? respawnPoint.rotation : initialRotation;
            if (motor != null)
            {
                motor.Teleport(position, rotation);
            }
            else
            {
                transform.SetPositionAndRotation(position, rotation);
            }

            if (inputRouter != null)
            {
                inputRouter.SetInputEnabled(true);
            }

            StatsChanged?.Invoke();
            Respawned?.Invoke();
        }

        private void HandleDataLoaded()
        {
            RestoreFromSave();
        }

        private void RestoreFromSave()
        {
            if (dataManager == null || dataManager.Data == null || dataManager.Data.player == null)
            {
                return;
            }

            PlayerSaveData saved = dataManager.Data.player;
            maxHealth = Mathf.Max(1f, saved.maxHealth);
            maxStamina = Mathf.Max(1f, saved.maxStamina);
            currentHealth = Mathf.Clamp(saved.currentHealth, 0f, maxHealth);
            currentStamina = Mathf.Clamp(saved.currentStamina, 0f, maxStamina);
            if (currentHealth <= 0f)
            {
                currentHealth = maxHealth;
            }

            StatsChanged?.Invoke();
        }

        private void CaptureSaveState(SaveGameData data)
        {
            if (data == null || data.player == null)
            {
                return;
            }

            data.player.maxHealth = Mathf.RoundToInt(maxHealth);
            data.player.currentHealth = Mathf.RoundToInt(currentHealth);
            data.player.maxStamina = maxStamina;
            data.player.currentStamina = currentStamina;
        }
    }
}