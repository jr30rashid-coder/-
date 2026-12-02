using System;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

namespace MonsterHunt.UI
{
    public sealed class TouchActionButton : MonoBehaviour, IPointerDownHandler, IPointerUpHandler
    {
        [SerializeField] private Image backgroundImage;
        [SerializeField] private Color normalColor = new Color(0.12f, 0.16f, 0.22f, 0.88f);
        [SerializeField] private Color pressedColor = new Color(0.95f, 0.55f, 0.16f, 0.96f);
        [SerializeField, Range(0.7f, 1f)] private float pressedScale = 0.92f;

        private int activePointerId = -1;
        private bool isPressed;
        private Vector3 restingScale = Vector3.one;

        public event Action Pressed;
        public event Action Released;
        public bool IsPressed => isPressed;

        private void Awake()
        {
            restingScale = transform.localScale;
            ApplyVisualState(false);
        }

        public void OnPointerDown(PointerEventData eventData)
        {
            if (isPressed)
            {
                return;
            }

            isPressed = true;
            activePointerId = eventData.pointerId;
            ApplyVisualState(true);
            Pressed?.Invoke();
        }

        public void OnPointerUp(PointerEventData eventData)
        {
            if (!isPressed || eventData.pointerId != activePointerId)
            {
                return;
            }

            Release(true);
        }

        private void OnDisable()
        {
            Release(false);
        }

        private void Release(bool notify)
        {
            if (!isPressed)
            {
                return;
            }

            isPressed = false;
            activePointerId = -1;
            ApplyVisualState(false);
            if (notify)
            {
                Released?.Invoke();
            }
        }

        private void ApplyVisualState(bool pressed)
        {
            if (backgroundImage != null)
            {
                backgroundImage.color = pressed ? pressedColor : normalColor;
            }

            transform.localScale = pressed ? restingScale * pressedScale : restingScale;
        }
    }
}