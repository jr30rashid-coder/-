using System;
using UnityEngine;
using UnityEngine.UI;

namespace MonsterHunt.Core
{
    public sealed class AssetInstallerView : MonoBehaviour
    {
        [SerializeField] private Slider progressBar;
        [SerializeField] private Text statusText;
        [SerializeField] private Text percentText;
        [SerializeField] private Text titleText;
        [SerializeField] private RectTransform spinner;
        [SerializeField] private GameObject errorPanel;
        [SerializeField] private Text errorText;
        [SerializeField] private Button retryButton;

        private float targetProgress;
        private float displayedProgress;
        private bool retryBound;

        public void SetProgress(float progress, string message)
        {
            targetProgress = Mathf.Clamp01(progress);
            if (statusText != null)
            {
                statusText.text = message;
            }
        }

        public void BindRetry(Action retryAction)
        {
            if (retryBound || retryButton == null)
            {
                return;
            }

            retryButton.onClick.AddListener(() => retryAction());
            retryBound = true;
        }

        public void ShowError(string message)
        {
            if (errorPanel != null)
            {
                errorPanel.SetActive(true);
            }

            if (errorText != null)
            {
                errorText.text = message;
            }

            if (statusText != null)
            {
                statusText.text = "Installation stopped. Your existing content was not changed.";
            }
        }

        public void HideError()
        {
            if (errorPanel != null)
            {
                errorPanel.SetActive(false);
            }
        }

        private void Update()
        {
            displayedProgress = Mathf.Lerp(displayedProgress, targetProgress, 1f - Mathf.Exp(-8f * Time.unscaledDeltaTime));
            if (Mathf.Abs(displayedProgress - targetProgress) < 0.001f)
            {
                displayedProgress = targetProgress;
            }

            if (progressBar != null)
            {
                progressBar.value = displayedProgress;
            }

            if (percentText != null)
            {
                percentText.text = Mathf.RoundToInt(displayedProgress * 100f) + "%";
            }

            if (spinner != null && targetProgress < 1f)
            {
                spinner.Rotate(0f, 0f, -90f * Time.unscaledDeltaTime);
            }
        }
    }
}