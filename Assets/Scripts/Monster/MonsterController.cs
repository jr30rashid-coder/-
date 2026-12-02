using System;
using System.Collections.Generic;
using UnityEngine;
using MonsterHunt.Combat;
using MonsterHunt.Player;

namespace MonsterHunt.Monster
{
    public enum MonsterState
    {
        Patrol,
        Alert,
        Chase,
        TelegraphedAttack,
        Enraged,
        Staggered,
        LimpingFlee,
        Dead
    }

    [RequireComponent(typeof(CharacterController))]
    public sealed class MonsterController : MonoBehaviour
    {
        [SerializeField] private MonsterDefinition definition;
        [SerializeField] private CombatTarget combatTarget;
        [SerializeField] private MonsterVisualRig visualRig;
        [SerializeField] private LockOnTarget lockOnTarget;
        [SerializeField] private Transform player;
        [SerializeField] private PlayerCombatStats playerStats;
        [SerializeField] private ThirdPersonOrbitCamera playerCamera;
        [SerializeField] private Transform attackOrigin;
        [SerializeField] private Transform groundPoint;
        [SerializeField] private MonsterPart headPart;
        [SerializeField] private MonsterPart tailPart;
        [SerializeField] private LootDrop[] defeatLoot = Array.Empty<LootDrop>();
        [SerializeField, Min(0f)] private float defeatLootScatter = 2f;

        private CharacterController characterController;
        private MonsterState state = MonsterState.Patrol;
        private float stateTime;
        private float globalAttackCooldown;
        private float[] attackCooldowns = Array.Empty<float>();
        private float decisionTimer;
        private Vector3 spawnPosition;
        private Vector3 patrolDestination;
        private float patrolWaitTimer;
        private bool enraged;
        private bool limping;
        private bool enrageTriggered;
        private bool limpTriggered;
        private MonsterAttackDefinition currentAttack;
        private int currentAttackIndex = -1;
        private TelegraphIndicator telegraph;
        private int attackPhase;
        private float phaseTime;
        private Vector3 attackDirection = Vector3.forward;
        private Vector3 attackTargetPosition;
        private bool attackHitApplied;
        private float chargeTravelled;
        private Vector3 leapStart;
        private Vector3 leapEnd;
        private float verticalVelocity;
        private bool deathHandled;
        private float activeStaggerDuration = 1.4f;

        public event Action<MonsterController> StateChanged;

        public MonsterState State => state;
        public bool IsEnraged => enraged;
        public bool IsLimping => limping;
        public MonsterDefinition Definition => definition;
        public MonsterVisualRig VisualRig => visualRig;
        public CombatTarget CombatTarget => combatTarget;
        public MonsterPart HeadPart => headPart;
        public MonsterPart TailPart => tailPart;
        public string CurrentAttackLabel => currentAttack != null ? currentAttack.label : string.Empty;

        private void Awake()
        {
            characterController = GetComponent<CharacterController>();
            spawnPosition = transform.position;
            if (definition != null)
            {
                attackCooldowns = new float[definition.attacks.Length];
            }

            ChoosePatrolDestination();
        }

        private void OnEnable()
        {
            if (combatTarget != null)
            {
                combatTarget.HitReceived += HandleHitReceived;
                combatTarget.Defeated += HandleDefeated;
                combatTarget.Respawned += HandleRespawned;
            }
        }

        private void Start()
        {
            if (player == null)
            {
                PlayerMotor motor = FindObjectOfType<PlayerMotor>();
                if (motor != null)
                {
                    player = motor.transform;
                }
            }

            if (playerStats == null && player != null)
            {
                playerStats = player.GetComponent<PlayerCombatStats>();
            }

            if (playerCamera == null)
            {
                playerCamera = FindObjectOfType<ThirdPersonOrbitCamera>();
            }
        }

        private void OnDisable()
        {
            if (combatTarget != null)
            {
                combatTarget.HitReceived -= HandleHitReceived;
                combatTarget.Defeated -= HandleDefeated;
                combatTarget.Respawned -= HandleRespawned;
            }

            DismissTelegraph();
        }

        private void Update()
        {
            if (definition == null || combatTarget == null)
            {
                return;
            }

            float deltaTime = Time.deltaTime;
            if (deltaTime <= 0f)
            {
                return;
            }

            stateTime += deltaTime;
            if (globalAttackCooldown > 0f)
            {
                globalAttackCooldown -= deltaTime;
            }

            for (int i = 0; i < attackCooldowns.Length; i++)
            {
                if (attackCooldowns[i] > 0f)
                {
                    attackCooldowns[i] -= deltaTime;
                }
            }

            if (state == MonsterState.Dead)
            {
                return;
            }

            if (combatTarget.IsDefeated)
            {
                EnterState(MonsterState.Dead);
                return;
            }

            UpdateEnrageAndLimp();

            switch (state)
            {
                case MonsterState.Patrol:
                    UpdatePatrol(deltaTime);
                    break;
                case MonsterState.Alert:
                    UpdateAlert(deltaTime);
                    break;
                case MonsterState.Chase:
                    UpdateCombatMovement(deltaTime, false);
                    break;
                case MonsterState.Enraged:
                    UpdateCombatMovement(deltaTime, true);
                    break;
                case MonsterState.TelegraphedAttack:
                    UpdateAttack(deltaTime);
                    break;
                case MonsterState.Staggered:
                    if (visualRig != null)
                    {
                        visualRig.SetMovement(0f, limping);
                    }

                    Move(Vector3.zero, 0f, deltaTime);
                    if (stateTime >= activeStaggerDuration)
                    {
                        if (limping)
                        {
                            EnterState(MonsterState.LimpingFlee);
                        }
                        else
                        {
                            EnterState(enraged ? MonsterState.Enraged : MonsterState.Chase);
                        }
                    }
                    break;
                case MonsterState.LimpingFlee:
                    UpdateLimpingFlee(deltaTime);
                    break;
            }
        }

        public void OnPartBroken(MonsterPart part)
        {
            OnPartBroken(part, definition != null ? definition.staggerDuration : 1.4f);
        }

        public void OnPartBroken(MonsterPart part, float staggerDuration)
        {
            if (state == MonsterState.Dead)
            {
                return;
            }

            if (visualRig != null)
            {
                visualRig.SetPartBroken(part != null ? part.BodyPart : BodyPart.Body);
            }

            DismissTelegraph();
            currentAttack = null;
            activeStaggerDuration = Mathf.Max(0.1f, staggerDuration);
            EnterState(MonsterState.Staggered);
            stateTime = 0f;
        }

        private void UpdateEnrageAndLimp()
        {
            float fraction = combatTarget.NormalizedHealth;
            if (!enrageTriggered && fraction <= definition.enrageHealthFraction)
            {
                enrageTriggered = true;
                enraged = true;
                if (visualRig != null)
                {
                    visualRig.SetEnraged(true);
                }

                if (state != MonsterState.LimpingFlee && state != MonsterState.Staggered && state != MonsterState.TelegraphedAttack)
                {
                    EnterState(MonsterState.Enraged);
                }
            }

            if (!limpTriggered && fraction <= definition.limpHealthFraction)
            {
                limpTriggered = true;
                limping = true;
                if (state != MonsterState.Staggered && state != MonsterState.Dead)
                {
                    EnterState(MonsterState.LimpingFlee);
                }
            }
        }

        private void UpdatePatrol(float deltaTime)
        {
            if (player != null && CanDetectPlayer())
            {
                EnterState(MonsterState.Alert);
                return;
            }

            Vector3 toDestination = patrolDestination - transform.position;
            toDestination.y = 0f;
            if (toDestination.magnitude < 0.5f)
            {
                patrolWaitTimer += deltaTime;
                Move(Vector3.zero, 0f, deltaTime);
                if (visualRig != null)
                {
                    visualRig.SetMovement(0f, limping);
                }

                if (patrolWaitTimer >= definition.patrolWaitTime)
                {
                    patrolWaitTimer = 0f;
                    ChoosePatrolDestination();
                }
            }
            else
            {
                Move(toDestination.normalized, definition.patrolSpeed, deltaTime);
                if (visualRig != null)
                {
                    visualRig.SetMovement(definition.patrolSpeed / definition.chaseSpeed, limping);
                }
            }
        }

        private void UpdateAlert(float deltaTime)
        {
            FacePlayer(deltaTime);
            Move(Vector3.zero, 0f, deltaTime);
            if (stateTime >= definition.roarDuration)
            {
                EnterState(enraged ? MonsterState.Enraged : MonsterState.Chase);
            }
        }

        private void UpdateCombatMovement(float deltaTime, bool enragedMovement)
        {
            if (player == null)
            {
                EnterState(MonsterState.Patrol);
                return;
            }

            float distance = DistanceToPlayer();
            if (distance > definition.sightRange * 1.7f)
            {
                EnterState(MonsterState.Patrol);
                return;
            }

            FacePlayer(deltaTime);
            float speed = definition.chaseSpeed * (enragedMovement ? definition.enragedSpeedMultiplier : 1f);
            bool moving = distance > 2.6f;
            Move(moving ? transform.forward : Vector3.zero, moving ? speed : 0f, deltaTime);

            if (visualRig != null)
            {
                visualRig.SetMovement(moving ? speed / definition.chaseSpeed : 0f, limping);
            }

            decisionTimer -= deltaTime;
            if (decisionTimer <= 0f)
            {
                decisionTimer = definition.attackDecisionInterval * (enragedMovement ? 0.7f : 1f);
                if (TryStartAttack())
                {
                    return;
                }
            }
        }

        private void UpdateLimpingFlee(float deltaTime)
        {
            Vector3 away = player != null ? transform.position - player.position : -transform.forward;
            away.y = 0f;
            if (away.sqrMagnitude < 0.01f)
            {
                away = -transform.forward;
            }

            Move(away.normalized, definition.patrolSpeed * 0.9f, deltaTime);
            if (visualRig != null)
            {
                visualRig.SetMovement(0.55f, true);
            }

            if (stateTime >= definition.limpDuration)
            {
                ChoosePatrolDestination();
                EnterState(MonsterState.Patrol);
            }
        }

        private void UpdateAttack(float deltaTime)
        {
            if (currentAttack == null)
            {
                EnterState(enraged ? MonsterState.Enraged : MonsterState.Chase);
                return;
            }

            phaseTime += deltaTime;
            if (attackPhase == 0)
            {
                if (telegraph != null)
                {
                    telegraph.SetProgress(phaseTime / currentAttack.windup);
                }

                if (phaseTime >= currentAttack.windup)
                {
                    DismissTelegraph();
                    attackPhase = 1;
                    phaseTime = 0f;
                    BeginActiveAttack();
                }
            }
            else if (attackPhase == 1)
            {
                if (currentAttack.type == MonsterAttackType.Charge)
                {
                    UpdateCharge(deltaTime);
                }
                else if (currentAttack.type == MonsterAttackType.LeapSlam)
                {
                    UpdateLeap(deltaTime);
                }
                else if (phaseTime >= currentAttack.activeDuration)
                {
                    attackPhase = 2;
                    phaseTime = 0f;
                }
            }
            else if (phaseTime >= currentAttack.recovery)
            {
                currentAttack = null;
                EnterState(enraged ? MonsterState.Enraged : MonsterState.Chase);
            }
        }

        private void BeginActiveAttack()
        {
            if (currentAttack == null)
            {
                return;
            }

            switch (currentAttack.type)
            {
                case MonsterAttackType.Bite:
                case MonsterAttackType.TailSwipe:
                    ApplyConeDamage();
                    break;
                case MonsterAttackType.Charge:
                    chargeTravelled = 0f;
                    attackDirection = transform.forward;
                    break;
                case MonsterAttackType.LeapSlam:
                    leapStart = transform.position;
                    leapEnd = attackTargetPosition;
                    leapEnd.y = 0f;
                    break;
            }
        }

        private void UpdateCharge(float deltaTime)
        {
            float step = currentAttack.moveSpeed * deltaTime;
            Vector3 before = transform.position;
            CollisionFlags flags = characterController.Move(transform.forward * step + Vector3.up * verticalVelocity * deltaTime);
            Vector3 flatDelta = transform.position - before;
            flatDelta.y = 0f;
            chargeTravelled += flatDelta.magnitude;

            if (!attackHitApplied && player != null && FlatDistance(transform.position, player.position) <= currentAttack.radius)
            {
                attackHitApplied = true;
                HitPlayer();
            }

            if (chargeTravelled >= currentAttack.moveDistance || (flags & CollisionFlags.Sides) != 0)
            {
                attackPhase = 2;
                phaseTime = 0f;
            }
        }

        private void UpdateLeap(float deltaTime)
        {
            float normalized = Mathf.Clamp01(phaseTime / currentAttack.activeDuration);
            Vector3 desired = Vector3.Lerp(leapStart, leapEnd, normalized);
            desired.y += Mathf.Sin(normalized * Mathf.PI) * currentAttack.leapHeight;
            characterController.Move(desired - transform.position);

            if (normalized >= 1f)
            {
                if (!attackHitApplied)
                {
                    attackHitApplied = true;
                    if (player != null && FlatDistance(transform.position, player.position) <= currentAttack.radius)
                    {
                        HitPlayer();
                    }
                }

                if (playerCamera != null)
                {
                    playerCamera.AddShake(currentAttack.cameraShake);
                }

                attackPhase = 2;
                phaseTime = 0f;
            }
        }

        private void ApplyConeDamage()
        {
            if (player == null || attackHitApplied)
            {
                return;
            }

            Vector3 origin = attackOrigin != null ? attackOrigin.position : transform.position;
            Vector3 toPlayer = player.position - origin;
            Vector3 flat = toPlayer;
            flat.y = 0f;
            bool inRange = toPlayer.magnitude <= currentAttack.radius;
            bool inArc = flat.sqrMagnitude < 0.001f || Vector3.Angle(transform.forward, flat) <= currentAttack.arc * 0.5f;
            if (inRange && inArc)
            {
                attackHitApplied = true;
                HitPlayer();
            }
        }

        private void HitPlayer()
        {
            if (playerStats == null)
            {
                return;
            }

            Vector3 direction = playerStats.transform.position - transform.position;
            direction.y = 0f;
            DamageInfo damage = new DamageInfo
            {
                amount = currentAttack.damage,
                bodyPart = BodyPart.Body,
                point = playerStats.transform.position,
                direction = direction.sqrMagnitude > 0.001f ? direction.normalized : transform.forward,
                knockback = 0f,
                attacker = gameObject
            };

            playerStats.ReceiveDamage(damage);
            if (playerCamera != null)
            {
                playerCamera.AddShake(currentAttack.cameraShake);
            }
        }

        private bool TryStartAttack()
        {
            if (globalAttackCooldown > 0f || definition.attacks.Length == 0 || player == null)
            {
                return false;
            }

            float distance = DistanceToPlayer();
            List<int> available = new List<int>();
            for (int i = 0; i < definition.attacks.Length; i++)
            {
                MonsterAttackDefinition attack = definition.attacks[i];
                if (attack != null && attackCooldowns[i] <= 0f && distance >= attack.minRange && distance <= attack.maxRange)
                {
                    available.Add(i);
                }
            }

            if (available.Count == 0)
            {
                return false;
            }

            int index = available[UnityEngine.Random.Range(0, available.Count)];
            StartAttack(index);
            return true;
        }

        private void StartAttack(int index)
        {
            currentAttackIndex = index;
            currentAttack = definition.attacks[index];
            attackCooldowns[index] = currentAttack.cooldown;
            globalAttackCooldown = definition.globalAttackCooldown * (enraged ? 0.7f : 1f);
            state = MonsterState.TelegraphedAttack;
            stateTime = 0f;
            attackPhase = 0;
            phaseTime = 0f;
            attackHitApplied = false;

            Vector3 toPlayer = player != null ? player.position - transform.position : transform.forward;
            toPlayer.y = 0f;
            attackDirection = toPlayer.sqrMagnitude > 0.001f ? toPlayer.normalized : transform.forward;
            attackTargetPosition = player != null ? player.position : transform.position + attackDirection * 5f;
            transform.rotation = Quaternion.LookRotation(attackDirection, Vector3.up);
            CreateTelegraph();
            if (visualRig != null)
            {
                visualRig.SetMovement(0f, limping);
                visualRig.PlayAttack(currentAttack.type, currentAttack.windup, currentAttack.activeDuration, currentAttack.recovery);
            }

            StateChanged?.Invoke(this);
        }

        private void CreateTelegraph()
        {
            if (currentAttack == null)
            {
                return;
            }

            Vector3 origin = groundPoint != null ? groundPoint.position : transform.position;
            Color color = currentAttack.telegraphColor;
            switch (currentAttack.type)
            {
                case MonsterAttackType.Bite:
                case MonsterAttackType.TailSwipe:
                    telegraph = TelegraphIndicator.CreateCone(origin, attackDirection, currentAttack.radius, currentAttack.arc, color, currentAttack.windup);
                    break;
                case MonsterAttackType.Charge:
                    telegraph = TelegraphIndicator.CreateLine(origin, origin + attackDirection * currentAttack.moveDistance, currentAttack.radius * 2f, color, currentAttack.windup);
                    break;
                case MonsterAttackType.LeapSlam:
                    telegraph = TelegraphIndicator.CreateCircle(attackTargetPosition, currentAttack.radius, color, currentAttack.windup);
                    break;
            }
        }

        private void DismissTelegraph()
        {
            if (telegraph != null)
            {
                telegraph.Dismiss();
                telegraph = null;
            }
        }

        private void EnterState(MonsterState newState)
        {
            if (newState != MonsterState.TelegraphedAttack)
            {
                DismissTelegraph();
                if (currentAttack != null)
                {
                    currentAttack = null;
                }
            }

            if (newState == MonsterState.Dead)
            {
                if (deathHandled)
                {
                    return;
                }

                deathHandled = true;
                DismissTelegraph();
                SpawnDefeatLoot();
            }

            state = newState;
            stateTime = 0f;
            switch (state)
            {
                case MonsterState.Alert:
                    if (visualRig != null)
                    {
                        visualRig.SetMovement(0f, limping);
                        visualRig.PlayRoar(definition.roarDuration);
                    }
                    break;
                case MonsterState.Enraged:
                    if (visualRig != null)
                    {
                        visualRig.SetEnraged(true);
                        visualRig.PlayRoar(definition.roarDuration * 0.7f);
                    }
                    break;
                case MonsterState.Staggered:
                    if (visualRig != null)
                    {
                        visualRig.PlayStagger(activeStaggerDuration);
                    }
                    break;
                case MonsterState.LimpingFlee:
                    if (visualRig != null)
                    {
                        visualRig.SetMovement(0.5f, true);
                    }
                    break;
                case MonsterState.Dead:
                    if (visualRig != null)
                    {
                        visualRig.PlayDeath();
                    }

                    if (characterController != null)
                    {
                        characterController.enabled = false;
                    }
                    break;
            }

            StateChanged?.Invoke(this);
        }

        private void Move(Vector3 direction, float speed, float deltaTime)
        {
            if (characterController == null || !characterController.enabled)
            {
                return;
            }

            if (characterController.isGrounded && verticalVelocity < 0f)
            {
                verticalVelocity = -2f;
            }
            else
            {
                verticalVelocity -= 20f * deltaTime;
            }

            Vector3 velocity = direction * speed + Vector3.up * verticalVelocity;
            characterController.Move(velocity * deltaTime);

            if (direction.sqrMagnitude > 0.001f)
            {
                Quaternion targetRotation = Quaternion.LookRotation(direction.normalized, Vector3.up);
                transform.rotation = Quaternion.Slerp(transform.rotation, targetRotation, 1f - Mathf.Exp(-definition.turnSharpness * deltaTime));
            }
        }

        private void FacePlayer(float deltaTime)
        {
            if (player == null)
            {
                return;
            }

            Vector3 direction = player.position - transform.position;
            direction.y = 0f;
            if (direction.sqrMagnitude < 0.001f)
            {
                return;
            }

            Quaternion targetRotation = Quaternion.LookRotation(direction.normalized, Vector3.up);
            transform.rotation = Quaternion.Slerp(transform.rotation, targetRotation, 1f - Mathf.Exp(-definition.turnSharpness * deltaTime));
        }

        private bool CanDetectPlayer()
        {
            if (player == null)
            {
                return false;
            }

            Vector3 toPlayer = player.position - transform.position;
            float distance = toPlayer.magnitude;
            if (distance > definition.sightRange)
            {
                return false;
            }

            if (distance <= definition.aggroRange)
            {
                return true;
            }

            return Vector3.Angle(transform.forward, toPlayer) <= definition.sightAngle * 0.5f;
        }

        private float DistanceToPlayer()
        {
            return player != null ? Vector3.Distance(transform.position, player.position) : float.MaxValue;
        }

        private static float FlatDistance(Vector3 a, Vector3 b)
        {
            a.y = 0f;
            b.y = 0f;
            return Vector3.Distance(a, b);
        }

        private void ChoosePatrolDestination()
        {
            Vector2 offset = UnityEngine.Random.insideUnitCircle * (definition != null ? definition.patrolRadius : 8f);
            patrolDestination = spawnPosition + new Vector3(offset.x, 0f, offset.y);
        }

        private void HandleHitReceived(CombatTarget target, DamageInfo damage)
        {
            if (state == MonsterState.Patrol)
            {
                EnterState(MonsterState.Alert);
            }
        }

        private void HandleDefeated(CombatTarget target)
        {
            EnterState(MonsterState.Dead);
        }

        private void HandleRespawned(CombatTarget target)
        {
            deathHandled = false;
            currentAttack = null;
            currentAttackIndex = -1;
            enraged = false;
            limping = false;
            enrageTriggered = false;
            limpTriggered = false;
            globalAttackCooldown = 0f;
            decisionTimer = 0f;
            verticalVelocity = 0f;
            activeStaggerDuration = definition != null ? definition.staggerDuration : 1.4f;
            for (int i = 0; i < attackCooldowns.Length; i++)
            {
                attackCooldowns[i] = 0f;
            }

            if (headPart != null)
            {
                headPart.ResetPart();
            }

            if (tailPart != null)
            {
                tailPart.ResetPart();
            }

            if (visualRig != null)
            {
                visualRig.ResetVisuals();
            }

            if (characterController != null)
            {
                characterController.enabled = false;
            }

            transform.SetPositionAndRotation(spawnPosition, Quaternion.identity);
            if (characterController != null)
            {
                characterController.enabled = true;
            }

            EnterState(MonsterState.Patrol);
        }

        private void SpawnDefeatLoot()
        {
            for (int i = 0; i < defeatLoot.Length; i++)
            {
                LootDrop drop = defeatLoot[i];
                if (drop.quantity <= 0)
                {
                    drop.quantity = 1;
                }

                Vector2 scatter = UnityEngine.Random.insideUnitCircle * defeatLootScatter;
                Vector3 position = transform.position + new Vector3(scatter.x, 0.5f + i * 0.15f, scatter.y);
                LootPickup.Spawn(position, drop);
            }
        }
    }
}