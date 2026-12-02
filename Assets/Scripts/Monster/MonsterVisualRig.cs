using System;
using UnityEngine;
using MonsterHunt.Combat;

namespace MonsterHunt.Monster
{
    public sealed class MonsterVisualRig : MonoBehaviour
    {
        [SerializeField] private Transform visualRoot;
        [SerializeField] private Transform body;
        [SerializeField] private Transform head;
        [SerializeField] private Transform jaw;
        [SerializeField] private Transform tailBase;
        [SerializeField] private Transform tailTip;
        [SerializeField] private Transform[] legs = Array.Empty<Transform>();
        [SerializeField] private Renderer[] eyeRenderers = Array.Empty<Renderer>();
        [SerializeField] private Material normalEyeMaterial;
        [SerializeField] private Material enragedEyeMaterial;

        private Vector3 rootBasePosition;
        private Quaternion rootBaseRotation;
        private Vector3 bodyBasePosition;
        private Quaternion bodyBaseRotation;
        private Vector3 headBasePosition;
        private Quaternion headBaseRotation;
        private Quaternion jawBaseRotation;
        private Quaternion tailBaseBaseRotation;
        private Quaternion tailTipBaseRotation;
        private Vector3 tailTipBaseScale;
        private Quaternion[] legBaseRotations = Array.Empty<Quaternion>();
        private float movePhase;
        private float moveSpeed;
        private bool limping;
        private bool enraged;
        private bool headBroken;
        private bool tailBroken;
        private bool dead;
        private float roarElapsed = 1f;
        private float roarDuration = 1f;
        private float staggerElapsed = 1f;
        private float staggerDuration = 1f;
        private bool attackPlaying;
        private MonsterAttackType attackType;
        private float attackElapsed;
        private float attackWindup;
        private float attackActive;
        private float attackRecovery;

        private void Awake()
        {
            rootBasePosition = GetPosition(visualRoot);
            rootBaseRotation = GetRotation(visualRoot);
            bodyBasePosition = GetPosition(body);
            bodyBaseRotation = GetRotation(body);
            headBasePosition = GetPosition(head);
            headBaseRotation = GetRotation(head);
            jawBaseRotation = GetRotation(jaw);
            tailBaseBaseRotation = GetRotation(tailBase);
            tailTipBaseRotation = GetRotation(tailTip);
            tailTipBaseScale = tailTip != null ? tailTip.localScale : Vector3.one;
            legBaseRotations = new Quaternion[legs.Length];
            for (int i = 0; i < legs.Length; i++)
            {
                legBaseRotations[i] = GetRotation(legs[i]);
            }
        }

        public void SetMovement(float normalizedSpeed, bool isLimping)
        {
            moveSpeed = Mathf.Clamp01(normalizedSpeed);
            limping = isLimping;
        }

        public void SetEnraged(bool value)
        {
            enraged = value;
            Material material = enraged ? enragedEyeMaterial : normalEyeMaterial;
            if (material == null)
            {
                return;
            }

            for (int i = 0; i < eyeRenderers.Length; i++)
            {
                if (eyeRenderers[i] != null)
                {
                    eyeRenderers[i].sharedMaterial = material;
                }
            }
        }

        public void SetPartBroken(BodyPart part)
        {
            if (part == BodyPart.Head)
            {
                headBroken = true;
            }
            else if (part == BodyPart.Tail)
            {
                tailBroken = true;
            }
        }

        public void PlayRoar(float duration)
        {
            roarDuration = Mathf.Max(0.1f, duration);
            roarElapsed = 0f;
        }

        public void PlayStagger(float duration)
        {
            staggerDuration = Mathf.Max(0.1f, duration);
            staggerElapsed = 0f;
        }

        public void PlayAttack(MonsterAttackType type, float windup, float active, float recovery)
        {
            attackType = type;
            attackWindup = Mathf.Max(0.05f, windup);
            attackActive = Mathf.Max(0.05f, active);
            attackRecovery = Mathf.Max(0.05f, recovery);
            attackElapsed = 0f;
            attackPlaying = true;
        }

        public void PlayDeath()
        {
            dead = true;
            attackPlaying = false;
        }

        public void ResetVisuals()
        {
            dead = false;
            headBroken = false;
            tailBroken = false;
            enraged = false;
            limping = false;
            moveSpeed = 0f;
            attackPlaying = false;
            roarElapsed = 1f;
            staggerElapsed = 1f;
            SetEnraged(false);
            if (visualRoot != null)
            {
                visualRoot.localPosition = rootBasePosition;
                visualRoot.localRotation = rootBaseRotation;
            }

            if (tailTip != null)
            {
                tailTip.localScale = tailTipBaseScale;
            }
        }

        private void Update()
        {
            float deltaTime = Time.deltaTime;
            movePhase += deltaTime * Mathf.Lerp(3f, 8f, moveSpeed);
            float stride = Mathf.Sin(movePhase) * 28f * moveSpeed;
            float idle = Mathf.Sin(Time.time * 2f) * 0.6f;

            Vector3 rootPosition = rootBasePosition;
            Quaternion rootRotation = rootBaseRotation;
            Vector3 bodyPosition = bodyBasePosition + Vector3.up * (idle * 0.02f);
            Quaternion bodyRotation = bodyBaseRotation * Quaternion.Euler(idle, 0f, 0f);
            Vector3 headPosition = headBasePosition;
            Quaternion headRotation = headBaseRotation * Quaternion.Euler(-idle, 0f, 0f);
            Quaternion jawRotation = jawBaseRotation;
            Quaternion tailBaseRotation = tailBaseBaseRotation * Quaternion.Euler(0f, Mathf.Sin(Time.time * 1.7f) * 9f, 0f);
            Quaternion tailTipRotation = tailTipBaseRotation * Quaternion.Euler(0f, Mathf.Sin(Time.time * 1.7f + 0.8f) * 12f, 0f);

            for (int i = 0; i < legs.Length; i++)
            {
                float legStride = i % 2 == 0 ? stride : -stride;
                if (limping && i == legs.Length - 1)
                {
                    legStride *= 0.15f;
                }

                SetRotation(legs[i], legBaseRotations[i] * Quaternion.Euler(legStride, 0f, 0f));
            }

            if (limping)
            {
                bodyRotation *= Quaternion.Euler(0f, 0f, 7f);
            }

            if (roarElapsed < roarDuration)
            {
                roarElapsed += deltaTime;
                float pulse = Mathf.Sin(Mathf.Clamp01(roarElapsed / roarDuration) * Mathf.PI);
                headRotation *= Quaternion.Euler(-28f * pulse, 0f, 0f);
                jawRotation *= Quaternion.Euler(30f * pulse, 0f, 0f);
            }

            if (attackPlaying)
            {
                attackElapsed += deltaTime;
                ApplyAttack(ref bodyPosition, ref bodyRotation, ref headPosition, ref headRotation, ref jawRotation, ref tailBaseRotation, ref tailTipRotation);
                if (attackElapsed >= attackWindup + attackActive + attackRecovery)
                {
                    attackPlaying = false;
                }
            }

            if (staggerElapsed < staggerDuration)
            {
                staggerElapsed += deltaTime;
                float normalized = Mathf.Clamp01(staggerElapsed / staggerDuration);
                rootRotation *= Quaternion.Euler(0f, 0f, Mathf.Sin(normalized * Mathf.PI * 6f) * 8f * (1f - normalized));
            }

            if (headBroken)
            {
                headPosition += Vector3.down * 0.18f;
                headRotation *= Quaternion.Euler(42f, 0f, 14f);
            }

            if (tailBroken)
            {
                tailTipRotation *= Quaternion.Euler(65f, 0f, 0f);
                if (tailTip != null)
                {
                    tailTip.localScale = tailTipBaseScale * 0.2f;
                }
            }

            if (dead)
            {
                rootRotation = Quaternion.Slerp(rootRotation, rootBaseRotation * Quaternion.Euler(0f, 0f, 78f), 0.08f);
                rootPosition = Vector3.Lerp(rootPosition, rootBasePosition + Vector3.down * 0.45f, 0.08f);
            }

            SetPosition(visualRoot, rootPosition);
            SetRotation(visualRoot, rootRotation);
            SetPosition(body, bodyPosition);
            SetRotation(body, bodyRotation);
            SetPosition(head, headPosition);
            SetRotation(head, headRotation);
            SetRotation(jaw, jawRotation);
            SetRotation(tailBase, tailBaseRotation);
            SetRotation(tailTip, tailTipRotation);
        }

        private void ApplyAttack(
            ref Vector3 bodyPosition,
            ref Quaternion bodyRotation,
            ref Vector3 headPosition,
            ref Quaternion headRotation,
            ref Quaternion jawRotation,
            ref Quaternion tailBaseRotation,
            ref Quaternion tailTipRotation)
        {
            float windupEnd = attackWindup;
            float activeEnd = attackWindup + attackActive;
            float total = activeEnd + attackRecovery;
            float phaseTime;
            float pulse;

            if (attackElapsed < windupEnd)
            {
                phaseTime = Mathf.Clamp01(attackElapsed / attackWindup);
                pulse = Mathf.Sin(phaseTime * Mathf.PI * 0.5f);
                switch (attackType)
                {
                    case MonsterAttackType.Bite:
                        headPosition += Vector3.back * (0.30f * pulse);
                        headRotation *= Quaternion.Euler(-22f * pulse, 0f, 0f);
                        jawRotation *= Quaternion.Euler(20f * pulse, 0f, 0f);
                        break;
                    case MonsterAttackType.TailSwipe:
                        bodyRotation *= Quaternion.Euler(0f, -35f * pulse, 0f);
                        tailBaseRotation *= Quaternion.Euler(0f, -45f * pulse, 0f);
                        break;
                    case MonsterAttackType.Charge:
                        bodyRotation *= Quaternion.Euler(-12f * pulse, 0f, 0f);
                        headPosition += Vector3.forward * (0.25f * pulse);
                        break;
                    case MonsterAttackType.LeapSlam:
                        bodyPosition += Vector3.down * (0.45f * pulse);
                        headRotation *= Quaternion.Euler(18f * pulse, 0f, 0f);
                        break;
                }
            }
            else if (attackElapsed < activeEnd)
            {
                phaseTime = Mathf.Clamp01((attackElapsed - windupEnd) / attackActive);
                pulse = Mathf.Sin(phaseTime * Mathf.PI);
                switch (attackType)
                {
                    case MonsterAttackType.Bite:
                        headPosition += Vector3.forward * (0.85f * pulse);
                        headRotation *= Quaternion.Euler(28f * pulse, 0f, 0f);
                        jawRotation *= Quaternion.Euler(35f * pulse, 0f, 0f);
                        break;
                    case MonsterAttackType.TailSwipe:
                        bodyRotation *= Quaternion.Euler(0f, 70f * pulse, 0f);
                        tailBaseRotation *= Quaternion.Euler(0f, 95f * pulse, 0f);
                        tailTipRotation *= Quaternion.Euler(0f, 70f * pulse, 0f);
                        break;
                    case MonsterAttackType.Charge:
                        bodyRotation *= Quaternion.Euler(-16f, 0f, 0f);
                        headPosition += Vector3.forward * 0.35f;
                        break;
                    case MonsterAttackType.LeapSlam:
                        bodyPosition += Vector3.up * (1.1f * pulse);
                        headRotation *= Quaternion.Euler(-20f * pulse, 0f, 0f);
                        break;
                }
            }
            else
            {
                phaseTime = Mathf.Clamp01((attackElapsed - activeEnd) / attackRecovery);
                pulse = 1f - phaseTime;
                switch (attackType)
                {
                    case MonsterAttackType.Bite:
                        headPosition += Vector3.forward * (0.35f * pulse);
                        headRotation *= Quaternion.Euler(15f * pulse, 0f, 0f);
                        break;
                    case MonsterAttackType.TailSwipe:
                        bodyRotation *= Quaternion.Euler(0f, 25f * pulse, 0f);
                        tailBaseRotation *= Quaternion.Euler(0f, 35f * pulse, 0f);
                        break;
                    case MonsterAttackType.Charge:
                        bodyRotation *= Quaternion.Euler(-8f * pulse, 0f, 0f);
                        break;
                    case MonsterAttackType.LeapSlam:
                        bodyPosition += Vector3.down * (0.25f * pulse);
                        break;
                }
            }

            if (total <= 0f)
            {
                attackPlaying = false;
            }
        }

        private static Vector3 GetPosition(Transform value)
        {
            return value != null ? value.localPosition : Vector3.zero;
        }

        private static Quaternion GetRotation(Transform value)
        {
            return value != null ? value.localRotation : Quaternion.identity;
        }

        private static void SetPosition(Transform value, Vector3 position)
        {
            if (value != null)
            {
                value.localPosition = position;
            }
        }

        private static void SetRotation(Transform value, Quaternion rotation)
        {
            if (value != null)
            {
                value.localRotation = rotation;
            }
        }
    }
}