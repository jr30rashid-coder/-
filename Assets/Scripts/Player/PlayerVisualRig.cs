using UnityEngine;
using MonsterHunt.Combat;
using MonsterHunt.Core;

namespace MonsterHunt.Player
{
    /// <summary>
    /// Lightweight procedural animation for the primitive hunter rig. Authored
    /// models can replace the generated visual children without changing the
    /// combat or movement components.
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
        [SerializeField] private Transform leftWeaponPivot;

        private Quaternion visualRootBaseRotation;
        private Quaternion torsoBaseRotation;
        private Quaternion headBaseRotation;
        private Quaternion leftArmBaseRotation;
        private Quaternion rightArmBaseRotation;
        private Quaternion leftLegBaseRotation;
        private Quaternion rightLegBaseRotation;
        private Quaternion weaponBaseRotation;
        private Quaternion leftWeaponBaseRotation;
        private float walkPhase;
        private float actionElapsed = 1f;
        private float actionDuration = 0.35f;
        private PlayerAction currentAction;
        private bool attackPlaying;
        private float attackElapsed;
        private float attackDuration = 0.4f;
        private int attackComboIndex;
        private AttackKind attackKind;
        private bool dodgePlaying;
        private float dodgeElapsed;
        private float dodgeDuration = 0.55f;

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
            leftWeaponBaseRotation = GetLocalRotation(leftWeaponPivot);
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

        public void PlayAttack(AttackStep step, int comboIndex, AttackKind kind)
        {
            if (step == null)
            {
                return;
            }

            attackPlaying = true;
            attackElapsed = 0f;
            attackDuration = Mathf.Max(0.05f, step.duration);
            attackComboIndex = comboIndex;
            attackKind = kind;
        }

        public void PlayDodge(float duration)
        {
            dodgePlaying = true;
            dodgeElapsed = 0f;
            dodgeDuration = Mathf.Max(0.1f, duration);
        }

        private void Update()
        {
            float deltaTime = Time.deltaTime;
            float speed = motor != null ? motor.NormalizedSpeed : 0f;
            walkPhase += deltaTime * Mathf.Lerp(4f, 10f, speed);
            float stride = Mathf.Sin(walkPhase) * 32f * speed;
            float idleBreath = Mathf.Sin(Time.time * 2f) * 0.8f;

            Quaternion leftLegRotation = leftLegBaseRotation * Quaternion.Euler(stride, 0f, 0f);
            Quaternion rightLegRotation = rightLegBaseRotation * Quaternion.Euler(-stride, 0f, 0f);
            Quaternion leftArmRotation = leftArmBaseRotation * Quaternion.Euler(-stride * 0.65f, 0f, -4f);
            Quaternion rightArmRotation = rightArmBaseRotation * Quaternion.Euler(stride * 0.65f, 0f, 4f);
            Quaternion torsoRotation = torsoBaseRotation * Quaternion.Euler(idleBreath, 0f, 0f);
            Quaternion headRotation = headBaseRotation * Quaternion.Euler(-idleBreath, 0f, 0f);
            Quaternion weaponRotation = weaponBaseRotation;
            Quaternion leftWeaponRotation = leftWeaponBaseRotation;
            Quaternion rootRotation = visualRootBaseRotation;

            if (attackPlaying)
            {
                attackElapsed += deltaTime;
                float normalized = Mathf.Clamp01(attackElapsed / attackDuration);
                float pulse = Mathf.Sin(normalized * Mathf.PI);
                float side = attackComboIndex % 2 == 0 ? 1f : -1f;
                float baseAngle = attackKind == AttackKind.Heavy ? 130f : 88f;
                float angle = baseAngle * pulse;

                rightArmRotation *= Quaternion.Euler(-angle, 0f, side * 18f * pulse);
                leftArmRotation *= Quaternion.Euler(-angle * 0.55f, 0f, -side * 16f * pulse);
                weaponRotation *= Quaternion.Euler(-angle * 0.9f, side * 20f * pulse, -side * 28f * pulse);
                leftWeaponRotation *= Quaternion.Euler(-angle * 0.55f, -side * 12f * pulse, side * 20f * pulse);
                torsoRotation *= Quaternion.Euler(0f, side * 24f * pulse, 0f);

                if (normalized >= 1f)
                {
                    attackPlaying = false;
                }
            }

            if (dodgePlaying)
            {
                dodgeElapsed += deltaTime;
                float normalized = Mathf.Clamp01(dodgeElapsed / dodgeDuration);
                rootRotation *= Quaternion.Euler(360f * normalized, 0f, 0f);
                if (normalized >= 1f)
                {
                    dodgePlaying = false;
                }
            }

            if (actionElapsed < actionDuration)
            {
                actionElapsed += deltaTime;
                float normalized = Mathf.Clamp01(actionElapsed / actionDuration);
                float pulse = Mathf.Sin(normalized * Mathf.PI);
                rightArmRotation *= Quaternion.Euler(-35f * pulse, 0f, 0f);
            }

            SetLocalRotation(leftLeg, leftLegRotation);
            SetLocalRotation(rightLeg, rightLegRotation);
            SetLocalRotation(leftArm, leftArmRotation);
            SetLocalRotation(rightArm, rightArmRotation);
            SetLocalRotation(torso, torsoRotation);
            SetLocalRotation(head, headRotation);
            SetLocalRotation(weaponPivot, weaponRotation);
            SetLocalRotation(leftWeaponPivot, leftWeaponRotation);
            SetLocalRotation(visualRoot, rootRotation);
        }

        private void HandleAction(PlayerAction action)
        {
            if (action != PlayerAction.UseItem && action != PlayerAction.BuildInteract)
            {
                return;
            }

            currentAction = action;
            actionElapsed = 0f;
            actionDuration = 0.35f;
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