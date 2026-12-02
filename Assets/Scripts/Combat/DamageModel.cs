using UnityEngine;

namespace MonsterHunt.Combat
{
    public enum BodyPart
    {
        Body,
        Head,
        Tail
    }

    public struct DamageInfo
    {
        public float amount;
        public BodyPart bodyPart;
        public Vector3 point;
        public Vector3 direction;
        public float knockback;
        public GameObject attacker;
    }

    public interface IDamageReceiver
    {
        bool ReceiveDamage(DamageInfo damage);
    }
}