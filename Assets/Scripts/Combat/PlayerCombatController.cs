using System.Collections.Generic;
using UnityEngine;
using MonsterHunt.Player;

namespace MonsterHunt.Combat
{
    public sealed class PlayerCombatController : MonoBehaviour
    {
        private enum CombatState
        {
            Locomotion,
            Attack,
            Dodge
        }

        [SerializeField] private PlayerInputRouter inputRouter;
        [SerializeField] private PlayerMotor motor;
        [SerializeField] private PlayerCombatStats stats;
        [SerializeField] private WeaponSwitcher weaponSwitcher;
        [SerializeField] private LockOnController lockOn;
        [SerializeField] private ThirdPersonOrbitCamera orbitCamera;
        [SerializeField] private PlayerVisualRig visualRig;
        [SerializeField] private CombatSettings settings;
        [SerializeField] private Transform attackOrigin;
        [SerializeField] private LayerMask hitboxLayers;
        [SerializeField, Min(1f)] private float attackTurnSharpness = 12f;

        private readonly HashSet<IDamageReceiver> hitReceivers = new HashSet<IDamageReceiver>();
        private CombatState state = CombatState.Locomotion;
        private AttackStep currentStep;
        private AttackKind currentKind;
        private int comboIndex;
        private float stateTime;
        private bool queuedAttack;
        private AttackKind queuedKind;
        private bool[] hitMomentsDone = new bool[0];
        private float dodgeDuration = 0.55f;

        public bool IsAttacking => state == CombatState.Attack;
        public bool IsDodging => state == CombatState.Dodge;
        public int CurrentComboIndex => state == CombatState.Attack ? comboIndex : -1;
        public string CurrentAttackLabel => currentStep != null ? currentStep.label : string.Empty;
        public WeaponDefinition CurrentWeapon => weaponSwitcher != null ? weaponSwitcher.CurrentWeapon : null;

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

            if (stats != null)
            {
                stats.SetInvulnerable(false);
            }

            state = CombatState.Locomotion;
            currentStep = null;
            queuedAttack = false;
        }

        private void Update()
        {
            float deltaTime = Time.deltaTime;
            if (deltaTime < 0f)
            {
                return;
            }

            if (state == CombatState.Attack)
            {
                UpdateAttack(deltaTime);
            }
            else if (state == CombatState.Dodge)
            {
                UpdateDodge(deltaTime);
            }
        }

        private void HandleAction(PlayerAction action)
        {
            switch (action)
            {
                case PlayerAction.LightAttack:
                    RequestAttack(AttackKind.Light);
                    break;
                case PlayerAction.HeavyAttack:
                    RequestAttack(AttackKind.Heavy);
                    break;
                case PlayerAction.Dodge:
                    TryDodge();
                    break;
                case PlayerAction.SwapWeapon:
                    if (state == CombatState.Locomotion && weaponSwitcher != null)
                    {
                        weaponSwitcher.CycleWeapon();
                    }
                    break;
            }
        }

        private void RequestAttack(AttackKind kind)
        {
            if (state == CombatState.Attack)
            {
                queuedAttack = true;
                queuedKind = kind;
                return;
            }

            TryBeginAttack(kind, 0);
        }

        private bool TryBeginAttack(AttackKind kind, int index, bool allowDuringAttack = false)
        {
            bool validState = allowDuringAttack
                ? state == CombatState.Attack || state == CombatState.Locomotion
                : state == CombatState.Locomotion;
            if (!validState || weaponSwitcher == null || stats == null)
            {
                return false;
            }

            WeaponDefinition weapon = weaponSwitcher.CurrentWeapon;
            if (weapon == null)
            {
                return false;
            }

            AttackStep[] combo = weapon.GetCombo(kind);
            if (combo == null || index < 0 || index >= combo.Length || combo[index] == null)
            {
                return false;
            }

            if (!stats.TryConsumeStamina(combo[index].staminaCost))
            {
                return false;
            }

            StartAttack(kind, index);
            return true;
        }

        private void StartAttack(AttackKind kind, int index)
        {
            WeaponDefinition weapon = CurrentWeapon;
            if (weapon == null)
            {
                return;
            }

            AttackStep[] combo = weapon.GetCombo(kind);
            currentStep = combo[index];
            currentKind = kind;
            comboIndex = index;
            state = CombatState.Attack;
            stateTime = 0f;
            queuedAttack = false;
            hitReceivers.Clear();
            hitMomentsDone = new bool[currentStep.hitMoments != null ? currentStep.hitMoments.Length : 0];

            stats.BlockStaminaRegen(currentStep.duration + 0.2f);
            Vector3 attackDirection = GetAttackDirection();
            if (attackDirection.sqrMagnitude > 0.001f && motor != null)
            {
                motor.FaceDirection(attackDirection, 100f);
                if (currentStep.lungeDistance > 0f)
                {
                    float lungeDuration = Mathf.Max(0.1f, currentStep.duration * 0.4f);
                    motor.ApplyPlanarImpulse(attackDirection * (currentStep.lungeDistance / lungeDuration));
                }
            }

            if (visualRig != null)
            {
                visualRig.PlayAttack(currentStep, comboIndex, kind);
            }
        }

        private void UpdateAttack(float deltaTime)
        {
            if (currentStep == null)
            {
                state = CombatState.Locomotion;
                return;
            }

            stateTime += deltaTime;

            if (motor != null && stateTime >= currentStep.duration * currentStep.comboWindowStart)
            {
                Vector3 steering = GetSteeringDirection();
                if (steering.sqrMagnitude > 0.001f)
                {
                    motor.FaceDirection(steering, attackTurnSharpness);
                }
            }

            if (currentStep.hitMoments != null)
            {
                for (int i = 0; i < currentStep.hitMoments.Length; i++)
                {
                    if (hitMomentsDone[i])
                    {
                        continue;
                    }

                    float moment = Mathf.Clamp01(currentStep.hitMoments[i]);
                    if (stateTime >= currentStep.duration * moment)
                    {
                        hitMomentsDone[i] = true;
                        hitReceivers.Clear();
                        PerformHit();
                    }
                }
            }

            if (queuedAttack && stateTime >= currentStep.duration * currentStep.comboWindowStart)
            {
                if (queuedKind == currentKind)
                {
                    WeaponDefinition weapon = CurrentWeapon;
                    AttackStep[] combo = weapon != null ? weapon.GetCombo(currentKind) : null;
                    queuedAttack = false;
                    if (combo != null && comboIndex + 1 < combo.Length)
                    {
                        if (TryBeginAttack(currentKind, comboIndex + 1, true))
                        {
                            return;
                        }
                    }
                }
                else if (stateTime >= currentStep.duration * 0.75f)
                {
                    state = CombatState.Locomotion;
                    currentStep = null;
                    queuedAttack = false;
                    TryBeginAttack(queuedKind, 0);
                    return;
                }
            }

            if (stateTime >= currentStep.duration)
            {
                AttackKind bufferedKind = queuedKind;
                bool startBufferedAttack = queuedAttack;
                state = CombatState.Locomotion;
                currentStep = null;
                queuedAttack = false;
                if (startBufferedAttack)
                {
                    TryBeginAttack(bufferedKind, 0);
                }
            }
        }

        private void PerformHit()
        {
            if (currentStep == null)
            {
                return;
            }

            Vector3 origin = attackOrigin != null ? attackOrigin.position : transform.position + Vector3.up;
            Vector3 forward = transform.forward;
            LayerMask mask = hitboxLayers;
            if (mask.value == 0 && settings != null)
            {
                mask = settings.hitboxLayers;
            }

            float queryRadius = currentStep.range + currentStep.radius;
            Collider[] colliders = Physics.OverlapSphere(origin, queryRadius, mask, QueryTriggerInteraction.Collide);
            bool hitAny = false;

            for (int i = 0; i < colliders.Length; i++)
            {
                Hitbox hitbox = colliders[i].GetComponent<Hitbox>();
                if (hitbox == null)
                {
                    continue;
                }

                IDamageReceiver receiver = hitbox.Receiver;
                if (receiver == null || hitReceivers.Contains(receiver))
                {
                    continue;
                }

                Vector3 toTarget = hitbox.Center - origin;
                if (toTarget.magnitude > queryRadius)
                {
                    continue;
                }

                Vector3 flatDirection = toTarget;
                flatDirection.y = 0f;
                if (flatDirection.sqrMagnitude > 0.001f && Vector3.Angle(forward, flatDirection) > currentStep.hitArc * 0.5f)
                {
                    continue;
                }

                WeaponDefinition weapon = CurrentWeapon;
                float multiplier = weapon != null ? weapon.damageMultiplier : 1f;
                DamageInfo damage = new DamageInfo
                {
                    amount = currentStep.damage * multiplier,
                    bodyPart = hitbox.BodyPart,
                    point = hitbox.Center,
                    direction = toTarget.sqrMagnitude > 0.001f ? toTarget.normalized : forward,
                    knockback = currentStep.knockback,
                    attacker = gameObject
                };

                if (hitbox.ReceiveDamage(damage))
                {
                    hitReceivers.Add(receiver);
                    hitAny = true;
                }
            }

            if (hitAny)
            {
                if (HitStopController.Instance != null)
                {
                    HitStopController.Instance.Request(currentStep.hitStopDuration);
                }

                if (orbitCamera != null)
                {
                    orbitCamera.AddShake(currentStep.cameraShake);
                }
            }
        }

        private void TryDodge()
        {
            if (state != CombatState.Locomotion || stats == null || motor == null)
            {
                return;
            }

            float staminaCost = settings != null ? settings.dodgeStaminaCost : 25f;
            if (!stats.TryConsumeStamina(staminaCost))
            {
                return;
            }

            Vector3 direction = GetMoveDirection();
            if (direction.sqrMagnitude < 0.001f)
            {
                direction = lockOn != null && lockOn.IsLocked ? -transform.forward : transform.forward;
            }

            dodgeDuration = settings != null ? settings.dodgeDuration : 0.55f;
            float dodgeSpeed = settings != null ? settings.dodgeSpeed : 10f;
            state = CombatState.Dodge;
            stateTime = 0f;
            queuedAttack = false;
            stats.BlockStaminaRegen(dodgeDuration + 0.2f);
            stats.SetInvulnerable(false);
            motor.StartDodge(direction.normalized, dodgeSpeed, dodgeDuration);

            if (visualRig != null)
            {
                visualRig.PlayDodge(dodgeDuration);
            }
        }

        private void UpdateDodge(float deltaTime)
        {
            stateTime += deltaTime;
            if (stats != null)
            {
                float start = settings != null ? settings.dodgeIFrameStart : 0.05f;
                float duration = settings != null ? settings.dodgeIFrameDuration : 0.30f;
                stats.SetInvulnerable(stateTime >= start && stateTime <= start + duration);
            }

            if (stateTime >= dodgeDuration)
            {
                if (stats != null)
                {
                    stats.SetInvulnerable(false);
                }

                state = CombatState.Locomotion;
            }
        }

        private Vector3 GetAttackDirection()
        {
            Vector3 steering = GetSteeringDirection();
            if (steering.sqrMagnitude > 0.001f)
            {
                return steering;
            }

            if (orbitCamera != null)
            {
                Vector3 cameraForward = orbitCamera.transform.forward;
                cameraForward.y = 0f;
                if (cameraForward.sqrMagnitude > 0.001f)
                {
                    return cameraForward.normalized;
                }
            }

            return transform.forward;
        }

        private Vector3 GetSteeringDirection()
        {
            if (lockOn != null && lockOn.IsLocked && lockOn.CurrentPoint != null)
            {
                Vector3 toTarget = lockOn.CurrentPoint.position - transform.position;
                toTarget.y = 0f;
                if (toTarget.sqrMagnitude > 0.001f)
                {
                    return toTarget.normalized;
                }
            }

            Vector2 input = inputRouter != null ? inputRouter.MoveInput : Vector2.zero;
            if (input.sqrMagnitude < 0.01f || motor == null)
            {
                return Vector3.zero;
            }

            return motor.GetCameraRelativeDirection(input);
        }

        private Vector3 GetMoveDirection()
        {
            Vector2 input = inputRouter != null ? inputRouter.MoveInput : Vector2.zero;
            if (input.sqrMagnitude < 0.01f || motor == null)
            {
                return Vector3.zero;
            }

            return motor.GetCameraRelativeDirection(input);
        }
    }
}