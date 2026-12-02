using UnityEngine;
using MonsterHunt.Combat;
using MonsterHunt.Core;

namespace MonsterHunt.Player
{
    [RequireComponent(typeof(CharacterController))]
    public sealed class PlayerMotor : MonoBehaviour
    {
        [SerializeField] private PhaseOneSettings settings;
        [SerializeField] private PlayerInputRouter inputRouter;
        [SerializeField] private Transform movementCamera;
        [SerializeField] private WeaponSwitcher weaponSwitcher;

        private CharacterController characterController;
        private Vector3 planarVelocity;
        private float verticalVelocity;
        private Transform facingTarget;
        private bool dodgeActive;
        private float dodgeElapsed;
        private float dodgeDuration;
        private float dodgeSpeed;
        private Vector3 dodgeDirection = Vector3.forward;

        public Vector3 PlanarVelocity => planarVelocity;
        public bool IsGrounded => characterController != null && characterController.isGrounded;
        public bool IsDodging => dodgeActive;
        public float NormalizedSpeed
        {
            get
            {
                float maxSpeed = GetModifiedMaxSpeed();
                return maxSpeed > 0.01f ? Mathf.Clamp01(planarVelocity.magnitude / maxSpeed) : 0f;
            }
        }

        private void Awake()
        {
            characterController = GetComponent<CharacterController>();
        }

        private void Update()
        {
            float deltaTime = Time.deltaTime;
            if (deltaTime <= 0f || characterController == null)
            {
                return;
            }

            float maxSpeed = GetModifiedMaxSpeed();
            float acceleration = settings != null ? settings.acceleration : 20f;
            float deceleration = settings != null ? settings.deceleration : 26f;

            if (dodgeActive)
            {
                dodgeElapsed += deltaTime;
                float normalized = Mathf.Clamp01(dodgeElapsed / Mathf.Max(0.01f, dodgeDuration));
                planarVelocity = dodgeDirection * (dodgeSpeed * (1f - 0.35f * normalized));
                if (normalized >= 1f)
                {
                    dodgeActive = false;
                    planarVelocity = dodgeDirection * (maxSpeed * 0.2f);
                }
            }
            else
            {
                Vector2 input = inputRouter != null ? inputRouter.MoveInput : Vector2.zero;
                Vector3 moveDirection = GetCameraRelativeDirection(input);
                float targetSpeed = maxSpeed * Mathf.Clamp01(input.magnitude);
                Vector3 targetVelocity = moveDirection * targetSpeed;

                float speedDelta = targetVelocity.sqrMagnitude > 0.001f ? acceleration : deceleration;
                planarVelocity = Vector3.MoveTowards(planarVelocity, targetVelocity, speedDelta * deltaTime);
            }

            if (characterController.isGrounded && verticalVelocity < 0f)
            {
                float groundedForce = settings != null ? settings.groundedVerticalForce : 2f;
                verticalVelocity = -groundedForce;
            }
            else
            {
                float gravity = settings != null ? settings.gravity : 28f;
                verticalVelocity -= gravity * deltaTime;
            }

            Vector3 velocity = planarVelocity + Vector3.up * verticalVelocity;
            characterController.Move(velocity * deltaTime);

            Vector3 facingDirection = Vector3.zero;
            if (dodgeActive)
            {
                facingDirection = dodgeDirection;
            }
            else if (facingTarget != null)
            {
                facingDirection = facingTarget.position - transform.position;
                facingDirection.y = 0f;
            }
            else
            {
                facingDirection = planarVelocity;
                facingDirection.y = 0f;
            }

            if (facingDirection.sqrMagnitude > 0.001f)
            {
                Quaternion targetRotation = Quaternion.LookRotation(facingDirection.normalized, Vector3.up);
                float sharpness = settings != null ? settings.rotationSharpness : 14f;
                transform.rotation = Quaternion.Slerp(transform.rotation, targetRotation, 1f - Mathf.Exp(-sharpness * deltaTime));
            }
        }

        public void StartDodge(Vector3 direction, float speed, float duration)
        {
            direction.y = 0f;
            if (direction.sqrMagnitude < 0.001f)
            {
                direction = transform.forward;
            }

            dodgeDirection = direction.normalized;
            dodgeSpeed = Mathf.Max(0.1f, speed);
            dodgeDuration = Mathf.Max(0.1f, duration);
            dodgeElapsed = 0f;
            dodgeActive = true;
        }

        public void ApplyPlanarImpulse(Vector3 impulse)
        {
            impulse.y = 0f;
            planarVelocity += impulse;
        }

        public void FaceDirection(Vector3 direction, float sharpness)
        {
            direction.y = 0f;
            if (direction.sqrMagnitude < 0.001f)
            {
                return;
            }

            Quaternion targetRotation = Quaternion.LookRotation(direction.normalized, Vector3.up);
            transform.rotation = Quaternion.Slerp(transform.rotation, targetRotation, 1f - Mathf.Exp(-Mathf.Max(0.01f, sharpness) * Time.deltaTime));
        }

        public void SetFacingTarget(Transform target)
        {
            facingTarget = target;
        }

        public Vector3 GetCameraRelativeDirection(Vector2 input)
        {
            Vector3 forward = movementCamera != null ? movementCamera.forward : Vector3.forward;
            Vector3 right = movementCamera != null ? movementCamera.right : Vector3.right;
            forward.y = 0f;
            right.y = 0f;
            forward.Normalize();
            right.Normalize();

            Vector3 direction = forward * input.y + right * input.x;
            return direction.sqrMagnitude > 1f ? direction.Normalize() : direction;
        }

        private float GetModifiedMaxSpeed()
        {
            float baseSpeed = settings != null ? settings.maxMoveSpeed : 6f;
            WeaponDefinition weapon = weaponSwitcher != null ? weaponSwitcher.CurrentWeapon : null;
            return baseSpeed * (weapon != null ? weapon.moveSpeedMultiplier : 1f);
        }

        public void Teleport(Vector3 position, Quaternion rotation)
        {
            if (characterController != null)
            {
                characterController.enabled = false;
            }

            transform.SetPositionAndRotation(position, rotation);
            planarVelocity = Vector3.zero;
            verticalVelocity = 0f;
            dodgeActive = false;

            if (characterController != null)
            {
                characterController.enabled = true;
            }
        }
    }
}