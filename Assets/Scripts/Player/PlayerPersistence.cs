using UnityEngine;
using MonsterHunt.Core;

namespace MonsterHunt.Player
{
    [DefaultExecutionOrder(-100)]
    public sealed class PlayerPersistence : MonoBehaviour
    {
        [SerializeField] private PlayerMotor motor;
        [SerializeField] private string contentVersion = "1.0.0";

        private OfflineDataManager dataManager;

        private void OnEnable()
        {
            dataManager = OfflineDataManager.Instance;
            dataManager.BeforeSave += CapturePlayerState;
        }

        private void Start()
        {
            if (dataManager == null || dataManager.Data == null || dataManager.Data.player == null)
            {
                return;
            }

            PlayerSaveData savedPlayer = dataManager.Data.player;
            if (savedPlayer.hasSavedTransform)
            {
                Quaternion rotation = Quaternion.Euler(savedPlayer.eulerAngles);
                if (motor != null)
                {
                    motor.Teleport(savedPlayer.position, rotation);
                }
                else
                {
                    transform.SetPositionAndRotation(savedPlayer.position, rotation);
                }
            }
        }

        private void OnDisable()
        {
            if (dataManager != null)
            {
                dataManager.BeforeSave -= CapturePlayerState;
            }
        }

        private void CapturePlayerState(SaveGameData data)
        {
            if (data == null || data.player == null)
            {
                return;
            }

            data.player.hasSavedTransform = true;
            data.player.position = transform.position;
            data.player.eulerAngles = transform.eulerAngles;
            data.installedContentVersion = contentVersion;
        }
    }
}