using UnityEngine;

namespace MonsterHunt.Combat
{
    public sealed class HitStopController : MonoBehaviour
    {
        private static HitStopController instance;

        [SerializeField] private CombatSettings settings;

        private bool active;
        private float remaining;
        private float restoreTimeScale = 1f;
        private float restoreFixedDeltaTime = 0.02f;

        public static HitStopController Instance => instance;

        private void Awake()
        {
            if (instance != null && instance != this)
            {
                Destroy(this);
                return;
            }

            instance = this;
        }

        private void OnDestroy()
        {
            if (instance == this)
            {
                if (active)
                {
                    RestoreTime();
                }

                instance = null;
            }
        }

        private void OnDisable()
        {
            if (active)
            {
                RestoreTime();
            }
        }

        private void Update()
        {
            if (!active)
            {
                return;
            }

            remaining -= Time.unscaledDeltaTime;
            if (remaining <= 0f)
            {
                RestoreTime();
            }
        }

        public void Configure(CombatSettings combatSettings)
        {
            settings = combatSettings;
        }

        public void Request(float duration)
        {
            if (duration <= 0f)
            {
                return;
            }

            float maximum = settings != null ? settings.maximumHitStop : 0.15f;
            duration = Mathf.Min(duration, maximum);

            if (active)
            {
                remaining = Mathf.Max(remaining, duration);
                return;
            }

            active = true;
            remaining = duration;
            restoreTimeScale = Time.timeScale;
            restoreFixedDeltaTime = Time.fixedDeltaTime;
            float scale = settings != null ? settings.hitStopTimeScale : 0.05f;
            Time.timeScale = Mathf.Clamp(scale, 0.01f, 1f);
            Time.fixedDeltaTime = restoreFixedDeltaTime * Time.timeScale;
        }

        private void RestoreTime()
        {
            active = false;
            remaining = 0f;
            Time.timeScale = restoreTimeScale;
            Time.fixedDeltaTime = restoreFixedDeltaTime;
        }
    }
}