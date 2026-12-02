using UnityEngine;

namespace MonsterHunt.Combat
{
    public sealed class LockOnTarget : MonoBehaviour
    {
        [SerializeField] private string displayName = "Target";
        [SerializeField] private CombatTarget combatTarget;
        [SerializeField] private Transform bodyPoint;
        [SerializeField] private Transform headPoint;
        [SerializeField] private Transform tailPoint;

        public string DisplayName => displayName;
        public CombatTarget CombatTarget => combatTarget;
        public bool IsValid => combatTarget == null || !combatTarget.IsDefeated;

        public Transform GetPoint(BodyPart part)
        {
            switch (part)
            {
                case BodyPart.Head:
                    return headPoint != null ? headPoint : transform;
                case BodyPart.Tail:
                    return tailPoint != null ? tailPoint : transform;
                default:
                    return bodyPoint != null ? bodyPoint : transform;
            }
        }

        public void Configure(string targetName, CombatTarget target, Transform body, Transform head, Transform tail)
        {
            displayName = targetName;
            combatTarget = target;
            bodyPoint = body;
            headPoint = head;
            tailPoint = tail;
        }
    }
}