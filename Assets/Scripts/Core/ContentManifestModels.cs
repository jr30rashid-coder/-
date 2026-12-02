using System;
using System.Collections.Generic;

namespace MonsterHunt.Core
{
    [Serializable]
    public sealed class ContentManifest
    {
        public int schemaVersion = 1;
        public string contentVersion = string.Empty;
        public List<ContentPackEntry> packs = new List<ContentPackEntry>();
        public List<ContentFileEntry> files = new List<ContentFileEntry>();
    }

    [Serializable]
    public sealed class ContentPackEntry
    {
        public string fileName = string.Empty;
        public long size;
        public string sha256 = string.Empty;
    }

    [Serializable]
    public sealed class ContentFileEntry
    {
        public string path = string.Empty;
        public long size;
        public string sha256 = string.Empty;
    }

    [Serializable]
    public sealed class InstalledContentState
    {
        public int schemaVersion = 1;
        public string contentVersion = string.Empty;
        public string installedUtc = string.Empty;
        public List<ContentFileEntry> files = new List<ContentFileEntry>();
    }
}