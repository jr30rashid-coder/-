using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text;
using UnityEngine;
using UnityEngine.Networking;
using UnityEngine.SceneManagement;

namespace MonsterHunt.Core
{
    /// <summary>
    /// Installs compressed, read-only game content from StreamingAssets into
    /// persistent storage. The first launch extracts and verifies every file;
    /// later launches only check the small install state and file sizes.
    /// </summary>
    public sealed class LocalAssetInstaller : MonoBehaviour
    {
        [SerializeField] private AssetInstallerView installerView;
        [SerializeField] private string packsFolderName = "MonsterHuntPacks";
        [SerializeField] private string manifestFileName = "content_manifest.json";
        [SerializeField] private string installFolderName = "GameContent";
        [SerializeField] private string mainSceneName = "Hunting";
        [SerializeField] private bool loadSceneWhenReady = true;
        [SerializeField, Min(0f)] private float minimumFirstLaunchSeconds = 0.75f;

        private ContentManifest manifest;
        private string failureMessage;
        private bool installationInProgress;
        private bool firstLaunchPresentation;

        public bool InstallationInProgress => installationInProgress;
        public string FailureMessage => failureMessage;

        private string InstallRoot => Path.Combine(Application.persistentDataPath, installFolderName);
        private string StagingRoot => Path.Combine(Application.persistentDataPath, installFolderName + "_staging");
        private string BackupRoot => Path.Combine(Application.persistentDataPath, installFolderName + "_backup");
        private string CacheRoot => Path.Combine(Application.persistentDataPath, "ContentCache");
        private string StatePath => Path.Combine(InstallRoot, "install_state.json");

        private void Start()
        {
            if (installerView != null)
            {
                installerView.BindRetry(RetryInstallation);
            }

            BeginInstallation();
        }

        public void BeginInstallation()
        {
            if (installationInProgress)
            {
                return;
            }

            StartCoroutine(InstallRoutine());
        }

        public void RetryInstallation()
        {
            if (installationInProgress)
            {
                return;
            }

            failureMessage = null;
            if (installerView != null)
            {
                installerView.HideError();
            }

            BeginInstallation();
        }

        private IEnumerator InstallRoutine()
        {
            installationInProgress = true;
            failureMessage = null;
            manifest = null;
            firstLaunchPresentation = false;
            float startedAt = Time.realtimeSinceStartup;

            Report(0.01f, "Checking offline content...");
            yield return ReadManifestRoutine();
            if (failureMessage != null)
            {
                HandleFailure();
                yield break;
            }

            bool alreadyInstalled = false;
            try
            {
                alreadyInstalled = IsInstallationCurrent();
            }
            catch (Exception exception)
            {
                failureMessage = "Unable to inspect installed content: " + exception.Message;
            }

            if (failureMessage != null)
            {
                HandleFailure();
                yield break;
            }

            if (alreadyInstalled)
            {
                GameContentService.SetInstalledContent(InstallRoot, manifest.contentVersion);
                Report(1f, "Offline content is ready.");
                yield return LoadMainSceneRoutine();
                if (failureMessage != null)
                {
                    HandleFailure();
                    yield break;
                }

                installationInProgress = false;
                yield break;
            }

            firstLaunchPresentation = true;
            if (!PrepareWorkingDirectories())
            {
                HandleFailure();
                yield break;
            }

            int packCount = Mathf.Max(1, manifest.packs.Count);
            for (int i = 0; i < manifest.packs.Count; i++)
            {
                float packStart = 0.05f + (0.40f * i / packCount);
                float packEnd = 0.05f + (0.40f * (i + 1) / packCount);
                yield return EnsurePackRoutine(manifest.packs[i], packStart, packEnd);
                if (failureMessage != null)
                {
                    HandleFailure();
                    yield break;
                }
            }

            for (int i = 0; i < manifest.packs.Count; i++)
            {
                float extractStart = 0.45f + (0.35f * i / packCount);
                float extractEnd = 0.45f + (0.35f * (i + 1) / packCount);
                string packPath = Path.Combine(CacheRoot, manifest.packs[i].fileName);
                yield return ExtractPackRoutine(packPath, extractStart, extractEnd);
                if (failureMessage != null)
                {
                    HandleFailure();
                    yield break;
                }
            }

            yield return VerifyInstalledFilesRoutine();
            if (failureMessage != null)
            {
                HandleFailure();
                yield break;
            }

            if (!WriteInstallState() || !CommitInstallation())
            {
                HandleFailure();
                yield break;
            }

            GameContentService.SetInstalledContent(InstallRoot, manifest.contentVersion);
            Report(1f, "Offline content installed and verified.");

            float minimum = firstLaunchPresentation ? minimumFirstLaunchSeconds : 0f;
            while (Time.realtimeSinceStartup - startedAt < minimum)
            {
                yield return null;
            }

            yield return LoadMainSceneRoutine();
            if (failureMessage != null)
            {
                HandleFailure();
                yield break;
            }

            installationInProgress = false;
        }

        private IEnumerator ReadManifestRoutine()
        {
            string manifestUri = GetStreamingAssetUri(manifestFileName);
            using (UnityWebRequest request = UnityWebRequest.Get(manifestUri))
            {
                UnityWebRequestAsyncOperation operation = request.SendWebRequest();
                while (!operation.isDone)
                {
                    Report(0.02f, "Reading content manifest...");
                    yield return null;
                }

                if (request.result != UnityWebRequest.Result.Success)
                {
                    failureMessage = "Cannot read the offline content manifest. " + request.error;
                    yield break;
                }

                string json = request.downloadHandler.text;
                try
                {
                    manifest = JsonUtility.FromJson<ContentManifest>(json);
                    ValidateManifest(manifest);
                }
                catch (Exception exception)
                {
                    failureMessage = "The offline content manifest is invalid: " + exception.Message;
                }
            }
        }

        private IEnumerator EnsurePackRoutine(ContentPackEntry pack, float progressStart, float progressEnd)
        {
            if (!IsSafeFileName(pack.fileName))
            {
                failureMessage = "Unsafe content pack name: " + pack.fileName;
                yield break;
            }

            string finalPath = Path.Combine(CacheRoot, pack.fileName);
            string temporaryPath = finalPath + ".download";

            if (File.Exists(finalPath))
            {
                bool cachedPackValid = false;
                yield return VerifyPackHashRoutine(finalPath, pack, "cached " + pack.fileName, progressStart, progressEnd, result => cachedPackValid = result);
                if (cachedPackValid)
                {
                    Report(progressEnd, "Using cached " + pack.fileName);
                    yield break;
                }
            }

            try
            {
                if (File.Exists(finalPath)) File.Delete(finalPath);
                if (File.Exists(temporaryPath)) File.Delete(temporaryPath);
            }
            catch (Exception exception)
            {
                failureMessage = "Unable to prepare the content cache: " + exception.Message;
                yield break;
            }

            string packUri = GetStreamingAssetUri(pack.fileName);
            using (UnityWebRequest request = UnityWebRequest.Get(packUri))
            {
                request.downloadHandler = new DownloadHandlerFile(temporaryPath);
                UnityWebRequestAsyncOperation operation = request.SendWebRequest();
                while (!operation.isDone)
                {
                    float progress = Mathf.Lerp(progressStart, progressEnd, request.downloadProgress);
                    Report(progress, "Copying " + pack.fileName + "...");
                    yield return null;
                }

                if (request.result != UnityWebRequest.Result.Success)
                {
                    failureMessage = "Cannot copy " + pack.fileName + ". " + request.error;
                    yield break;
                }
            }

            bool valid = false;
            yield return VerifyPackHashRoutine(temporaryPath, pack, pack.fileName, progressStart, progressEnd, result => valid = result);
            if (!valid)
            {
                failureMessage = "Integrity verification failed for " + pack.fileName + ".";
                yield break;
            }

            try
            {
                File.Move(temporaryPath, finalPath);
            }
            catch (Exception exception)
            {
                failureMessage = "Unable to finalize " + pack.fileName + ": " + exception.Message;
                yield break;
            }

            Report(progressEnd, pack.fileName + " verified.");
        }

        private IEnumerator VerifyPackHashRoutine(string path, ContentPackEntry pack, string label, float progressStart, float progressEnd, Action<bool> completed)
        {
            bool sizeValid = false;
            try
            {
                sizeValid = File.Exists(path) && new FileInfo(path).Length == pack.size;
            }
            catch (Exception exception)
            {
                Debug.LogWarning("Unable to inspect " + label + ": " + exception.Message);
            }

            if (!sizeValid)
            {
                completed(false);
                yield break;
            }

            string actualHash = null;
            string hashError = null;
            yield return ComputeFileSha256Routine(
                path,
                hash => actualHash = hash,
                error => hashError = error,
                progress => Report(Mathf.Lerp(progressStart, progressEnd, progress), "Verifying " + label + "..."));

            if (hashError != null)
            {
                Debug.LogWarning("Unable to hash " + label + ": " + hashError);
                completed(false);
                yield break;
            }

            completed(string.Equals(actualHash, pack.sha256, StringComparison.OrdinalIgnoreCase));
        }

        private IEnumerator ExtractPackRoutine(string packPath, float progressStart, float progressEnd)
        {
            ZipArchive archive = null;
            FileStream archiveStream = null;
            try
            {
                archiveStream = new FileStream(packPath, FileMode.Open, FileAccess.Read, FileShare.Read);
                archive = new ZipArchive(archiveStream, ZipArchiveMode.Read);
            }
            catch (Exception exception)
            {
                if (archiveStream != null) archiveStream.Dispose();
                failureMessage = "Unable to open content pack " + Path.GetFileName(packPath) + ": " + exception.Message;
            }

            if (failureMessage != null)
            {
                yield break;
            }

            using (archive)
            {
                long totalBytes = 0;
                foreach (ZipArchiveEntry entry in archive.Entries)
                {
                    if (!IsDirectoryEntry(entry))
                    {
                        totalBytes += Math.Max(0L, entry.Length);
                    }
                }

                long extractedBytes = 0;
                byte[] buffer = new byte[256 * 1024];

                foreach (ZipArchiveEntry entry in archive.Entries)
                {
                    string destinationPath = null;
                    try
                    {
                        ValidateZipEntry(entry);
                        destinationPath = GetSafePath(StagingRoot, entry.FullName);
                    }
                    catch (Exception exception)
                    {
                        failureMessage = "Unsafe content pack entry: " + exception.Message;
                        yield break;
                    }

                    if (IsDirectoryEntry(entry))
                    {
                        try
                        {
                            Directory.CreateDirectory(destinationPath);
                        }
                        catch (Exception exception)
                        {
                            failureMessage = "Unable to create content directory: " + exception.Message;
                            yield break;
                        }

                        continue;
                    }

                    Stream input = null;
                    FileStream output = null;
                    try
                    {
                        string parent = Path.GetDirectoryName(destinationPath);
                        if (!string.IsNullOrEmpty(parent))
                        {
                            Directory.CreateDirectory(parent);
                        }

                        input = entry.Open();
                        output = new FileStream(destinationPath, FileMode.Create, FileAccess.Write, FileShare.None);
                    }
                    catch (Exception exception)
                    {
                        if (input != null) input.Dispose();
                        if (output != null) output.Dispose();
                        failureMessage = "Unable to extract " + entry.FullName + ": " + exception.Message;
                        yield break;
                    }

                    bool readFailed = false;
                    using (input)
                    using (output)
                    {
                        while (true)
                        {
                            int bytesRead = 0;
                            try
                            {
                                bytesRead = input.Read(buffer, 0, buffer.Length);
                                if (bytesRead > 0)
                                {
                                    output.Write(buffer, 0, bytesRead);
                                }
                            }
                            catch (Exception exception)
                            {
                                failureMessage = "Failed while extracting " + entry.FullName + ": " + exception.Message;
                                readFailed = true;
                                break;
                            }

                            if (bytesRead <= 0)
                            {
                                break;
                            }

                            extractedBytes += bytesRead;
                            if (totalBytes > 0)
                            {
                                float localProgress = Mathf.Clamp01((float)extractedBytes / totalBytes);
                                Report(Mathf.Lerp(progressStart, progressEnd, localProgress), "Installing " + entry.FullName + "...");
                            }

                            yield return null;
                        }
                    }

                    if (readFailed)
                    {
                        yield break;
                    }
                }
            }

            Report(progressEnd, Path.GetFileName(packPath) + " extracted.");
        }

        private IEnumerator VerifyInstalledFilesRoutine()
        {
            int fileCount = Mathf.Max(1, manifest.files.Count);
            for (int i = 0; i < manifest.files.Count; i++)
            {
                ContentFileEntry file = manifest.files[i];
                string fullPath = null;
                bool sizeValid = false;

                try
                {
                    fullPath = GetSafePath(StagingRoot, file.path);
                    sizeValid = File.Exists(fullPath) && new FileInfo(fullPath).Length == file.size;
                }
                catch (Exception exception)
                {
                    failureMessage = "Unable to verify " + file.path + ": " + exception.Message;
                    yield break;
                }

                if (!sizeValid)
                {
                    failureMessage = "Installed file verification failed: " + file.path;
                    yield break;
                }

                string actualHash = null;
                string hashError = null;
                int fileIndex = i;
                yield return ComputeFileSha256Routine(
                    fullPath,
                    hash => actualHash = hash,
                    error => hashError = error,
                    progress => Report(
                        Mathf.Lerp(0.82f, 0.96f, (fileIndex + progress) / fileCount),
                        "Verifying " + file.path + "..."));

                if (hashError != null || !string.Equals(actualHash, file.sha256, StringComparison.OrdinalIgnoreCase))
                {
                    failureMessage = "Installed file verification failed: " + file.path;
                    yield break;
                }

                Report(Mathf.Lerp(0.82f, 0.96f, (i + 1f) / fileCount), "Verified " + file.path);
            }
        }

        private IEnumerator LoadMainSceneRoutine()
        {
            if (!loadSceneWhenReady)
            {
                yield break;
            }

            AsyncOperation operation = null;
            try
            {
                operation = SceneManager.LoadSceneAsync(mainSceneName);
            }
            catch (Exception exception)
            {
                failureMessage = "Unable to load the hunting scene: " + exception.Message;
                yield break;
            }

            if (operation == null)
            {
                failureMessage = "The hunting scene is not included in Build Settings.";
                yield break;
            }

            while (!operation.isDone)
            {
                Report(Mathf.Lerp(0.97f, 1f, operation.progress), "Entering the hunting grounds...");
                yield return null;
            }
        }

        private bool PrepareWorkingDirectories()
        {
            try
            {
                if (Directory.Exists(StagingRoot)) Directory.Delete(StagingRoot, true);
                Directory.CreateDirectory(StagingRoot);
                Directory.CreateDirectory(CacheRoot);
                return true;
            }
            catch (Exception exception)
            {
                failureMessage = "Unable to prepare local content storage: " + exception.Message;
                return false;
            }
        }

        private bool IsInstallationCurrent()
        {
            if (!File.Exists(StatePath))
            {
                return false;
            }

            InstalledContentState state = null;
            try
            {
                state = JsonUtility.FromJson<InstalledContentState>(File.ReadAllText(StatePath));
            }
            catch (Exception exception)
            {
                Debug.LogWarning("Installed content state is unreadable and will be rebuilt: " + exception.Message);
                return false;
            }

            if (state == null || state.schemaVersion != 1 || state.contentVersion != manifest.contentVersion)
            {
                return false;
            }

            if (state.files == null || state.files.Count != manifest.files.Count)
            {
                return false;
            }

            for (int i = 0; i < manifest.files.Count; i++)
            {
                ContentFileEntry expected = manifest.files[i];
                string path = GetSafePath(InstallRoot, expected.path);
                if (!File.Exists(path) || new FileInfo(path).Length != expected.size)
                {
                    return false;
                }
            }

            return true;
        }

        private bool WriteInstallState()
        {
            try
            {
                InstalledContentState state = new InstalledContentState
                {
                    schemaVersion = 1,
                    contentVersion = manifest.contentVersion,
                    installedUtc = DateTime.UtcNow.ToString("o"),
                    files = new List<ContentFileEntry>(manifest.files)
                };

                string statePath = Path.Combine(StagingRoot, "install_state.json");
                File.WriteAllText(statePath, JsonUtility.ToJson(state, true), new UTF8Encoding(false));
                return true;
            }
            catch (Exception exception)
            {
                failureMessage = "Unable to write the install state: " + exception.Message;
                return false;
            }
        }

        private bool CommitInstallation()
        {
            try
            {
                if (Directory.Exists(BackupRoot)) Directory.Delete(BackupRoot, true);

                bool hadPreviousInstall = Directory.Exists(InstallRoot);
                if (hadPreviousInstall)
                {
                    Directory.Move(InstallRoot, BackupRoot);
                }

                try
                {
                    Directory.Move(StagingRoot, InstallRoot);
                }
                catch
                {
                    if (hadPreviousInstall && !Directory.Exists(InstallRoot) && Directory.Exists(BackupRoot))
                    {
                        Directory.Move(BackupRoot, InstallRoot);
                    }

                    throw;
                }

                if (Directory.Exists(BackupRoot)) Directory.Delete(BackupRoot, true);
                return true;
            }
            catch (Exception exception)
            {
                failureMessage = "Unable to activate installed content: " + exception.Message;
                return false;
            }
        }

        private IEnumerator ComputeFileSha256Routine(string path, Action<string> completed, Action<string> failed, Action<float> progress)
        {
            FileStream stream = null;
            SHA256 sha256 = null;
            try
            {
                stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read, 1024 * 1024, FileOptions.SequentialScan);
                sha256 = SHA256.Create();
            }
            catch (Exception exception)
            {
                failed(exception.Message);
                yield break;
            }

            byte[] buffer = new byte[1024 * 1024];
            long totalBytes = stream.Length;
            long processedBytes = 0;
            bool succeeded = true;

            using (stream)
            using (sha256)
            {
                while (true)
                {
                    int bytesRead = 0;
                    try
                    {
                        bytesRead = stream.Read(buffer, 0, buffer.Length);
                        if (bytesRead > 0)
                        {
                            sha256.TransformBlock(buffer, 0, bytesRead, null, 0);
                        }
                    }
                    catch (Exception exception)
                    {
                        failed(exception.Message);
                        succeeded = false;
                        break;
                    }

                    if (bytesRead <= 0)
                    {
                        break;
                    }

                    processedBytes += bytesRead;
                    if (progress != null)
                    {
                        progress(totalBytes > 0 ? Mathf.Clamp01((float)processedBytes / totalBytes) : 1f);
                    }

                    yield return null;
                }

                if (succeeded)
                {
                    try
                    {
                        sha256.TransformFinalBlock(Array.Empty<byte>(), 0, 0);
                        byte[] hash = sha256.Hash;
                        StringBuilder builder = new StringBuilder(hash.Length * 2);
                        for (int i = 0; i < hash.Length; i++)
                        {
                            builder.Append(hash[i].ToString("x2"));
                        }

                        completed(builder.ToString());
                    }
                    catch (Exception exception)
                    {
                        failed(exception.Message);
                    }
                }
            }
        }

        private string GetStreamingAssetUri(string relativePath)
        {
            string combinedPath = Path.Combine(Application.streamingAssetsPath, packsFolderName, relativePath).Replace('\\', '/');
            if (combinedPath.Contains("://"))
            {
                return combinedPath;
            }

            return new Uri(combinedPath).AbsoluteUri;
        }

        private static void ValidateManifest(ContentManifest value)
        {
            if (value == null)
            {
                throw new InvalidDataException("Manifest is empty.");
            }

            if (value.schemaVersion != 1)
            {
                throw new InvalidDataException("Unsupported manifest schema " + value.schemaVersion + ".");
            }

            if (string.IsNullOrEmpty(value.contentVersion))
            {
                throw new InvalidDataException("Content version is missing.");
            }

            if (value.packs == null || value.packs.Count == 0)
            {
                throw new InvalidDataException("No content packs are listed.");
            }

            if (value.files == null)
            {
                value.files = new List<ContentFileEntry>();
            }

            foreach (ContentPackEntry pack in value.packs)
            {
                if (pack == null || !IsSafeFileName(pack.fileName) || pack.size < 0 || string.IsNullOrEmpty(pack.sha256))
                {
                    throw new InvalidDataException("A content pack entry is invalid.");
                }
            }

            foreach (ContentFileEntry file in value.files)
            {
                if (file == null || string.IsNullOrEmpty(file.path) || file.size < 0 || string.IsNullOrEmpty(file.sha256))
                {
                    throw new InvalidDataException("A content file entry is invalid.");
                }
            }
        }

        private static void ValidateZipEntry(ZipArchiveEntry entry)
        {
            if (string.IsNullOrEmpty(entry.FullName))
            {
                throw new InvalidDataException("Archive contains an unnamed entry.");
            }

            int unixMode = (entry.ExternalAttributes >> 16) & 0xFFFF;
            if ((unixMode & 0xF000) == 0xA000)
            {
                throw new InvalidDataException("Symbolic links are not allowed: " + entry.FullName);
            }
        }

        private static bool IsDirectoryEntry(ZipArchiveEntry entry)
        {
            return entry.FullName.EndsWith("/", StringComparison.Ordinal) || entry.FullName.EndsWith("\\", StringComparison.Ordinal);
        }

        private static string GetSafePath(string root, string relativePath)
        {
            if (string.IsNullOrEmpty(relativePath) || Path.IsPathRooted(relativePath))
            {
                throw new InvalidDataException("Invalid relative path: " + relativePath);
            }

            string normalized = relativePath.Replace('\\', '/');
            if (normalized.StartsWith("/", StringComparison.Ordinal) || normalized.Contains("../") || normalized == "..")
            {
                throw new InvalidDataException("Path traversal is not allowed: " + relativePath);
            }

            string rootFullPath = Path.GetFullPath(root);
            string rootWithSeparator = rootFullPath.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar) + Path.DirectorySeparatorChar;
            string fullPath = Path.GetFullPath(Path.Combine(rootFullPath, normalized));

            if (!fullPath.StartsWith(rootWithSeparator, StringComparison.Ordinal))
            {
                throw new InvalidDataException("Path escapes the install directory: " + relativePath);
            }

            return fullPath;
        }

        private static bool IsSafeFileName(string fileName)
        {
            return !string.IsNullOrEmpty(fileName)
                && fileName.IndexOf('/') < 0
                && fileName.IndexOf('\\') < 0
                && fileName != "."
                && fileName != ".."
                && fileName.IndexOfAny(Path.GetInvalidFileNameChars()) < 0;
        }

        private void Report(float progress, string message)
        {
            if (installerView != null)
            {
                installerView.SetProgress(progress, message);
            }
        }

        private void HandleFailure()
        {
            installationInProgress = false;
            string message = string.IsNullOrEmpty(failureMessage) ? "Unknown installation error." : failureMessage;
            Debug.LogError("Offline content installation failed: " + message);
            if (installerView != null)
            {
                installerView.ShowError(message);
            }
        }
    }
}