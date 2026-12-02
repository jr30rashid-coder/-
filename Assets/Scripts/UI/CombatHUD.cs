using UnityEngine;
using UnityEngine.UI;
using MonsterHunt.Combat;

namespace MonsterHunt.UI
{
    public sealed class CombatHUD : MonoBehaviour
    {
        [SerializeField] private PlayerCombatStats stats;
        [SerializeField] private PlayerCombatController combat;
        [SerializeField] private WeaponSwitcher weaponSwitcher;
        [SerializeField] private LockOnController lockOn;
        [SerializeField] private Slider healthSlider;
        [SerializeField] private Slider staminaSlider;
        [SerializeField] private Slider targetHealthSlider;
        [SerializeField] private Text healthText;
        [SerializeField] private Text staminaText;
        [SerializeField] private Text weaponText;
        [SerializeField] private Text lockOnText;
        [SerializeField] private Text combatStateText;
        [SerializeField] private Text targetNameText;
        [SerializeField] private Text messageText;
        [SerializeField] private GameObject targetPanel;

        private float messageClearTime;

        private void Start()
        {
            if (stats != null)
            {
                stats.StatsChanged += RefreshBars;
                stats.StaminaDenied += HandleStaminaDenied;
                stats.Damaged += HandleDamaged;
                stats.Died += HandleDied;
                stats.Respawned += HandleRespawned;
            }

            if (weaponSwitcher != null)
            {
                weaponSwitcher.WeaponChanged += HandleWeaponChanged;
                HandleWeaponChanged(weaponSwitcher.CurrentWeapon);
            }

            if (lockOn != null)
            {
                lockOn.LockChanged += HandleLockChanged;
            }

            RefreshBars();
            HandleLockChanged();
        }

        private void OnDestroy()
        {
            if (stats != null)
            {
                stats.StatsChanged -= RefreshBars;
                stats.StaminaDenied -= HandleStaminaDenied;
                stats.Damaged -= HandleDamaged;
                stats.Died -= HandleDied;
                stats.Respawned -= HandleRespawned;
            }

            if (weaponSwitcher != null)
            {
                weaponSwitcher.WeaponChanged -= HandleWeaponChanged;
            }

            if (lockOn != null)
            {
                lockOn.LockChanged -= HandleLockChanged;
            }
        }

        private void Update()
        {
            RefreshBars();

            if (weaponText != null && weaponSwitcher != null && weaponSwitcher.CurrentWeapon != null)
            {
                weaponText.text = "Weapon: " + weaponSwitcher.CurrentWeapon.displayName + "  [Q / SWAP]";
            }

            if (combatStateText != null && combat != null)
            {
                if (combat.IsAttacking)
                {
                    combatStateText.text = combat.CurrentAttackLabel + "  x" + (combat.CurrentComboIndex + 1);
                }
                else if (combat.IsDodging)
                {
                    combatStateText.text = stats != null && stats.IsInvulnerable ? "Dodge - INVULNERABLE" : "Dodge";
                }
                else
                {
                    combatStateText.text = "Ready";
                }
            }

            if (lockOnText != null)
            {
                lockOnText.text = lockOn != null && lockOn.IsLocked && lockOn.CurrentTarget != null
                    ? "LOCK: " + lockOn.CurrentTarget.DisplayName + " / " + lockOn.CurrentPart
                    : "LOCK: Off  [Tab / LOCK]";
            }

            RefreshTargetPanel();

            if (messageText != null && !string.IsNullOrEmpty(messageText.text) && Time.time >= messageClearTime)
            {
                messageText.text = string.Empty;
            }
        }

        private void RefreshBars()
        {
            if (stats == null)
            {
                return;
            }

            if (healthSlider != null)
            {
                healthSlider.value = stats.NormalizedHealth;
            }

            if (staminaSlider != null)
            {
                staminaSlider.value = stats.NormalizedStamina;
            }

            if (healthText != null)
            {
                healthText.text = "HP " + Mathf.CeilToInt(stats.CurrentHealth) + " / " + Mathf.CeilToInt(stats.MaxHealth);
            }

            if (staminaText != null)
            {
                staminaText.text = "ST " + Mathf.CeilToInt(stats.CurrentStamina) + " / " + Mathf.CeilToInt(stats.MaxStamina);
            }
        }

        private void RefreshTargetPanel()
        {
            CombatTarget target = lockOn != null && lockOn.CurrentTarget != null ? lockOn.CurrentTarget.CombatTarget : null;
            bool visible = target != null && !target.IsDefeated;
            if (targetPanel != null && targetPanel.activeSelf != visible)
            {
                targetPanel.SetActive(visible);
            }

            if (!visible)
            {
                return;
            }

            if (targetNameText != null)
            {
                targetNameText.text = target.DisplayName;
            }

            if (targetHealthSlider != null)
            {
                targetHealthSlider.value = target.NormalizedHealth;
            }
        }

        private void HandleWeaponChanged(WeaponDefinition weapon)
        {
            if (weaponText != null && weapon != null)
            {
                weaponText.text = "Weapon: " + weapon.displayName + "  [Q / SWAP]";
            }
        }

        private void HandleLockChanged()
        {
            RefreshTargetPanel();
        }

        private void HandleStaminaDenied(float required)
        {
            ShowMessage("Not enough stamina (" + Mathf.CeilToInt(required) + " required)");
        }

        private void HandleDamaged(DamageInfo damage)
        {
            ShowMessage("Hit for " + Mathf.CeilToInt(damage.amount) + " damage");
        }

        private void HandleDied()
        {
            ShowMessage("Defeated - respawning...");
        }

        private void HandleRespawned()
        {
            ShowMessage("Back in the fight");
        }

        private void ShowMessage(string message)
        {
            if (messageText == null)
            {
                return;
            }

            messageText.text = message;
            messageClearTime = Time.time + 2.5f;
        }

        public void NotifyLoot(string itemName, int quantity)
        {
            ShowMessage("Loot acquired: " + itemName + " x" + Mathf.Max(1, quantity));
        }

        public void NotifyEvent(string message)
        {
            ShowMessage(message);
        }
    }
}