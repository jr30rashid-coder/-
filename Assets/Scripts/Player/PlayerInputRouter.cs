using System;
using UnityEngine;
using UnityEngine.EventSystems;
using MonsterHunt.UI;

namespace MonsterHunt.Player
{
    public enum PlayerAction
    {
        LightAttack,
        HeavyAttack,
        Dodge,
        LockOn,
        UseItem,
        BuildInteract,
        SwapWeapon
    }

    /// <summary>
    /// Merges touch controls with keyboard/mouse controls. Gameplay systems
    /// subscribe to ActionPressed instead of reading a specific input device.
    /// </summary>
    public sealed class PlayerInputRouter : MonoBehaviour
    {
        [SerializeField] private FloatingJoystick movementJoystick;
        [SerializeField] private TouchActionButton lightAttackButton;
        [SerializeField] private TouchActionButton heavyAttackButton;
        [SerializeField] private TouchActionButton dodgeButton;
        [SerializeField] private TouchActionButton lockOnButton;
        [SerializeField] private TouchActionButton useItemButton;
        [SerializeField] private TouchActionButton buildInteractButton;
        [SerializeField] private TouchActionButton swapWeaponButton;
        [SerializeField] private bool keyboardAndMouseEnabled = true;

        public event Action<PlayerAction> ActionPressed;
        public Vector2 MoveInput { get; private set; }
        public bool InputEnabled { get; private set; } = true;

        private void OnEnable()
        {
            BindButton(lightAttackButton, HandleLightAttack);
            BindButton(heavyAttackButton, HandleHeavyAttack);
            BindButton(dodgeButton, HandleDodge);
            BindButton(lockOnButton, HandleLockOn);
            BindButton(useItemButton, HandleUseItem);
            BindButton(buildInteractButton, HandleBuildInteract);
            BindButton(swapWeaponButton, HandleSwapWeapon);
        }

        private void OnDisable()
        {
            UnbindButton(lightAttackButton, HandleLightAttack);
            UnbindButton(heavyAttackButton, HandleHeavyAttack);
            UnbindButton(dodgeButton, HandleDodge);
            UnbindButton(lockOnButton, HandleLockOn);
            UnbindButton(useItemButton, HandleUseItem);
            UnbindButton(buildInteractButton, HandleBuildInteract);
            UnbindButton(swapWeaponButton, HandleSwapWeapon);
            MoveInput = Vector2.zero;
        }

        private void Update()
        {
            if (!InputEnabled)
            {
                MoveInput = Vector2.zero;
                return;
            }

            Vector2 touchInput = movementJoystick != null ? movementJoystick.Value : Vector2.zero;
            Vector2 keyboardInput = keyboardAndMouseEnabled ? ReadKeyboardMovement() : Vector2.zero;

            MoveInput = Vector2.ClampMagnitude(touchInput.sqrMagnitude > keyboardInput.sqrMagnitude ? touchInput : keyboardInput, 1f);

            if (!keyboardAndMouseEnabled)
            {
                return;
            }

            bool pointerOverUI = EventSystem.current != null && EventSystem.current.IsPointerOverGameObject();

            if (Input.GetKeyDown(KeyCode.J) || (Input.GetMouseButtonDown(0) && !pointerOverUI))
            {
                RaiseAction(PlayerAction.LightAttack);
            }
            else if (Input.GetKeyDown(KeyCode.K) || (Input.GetMouseButtonDown(1) && !pointerOverUI))
            {
                RaiseAction(PlayerAction.HeavyAttack);
            }
            else if (Input.GetKeyDown(KeyCode.Space))
            {
                RaiseAction(PlayerAction.Dodge);
            }
            else if (Input.GetKeyDown(KeyCode.Tab))
            {
                RaiseAction(PlayerAction.LockOn);
            }
            else if (Input.GetKeyDown(KeyCode.E))
            {
                RaiseAction(PlayerAction.UseItem);
            }
            else if (Input.GetKeyDown(KeyCode.B))
            {
                RaiseAction(PlayerAction.BuildInteract);
            }
            else if (Input.GetKeyDown(KeyCode.Q))
            {
                RaiseAction(PlayerAction.SwapWeapon);
            }
        }

        public void SetInputEnabled(bool enabled)
        {
            InputEnabled = enabled;
            if (!enabled)
            {
                MoveInput = Vector2.zero;
            }
        }

        private void BindButton(TouchActionButton button, Action handler)
        {
            if (button != null)
            {
                button.Pressed += handler;
            }
        }

        private void UnbindButton(TouchActionButton button, Action handler)
        {
            if (button != null)
            {
                button.Pressed -= handler;
            }
        }

        private static Vector2 ReadKeyboardMovement()
        {
            float horizontal = 0f;
            float vertical = 0f;

            if (Input.GetKey(KeyCode.A) || Input.GetKey(KeyCode.LeftArrow)) horizontal -= 1f;
            if (Input.GetKey(KeyCode.D) || Input.GetKey(KeyCode.RightArrow)) horizontal += 1f;
            if (Input.GetKey(KeyCode.S) || Input.GetKey(KeyCode.DownArrow)) vertical -= 1f;
            if (Input.GetKey(KeyCode.W) || Input.GetKey(KeyCode.UpArrow)) vertical += 1f;

            return Vector2.ClampMagnitude(new Vector2(horizontal, vertical), 1f);
        }

        private void HandleLightAttack() { RaiseAction(PlayerAction.LightAttack); }
        private void HandleHeavyAttack() { RaiseAction(PlayerAction.HeavyAttack); }
        private void HandleDodge() { RaiseAction(PlayerAction.Dodge); }
        private void HandleLockOn() { RaiseAction(PlayerAction.LockOn); }
        private void HandleUseItem() { RaiseAction(PlayerAction.UseItem); }
        private void HandleBuildInteract() { RaiseAction(PlayerAction.BuildInteract); }

        private void RaiseAction(PlayerAction action)
        {
            if (InputEnabled)
            {
                ActionPressed?.Invoke(action);
            }
        }
    }
}