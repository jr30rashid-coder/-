using UnityEngine;
using MonsterHunt.Core;

namespace MonsterHunt.Player
{
    [RequireComponent(typeof(CharacterController))]
    public sealed class PlayerMotor : MonoBehaviour
    {
        [SerializeField] private PhaseOneSettings settings;
        [SerializeField] private PlayerInputRouter inputRouter;
        [SerializeField] private Transform movementCamera;

        private CharacterController characterController;
        private Vector3 planarVelocity;
        private float verticalVelocity;

        public Vector3 PlanarVelocity => planarVelocity;
        public bool IsGrounded => characterController != null && characterController.isGrounded;
        public float NormalizedSpeed
        {
            get
            {
                float maxSpeed = settings != null ? settings.maxMoveSpeed : 6f;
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

            Vector2 input = inputRouter != null ? inputRouter.MoveInput : Vector2.zero;
            Vector3 moveDirection = GetCameraRelativeDirection(input);
            float maxSpeed = settings != null ? settings.maxMoveSpeed : 6f;
            float acceleration = settings != null ? settings.acceleration : 20f;
            float deceleration = settings != null ? settings.deceleration : 26f;
            float targetSpeed = maxSpeed * Mathf.Clamp01(input.magnitude);
            Vector3 targetVelocity = moveDirection * targetSpeed;

            float speedDelta = targetVelocity.sqrMagnitude > 0.001f ? acceleration : deceleration;
            planarVelocity = Vector3.MoveTowards(planarVelocity, targetVelocity, speedDelta * deltaTime);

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

            Vector3 flatVelocity = planarVelocity;
            flatVelocity.y = 0f;
            if (flatVelocity.sqrMagnitude > 0.05f)
            {
                Quaternion targetRotation = Quaternion.LookRotation(flatVelocity.normalized, Vector3.up);
                float sharpness = settings != null ? settings.rotationSharpness : 14f;
                transform.rotation = Quaternion.Slerp(transform.rotation, targetRotation, 1f - Mathf.Exp(-sharpness * deltaTime));
            }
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

            if (characterController != null)
            {
                characterController.enabled = true;
            }
        }

        private Vector3 GetCameraRelativeDirection(Vector2 input)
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
    }
}