using UnityEngine;
using UnityEngine.UI;
using MonsterHunt.Combat;
using MonsterHunt.Monster;
using MonsterHunt.Player;

namespace MonsterHunt.UI
{
    public sealed class BossMonsterHUD : MonoBehaviour
    {
        [SerializeField] private MonsterController monster;
        [SerializeField] private CombatTarget target;
        [SerializeField] private MonsterPart headPart;
        [SerializeField] private MonsterPart tailPart;
        [SerializeField] private GameObject panel;
        [SerializeField] private Slider healthSlider;
        [SerializeField] private Slider headHealthSlider;
        [SerializeField] private Slider tailHealthSlider;
        [SerializeField] private Text monsterNameText;
        [SerializeField] private Text stateText;
        [SerializeField] private Text headPartText;
        [SerializeField] private Text tailPartText;
        [SerializeField] private Text announcementText;
        [SerializeField, Min(5f)] private float visibilityDistance = 34f;

        private Transform player;
        private float announcementClearTime;

        private void Start()
        {
            if (monster != null)
            {
                monster.StateChanged += HandleStateChanged;
            }

            if (target != null)
            {
                target.HealthChanged += HandleHealthChanged;
                target.Defeated += HandleDefeated;
                target.Respawned += HandleRespawned;
            }

            if (headPart != null)
            {
                headPart.Broken += HandlePartBroken;
            }

            if (tailPart != null)
            {
                tailPart.Broken += HandlePartBroken;
            }

            Refresh();
        }

        private void OnDestroy()
        {
            if (monster != null)
            {
                monster.StateChanged -= HandleStateChanged;
            }

            if (target != null)
            {
                target.HealthChanged -= HandleHealthChanged;
                target.Defeated -= HandleDefeated;
                target.Respawned -= HandleRespawned;
            }

            if (headPart != null)
            {
                headPart.Broken -= HandlePartBroken;
            }

            if (tailPart != null)
            {
                tailPart.Broken -= HandlePartBroken;
            }
        }

        private void Update()
        {
            Refresh();
            if (announcementText != null && !string.IsNullOrEmpty(announcementText.text) && Time.time >= announcementClearTime)
            {
                announcementText.text = string.Empty;
            }
        }

        public void ShowAnnouncement(string message, float duration = 3f)
        {
            if (announcementText == null)
            {
                return;
            }

            announcementText.text = message;
            announcementClearTime = Time.time + Mathf.Max(0.5f, duration);
        }

        private void Refresh()
        {
            if (target == null || monster == null)
            {
                return;
            }

            bool visible = !target.IsDefeated && IsPlayerNear();
            if (panel != null && panel.activeSelf != visible)
            {
                panel.SetActive(visible);
            }

            if (healthSlider != null)
            {
                healthSlider.value = target.NormalizedHealth;
            }

            if (headHealthSlider != null && headPart != null)
            {
                headHealthSlider.value = headPart.NormalizedHealth;
            }

            if (tailHealthSlider != null && tailPart != null)
            {
                tailHealthSlider.value = tailPart.NormalizedHealth;
            }

            if (monsterNameText != null)
            {
                string suffix = monster.IsEnraged ? "  [ENRAGED]" : string.Empty;
                monsterNameText.text = target.DisplayName + suffix;
            }

            if (stateText != null)
            {
                if (monster.State == MonsterState.TelegraphedAttack && !string.IsNullOrEmpty(monster.CurrentAttackLabel))
                {
                    stateText.text = "ATTACK: " + monster.CurrentAttackLabel;
                }
                else
                {
                    stateText.text = "STATE: " + monster.State;
                }
            }

            if (headPartText != null && headPart != null)
            {
                headPartText.text = headPart.IsBroken
                    ? "HEAD: BROKEN"
                    : "HEAD: " + Mathf.CeilToInt(headPart.CurrentHealth) + " / " + Mathf.CeilToInt(headPart.MaxHealth);
            }

            if (tailPartText != null && tailPart != null)
            {
                tailPartText.text = tailPart.IsBroken
                    ? "TAIL: BROKEN"
                    : "TAIL: " + Mathf.CeilToInt(tailPart.CurrentHealth) + " / " + Mathf.CeilToInt(tailPart.MaxHealth);
            }
        }

        private bool IsPlayerNear()
        {
            if (monster.State != MonsterState.Patrol)
            {
                return true;
            }

            if (player == null)
            {
                PlayerMotor motor = FindObjectOfType<PlayerMotor>();
                if (motor != null)
                {
                    player = motor.transform;
                }
            }

            return player == null || Vector3.Distance(player.position, monster.transform.position) <= visibilityDistance;
        }

        private void HandleStateChanged(MonsterController controller)
        {
            Refresh();
        }

        private void HandleHealthChanged(CombatTarget changedTarget)
        {
            Refresh();
        }

        private void HandlePartBroken(MonsterPart part)
        {
            ShowAnnouncement(part.PartName + " broken! Bonus loot dropped.");
            Refresh();
        }

        private void HandleDefeated(CombatTarget defeatedTarget)
        {
            ShowAnnouncement(target.DisplayName + " defeated! Carve loot collected.", 4f);
            Refresh();
        }

        private void HandleRespawned(CombatTarget respawnedTarget)
        {
            ShowAnnouncement(target.DisplayName + " has returned to the hunting grounds.", 3f);
            Refresh();
        }
    }
}