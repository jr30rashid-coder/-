using UnityEngine;
using UnityEngine.Rendering;

namespace MonsterHunt.Monster
{
    public sealed class TelegraphIndicator : MonoBehaviour
    {
        private MeshRenderer meshRenderer;
        private Material material;
        private Color baseColor;
        private float duration;
        private float elapsed;
        private Vector3 baseScale = Vector3.one;

        public static TelegraphIndicator CreateCircle(Vector3 position, float radius, Color color, float duration)
        {
            TelegraphIndicator indicator = Create("TelegraphCircle", CreateSectorMesh(radius, 360f), color, duration);
            indicator.transform.position = position + Vector3.up * 0.04f;
            return indicator;
        }

        public static TelegraphIndicator CreateCone(Vector3 position, Vector3 forward, float radius, float angle, Color color, float duration)
        {
            TelegraphIndicator indicator = Create("TelegraphCone", CreateSectorMesh(radius, angle), color, duration);
            indicator.transform.position = position + Vector3.up * 0.04f;
            indicator.transform.rotation = Quaternion.LookRotation(forward.sqrMagnitude > 0.001f ? forward : Vector3.forward, Vector3.up);
            return indicator;
        }

        public static TelegraphIndicator CreateLine(Vector3 start, Vector3 end, float width, Color color, float duration)
        {
            Vector3 direction = end - start;
            direction.y = 0f;
            float length = Mathf.Max(0.1f, direction.magnitude);
            TelegraphIndicator indicator = Create("TelegraphLine", CreateLineMesh(width, length), color, duration);
            indicator.transform.position = start + Vector3.up * 0.04f;
            indicator.transform.rotation = Quaternion.LookRotation(direction.sqrMagnitude > 0.001f ? direction.normalized : Vector3.forward, Vector3.up);
            return indicator;
        }

        public void SetProgress(float progress)
        {
            progress = Mathf.Clamp01(progress);
            if (material != null)
            {
                Color color = baseColor;
                color.a = baseColor.a * Mathf.Lerp(0.45f, 1f, progress);
                material.color = color;
            }

            transform.localScale = baseScale * (1f + 0.04f * Mathf.Sin(progress * Mathf.PI));
        }

        public void Dismiss()
        {
            Destroy(gameObject);
        }

        private static TelegraphIndicator Create(string name, Mesh mesh, Color color, float duration)
        {
            GameObject indicatorObject = new GameObject(name);
            MeshFilter filter = indicatorObject.AddComponent<MeshFilter>();
            filter.sharedMesh = mesh;
            MeshRenderer renderer = indicatorObject.AddComponent<MeshRenderer>();
            renderer.shadowCastingMode = ShadowCastingMode.Off;
            renderer.receiveShadows = false;

            Shader shader = Shader.Find("Sprites/Default");
            if (shader == null)
            {
                shader = Shader.Find("Unlit/Transparent");
            }

            Material material = new Material(shader);
            material.color = color;
            renderer.sharedMaterial = material;

            TelegraphIndicator indicator = indicatorObject.AddComponent<TelegraphIndicator>();
            indicator.meshRenderer = renderer;
            indicator.material = material;
            indicator.baseColor = color;
            indicator.duration = Mathf.Max(0.05f, duration);
            indicator.baseScale = indicatorObject.transform.localScale;
            return indicator;
        }

        private static Mesh CreateSectorMesh(float radius, float angle)
        {
            int segments = Mathf.Max(2, Mathf.CeilToInt(angle / 8f));
            Vector3[] vertices = new Vector3[segments + 2];
            int[] triangles = new int[segments * 3];
            vertices[0] = Vector3.zero;

            for (int i = 0; i <= segments; i++)
            {
                float localAngle = -angle * 0.5f + angle * i / segments;
                Vector3 direction = Quaternion.Euler(0f, localAngle, 0f) * Vector3.forward;
                vertices[i + 1] = direction * radius;
            }

            for (int i = 0; i < segments; i++)
            {
                triangles[i * 3] = 0;
                triangles[i * 3 + 1] = i + 1;
                triangles[i * 3 + 2] = i + 2;
            }

            Mesh mesh = new Mesh();
            mesh.name = "TelegraphSector";
            mesh.vertices = vertices;
            mesh.triangles = triangles;
            mesh.RecalculateNormals();
            mesh.RecalculateBounds();
            return mesh;
        }

        private static Mesh CreateLineMesh(float width, float length)
        {
            float halfWidth = width * 0.5f;
            Mesh mesh = new Mesh();
            mesh.name = "TelegraphLine";
            mesh.vertices = new[]
            {
                new Vector3(-halfWidth, 0f, 0f),
                new Vector3(halfWidth, 0f, 0f),
                new Vector3(-halfWidth, 0f, length),
                new Vector3(halfWidth, 0f, length)
            };
            mesh.triangles = new[] { 0, 2, 1, 2, 3, 1 };
            mesh.RecalculateNormals();
            mesh.RecalculateBounds();
            return mesh;
        }

        private void Update()
        {
            elapsed += Time.deltaTime;
            if (material != null)
            {
                float pulse = 0.85f + 0.15f * Mathf.Sin(elapsed * 10f);
                Color color = material.color;
                color.a = Mathf.Clamp01(color.a * pulse);
                material.color = color;
            }

            if (elapsed > duration + 1f)
            {
                Destroy(gameObject);
            }
        }

        private void OnDestroy()
        {
            if (material != null)
            {
                Destroy(material);
            }
        }
    }
}