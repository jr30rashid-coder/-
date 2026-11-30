package io.ebonyvinyl.ofm.mobile.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.DeleteOutline
import androidx.compose.material.icons.filled.Key
import androidx.compose.material.icons.filled.Route
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import io.ebonyvinyl.ofm.mobile.model.ChannelLane
import io.ebonyvinyl.ofm.mobile.model.ProviderConfig

@Composable
fun RoutingProvidersScreen(
    state: OfmUiState,
    onSaveCombo: (String, List<String>, String?) -> Unit,
    onDeleteCombo: (String) -> Unit,
    onSaveProvider: (String, String, String, Boolean) -> Unit,
    onDiscoverProviderModels: (String, (String) -> Unit) -> Unit,
    onAddCustomProvider: (String, String, String, String) -> Unit,
    onChatWithCombo: (String) -> Unit
) {
    val isAr = state.settings.language == "ar"
    var section by rememberSaveable { mutableStateOf("combos") }
    var showCreateComboDialog by remember { mutableStateOf(false) }
    var showAddCustomProviderDialog by remember { mutableStateOf(false) }
    var editingProvider by remember { mutableStateOf<ProviderConfig?>(null) }
    var providerSearch by rememberSaveable { mutableStateOf("") }
    var toastBanner by remember { mutableStateOf<String?>(null) }

    Column(modifier = Modifier.fillMaxSize()) {
        Surface(tonalElevation = 2.dp, modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp)) {
                Text(
                    text = if (isAr) "التوجيه الذكي ومزودو الـ API" else "Smart Routing & 77 Providers",
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.Bold
                )
                Spacer(Modifier.height(8.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterChip(
                        selected = section == "combos",
                        onClick = { section = "combos" },
                        leadingIcon = { Icon(Icons.Default.Route, contentDescription = null, modifier = Modifier.size(16.dp)) },
                        label = {
                            Text(if (isAr) "سلاسل التبديل (${state.combos.size})" else "Fallback Chains (${state.combos.size})")
                        }
                    )
                    FilterChip(
                        selected = section == "providers",
                        onClick = { section = "providers" },
                        leadingIcon = { Icon(Icons.Default.Key, contentDescription = null, modifier = Modifier.size(16.dp)) },
                        label = {
                            val activeCount = state.providers.count { it.enabled && it.apiKey.isNotBlank() }
                            Text(
                                if (isAr) "المزودون ($activeCount/${state.providers.size})"
                                else "Providers ($activeCount/${state.providers.size})"
                            )
                        }
                    )
                }
                if (!toastBanner.isNullOrBlank()) {
                    Spacer(Modifier.height(6.dp))
                    Text(
                        text = toastBanner!!,
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.primary
                    )
                }
            }
        }

        if (section == "combos") {
            LazyColumn(
                contentPadding = PaddingValues(14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
                modifier = Modifier.fillMaxSize()
            ) {
                item {
                    Card(
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer),
                        shape = RoundedCornerShape(16.dp),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(modifier = Modifier.padding(14.dp)) {
                            Text(
                                text = if (isAr) "كيف تعمل سلاسل التبديل التلقائي (combo)؟" else "How Fallback Chains Work",
                                style = MaterialTheme.typography.titleSmall,
                                fontWeight = FontWeight.Bold
                            )
                            Spacer(Modifier.height(4.dp))
                            Text(
                                text = if (isAr) {
                                    "تدمج عدة نماذج في معرف واحد مثل combo:smart-free. إذا فشل النموذج الأول بسبب ضغط الشبكة (429) قبل إرسال الرد، ينتقل التطبيق تلقائياً للنموذج التالي دون انقطاع."
                                } else {
                                    "Combine multiple models into one `combo:<name>` entry. If the first model hits rate limits (429) before answering, OFM silently advances to the next model."
                                },
                                style = MaterialTheme.typography.bodySmall
                            )
                            Spacer(Modifier.height(10.dp))
                            Button(onClick = { showCreateComboDialog = true }) {
                                Icon(Icons.Default.Add, contentDescription = null, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(6.dp))
                                Text(if (isAr) "إنشاء سلسلة جديدة" else "New Fallback Chain")
                            }
                        }
                    }
                }

                items(state.combos, key = { it.id }) { combo ->
                    Card(
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant),
                        shape = RoundedCornerShape(16.dp),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(modifier = Modifier.padding(14.dp)) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Text(
                                    text = combo.comboModelId,
                                    style = MaterialTheme.typography.titleMedium,
                                    fontWeight = FontWeight.Bold
                                )
                                IconButton(onClick = { onDeleteCombo(combo.id) }) {
                                    Icon(
                                        Icons.Default.DeleteOutline,
                                        contentDescription = "Delete",
                                        tint = MaterialTheme.colorScheme.error
                                    )
                                }
                            }
                            combo.modelIds.forEachIndexed { index, mId ->
                                Text(
                                    text = "${index + 1}. $mId",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                            Spacer(Modifier.height(8.dp))
                            FilledTonalButton(onClick = { onChatWithCombo(combo.comboModelId) }) {
                                Text(if (isAr) "استخدم هذه السلسلة في المحادثة" else "Use in Chat")
                            }
                        }
                    }
                }
            }
        } else {
            val filteredProviders = remember(state.providers, providerSearch) {
                val sorted = state.providers.sortedByDescending { it.enabled && it.apiKey.isNotBlank() }
                if (providerSearch.isBlank()) sorted
                else sorted.filter {
                    it.name.contains(providerSearch, ignoreCase = true) ||
                        it.id.contains(providerSearch, ignoreCase = true)
                }
            }

            Column(modifier = Modifier.fillMaxSize()) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 14.dp, vertical = 8.dp)
                ) {
                    OutlinedTextField(
                        value = providerSearch,
                        onValueChange = { providerSearch = it },
                        placeholder = {
                            Text(if (isAr) "ابحث في 77 مزوداً (OpenRouter, Groq, Gemini...)" else "Search 77 providers...")
                        },
                        singleLine = true,
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier.weight(1f)
                    )
                    Spacer(Modifier.width(8.dp))
                    FilledTonalButton(onClick = { showAddCustomProviderDialog = true }) {
                        Icon(Icons.Default.Add, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(4.dp))
                        Text(if (isAr) "مخصص" else "Custom")
                    }
                }

                LazyColumn(
                    contentPadding = PaddingValues(horizontal = 14.dp, vertical = 6.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.fillMaxSize()
                ) {
                    items(filteredProviders, key = { it.id }) { prov ->
                        val active = prov.enabled && prov.apiKey.isNotBlank()
                        Card(
                            colors = CardDefaults.cardColors(
                                containerColor = if (active) {
                                    MaterialTheme.colorScheme.secondaryContainer
                                } else {
                                    MaterialTheme.colorScheme.surfaceVariant
                                }
                            ),
                            shape = RoundedCornerShape(14.dp),
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable { editingProvider = prov }
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier.padding(12.dp)
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        Text(
                                            text = prov.name,
                                            style = MaterialTheme.typography.titleSmall,
                                            fontWeight = FontWeight.Bold
                                        )
                                        if (active) {
                                            Spacer(Modifier.width(6.dp))
                                            Icon(
                                                Icons.Default.CheckCircle,
                                                contentDescription = null,
                                                tint = MaterialTheme.colorScheme.primary,
                                                modifier = Modifier.size(16.dp)
                                            )
                                        }
                                    }
                                    Text(
                                        text = "${prov.id} · ${prov.format} · ${prov.effectiveBaseUrl.ifBlank { "Custom URL required" }}",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    val count = (prov.discoveredModelIds + prov.seedModels.map { it.id }).distinct().size
                                    Text(
                                        text = if (isAr) "$count نموذج مسجل" else "$count catalog models",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.primary
                                    )
                                }
                                OutlinedButton(onClick = { editingProvider = prov }) {
                                    Text(if (isAr) "إعداد" else "Configure")
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    // Create Combo Dialog
    if (showCreateComboDialog) {
        var name by remember { mutableStateOf("") }
        val chosen = remember { mutableStateListOf<String>() }
        val concreteModels = remember(state.allModels) {
            state.allModels.filter { it.lane != ChannelLane.COMBO }
        }

        AlertDialog(
            onDismissRequest = { showCreateComboDialog = false },
            title = { Text(if (isAr) "سلسلة تبديل جديدة" else "Create Fallback Chain") },
            text = {
                Column {
                    OutlinedTextField(
                        value = name,
                        onValueChange = { name = it },
                        label = { Text(if (isAr) "اسم السلسلة (مثال: coding-chain)" else "Chain name (e.g. coding)") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    Spacer(Modifier.height(8.dp))
                    Text(
                        text = if (isAr) "اختر النماذج بالترتيب (${chosen.size} محدد):" else "Select models in fallback order (${chosen.size}):",
                        style = MaterialTheme.typography.labelMedium
                    )
                    LazyColumn(modifier = Modifier.heightIn(max = 260.dp)) {
                        items(concreteModels, key = { it.id }) { m ->
                            val checked = m.id in chosen
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable {
                                        if (checked) chosen.remove(m.id) else chosen.add(m.id)
                                    }
                                    .padding(vertical = 4.dp)
                            ) {
                                Checkbox(
                                    checked = checked,
                                    onCheckedChange = {
                                        if (checked) chosen.remove(m.id) else chosen.add(m.id)
                                    }
                                )
                                Text(
                                    text = if (checked) "[${chosen.indexOf(m.id) + 1}] ${m.name}" else m.name,
                                    style = MaterialTheme.typography.bodySmall,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                        }
                    }
                }
            },
            confirmButton = {
                TextButton(
                    enabled = name.isNotBlank() && chosen.isNotEmpty(),
                    onClick = {
                        onSaveCombo(name, chosen.toList(), null)
                        showCreateComboDialog = false
                    }
                ) {
                    Text(if (isAr) "حفظ" else "Save")
                }
            },
            dismissButton = {
                TextButton(onClick = { showCreateComboDialog = false }) {
                    Text(if (isAr) "إلغاء" else "Cancel")
                }
            }
        )
    }

    // Configure Provider Dialog
    editingProvider?.let { prov ->
        var key by remember(prov.id) { mutableStateOf(prov.apiKey) }
        var customUrl by remember(prov.id) { mutableStateOf(prov.customBaseUrl) }
        var enabled by remember(prov.id) { mutableStateOf(prov.enabled || prov.apiKey.isBlank()) }

        AlertDialog(
            onDismissRequest = { editingProvider = null },
            title = { Text(prov.name) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        text = "Format: ${prov.format}\nDefault: ${prov.baseUrl.ifBlank { "—" }}",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    OutlinedTextField(
                        value = key,
                        onValueChange = { key = it },
                        label = { Text("API Key") },
                        visualTransformation = PasswordVisualTransformation(),
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    OutlinedTextField(
                        value = customUrl,
                        onValueChange = { customUrl = it },
                        label = { Text(if (isAr) "رابط Base URL مخصص (اختياري)" else "Base URL Override (optional)") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text(if (isAr) "تفعيل هذا المزود" else "Enable Provider")
                        Switch(checked = enabled, onCheckedChange = { enabled = it })
                    }
                    if (key.isNotBlank()) {
                        OutlinedButton(
                            onClick = {
                                onSaveProvider(prov.id, key, customUrl, true)
                                onDiscoverProviderModels(prov.id) { msg -> toastBanner = msg }
                                editingProvider = null
                            },
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text(if (isAr) "حفظ واكتشاف النماذج تلقائياً (/models)" else "Save & Discover Models (/models)")
                        }
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = {
                    onSaveProvider(prov.id, key, customUrl, enabled)
                    editingProvider = null
                }) {
                    Text(if (isAr) "حفظ" else "Save")
                }
            },
            dismissButton = {
                TextButton(onClick = { editingProvider = null }) {
                    Text(if (isAr) "إغلاق" else "Close")
                }
            }
        )
    }

    // Add Custom Provider Dialog
    if (showAddCustomProviderDialog) {
        var name by remember { mutableStateOf("") }
        var baseUrl by remember { mutableStateOf("") }
        var apiKey by remember { mutableStateOf("") }
        var format by remember { mutableStateOf("openai-chat") }

        AlertDialog(
            onDismissRequest = { showAddCustomProviderDialog = false },
            title = { Text(if (isAr) "إضافة مزود API مخصص" else "Add Custom API Provider") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = name,
                        onValueChange = { name = it },
                        label = { Text(if (isAr) "اسم المزود" else "Provider Name") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    OutlinedTextField(
                        value = baseUrl,
                        onValueChange = { baseUrl = it },
                        label = { Text("Base URL (https://.../v1)") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    OutlinedTextField(
                        value = apiKey,
                        onValueChange = { apiKey = it },
                        label = { Text("API Key") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        FilterChip(
                            selected = format == "openai-chat",
                            onClick = { format = "openai-chat" },
                            label = { Text("OpenAI") }
                        )
                        FilterChip(
                            selected = format == "anthropic-messages",
                            onClick = { format = "anthropic-messages" },
                            label = { Text("Anthropic") }
                        )
                    }
                }
            },
            confirmButton = {
                TextButton(
                    enabled = name.isNotBlank() && baseUrl.isNotBlank() && apiKey.isNotBlank(),
                    onClick = {
                        onAddCustomProvider(name, baseUrl, apiKey, format)
                        showAddCustomProviderDialog = false
                    }
                ) {
                    Text(if (isAr) "إضافة" else "Add")
                }
            },
            dismissButton = {
                TextButton(onClick = { showAddCustomProviderDialog = false }) {
                    Text(if (isAr) "إلغاء" else "Cancel")
                }
            }
        )
    }
}
