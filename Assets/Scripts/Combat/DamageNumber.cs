using UnityEngine;

namespace MonsterHunt.Combat
{
    public sealed class DamageNumber : MonoBehaviour
    {
        private TextMesh textMesh;
        private Color baseColor;
        private float lifetime = 0.85f;
        private float riseSpeed = 1.4f;
        private float elapsed;
        private Vector3 drift;

        public static void Spawn(Vector3 position, float amount, Color color, CombatSettings settings)
        {
            GameObject numberObject = new GameObject("DamageNumber");
            numberObject.transform.position = position;
            DamageNumber number = numberObject.AddComponent<DamageNumber>();
            number.Initialize(amount, color, settings);
        }

        private void Initialize(float amount, Color color, CombatSettings settings)
        {
            lifetime = settings != null ? settings.damageNumberLifetime : 0.85f;
            riseSpeed = settings != null ? settings.damageNumberRiseSpeed : 1.4f;
            baseColor = color;
            drift = new Vector3(Random.Range(-0.25f, 0.25f), 0f, Random.Range(-0.15f, 0.15f));

            Font font = null;
            try
            {
                font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            }
            catch (System.ArgumentException)
            {
                font = Resources.GetBuiltinResource<Font>("Arial.ttf");
            }

            textMesh = gameObject.AddComponent<TextMesh>();
            textMesh.text = Mathf.RoundToInt(amount).ToString();
            textMesh.font = font;
            textMesh.fontSize = 64;
            textMesh.characterSize = 0.055f;
            textMesh.anchor = TextAnchor.MiddleCenter;
            textMesh.alignment = TextAnchor.Center;
            textMesh.fontStyle = FontStyle.Bold;
            textMesh.color = color;

            MeshRenderer renderer = GetComponent<MeshRenderer>();
            if (font != null)
            {
                renderer.sharedMaterial = font.material;
            }
        }

        private void Update()
        {
            float deltaTime = Time.deltaTime;
            elapsed += deltaTime;
            if (elapsed >= lifetime)
            {
                Destroy(gameObject);
                return;
            }

            float normalized = Mathf.Clamp01(elapsed / lifetime);
            transform.position += (Vector3.up * riseSpeed + drift) * deltaTime;
            float scale = Mathf.Lerp(0.85f, 1.1f, Mathf.Sin(normalized * Mathf.PI));
            transform.localScale = Vector3.one * scale;

            if (textMesh != null)
            {
                Color color = baseColor;
                color.a = 1f - normalized * normalized;
                textMesh.color = color;
            }
        }

        private void LateUpdate()
        {
            Camera mainCamera = Camera.main;
            if (mainCamera != null)
            {
                transform.rotation = mainCamera.transform.rotation;
            }
        }
    }
}