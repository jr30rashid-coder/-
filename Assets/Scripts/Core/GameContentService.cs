using System;
using System.IO;
using UnityEngine;

namespace MonsterHunt.Core
{
    public static class GameContentService
    {
        private const string InstallFolderName = "GameContent";
        private const string StateFileName = "install_state.json";

        public static string InstalledContentPath { get; private set; }
        public static string ContentVersion { get; private set; } = "Not installed";
        public static bool IsInitialized { get; private set; }

        public static void SetInstalledContent(string absolutePath, string contentVersion)
        {
            InstalledContentPath = absolutePath;
            ContentVersion = string.IsNullOrEmpty(contentVersion) ? "Unknown" : contentVersion;
            IsInitialized = true;
        }

        public static void EnsureInitialized()
        {
            if (IsInitialized)
            {
                return;
            }

            string installPath = Path.Combine(Application.persistentDataPath, InstallFolderName);
            string statePath = Path.Combine(installPath, StateFileName);
            string version = "Not installed";

            if (File.Exists(statePath))
            {
                try
                {
                    InstalledContentState state = JsonUtility.FromJson<InstalledContentState>(File.ReadAllText(statePath));
                    if (state != null && !string.IsNullOrEmpty(state.contentVersion))
                    {
                        version = state.contentVersion;
                    }
                }
                catch (Exception exception)
                {
                    Debug.LogWarning("Unable to read installed content state: " + exception.Message);
                }
            }

            SetInstalledContent(installPath, version);
        }

        public static bool TryReadInstalledText(string relativePath, out string text)
        {
            text = null;
            EnsureInitialized();

            if (string.IsNullOrEmpty(relativePath) || Path.IsPathRooted(relativePath))
            {
                return false;
            }

            string normalizedPath = relativePath.Replace('/', Path.DirectorySeparatorChar);
            string fullPath = Path.GetFullPath(Path.Combine(InstalledContentPath, normalizedPath));
            string rootPath = Path.GetFullPath(InstalledContentPath + Path.DirectorySeparatorChar);

            if (!fullPath.StartsWith(rootPath, StringComparison.Ordinal) || !File.Exists(fullPath))
            {
                return false;
            }

            text = File.ReadAllText(fullPath);
            return true;
        }
    }
}