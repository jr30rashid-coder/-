using System;
using UnityEngine;
using MonsterHunt.Core;
using MonsterHunt.Player;
using MonsterHunt.UI;

namespace MonsterHunt.Monster
{
    [Serializable]
    public struct LootDrop
    {
        public string itemId;
        public string displayName;
        [Min(1)] public int quantity;
        public Color color;
    }

    public sealed class LootPickup : MonoBehaviour
    {
        [SerializeField, Min(0.2f)] private float pickupRadius = 1.5f;
        [SerializeField, Min(0f)] private float bobHeight = 0.2f;
        [SerializeField, Min(0f)] private float spinSpeed = 90f;

        private LootDrop drop;
        private Vector3 restingPosition;
        private float age;
        private PlayerMotor player;
        private CombatHUD hud;
        private bool collected;

        public static LootPickup Spawn(Vector3 position, LootDrop drop)
        {
            GameObject pickupObject = GameObject.CreatePrimitive(PrimitiveType.Sphere);
            pickupObject.name = "Loot_" + (string.IsNullOrEmpty(drop.itemId) ? "Item" : drop.itemId);
            pickupObject.transform.position = position;
            pickupObject.transform.localScale = Vector3.one * 0.38f;

            Collider collider = pickupObject.GetComponent<Collider>();
            if (collider != null)
            {
                UnityEngine.Object.Destroy(collider);
            }

            Shader shader = Shader.Find("Standard");
            Material material = new Material(shader);
            Color color = drop.color.a > 0f ? drop.color : new Color(0.95f, 0.75f, 0.20f);
            material.color = color;
            material.SetColor("_EmissionColor", color * 0.35f);
            material.EnableKeyword("_EMISSION");
            pickupObject.GetComponent<MeshRenderer>().sharedMaterial = material;

            LootPickup pickup = pickupObject.AddComponent<LootPickup>();
            pickup.drop = drop;
            pickup.restingPosition = position;
            return pickup;
        }

        private void Start()
        {
            player = FindObjectOfType<PlayerMotor>();
            hud = FindObjectOfType<CombatHUD>();
        }

        private void Update()
        {
            if (collected)
            {
                return;
            }

            age += Time.deltaTime;
            transform.Rotate(Vector3.up, spinSpeed * Time.deltaTime, Space.World);
            transform.position = restingPosition + Vector3.up * (Mathf.Sin(age * 2.4f) * bobHeight + bobHeight);

            if (player == null)
            {
                player = FindObjectOfType<PlayerMotor>();
            }

            if (player != null)
            {
                Vector3 playerPosition = player.transform.position;
                Vector3 pickupPosition = transform.position;
                playerPosition.y = 0f;
                pickupPosition.y = 0f;
                if (Vector3.Distance(playerPosition, pickupPosition) <= pickupRadius)
                {
                    Collect();
                }
            }
        }

        private void Collect()
        {
            collected = true;
            SaveGameData data = OfflineDataManager.Instance.Data;
            if (data != null)
            {
                if (data.inventory == null)
                {
                    data.inventory = new System.Collections.Generic.List<InventoryStackSaveData>();
                }

                InventoryStackSaveData stack = data.inventory.Find(entry => entry.itemId == drop.itemId);
                if (stack == null)
                {
                    stack = new InventoryStackSaveData { itemId = drop.itemId, quantity = 0 };
                    data.inventory.Add(stack);
                }

                stack.quantity += Mathf.Max(1, drop.quantity);
                OfflineDataManager.Instance.Save();
            }

            if (hud == null)
            {
                hud = FindObjectOfType<CombatHUD>();
            }

            if (hud != null)
            {
                hud.NotifyLoot(string.IsNullOrEmpty(drop.displayName) ? drop.itemId : drop.displayName, Mathf.Max(1, drop.quantity));
            }

            Destroy(gameObject);
        }
    }
}