using UnityEngine;
using UnityEngine.EventSystems;
using MonsterHunt.Combat;
using MonsterHunt.Core;

namespace MonsterHunt.Player
{
    public sealed class ThirdPersonOrbitCamera : MonoBehaviour
    {
        [SerializeField] private Transform target;
        [SerializeField] private LockOnController lockOn;
        [SerializeField] private PhaseOneSettings settings;
        [SerializeField] private CombatSettings combatSettings;
        [SerializeField, Min(1f)] private float distance = 6.5f;
        [SerializeField] private float minPitch = -15f;
        [SerializeField] private float maxPitch = 70f;
        [SerializeField, Min(0f)] private float touchSensitivity = 0.16f;
        [SerializeField, Min(0f)] private float mouseSensitivity = 3f;
        [SerializeField, Min(0.01f)] private float followSmoothTime = 0.08f;
        [SerializeField, Min(0.01f)] private float lockOnSmoothTime = 0.12f;
        [SerializeField, Min(0.05f)] private float collisionRadius = 0.25f;
        [SerializeField, Range(0f, 1f)] private float touchRegionMinX = 0.35f;

        private float yaw;
        private float pitch = 18f;
        private Vector3 smoothedPosition;
        private Vector3 positionVelocity;
        private int rotationTouchId = -1;
        private bool middleMouseRotating;
        private float trauma;

        private void Start()
        {
            if (target != null)
            {
                yaw = target.eulerAngles.y;
            }

            SnapToTarget();
        }

        private void Update()
        {
            ReadRotationInput();
            float decay = combatSettings != null ? combatSettings.cameraShakeDecay : 1.6f;
            trauma = Mathf.Max(0f, trauma - decay * Time.unscaledDeltaTime);
        }

        private void LateUpdate()
        {
            if (target == null)
            {
                return;
            }

            float lookHeight = settings != null ? settings.cameraLookHeight : 1.25f;
            Vector3 pivot = target.position + Vector3.up * lookHeight;
            Vector3 desiredPosition;
            Vector3 lookPoint;
            float smoothTime = followSmoothTime;
            bool locked = lockOn != null && lockOn.IsLocked && lockOn.CurrentPoint != null;

            if (locked)
            {
                Vector3 targetPoint = lockOn.CurrentPoint.position;
                Vector3 flatToTarget = targetPoint - target.position;
                flatToTarget.y = 0f;
                if (flatToTarget.sqrMagnitude < 0.01f)
                {
                    flatToTarget = target.forward;
                }

                float targetDistance = flatToTarget.magnitude;
                float dynamicDistance = distance + Mathf.Clamp(targetDistance * 0.15f, 0f, 2.5f);
                desiredPosition = target.position - flatToTarget.normalized * dynamicDistance + Vector3.up * (lookHeight + 0.8f);
                lookPoint = Vector3.Lerp(pivot, targetPoint, 0.45f);
                smoothTime = lockOnSmoothTime;
            }
            else
            {
                Quaternion orbit = Quaternion.Euler(pitch, yaw, 0f);
                desiredPosition = pivot + orbit * (Vector3.back * distance);
                lookPoint = pivot;
            }

            desiredPosition = ResolveCollision(pivot, desiredPosition);
            smoothedPosition = Vector3.SmoothDamp(smoothedPosition, desiredPosition, ref positionVelocity, smoothTime);
            transform.position = smoothedPosition + GetShakeOffset();

            Vector3 viewDirection = lookPoint - smoothedPosition;
            if (viewDirection.sqrMagnitude > 0.001f)
            {
                Quaternion desiredRotation = Quaternion.LookRotation(viewDirection, Vector3.up);
                transform.rotation = Quaternion.Slerp(transform.rotation, desiredRotation, 1f - Mathf.Exp(-18f * Time.unscaledDeltaTime));
            }

            if (locked)
            {
                Vector3 flatForward = transform.forward;
                flatForward.y = 0f;
                if (flatForward.sqrMagnitude > 0.001f)
                {
                    yaw = Quaternion.LookRotation(flatForward.normalized, Vector3.up).eulerAngles.y;
                }
            }
        }

        public void SetTarget(Transform newTarget)
        {
            target = newTarget;
            positionVelocity = Vector3.zero;
            SnapToTarget();
        }

        public void AddShake(float amount)
        {
            if (amount <= 0f)
            {
                return;
            }

            trauma = Mathf.Clamp01(trauma + amount);
        }

        public void SnapToTarget()
        {
            if (target == null)
            {
                return;
            }

            float lookHeight = settings != null ? settings.cameraLookHeight : 1.25f;
            Vector3 pivot = target.position + Vector3.up * lookHeight;
            Quaternion orbit = Quaternion.Euler(pitch, yaw, 0f);
            smoothedPosition = pivot + orbit * (Vector3.back * distance);
            transform.position = smoothedPosition;
            transform.rotation = Quaternion.LookRotation(pivot - smoothedPosition, Vector3.up);
            positionVelocity = Vector3.zero;
        }

        private void ReadRotationInput()
        {
            for (int i = 0; i < Input.touchCount; i++)
            {
                Touch touch = Input.GetTouch(i);
                if (touch.phase == TouchPhase.Began)
                {
                    bool overUI = EventSystem.current != null && EventSystem.current.IsPointerOverGameObject(touch.fingerId);
                    if (rotationTouchId < 0 && touch.position.x >= Screen.width * touchRegionMinX && !overUI)
                    {
                        rotationTouchId = touch.fingerId;
                    }
                }
                else if (touch.fingerId == rotationTouchId && (touch.phase == TouchPhase.Moved || touch.phase == TouchPhase.Stationary))
                {
                    yaw += touch.deltaPosition.x * touchSensitivity;
                    pitch = Mathf.Clamp(pitch - touch.deltaPosition.y * touchSensitivity, minPitch, maxPitch);
                }
                else if (touch.fingerId == rotationTouchId && (touch.phase == TouchPhase.Ended || touch.phase == TouchPhase.Canceled))
                {
                    rotationTouchId = -1;
                }
            }

            if (Input.GetMouseButtonDown(2))
            {
                middleMouseRotating = true;
            }
            else if (Input.GetMouseButtonUp(2))
            {
                middleMouseRotating = false;
            }

            if (middleMouseRotating)
            {
                yaw += Input.GetAxis("Mouse X") * mouseSensitivity;
                pitch = Mathf.Clamp(pitch - Input.GetAxis("Mouse Y") * mouseSensitivity, minPitch, maxPitch);
            }
        }

        private Vector3 ResolveCollision(Vector3 pivot, Vector3 desiredPosition)
        {
            Vector3 direction = desiredPosition - pivot;
            float length = direction.magnitude;
            if (length < 0.01f)
            {
                return desiredPosition;
            }

            LayerMask mask = combatSettings != null ? combatSettings.cameraCollisionLayers : 1;
            if (mask.value == 0)
            {
                return desiredPosition;
            }

            if (Physics.SphereCast(pivot, collisionRadius, direction / length, out RaycastHit hit, length, mask, QueryTriggerInteraction.Ignore))
            {
                return hit.point + hit.normal * collisionRadius;
            }

            return desiredPosition;
        }

        private Vector3 GetShakeOffset()
        {
            if (trauma <= 0f)
            {
                return Vector3.zero;
            }

            float amplitude = combatSettings != null ? combatSettings.cameraShakeAmplitude : 0.35f;
            float strength = trauma * trauma * amplitude;
            float time = Time.unscaledTime * 24f;
            return new Vector3(
                Mathf.PerlinNoise(time, 0.37f) - 0.5f,
                Mathf.PerlinNoise(0.83f, time) - 0.5f,
                Mathf.PerlinNoise(time, time + 0.61f) - 0.5f) * (strength * 2f);
        }
    }
}