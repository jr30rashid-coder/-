using UnityEngine;
using MonsterHunt.Core;

namespace MonsterHunt.Player
{
    public sealed class SimpleFollowCamera : MonoBehaviour
    {
        [SerializeField] private Transform target;
        [SerializeField] private PhaseOneSettings settings;

        private Vector3 positionVelocity;

        private void Start()
        {
            SnapToTarget();
        }

        private void LateUpdate()
        {
            if (target == null)
            {
                return;
            }

            Vector3 offset = settings != null ? settings.cameraOffset : new Vector3(0f, 5.2f, -7.5f);
            float smoothTime = settings != null ? settings.cameraSmoothTime : 0.12f;
            Vector3 desiredPosition = target.position + offset;
            transform.position = Vector3.SmoothDamp(transform.position, desiredPosition, ref positionVelocity, smoothTime);
            transform.rotation = Quaternion.LookRotation(GetLookPoint() - transform.position, Vector3.up);
        }

        public void SetTarget(Transform newTarget)
        {
            target = newTarget;
            positionVelocity = Vector3.zero;
            SnapToTarget();
        }

        private void SnapToTarget()
        {
            if (target == null)
            {
                return;
            }

            Vector3 offset = settings != null ? settings.cameraOffset : new Vector3(0f, 5.2f, -7.5f);
            transform.position = target.position + offset;
            Vector3 lookPoint = target.position + Vector3.up * (settings != null ? settings.cameraLookHeight : 1.25f);
            transform.rotation = Quaternion.LookRotation(lookPoint - transform.position, Vector3.up);
        }

        private Vector3 GetLookPoint()
        {
            return target.position + Vector3.up * (settings != null ? settings.cameraLookHeight : 1.25f);
        }
    }
}