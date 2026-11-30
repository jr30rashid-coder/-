package io.ebonyvinyl.ofm.mobile.ui

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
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
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ChatBubbleOutline
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.NetworkCheck
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.filled.StarBorder
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import io.ebonyvinyl.ofm.mobile.model.ChannelLane
import io.ebonyvinyl.ofm.mobile.model.ModelEntry
import io.ebonyvinyl.ofm.mobile.model.ProbeStatus
import io.ebonyvinyl.ofm.mobile.ui.theme.formatContextCount

@Composable
fun ModelsScreen(
    state: OfmUiState,
    onRefreshCatalog: () -> Unit,
    onProbeModel: (String) -> Unit,
    onToggleFavorite: (String) -> Unit,
    onChatWithModel: (String) -> Unit
) {
    val isAr = state.settings.language == "ar"
    var search by rememberSaveable { mutableStateOf("") }
    var activeFilter by rememberSaveable { mutableStateOf("all") }
    val clipboard = LocalClipboardManager.current

    val filtered = remember(state.allModels, search, activeFilter, state.settings.favoriteModelIds) {
        state.allModels.filter { m ->
            val matchesQuery = search.isBlank() ||
                m.name.contains(search, ignoreCase = true) ||
                m.id.contains(search, ignoreCase = true)
            val matchesTab = when (activeFilter) {
                "kilo" -> m.lane == ChannelLane.KILO_FREE
                "opencode" -> m.lane == ChannelLane.OPENCODE_FREE
                "combo" -> m.lane == ChannelLane.COMBO
                "aggregate" -> m.lane == ChannelLane.AGGREGATE
                "vision" -> m.vision
                "reasoning" -> m.reasoning
                "fav" -> m.id in state.settings.favoriteModelIds
                else -> true
            }
            matchesQuery && matchesTab
        }
    }

    Column(modifier = Modifier.fillMaxSize()) {
        Surface(tonalElevation = 2.dp, modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp)) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = if (isAr) "دليل النماذج المجانية" else "Free & Routed Models",
                            style = MaterialTheme.typography.titleLarge,
                            fontWeight = FontWeight.Bold
                        )
                        Text(
                            text = if (isAr) {
                                "${state.allModels.size} نموذج متاح في الكتالوج الحالي"
                            } else {
                                "${state.allModels.size} models in active catalog"
                            },
                            style = MaterialTheme.typography.labelMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    FilledTonalButton(
                        onClick = onRefreshCatalog,
                        enabled = !state.isRefreshingCatalog
                    ) {
                        if (state.isRefreshingCatalog) {
                            CircularProgressIndicator(
                                strokeWidth = 2.dp,
                                modifier = Modifier.size(16.dp)
                            )
                        } else {
                            Icon(Icons.Default.Refresh, contentDescription = null, modifier = Modifier.size(18.dp))
                        }
                        Spacer(Modifier.width(6.dp))
                        Text(if (isAr) "تحديث" else "Refresh")
                    }
                }

                if (!state.catalogStatusBanner.isNullOrBlank()) {
                    Spacer(Modifier.height(6.dp))
                    Text(
                        text = state.catalogStatusBanner,
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.primary
                    )
                }

                Spacer(Modifier.height(8.dp))
                OutlinedTextField(
                    value = search,
                    onValueChange = { search = it },
                    placeholder = {
                        Text(if (isAr) "ابحث عن نموذج (DeepSeek, GLM, Nemotron...)" else "Search models...")
                    },
                    singleLine = true,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth()
                )

                Spacer(Modifier.height(8.dp))
                val filters = listOf(
                    "all" to (if (isAr) "الكل" else "All"),
                    "kilo" to (if (isAr) "Kilo مجاني" else "Kilo Free"),
                    "opencode" to (if (isAr) "OpenCode مجاني" else "OpenCode Free"),
                    "combo" to (if (isAr) "سلاسل التبديل" else "Combos"),
                    "aggregate" to (if (isAr) "المزودون" else "Aggregate"),
                    "vision" to (if (isAr) "صور Vision" else "Vision"),
                    "reasoning" to (if (isAr) "تفكير Reasoning" else "Reasoning"),
                    "fav" to (if (isAr) "المفضلة ★" else "Favorites ★")
                )
                Row(
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    modifier = Modifier.horizontalScroll(rememberScrollState())
                ) {
                    filters.forEach { (key, label) ->
                        FilterChip(
                            selected = activeFilter == key,
                            onClick = { activeFilter = key },
                            label = { Text(label) }
                        )
                    }
                }
            }
        }

        LazyColumn(
            contentPadding = PaddingValues(14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
            modifier = Modifier.fillMaxSize()
        ) {
            items(filtered, key = { "${it.lane}:${it.id}" }) { model ->
                ModelCardItem(
                    model = model,
                    isFavorite = model.id in state.settings.favoriteModelIds,
                    isProbing = model.id in state.probingModelIds,
                    isAr = isAr,
                    onCopyId = { clipboard.setText(AnnotatedString(model.id)) },
                    onToggleFavorite = { onToggleFavorite(model.id) },
                    onProbe = { onProbeModel(model.id) },
                    onChat = { onChatWithModel(model.id) }
                )
            }
        }
    }
}

@Composable
private fun ModelCardItem(
    model: ModelEntry,
    isFavorite: Boolean,
    isProbing: Boolean,
    isAr: Boolean,
    onCopyId: () -> Unit,
    onToggleFavorite: () -> Unit,
    onProbe: () -> Unit,
    onChat: () -> Unit
) {
    Card(
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant),
        shape = RoundedCornerShape(16.dp),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(modifier = Modifier.padding(14.dp)) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = model.name,
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    Text(
                        text = model.id,
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                IconButton(onClick = onCopyId) {
                    Icon(Icons.Default.ContentCopy, contentDescription = "Copy ID", modifier = Modifier.size(18.dp))
                }
                IconButton(onClick = onToggleFavorite) {
                    Icon(
                        imageVector = if (isFavorite) Icons.Default.Star else Icons.Default.StarBorder,
                        contentDescription = "Favorite",
                        tint = if (isFavorite) Color(0xFFF5B400) else MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }

            Spacer(Modifier.height(8.dp))

            // Spec Badges Row
            Row(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                modifier = Modifier.horizontalScroll(rememberScrollState())
            ) {
                SpecTag(laneBadgeLabel(model.lane, isAr), MaterialTheme.colorScheme.primaryContainer)
                SpecTag("Ctx ${formatContextCount(model.contextWindow)}", MaterialTheme.colorScheme.secondaryContainer)
                SpecTag("Out ${formatContextCount(model.maxOutput)}", MaterialTheme.colorScheme.secondaryContainer)
                if (model.vision) SpecTag(if (isAr) "يدعم الصور 👁️" else "Vision 👁️", MaterialTheme.colorScheme.tertiaryContainer)
                if (model.reasoning) SpecTag(if (isAr) "تفكير 🧠" else "Reasoning 🧠", MaterialTheme.colorScheme.secondaryContainer)
                if (model.probeStatus != ProbeStatus.UNKNOWN) {
                    val statusLabel = when (model.probeStatus) {
                        ProbeStatus.AVAILABLE -> if (isAr) "متاح ✓" else "Available ✓"
                        ProbeStatus.THROTTLED -> if (isAr) "مزدحم 429" else "Rate-limited"
                        ProbeStatus.REGION_BLOCKED -> if (isAr) "مقيد إقليمياً" else "Region gated"
                        ProbeStatus.UNAVAILABLE -> if (isAr) "غير متاح" else "Unavailable"
                        ProbeStatus.UNKNOWN -> ""
                    }
                    val latencyStr = model.ttftMs?.let { " · ${it}ms" } ?: ""
                    SpecTag("$statusLabel$latencyStr", MaterialTheme.colorScheme.surface)
                }
            }

            if (!model.probeDetail.isNullOrBlank() && model.probeStatus != ProbeStatus.AVAILABLE) {
                Spacer(Modifier.height(6.dp))
                Text(
                    text = model.probeDetail,
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.error,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )
            }

            Spacer(Modifier.height(10.dp))
            Row(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                if (model.lane != ChannelLane.COMBO) {
                    OutlinedButton(
                        onClick = onProbe,
                        enabled = !isProbing,
                        modifier = Modifier.weight(1f)
                    ) {
                        if (isProbing) {
                            CircularProgressIndicator(strokeWidth = 2.dp, modifier = Modifier.size(15.dp))
                        } else {
                            Icon(Icons.Default.NetworkCheck, contentDescription = null, modifier = Modifier.size(16.dp))
                        }
                        Spacer(Modifier.width(6.dp))
                        Text(if (isAr) "فحص التوفر" else "Probe")
                    }
                }
                Button(
                    onClick = onChat,
                    modifier = Modifier.weight(1f)
                ) {
                    Icon(Icons.Default.ChatBubbleOutline, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(6.dp))
                    Text(if (isAr) "تحدث الآن" else "Chat Now")
                }
            }
        }
    }
}

@Composable
private fun SpecTag(text: String, containerColor: Color) {
    Surface(
        color = containerColor,
        shape = RoundedCornerShape(8.dp)
    ) {
        Text(
            text = text,
            style = MaterialTheme.typography.labelSmall,
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
        )
    }
}
