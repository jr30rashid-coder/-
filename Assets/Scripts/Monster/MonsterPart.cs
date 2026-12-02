using System;
using UnityEngine;
using MonsterHunt.Combat;

namespace MonsterHunt.Monster
{
    public sealed class MonsterPart : MonoBehaviour, IDamageReceiver
    {
        [SerializeField] private string partName = "Part";
        [SerializeField] private BodyPart bodyPart = BodyPart.Head;
        [SerializeField, Min(1f)] private float maxPartHealth = 250f;
        [SerializeField, Min(0f)] private float breakStaggerDuration = 1.6f;
        [SerializeField] private CombatTarget combatTarget;
        [SerializeField] private MonsterController monster;
        [SerializeField] private Transform lootSpawnPoint;
        [SerializeField, Min(0f)] private float lootScatterRadius = 1.2f;
        [SerializeField] private LootDrop[] lootDrops = Array.Empty<LootDrop>();
        [SerializeField] private Renderer[] partRenderers = Array.Empty<Renderer>();
        [SerializeField] private Material brokenMaterial;
        [SerializeField] private Vector3 brokenLocalScale = Vector3.one;
        [SerializeField] private bool hideWhenBroken;

        private float currentHealth;
        private bool broken;
        private Vector3[] originalScales = Array.Empty<Vector3>();
        private Material[][] originalMaterials = Array.Empty<Material[]>();

        public event Action<MonsterPart> Broken;

        public string PartName => partName;
        public BodyPart BodyPart => bodyPart;
        public bool IsBroken => broken;
        public float NormalizedHealth => maxPartHealth > 0f ? Mathf.Clamp01(currentHealth / maxPartHealth) : 0f;
        public float CurrentHealth => currentHealth;
        public float MaxHealth => maxPartHealth;

        private void Awake()
        {
            currentHealth = maxPartHealth;
            CacheVisuals();
        }

        public bool ReceiveDamage(DamageInfo damage)
        {
            if (combatTarget != null && combatTarget.IsDefeated)
            {
                return false;
            }

            if (!broken)
            {
                currentHealth = Mathf.Max(0f, currentHealth - Mathf.Max(0f, damage.amount));
                if (currentHealth <= 0f)
                {
                    Break();
                }
            }

            if (combatTarget != null)
            {
                return combatTarget.ReceiveDamage(damage);
            }

            return true;
        }

        public void ResetPart()
        {
            broken = false;
            currentHealth = maxPartHealth;
            RestoreVisuals();
        }

        private void Break()
        {
            broken = true;
            ApplyBrokenVisuals();
            SpawnLoot();
            Broken?.Invoke(this);
            if (monster != null)
            {
                monster.OnPartBroken(this, breakStaggerDuration);
            }
        }

        private void CacheVisuals()
        {
            originalScales = new Vector3[partRenderers.Length];
            originalMaterials = new Material[partRenderers.Length][];
            for (int i = 0; i < partRenderers.Length; i++)
            {
                if (partRenderers[i] == null)
                {
                    continue;
                }

                originalScales[i] = partRenderers[i].transform.localScale;
                originalMaterials[i] = partRenderers[i].sharedMaterials;
            }
        }

        private void ApplyBrokenVisuals()
        {
            for (int i = 0; i < partRenderers.Length; i++)
            {
                if (partRenderers[i] == null)
                {
                    continue;
                }

                if (brokenMaterial != null)
                {
                    Material[] materials = partRenderers[i].sharedMaterials;
                    for (int m = 0; m < materials.Length; m++)
                    {
                        materials[m] = brokenMaterial;
                    }

                    partRenderers[i].sharedMaterials = materials;
                }

                if (hideWhenBroken)
                {
                    partRenderers[i].gameObject.SetActive(false);
                }
                else if (brokenLocalScale != Vector3.zero)
                {
                    partRenderers[i].transform.localScale = Vector3.Scale(originalScales[i], brokenLocalScale);
                }
            }
        }

        private void RestoreVisuals()
        {
            for (int i = 0; i < partRenderers.Length; i++)
            {
                if (partRenderers[i] == null)
                {
                    continue;
                }

                partRenderers[i].gameObject.SetActive(true);
                if (i < originalScales.Length)
                {
                    partRenderers[i].transform.localScale = originalScales[i];
                }

                if (i < originalMaterials.Length && originalMaterials[i] != null)
                {
                    partRenderers[i].sharedMaterials = originalMaterials[i];
                }
            }
        }

        private void SpawnLoot()
        {
            Vector3 origin = lootSpawnPoint != null ? lootSpawnPoint.position : transform.position;
            origin.y = monster != null ? monster.transform.position.y : transform.position.y;
            for (int i = 0; i < lootDrops.Length; i++)
            {
                LootDrop drop = lootDrops[i];
                if (drop.quantity <= 0)
                {
                    drop.quantity = 1;
                }

                Vector2 scatter = UnityEngine.Random.insideUnitCircle * lootScatterRadius;
                Vector3 position = origin + new Vector3(scatter.x, 0.4f + i * 0.15f, scatter.y);
                LootPickup.Spawn(position, drop);
            }
        }
    }
}