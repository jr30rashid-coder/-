package io.ebonyvinyl.ofm.mobile.ui

import android.content.Intent
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Archive
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.Download
import androidx.compose.material.icons.filled.OpenInBrowser
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.VerifiedUser
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import io.ebonyvinyl.ofm.mobile.model.OfmExtensionEntry
import io.ebonyvinyl.ofm.mobile.security.SecurityGuards

@Composable
fun ExtensionsScreen(
    state: OfmUiState,
    onSyncMarketplace: () -> Unit,
    onImportTgzUri: (Uri) -> Unit,
    onStartCopilotAuth: () -> Unit,
    onCancelCopilotAuth: () -> Unit,
    onToggleEnabled: (String, Boolean) -> Unit,
    onInstallOrRemove: (String, Boolean) -> Unit,
    onSaveExtensionSettings: (String, Map<String, String>, Map<String, String>, Boolean) -> Unit
) {
    val isAr = state.settings.language == "ar"
    var filterKind by rememberSaveable { mutableStateOf("all") }
    var search by rememberSaveable { mutableStateOf("") }
    var editingId by rememberSaveable { mutableStateOf<String?>(null) }
    val editingExt = state.extensions.firstOrNull { it.id == editingId }

    val tgzPicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument()
    ) { uri ->
        if (uri != null) onImportTgzUri(uri)
    }

    val v293Count = remember(state.extensions) {
        state.extensions.count { it.sourceOrigin == "v293-native" || it.sourceOrigin == "imported-tgz" }
    }
    val activeCount = remember(state.extensions) {
        state.extensions.count { it.installed && it.enabled }
    }

    val filtered = remember(state.extensions, filterKind, search) {
        state.extensions.filter { ext ->
            val matchesKind = when (filterKind) {
                "active" -> ext.installed && ext.enabled
                "v293" -> ext.sourceOrigin == "v293-native" || ext.sourceOrigin == "imported-tgz"
                "enhancement" -> ext.kind == "enhancement"
                "channel" -> ext.kind == "channel"
                "builtin" -> ext.builtIn
                else -> true
            }
            val matchesSearch = search.isBlank() ||
                ext.arabicTitle.contains(search, ignoreCase = true) ||
                ext.name.contains(search, ignoreCase = true) ||
                ext.id.contains(search, ignoreCase = true) ||
                ext.arabicDescription.contains(search, ignoreCase = true) ||
                ext.description.contains(search, ignoreCase = true)
            matchesKind && matchesSearch
        }
    }

    Column(modifier = Modifier.fillMaxSize()) {
        // Header + Bundle v2.9.3 Card
        Surface(tonalElevation = 2.dp, modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp)) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = if (isAr) "مركز ملحقات وحزم OFM" else "OFM Extensions & v2.9.3 Bundle",
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold
                        )
                        Text(
                            text = if (isAr) {
                                "$activeCount مفعّل من أصل ${state.extensions.size} ملحق (شامل حزمة 2.9.3 الكاملة)"
                            } else {
                                "$activeCount active of ${state.extensions.size} total (incl. v2.9.3 bundle)"
                            },
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    OutlinedButton(
                        onClick = onSyncMarketplace,
                        enabled = !state.isSyncingExtensions,
                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp)
                    ) {
                        if (state.isSyncingExtensions) {
                            CircularProgressIndicator(modifier = Modifier.size(14.dp), strokeWidth = 2.dp)
                        } else {
                            Icon(Icons.Default.Refresh, contentDescription = null, modifier = Modifier.size(16.dp))
                        }
                        Spacer(Modifier.width(4.dp))
                        Text(
                            text = if (isAr) "تحديث المتجر" else "Sync",
                            style = MaterialTheme.typography.labelSmall,
                            maxLines = 1,
                            softWrap = false
                        )
                    }
                }

                Spacer(Modifier.height(8.dp))

                // Embedded `ebony-vinyl-dsh-our-free-model-2.9.3.tgz` Status & `.tgz` Importer Banner
                Card(
                    colors = CardDefaults.cardColors(
                        containerColor = MaterialTheme.colorScheme.secondaryContainer.copy(alpha = 0.65f)
                    ),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp)
                    ) {
                        Icon(
                            Icons.Default.VerifiedUser,
                            contentDescription = null,
                            tint = Color(0xFF00C896),
                            modifier = Modifier.size(20.dp)
                        )
                        Spacer(Modifier.width(8.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = if (isAr) {
                                    "حزمة ${state.tgzReceipt.sourceFileName} مدمجة ومفعّلة"
                                } else {
                                    "${state.tgzReceipt.sourceFileName} Integrated"
                                },
                                style = MaterialTheme.typography.labelMedium,
                                fontWeight = FontWeight.Bold,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                            CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
                                val shortSha = state.tgzReceipt.bundleDigest.take(12)
                                Text(
                                    text = "${state.tgzReceipt.packageName}@${state.tgzReceipt.packageVersion} · ${state.tgzReceipt.packageCount} pkgs · sha256:$shortSha",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSecondaryContainer.copy(alpha = 0.78f),
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                        }
                        Spacer(Modifier.width(6.dp))
                        Button(
                            onClick = { tgzPicker.launch(arrayOf("*/*")) },
                            enabled = !state.isImportingTgz,
                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp)
                        ) {
                            if (state.isImportingTgz) {
                                CircularProgressIndicator(
                                    modifier = Modifier.size(14.dp),
                                    strokeWidth = 2.dp,
                                    color = MaterialTheme.colorScheme.onPrimary
                                )
                            } else {
                                Icon(Icons.Default.Archive, contentDescription = null, modifier = Modifier.size(15.dp))
                            }
                            Spacer(Modifier.width(4.dp))
                            Text(
                                text = if (isAr) "استيراد .tgz" else "Import .tgz",
                                style = MaterialTheme.typography.labelSmall,
                                maxLines = 1,
                                softWrap = false
                            )
                        }
                    }
                }

                Spacer(Modifier.height(8.dp))
                OutlinedTextField(
                    value = search,
                    onValueChange = { search = it },
                    placeholder = {
                        Text(
                            if (isAr) "ابحث في الملحقات (مثل: copilot, v0, gumloop, بحث, ذاكرة...)"
                            else "Search extensions (copilot, v0, gumloop, search...)"
                        )
                    },
                    singleLine = true,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth()
                )

                Spacer(Modifier.height(6.dp))
                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    item {
                        FilterChip(
                            selected = filterKind == "all",
                            onClick = { filterKind = "all" },
                            label = {
                                Text(
                                    text = if (isAr) "الكل (${state.extensions.size})" else "All (${state.extensions.size})",
                                    maxLines = 1,
                                    softWrap = false
                                )
                            }
                        )
                    }
                    item {
                        FilterChip(
                            selected = filterKind == "v293",
                            onClick = { filterKind = "v293" },
                            label = {
                                Text(
                                    text = if (isAr) "حزمة 2.9.3 ($v293Count)" else "v2.9.3 Bundle ($v293Count)",
                                    maxLines = 1,
                                    softWrap = false
                                )
                            }
                        )
                    }
                    item {
                        FilterChip(
                            selected = filterKind == "active",
                            onClick = { filterKind = "active" },
                            label = {
                                Text(
                                    text = if (isAr) "المفعّلة ($activeCount)" else "Active ($activeCount)",
                                    maxLines = 1,
                                    softWrap = false
                                )
                            }
                        )
                    }
                    item {
                        FilterChip(
                            selected = filterKind == "enhancement",
                            onClick = { filterKind = "enhancement" },
                            label = {
                                Text(
                                    text = if (isAr) "تحسين وأدوات" else "Enhancements",
                                    maxLines = 1,
                                    softWrap = false
                                )
                            }
                        )
                    }
                    item {
                        FilterChip(
                            selected = filterKind == "channel",
                            onClick = { filterKind = "channel" },
                            label = {
                                Text(
                                    text = if (isAr) "قنوات النماذج" else "Channels",
                                    maxLines = 1,
                                    softWrap = false
                                )
                            }
                        )
                    }
                    item {
                        FilterChip(
                            selected = filterKind == "builtin",
                            onClick = { filterKind = "builtin" },
                            label = {
                                Text(
                                    text = if (isAr) "أساسية مدمجة" else "Core",
                                    maxLines = 1,
                                    softWrap = false
                                )
                            }
                        )
                    }
                }
            }
        }

        // Extensions List
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(12.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            items(filtered, key = { it.id }) { ext ->
                ExtensionCard(
                    ext = ext,
                    isAr = isAr,
                    onToggle = { enabled -> onToggleEnabled(ext.id, enabled) },
                    onInstallOrRemove = { install -> onInstallOrRemove(ext.id, install) },
                    onConfigure = { editingId = ext.id }
                )
            }
        }
    }

    if (editingExt != null) {
        ExtensionConfigDialog(
            ext = editingExt,
            isAr = isAr,
            copilotDeviceCode = state.copilotDeviceCode,
            isPollingCopilotAuth = state.isPollingCopilotAuth,
            onStartCopilotAuth = onStartCopilotAuth,
            onCancelCopilotAuth = onCancelCopilotAuth,
            onDismiss = {
                onCancelCopilotAuth()
                editingId = null
            },
            onSave = { cfg, sec, enabled ->
                onSaveExtensionSettings(editingExt.id, cfg, sec, enabled)
                editingId = null
            }
        )
    }
}

@Composable
private fun ExtensionCard(
    ext: OfmExtensionEntry,
    isAr: Boolean,
    onToggle: (Boolean) -> Unit,
    onInstallOrRemove: (Boolean) -> Unit,
    onConfigure: () -> Unit
) {
    val badgeColor = when {
        ext.builtIn -> Color(0xFF00C896)
        ext.sourceOrigin == "v293-native" || ext.sourceOrigin == "imported-tgz" -> Color(0xFFFFCA28)
        ext.kind == "enhancement" -> Color(0xFF4FD8EB)
        else -> Color(0xFFFF8A65)
    }

    val originLabel = when (ext.sourceOrigin) {
        "builtin" -> if (isAr) "مدمج أساسي" else "Built-in"
        "v293-native" -> if (isAr) "حزمة 2.9.3" else "v2.9.3 Native"
        "imported-tgz" -> if (isAr) "مستورد .tgz" else "Imported .tgz"
        else -> if (isAr) "متجر OFM" else "Marketplace"
    }

    val kindLabel = when (ext.kind) {
        "builtin" -> ""
        "enhancement" -> if (isAr) " · تحسين/أداة" else " · Enhancement"
        else -> if (isAr) " · قناة نماذج" else " · Channel"
    }

    val needsSecrets = ext.secretKeys.isNotEmpty()
    val secretsReady = ext.secretKeys.all { !ext.secretValues[it].isNullOrBlank() }

    Card(
        colors = CardDefaults.cardColors(
            containerColor = if (ext.enabled) {
                MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.72f)
            } else {
                MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.35f)
            }
        ),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(modifier = Modifier.padding(14.dp)) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.fillMaxWidth()
            ) {
                Box(
                    modifier = Modifier
                        .size(10.dp)
                        .clip(CircleShape)
                        .background(badgeColor)
                )
                Spacer(Modifier.width(8.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = if (isAr) ext.arabicTitle else ext.name,
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
                        Text(
                            text = "${ext.id} · v${ext.version} · $originLabel$kindLabel",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
                if (ext.builtIn) {
                    Surface(
                        shape = RoundedCornerShape(8.dp),
                        color = Color(0xFF00C896).copy(alpha = 0.16f)
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                        ) {
                            Icon(
                                Icons.Default.CheckCircle,
                                contentDescription = null,
                                tint = Color(0xFF00C896),
                                modifier = Modifier.size(14.dp)
                            )
                            Spacer(Modifier.width(4.dp))
                            Text(
                                text = if (isAr) "نشط دائماً" else "Active",
                                style = MaterialTheme.typography.labelSmall,
                                color = Color(0xFF00C896),
                                maxLines = 1,
                                softWrap = false
                            )
                        }
                    }
                } else if (ext.installed) {
                    Switch(
                        checked = ext.enabled,
                        onCheckedChange = onToggle
                    )
                }
            }

            Spacer(Modifier.height(6.dp))
            Text(
                text = if (isAr) ext.arabicDescription else ext.description,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.86f)
            )

            if (ext.sha256.isNotBlank()) {
                Spacer(Modifier.height(6.dp))
                CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
                    Text(
                        text = "SHA-256: ${ext.sha256.take(16)}…",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.72f)
                    )
                }
            }

            if (!ext.builtIn) {
                Spacer(Modifier.height(10.dp))
                Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    if (!ext.installed) {
                        Button(
                            onClick = {
                                if (needsSecrets && !secretsReady) {
                                    onConfigure()
                                } else {
                                    onInstallOrRemove(true)
                                }
                            },
                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp)
                        ) {
                            Icon(Icons.Default.Download, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(6.dp))
                            Text(
                                text = if (isAr) "تثبيت وتفعيل" else "Install",
                                style = MaterialTheme.typography.labelMedium,
                                maxLines = 1,
                                softWrap = false
                            )
                        }
                    } else {
                        if (ext.configFields.isNotEmpty() || ext.secretKeys.isNotEmpty() || ext.supportsDeviceAuth) {
                            OutlinedButton(
                                onClick = onConfigure,
                                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp)
                            ) {
                                Icon(Icons.Default.Settings, contentDescription = null, modifier = Modifier.size(16.dp))
                                Spacer(Modifier.width(4.dp))
                                Text(
                                    text = if (isAr) "الإعدادات والمفاتيح" else "Configure",
                                    style = MaterialTheme.typography.labelSmall,
                                    maxLines = 1,
                                    softWrap = false
                                )
                            }
                        }
                        TextButton(
                            onClick = { onInstallOrRemove(false) },
                            contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp)
                        ) {
                            Text(
                                text = if (isAr) "إزالة" else "Remove",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.error,
                                maxLines = 1,
                                softWrap = false
                            )
                        }
                    }

                    Spacer(Modifier.weight(1f))
                    if (needsSecrets) {
                        Text(
                            text = if (secretsReady) {
                                if (isAr) "المفتاح محفوظ ✓" else "Key ready ✓"
                            } else {
                                if (isAr) "يتطلب مفتاح/تفويض" else "Needs auth/key"
                            },
                            style = MaterialTheme.typography.labelSmall,
                            color = if (secretsReady) Color(0xFF00C896) else Color(0xFFFFB300)
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun ExtensionConfigDialog(
    ext: OfmExtensionEntry,
    isAr: Boolean,
    copilotDeviceCode: io.ebonyvinyl.ofm.mobile.engine.ExtensionEngine.CopilotDeviceCodeSession?,
    isPollingCopilotAuth: Boolean,
    onStartCopilotAuth: () -> Unit,
    onCancelCopilotAuth: () -> Unit,
    onDismiss: () -> Unit,
    onSave: (Map<String, String>, Map<String, String>, Boolean) -> Unit
) {
    val context = LocalContext.current
    val clipboard = LocalClipboardManager.current

    val cfgDraft = remember(ext.id) {
        mutableStateMapOf<String, String>().apply {
            for (f in ext.configFields) {
                put(f.key, ext.effectiveConfig(f.key))
            }
        }
    }
    val secDraft = remember(ext.id, ext.secretValues) {
        mutableStateMapOf<String, String>().apply {
            for (k in ext.secretKeys) {
                put(k, ext.secretValues[k].orEmpty())
            }
        }
    }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = {
            Text(
                text = if (isAr) "إعدادات: ${ext.arabicTitle}" else "Configure ${ext.name}",
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold
            )
        },
        text = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                // Native GitHub Copilot Device OAuth (`v2.9.3` `copilot` package)
                if (ext.supportsDeviceAuth) {
                    Card(
                        colors = CardDefaults.cardColors(
                            containerColor = MaterialTheme.colorScheme.secondaryContainer
                        ),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(modifier = Modifier.padding(12.dp)) {
                            Text(
                                text = if (isAr) "ربط حساب GitHub Copilot مباشرة (Device OAuth)" else "GitHub Copilot Device Sign-In",
                                style = MaterialTheme.typography.labelLarge,
                                fontWeight = FontWeight.Bold
                            )
                            Spacer(Modifier.height(6.dp))
                            if (copilotDeviceCode != null) {
                                Text(
                                    text = if (isAr) "انسخ الرمز التالي وافتح صفحة GitHub لتأكيد الربط:" else "Copy this code and authorize on GitHub:",
                                    style = MaterialTheme.typography.bodySmall
                                )
                                Spacer(Modifier.height(6.dp))
                                CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
                                    Surface(
                                        shape = RoundedCornerShape(10.dp),
                                        color = MaterialTheme.colorScheme.surface
                                    ) {
                                        Row(
                                            verticalAlignment = Alignment.CenterVertically,
                                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp)
                                        ) {
                                            Text(
                                                text = copilotDeviceCode.userCode,
                                                style = MaterialTheme.typography.titleMedium.copy(fontFamily = FontFamily.Monospace),
                                                fontWeight = FontWeight.Bold,
                                                modifier = Modifier.weight(1f)
                                            )
                                            TextButton(onClick = {
                                                clipboard.setText(AnnotatedString(copilotDeviceCode.userCode))
                                            }) {
                                                Icon(Icons.Default.ContentCopy, contentDescription = null, modifier = Modifier.size(16.dp))
                                                Spacer(Modifier.width(4.dp))
                                                Text("Copy")
                                            }
                                        }
                                    }
                                }
                                Spacer(Modifier.height(8.dp))
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Button(onClick = {
                                        clipboard.setText(AnnotatedString(copilotDeviceCode.userCode))
                                        if (SecurityGuards.isSafeHttpsBrowserUrl(copilotDeviceCode.verificationUri)) {
                                            runCatching {
                                                context.startActivity(
                                                    Intent(Intent.ACTION_VIEW, Uri.parse(copilotDeviceCode.verificationUri))
                                                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                                                )
                                            }
                                        }
                                    }) {
                                        Icon(Icons.Default.OpenInBrowser, contentDescription = null, modifier = Modifier.size(16.dp))
                                        Spacer(Modifier.width(4.dp))
                                        Text(if (isAr) "نسخ وفتح GitHub" else "Open GitHub")
                                    }
                                    TextButton(onClick = onCancelCopilotAuth) {
                                        Text(if (isAr) "إلغاء" else "Cancel")
                                    }
                                }
                            } else {
                                Button(
                                    onClick = onStartCopilotAuth,
                                    enabled = !isPollingCopilotAuth
                                ) {
                                    if (isPollingCopilotAuth) {
                                        CircularProgressIndicator(modifier = Modifier.size(15.dp), strokeWidth = 2.dp)
                                        Spacer(Modifier.width(6.dp))
                                    }
                                    Text(
                                        if (isAr) "بدء تسجيل الدخول عبر GitHub" else "Start GitHub Device Sign-In"
                                    )
                                }
                            }
                        }
                    }
                    HorizontalDivider()
                }

                if (ext.secretKeys.isNotEmpty()) {
                    Text(
                        text = if (isAr) "المفاتيح والرموز السرية (مشفّرة محلياً عبر Android KeyStore AES-256)" else "Secrets (encrypted on device via Android KeyStore AES-256)",
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.primary
                    )
                    for (secKey in ext.secretKeys) {
                        OutlinedTextField(
                            value = secDraft[secKey].orEmpty(),
                            onValueChange = { secDraft[secKey] = it },
                            label = { Text(secKey) },
                            singleLine = true,
                            visualTransformation = PasswordVisualTransformation(),
                            modifier = Modifier.fillMaxWidth()
                        )
                    }
                }

                if (ext.configFields.isNotEmpty()) {
                    if (ext.secretKeys.isNotEmpty()) HorizontalDivider()
                    Text(
                        text = if (isAr) "خيارات الملحق" else "Configuration",
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.primary
                    )
                    for (field in ext.configFields) {
                        if (field.type == "boolean" || field.type == "toggle") {
                            val checked = cfgDraft[field.key]?.equals("true", ignoreCase = true) == true
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(field.label, style = MaterialTheme.typography.bodyMedium)
                                    if (field.description.isNotBlank()) {
                                        Text(
                                            field.description,
                                            style = MaterialTheme.typography.labelSmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                }
                                Switch(
                                    checked = checked,
                                    onCheckedChange = { cfgDraft[field.key] = it.toString() }
                                )
                            }
                        } else {
                            OutlinedTextField(
                                value = cfgDraft[field.key].orEmpty(),
                                onValueChange = { cfgDraft[field.key] = it },
                                label = { Text(field.label) },
                                modifier = Modifier.fillMaxWidth()
                            )
                            if (field.description.isNotBlank()) {
                                Text(
                                    text = field.description,
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        }
                    }
                }
            }
        },
        confirmButton = {
            Button(onClick = {
                onSave(cfgDraft.toMap(), secDraft.toMap(), true)
            }) {
                Text(if (isAr) "حفظ وتفعيل" else "Save & Enable")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text(if (isAr) "إلغاء" else "Cancel")
            }
        }
    )
}
