using UnityEngine;
using UnityEngine.EventSystems;

namespace MonsterHunt.UI
{
    /// <summary>
    /// A floating left-side joystick. The background moves to the initial touch
    /// point and the handle is clamped to a configurable circular radius.
    /// </summary>
    public sealed class FloatingJoystick : MonoBehaviour, IPointerDownHandler, IDragHandler, IPointerUpHandler
    {
        [SerializeField] private RectTransform activationArea;
        [SerializeField] private RectTransform background;
        [SerializeField] private RectTransform handle;
        [SerializeField, Min(16f)] private float radius = 92f;
        [SerializeField, Range(0f, 0.5f)] private float deadZone = 0.1f;

        private int activePointerId = -1;
        private bool isTracking;

        public Vector2 Value { get; private set; }
        public bool IsActive => isTracking;

        private void Awake()
        {
            SetVisualActive(false);
            Value = Vector2.zero;
            if (handle != null)
            {
                handle.localPosition = Vector3.zero;
            }
        }

        public void OnPointerDown(PointerEventData eventData)
        {
            if (isTracking || activationArea == null || background == null || handle == null)
            {
                return;
            }

            isTracking = true;
            activePointerId = eventData.pointerId;
            SetVisualActive(true);
            UpdateJoystick(eventData);
        }

        public void OnDrag(PointerEventData eventData)
        {
            if (!isTracking || eventData.pointerId != activePointerId)
            {
                return;
            }

            UpdateJoystick(eventData);
        }

        public void OnPointerUp(PointerEventData eventData)
        {
            if (!isTracking || eventData.pointerId != activePointerId)
            {
                return;
            }

            ResetJoystick();
        }

        private void OnDisable()
        {
            ResetJoystick();
        }

        private void UpdateJoystick(PointerEventData eventData)
        {
            RectTransform parentRect = background.parent as RectTransform;
            if (parentRect == null)
            {
                return;
            }

            Vector2 backgroundPoint;
            if (!RectTransformUtility.ScreenPointToLocalPointInRectangle(parentRect, eventData.position, eventData.pressEventCamera, out backgroundPoint))
            {
                return;
            }

            Rect area = activationArea.rect;
            float horizontalMargin = Mathf.Min(radius, area.width * 0.5f);
            float verticalMargin = Mathf.Min(radius, area.height * 0.5f);
            backgroundPoint.x = Mathf.Clamp(backgroundPoint.x, area.xMin + horizontalMargin, area.xMax - horizontalMargin);
            backgroundPoint.y = Mathf.Clamp(backgroundPoint.y, area.yMin + verticalMargin, area.yMax - verticalMargin);
            background.localPosition = new Vector3(backgroundPoint.x, backgroundPoint.y, 0f);

            Vector2 handlePoint;
            if (!RectTransformUtility.ScreenPointToLocalPointInRectangle(background, eventData.position, eventData.pressEventCamera, out handlePoint))
            {
                return;
            }

            Vector2 normalized = Vector2.ClampMagnitude(handlePoint / radius, 1f);
            Value = normalized.magnitude < deadZone ? Vector2.zero : normalized;
            handle.localPosition = new Vector3(Value.x * radius, Value.y * radius, 0f);
        }

        private void ResetJoystick()
        {
            isTracking = false;
            activePointerId = -1;
            Value = Vector2.zero;
            if (handle != null)
            {
                handle.localPosition = Vector3.zero;
            }

            SetVisualActive(false);
        }

        private void SetVisualActive(bool active)
        {
            if (background != null)
            {
                background.gameObject.SetActive(active);
            }
        }
    }
}