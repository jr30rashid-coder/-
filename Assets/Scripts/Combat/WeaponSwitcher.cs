using System;
using UnityEngine;

namespace MonsterHunt.Combat
{
    public sealed class WeaponSwitcher : MonoBehaviour
    {
        [SerializeField] private WeaponDefinition[] weapons = Array.Empty<WeaponDefinition>();
        [SerializeField] private GameObject[] weaponVisualRoots = Array.Empty<GameObject>();
        [SerializeField, Min(0)] private int startingWeaponIndex;

        private int currentIndex;

        public event Action<WeaponDefinition> WeaponChanged;

        public WeaponDefinition CurrentWeapon
        {
            get
            {
                return weapons != null && currentIndex >= 0 && currentIndex < weapons.Length
                    ? weapons[currentIndex]
                    : null;
            }
        }

        public int CurrentIndex => currentIndex;

        private void Awake()
        {
            currentIndex = weapons != null && weapons.Length > 0
                ? Mathf.Clamp(startingWeaponIndex, 0, weapons.Length - 1)
                : 0;
            ApplyVisuals();
        }

        private void Start()
        {
            WeaponChanged?.Invoke(CurrentWeapon);
        }

        public void CycleWeapon()
        {
            if (weapons == null || weapons.Length == 0)
            {
                return;
            }

            SetWeapon((currentIndex + 1) % weapons.Length);
        }

        public void SetWeapon(int index)
        {
            if (weapons == null || index < 0 || index >= weapons.Length)
            {
                return;
            }

            currentIndex = index;
            ApplyVisuals();
            WeaponChanged?.Invoke(CurrentWeapon);
        }

        private void ApplyVisuals()
        {
            if (weaponVisualRoots == null)
            {
                return;
            }

            for (int i = 0; i < weaponVisualRoots.Length; i++)
            {
                if (weaponVisualRoots[i] != null)
                {
                    weaponVisualRoots[i].SetActive(i == currentIndex);
                }
            }
        }
    }
}