package io.ebonyvinyl.ofm.mobile.ui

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
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Download
import androidx.compose.material.icons.filled.Extension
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
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import io.ebonyvinyl.ofm.mobile.model.OfmExtensionEntry

@Composable
fun ExtensionsScreen(
    state: OfmUiState,
    onSyncMarketplace: () -> Unit,
    onToggleEnabled: (String, Boolean) -> Unit,
    onInstallOrRemove: (String, Boolean) -> Unit,
    onSaveExtensionSettings: (String, Map<String, String>, Map<String, String>, Boolean) -> Unit
) {
    val isAr = state.settings.language == "ar"
    var filterKind by rememberSaveable { mutableStateOf("all") } // all, active, enhancement, channel, builtin
    var search by rememberSaveable { mutableStateOf("") }
    var editingExt by remember { mutableStateOf<OfmExtensionEntry?>(null) }

    val filtered = remember(state.extensions, filterKind, search) {
        state.extensions.filter { ext ->
            val matchesKind = when (filterKind) {
                "active" -> ext.installed && ext.enabled
                "enhancement" -> ext.kind == "enhancement"
                "channel" -> ext.kind == "channel"
                "builtin" -> ext.builtIn
                else -> true
            }
            val matchesSearch = search.isBlank() ||
                ext.arabicTitle.contains(search, ignoreCase = true) ||
                ext.name.contains(search, ignoreCase = true) ||
                ext.id.contains(search, ignoreCase = true) ||
                ext.arabicDescription.contains(search, ignoreCase = true)
            matchesKind && matchesSearch
        }
    }

    val activeCount = state.extensions.count { it.installed && it.enabled }
    val enhancementCount = state.extensions.count { it.kind == "enhancement" }
    val channelCount = state.extensions.count { it.kind == "channel" }

    Column(modifier = Modifier.fillMaxSize()) {
        Surface(tonalElevation = 2.dp, modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(14.dp)) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = if (isAr) "مركز ملحقات وإضافات OFM" else "OFM Extensions & Add-ons",
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold
                        )
                        Text(
                            text = if (isAr) {
                                "$activeCount مفعّل من ${state.extensions.size} · $enhancementCount تحسين ذكي · $channelCount قناة"
                            } else {
                                "$activeCount/${state.extensions.size} active · $enhancementCount enhancements · $channelCount channels"
                            },
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    Button(
                        onClick = onSyncMarketplace,
                        enabled = !state.isSyncingExtensions,
                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp)
                    ) {
                        if (state.isSyncingExtensions) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(15.dp),
                                strokeWidth = 2.dp,
                                color = MaterialTheme.colorScheme.onPrimary
                            )
                        } else {
                            Icon(Icons.Default.Refresh, contentDescription = null, modifier = Modifier.size(16.dp))
                        }
                        Spacer(Modifier.width(4.dp))
                        Text(
                            text = if (isAr) "مزامنة المتجر" else "Sync",
                            style = MaterialTheme.typography.labelMedium,
                            maxLines = 1,
                            softWrap = false
                        )
                    }
                }

                Spacer(Modifier.height(10.dp))
                OutlinedTextField(
                    value = search,
                    onValueChange = { search = it },
                    singleLine = true,
                    placeholder = {
                        Text(
                            text = if (isAr) "ابحث في الملحقات (بحث ويب، ضغط السياق، فلاتر...)"
                            else "Search extensions...",
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    },
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth()
                )

                Spacer(Modifier.height(8.dp))
                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    val tabs = listOf(
                        "all" to (if (isAr) "الكل (${state.extensions.size})" else "All (${state.extensions.size})"),
                        "active" to (if (isAr) "المفعّلة ($activeCount)" else "Active ($activeCount)"),
                        "enhancement" to (if (isAr) "ملحقات التحسين ($enhancementCount)" else "Enhancements"),
                        "channel" to (if (isAr) "ملحقات القنوات ($channelCount)" else "Channels"),
                        "builtin" to (if (isAr) "المدمجة الأساسية" else "Built-in Core")
                    )
                    items(tabs) { (key, label) ->
                        FilterChip(
                            selected = filterKind == key,
                            onClick = { filterKind = key },
                            label = {
                                Text(text = label, maxLines = 1, softWrap = false)
                            }
                        )
                    }
                }
            }
        }

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(12.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            items(filtered, key = { it.id }) { ext ->
                ExtensionCard(
                    ext = ext,
                    isAr = isAr,
                    onToggleEnabled = { v -> onToggleEnabled(ext.id, v) },
                    onInstallOrRemove = { ins -> onInstallOrRemove(ext.id, ins) },
                    onConfigure = { editingExt = ext }
                )
            }
        }
    }

    editingExt?.let { ext ->
        ExtensionConfigDialog(
            ext = ext,
            isAr = isAr,
            onDismiss = { editingExt = null },
            onSave = { cfg, sec, enabled ->
                onSaveExtensionSettings(ext.id, cfg, sec, enabled)
                editingExt = null
            }
        )
    }
}

@Composable
private fun ExtensionCard(
    ext: OfmExtensionEntry,
    isAr: Boolean,
    onToggleEnabled: (Boolean) -> Unit,
    onInstallOrRemove: (Boolean) -> Unit,
    onConfigure: () -> Unit
) {
    val dotColor = when (ext.kind) {
        "builtin" -> Color(0xFF00C896)
        "enhancement" -> Color(0xFF4FD8EB)
        else -> Color(0xFFFFB300)
    }
    val hasConfigurableFields = ext.configFields.isNotEmpty() || ext.secretKeys.isNotEmpty()

    Card(
        shape = RoundedCornerShape(16.dp),
        colors = CardDefaults.cardColors(
            containerColor = if (ext.installed && ext.enabled) {
                MaterialTheme.colorScheme.secondaryContainer.copy(alpha = 0.48f)
            } else {
                MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.42f)
            }
        ),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(modifier = Modifier.padding(14.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(
                    modifier = Modifier
                        .size(10.dp)
                        .clip(CircleShape)
                        .background(dotColor)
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
                            text = "${ext.id} · v${ext.version}",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }
                if (ext.builtIn) {
                    Surface(
                        shape = RoundedCornerShape(8.dp),
                        color = Color(0xFF00C896).copy(alpha = 0.18f)
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
                        ) {
                            Icon(
                                Icons.Default.CheckCircle,
                                contentDescription = null,
                                tint = Color(0xFF00C896),
                                modifier = Modifier.size(13.dp)
                            )
                            Spacer(Modifier.width(4.dp))
                            Text(
                                text = if (isAr) "مدمج ونشط" else "Built-in",
                                style = MaterialTheme.typography.labelSmall,
                                color = Color(0xFF00C896),
                                maxLines = 1,
                                softWrap = false
                            )
                        }
                    }
                } else {
                    Switch(
                        checked = ext.installed && ext.enabled,
                        onCheckedChange = onToggleEnabled
                    )
                }
            }

            Spacer(Modifier.height(6.dp))
            Text(
                text = if (isAr) ext.arabicDescription else ext.description,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.86f)
            )

            Spacer(Modifier.height(8.dp))
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                Surface(
                    shape = RoundedCornerShape(8.dp),
                    color = MaterialTheme.colorScheme.surface
                ) {
                    Text(
                        text = when (ext.kind) {
                            "builtin" -> if (isAr) "ملحق أساسي مدمج" else "Core Built-in"
                            "enhancement" -> if (isAr) "ملحق تحسين ذكي" else "Enhancement"
                            else -> if (isAr) "ملحق قناة نماذج" else "Channel"
                        },
                        style = MaterialTheme.typography.labelSmall,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
                    )
                }
                if (ext.sha256.isNotBlank()) {
                    Surface(
                        shape = RoundedCornerShape(8.dp),
                        color = MaterialTheme.colorScheme.surface
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier.padding(horizontal = 7.dp, vertical = 3.dp)
                        ) {
                            Icon(
                                Icons.Default.VerifiedUser,
                                contentDescription = null,
                                tint = Color(0xFF00C896),
                                modifier = Modifier.size(12.dp)
                            )
                            Spacer(Modifier.width(3.dp))
                            CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
                                Text(
                                    text = "SHA-256 ${ext.sha256.take(8)}",
                                    style = MaterialTheme.typography.labelSmall
                                )
                            }
                        }
                    }
                }
            }

            if (!ext.builtIn && (hasConfigurableFields || !ext.installed)) {
                Spacer(Modifier.height(10.dp))
                Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    if (!ext.installed) {
                        Button(
                            onClick = { onInstallOrRemove(true) },
                            modifier = Modifier.weight(1f),
                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp)
                        ) {
                            Icon(Icons.Default.Download, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(6.dp))
                            Text(
                                text = if (isAr) "تثبيت وتفعيل" else "Install & Enable",
                                style = MaterialTheme.typography.labelMedium,
                                maxLines = 1,
                                softWrap = false
                            )
                        }
                    }
                    if (hasConfigurableFields) {
                        OutlinedButton(
                            onClick = onConfigure,
                            modifier = Modifier.weight(1f),
                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp)
                        ) {
                            Icon(Icons.Default.Settings, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(6.dp))
                            Text(
                                text = if (isAr) "إعداد الملحق" else "Configure",
                                style = MaterialTheme.typography.labelMedium,
                                maxLines = 1,
                                softWrap = false
                            )
                        }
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
    onDismiss: () -> Unit,
    onSave: (Map<String, String>, Map<String, String>, Boolean) -> Unit
) {
    val cfgDraft = remember(ext.id) {
        mutableStateMapOf<String, String>().apply {
            for (field in ext.configFields) {
                put(field.key, ext.effectiveConfig(field.key))
            }
        }
    }
    val secDraft = remember(ext.id) {
        mutableStateMapOf<String, String>().apply {
            for (secKey in ext.secretKeys) {
                put(secKey, ext.secretValues[secKey].orEmpty())
            }
        }
    }
    var enabled by remember(ext.id) { mutableStateOf(if (ext.installed) ext.enabled else true) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(if (isAr) ext.arabicTitle else ext.name) },
        text = {
            Column(
                verticalArrangement = Arrangement.spacedBy(10.dp),
                modifier = Modifier.verticalScroll(rememberScrollState())
            ) {
                Text(
                    text = if (isAr) ext.arabicDescription else ext.description,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )

                for (field in ext.configFields) {
                    if (field.type == "boolean") {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text(
                                text = field.label,
                                style = MaterialTheme.typography.bodyMedium,
                                modifier = Modifier.weight(1f)
                            )
                            Switch(
                                checked = cfgDraft[field.key].equals("true", ignoreCase = true),
                                onCheckedChange = { v -> cfgDraft[field.key] = v.toString() }
                            )
                        }
                    } else {
                        OutlinedTextField(
                            value = cfgDraft[field.key].orEmpty(),
                            onValueChange = { v -> cfgDraft[field.key] = v },
                            label = { Text(field.label) },
                            placeholder = {
                                if (field.defaultValue.isNotEmpty()) Text(field.defaultValue)
                            },
                            modifier = Modifier.fillMaxWidth()
                        )
                    }
                    if (field.description.isNotBlank()) {
                        Text(
                            text = field.description,
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }

                if (ext.secretKeys.isNotEmpty()) {
                    HorizontalDivider()
                    for (secKey in ext.secretKeys) {
                        val label = when (secKey) {
                            "apiKey" -> if (isAr) "مفتاح API (apiKey)" else "API Key"
                            "bridgeToken" -> if (isAr) "رمز الجسر المجتمعي (bridgeToken - اختياري)" else "Community Bridge Token"
                            "machineFingerprint" -> if (isAr) "بصمة الجهاز (machineFingerprint)" else "Machine Fingerprint"
                            else -> secKey
                        }
                        OutlinedTextField(
                            value = secDraft[secKey].orEmpty(),
                            onValueChange = { v -> secDraft[secKey] = v },
                            label = { Text(label) },
                            visualTransformation = PasswordVisualTransformation(),
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth()
                        )
                    }
                }

                HorizontalDivider()
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        text = if (isAr) "تفعيل الملحق" else "Enable Extension",
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.weight(1f)
                    )
                    Switch(checked = enabled, onCheckedChange = { enabled = it })
                }
            }
        },
        confirmButton = {
            TextButton(onClick = {
                onSave(cfgDraft.toMap(), secDraft.toMap(), enabled)
            }) {
                Text(if (isAr) "حفظ وتفعيل" else "Save")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text(if (isAr) "إلغاء" else "Cancel")
            }
        }
    )
}
