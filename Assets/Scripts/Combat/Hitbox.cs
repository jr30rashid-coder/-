using UnityEngine;

namespace MonsterHunt.Combat
{
    [RequireComponent(typeof(Collider))]
    public sealed class Hitbox : MonoBehaviour
    {
        [SerializeField] private BodyPart bodyPart = BodyPart.Body;
        [SerializeField, Min(0.1f)] private float damageMultiplier = 1f;
        [SerializeField] private MonoBehaviour receiverBehaviour;

        private Collider hitboxCollider;
        private IDamageReceiver receiver;

        public BodyPart BodyPart => bodyPart;
        public float DamageMultiplier => damageMultiplier;
        public Vector3 Center => hitboxCollider != null ? hitboxCollider.bounds.center : transform.position;
        public IDamageReceiver Receiver
        {
            get
            {
                if (receiver == null)
                {
                    ResolveReceiver();
                }

                return receiver;
            }
        }

        private void Awake()
        {
            hitboxCollider = GetComponent<Collider>();
            hitboxCollider.isTrigger = true;
            ResolveReceiver();
        }

        private void Reset()
        {
            Collider collider = GetComponent<Collider>();
            if (collider != null)
            {
                collider.isTrigger = true;
            }
        }

        public void Configure(BodyPart part, float multiplier, MonoBehaviour receiverObject)
        {
            bodyPart = part;
            damageMultiplier = Mathf.Max(0.1f, multiplier);
            receiverBehaviour = receiverObject;
            ResolveReceiver();
        }

        public void SetColliderEnabled(bool enabled)
        {
            if (hitboxCollider == null)
            {
                hitboxCollider = GetComponent<Collider>();
            }

            if (hitboxCollider != null)
            {
                hitboxCollider.enabled = enabled;
            }
        }

        public bool ReceiveDamage(DamageInfo damage)
        {
            if (receiver == null)
            {
                ResolveReceiver();
            }

            if (receiver == null)
            {
                return false;
            }

            damage.amount *= damageMultiplier;
            return receiver.ReceiveDamage(damage);
        }

        private void ResolveReceiver()
        {
            receiver = receiverBehaviour as IDamageReceiver;
            if (receiver == null)
            {
                receiver = GetComponentInParent<IDamageReceiver>();
            }
        }
    }
}