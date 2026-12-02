using System;
using UnityEngine;
using MonsterHunt.Player;

namespace MonsterHunt.Combat
{
    public sealed class LockOnController : MonoBehaviour
    {
        [SerializeField] private PlayerInputRouter inputRouter;
        [SerializeField] private PlayerMotor motor;
        [SerializeField] private Transform player;
        [SerializeField] private CombatSettings settings;

        private LockOnTarget currentTarget;
        private BodyPart currentPart = BodyPart.Body;

        public event Action LockChanged;

        public bool IsLocked => currentTarget != null;
        public LockOnTarget CurrentTarget => currentTarget;
        public BodyPart CurrentPart => currentPart;
        public Transform CurrentPoint => currentTarget != null ? currentTarget.GetPoint(currentPart) : null;

        private void OnEnable()
        {
            if (inputRouter != null)
            {
                inputRouter.ActionPressed += HandleAction;
            }
        }

        private void OnDisable()
        {
            if (inputRouter != null)
            {
                inputRouter.ActionPressed -= HandleAction;
            }

            ClearLock();
        }

        private void Update()
        {
            if (currentTarget == null)
            {
                return;
            }

            if (!currentTarget.IsValid || CurrentPoint == null)
            {
                ClearLock();
                return;
            }

            float breakDistance = settings != null ? settings.lockOnBreakDistance : 28f;
            Vector3 origin = player != null ? player.position : transform.position;
            if (Vector3.Distance(origin, currentTarget.transform.position) > breakDistance)
            {
                ClearLock();
                return;
            }

            if (motor != null)
            {
                motor.SetFacingTarget(CurrentPoint);
            }
        }

        public void CycleLock()
        {
            if (currentTarget == null)
            {
                LockOnTarget nearest = FindNearestTarget();
                if (nearest == null)
                {
                    return;
                }

                currentTarget = nearest;
                currentPart = BodyPart.Body;
            }
            else
            {
                switch (currentPart)
                {
                    case BodyPart.Body:
                        currentPart = BodyPart.Head;
                        break;
                    case BodyPart.Head:
                        currentPart = BodyPart.Tail;
                        break;
                    default:
                        ClearLock();
                        return;
                }
            }

            ApplyFacing();
            LockChanged?.Invoke();
        }

        public void Unlock()
        {
            if (currentTarget == null)
            {
                return;
            }

            ClearLock();
        }

        private void HandleAction(PlayerAction action)
        {
            if (action == PlayerAction.LockOn)
            {
                CycleLock();
            }
        }

        private LockOnTarget FindNearestTarget()
        {
            float maxDistance = settings != null ? settings.lockOnMaxDistance : 20f;
            Vector3 origin = player != null ? player.position : transform.position;
            LockOnTarget[] candidates = FindObjectsOfType<LockOnTarget>();
            LockOnTarget nearest = null;
            float nearestDistance = maxDistance;

            for (int i = 0; i < candidates.Length; i++)
            {
                LockOnTarget candidate = candidates[i];
                if (candidate == null || !candidate.IsValid)
                {
                    continue;
                }

                float distance = Vector3.Distance(origin, candidate.transform.position);
                if (distance <= nearestDistance)
                {
                    nearestDistance = distance;
                    nearest = candidate;
                }
            }

            return nearest;
        }

        private void ApplyFacing()
        {
            if (motor != null && CurrentPoint != null)
            {
                motor.SetFacingTarget(CurrentPoint);
            }
        }

        private void ClearLock()
        {
            bool hadTarget = currentTarget != null;
            currentTarget = null;
            currentPart = BodyPart.Body;
            if (motor != null)
            {
                motor.SetFacingTarget(null);
            }

            if (hadTarget)
            {
                LockChanged?.Invoke();
            }
        }
    }
}