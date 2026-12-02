using UnityEngine;
using UnityEngine.UI;
using MonsterHunt.Core;
using MonsterHunt.Player;

namespace MonsterHunt.UI
{
    public sealed class PhaseOneHUD : MonoBehaviour
    {
        [SerializeField] private PlayerInputRouter inputRouter;
        [SerializeField] private Text saveStatusText;
        [SerializeField] private Text contentStatusText;
        [SerializeField] private Text actionStatusText;
        [SerializeField] private Text controlsHintText;

        private OfflineDataManager dataManager;

        private void Start()
        {
            dataManager = OfflineDataManager.Instance;
            dataManager.DataLoaded += HandleDataLoaded;
            dataManager.SaveCompleted += HandleSaveCompleted;
            dataManager.SaveFailed += HandleSaveFailed;

            if (inputRouter != null)
            {
                inputRouter.ActionPressed += HandleActionPressed;
            }

            GameContentService.EnsureInitialized();
            if (contentStatusText != null)
            {
                contentStatusText.text = "Offline content " + GameContentService.ContentVersion;
            }

            if (controlsHintText != null)
            {
                controlsHintText.text = "WASD Move  |  J/LMB Light  |  K/RMB Heavy  |  Space Dodge  |  Tab Lock/Part  |  Q Swap  |  MMB Drag Camera  |  E Item  |  B Build";
            }

            RefreshSaveText();
            if (actionStatusText != null)
            {
                actionStatusText.text = "Ready - offline profile loaded";
            }
        }

        private void OnDestroy()
        {
            if (dataManager != null)
            {
                dataManager.DataLoaded -= HandleDataLoaded;
                dataManager.SaveCompleted -= HandleSaveCompleted;
                dataManager.SaveFailed -= HandleSaveFailed;
            }

            if (inputRouter != null)
            {
                inputRouter.ActionPressed -= HandleActionPressed;
            }
        }

        private void HandleDataLoaded()
        {
            RefreshSaveText();
        }

        private void HandleSaveCompleted()
        {
            RefreshSaveText();
        }

        private void HandleSaveFailed(string errorMessage)
        {
            if (saveStatusText != null)
            {
                saveStatusText.text = "Save error: " + errorMessage;
            }
        }

        private void HandleActionPressed(PlayerAction action)
        {
            if (actionStatusText == null)
            {
                return;
            }

            switch (action)
            {
                case PlayerAction.LightAttack:
                    actionStatusText.text = "Light Attack input received";
                    break;
                case PlayerAction.HeavyAttack:
                    actionStatusText.text = "Heavy Attack input received";
                    break;
                case PlayerAction.Dodge:
                    actionStatusText.text = "Dodge input received";
                    break;
                case PlayerAction.LockOn:
                    actionStatusText.text = "Lock-On input received";
                    break;
                case PlayerAction.UseItem:
                    actionStatusText.text = "Use Item input received";
                    break;
                case PlayerAction.BuildInteract:
                    actionStatusText.text = "Build / Interact input received";
                    break;
                case PlayerAction.SwapWeapon:
                    actionStatusText.text = "Weapon swap requested";
                    break;
            }
        }

        private void RefreshSaveText()
        {
            if (saveStatusText == null || dataManager == null || dataManager.Data == null)
            {
                return;
            }

            if (!string.IsNullOrEmpty(dataManager.LastSaveError))
            {
                saveStatusText.text = "Save error: " + dataManager.LastSaveError;
                return;
            }

            saveStatusText.text = dataManager.LastLoadStatus + " | Revision " + dataManager.Data.revision;
        }
    }
}