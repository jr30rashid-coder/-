using UnityEngine;
using MonsterHunt.Core;

namespace MonsterHunt.Player
{
    /// <summary>
    /// Lightweight procedural animation for the primitive Phase 1 rig. Replace
    /// the generated visual children with an authored model in a later phase.
    /// </summary>
    public sealed class PlayerVisualRig : MonoBehaviour
    {
        [SerializeField] private PlayerMotor motor;
        [SerializeField] private PlayerInputRouter inputRouter;
        [SerializeField] private Transform visualRoot;
        [SerializeField] private Transform torso;
        [SerializeField] private Transform head;
        [SerializeField] private Transform leftArm;
        [SerializeField] private Transform rightArm;
        [SerializeField] private Transform leftLeg;
        [SerializeField] private Transform rightLeg;
        [SerializeField] private Transform weaponPivot;

        private Quaternion visualRootBaseRotation;
        private Quaternion torsoBaseRotation;
        private Quaternion headBaseRotation;
        private Quaternion leftArmBaseRotation;
        private Quaternion rightArmBaseRotation;
        private Quaternion leftLegBaseRotation;
        private Quaternion rightLegBaseRotation;
        private Quaternion weaponBaseRotation;
        private float walkPhase;
        private float actionElapsed = 1f;
        private float actionDuration = 0.35f;
        private PlayerAction currentAction;

        private void Awake()
        {
            visualRootBaseRotation = GetLocalRotation(visualRoot);
            torsoBaseRotation = GetLocalRotation(torso);
            headBaseRotation = GetLocalRotation(head);
            leftArmBaseRotation = GetLocalRotation(leftArm);
            rightArmBaseRotation = GetLocalRotation(rightArm);
            leftLegBaseRotation = GetLocalRotation(leftLeg);
            rightLegBaseRotation = GetLocalRotation(rightLeg);
            weaponBaseRotation = GetLocalRotation(weaponPivot);
        }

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
        }

        private void Update()
        {
            float speed = motor != null ? motor.NormalizedSpeed : 0f;
            walkPhase += Time.deltaTime * Mathf.Lerp(4f, 10f, speed);
            float stride = Mathf.Sin(walkPhase) * 32f * speed;
            float idleBreath = Mathf.Sin(Time.time * 2f) * 0.8f;

            SetLocalRotation(leftLeg, leftLegBaseRotation * Quaternion.Euler(stride, 0f, 0f));
            SetLocalRotation(rightLeg, rightLegBaseRotation * Quaternion.Euler(-stride, 0f, 0f));
            SetLocalRotation(leftArm, leftArmBaseRotation * Quaternion.Euler(-stride * 0.65f, 0f, -4f));
            SetLocalRotation(torso, torsoBaseRotation * Quaternion.Euler(idleBreath, 0f, 0f));
            SetLocalRotation(head, headBaseRotation * Quaternion.Euler(-idleBreath, 0f, 0f));

            Quaternion rightArmRotation = rightArmBaseRotation * Quaternion.Euler(stride * 0.65f, 0f, 4f);
            Quaternion weaponRotation = weaponBaseRotation;
            Quaternion rootRotation = visualRootBaseRotation;

            if (actionElapsed < actionDuration)
            {
                actionElapsed += Time.deltaTime;
                float normalized = Mathf.Clamp01(actionElapsed / actionDuration);
                float pulse = Mathf.Sin(normalized * Mathf.PI);

                if (currentAction == PlayerAction.LightAttack || currentAction == PlayerAction.HeavyAttack)
                {
                    float attackAngle = currentAction == PlayerAction.HeavyAttack ? 125f : 85f;
                    rightArmRotation *= Quaternion.Euler(-attackAngle * pulse, 0f, 0f);
                    weaponRotation *= Quaternion.Euler(-attackAngle * pulse, 0f, -25f * pulse);
                }
                else if (currentAction == PlayerAction.Dodge)
                {
                    rootRotation *= Quaternion.Euler(0f, 360f * normalized, 0f);
                }
                else
                {
                    rightArmRotation *= Quaternion.Euler(-35f * pulse, 0f, 0f);
                }
            }

            SetLocalRotation(rightArm, rightArmRotation);
            SetLocalRotation(weaponPivot, weaponRotation);
            SetLocalRotation(visualRoot, rootRotation);
        }

        private void HandleAction(PlayerAction action)
        {
            currentAction = action;
            actionElapsed = 0f;
            actionDuration = action == PlayerAction.HeavyAttack ? 0.5f : 0.35f;
        }

        private static Quaternion GetLocalRotation(Transform value)
        {
            return value != null ? value.localRotation : Quaternion.identity;
        }

        private static void SetLocalRotation(Transform value, Quaternion rotation)
        {
            if (value != null)
            {
                value.localRotation = rotation;
            }
        }
    }
}