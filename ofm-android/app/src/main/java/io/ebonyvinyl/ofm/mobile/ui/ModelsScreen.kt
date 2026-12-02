package io.ebonyvinyl.ofm.mobile.ui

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
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Bolt
import androidx.compose.material.icons.filled.ChatBubbleOutline
import androidx.compose.material.icons.filled.NetworkCheck
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.filled.StarBorder
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import io.ebonyvinyl.ofm.mobile.model.ChannelLane
import io.ebonyvinyl.ofm.mobile.model.ModelEntry
import io.ebonyvinyl.ofm.mobile.model.ProbeStatus

@Composable
fun ModelsScreen(
    state: OfmUiState,
    onRefreshCatalog: () -> Unit,
    onProbeModel: (String) -> Unit,
    onProbeVisible: (List<ModelEntry>) -> Unit,
    onToggleFavorite: (String) -> Unit,
    onStartChatWithModel: (String) -> Unit
) {
    val isAr = state.settings.language == "ar"
    var search by rememberSaveable { mutableStateOf("") }
    var laneFilter by rememberSaveable { mutableStateOf<ChannelLane?>(null) }
    var onlyFavorites by rememberSaveable { mutableStateOf(false) }
    var onlyVision by rememberSaveable { mutableStateOf(false) }

    val filtered = remember(state.allModels, state.settings.favoriteModelIds, search, laneFilter, onlyFavorites, onlyVision) {
        state.allModels.filter { m ->
            (laneFilter == null || m.lane == laneFilter) &&
                (!onlyFavorites || m.id in state.settings.favoriteModelIds) &&
                (!onlyVision || m.vision) &&
                (search.isBlank() ||
                    m.name.contains(search, ignoreCase = true) ||
                    m.id.contains(search, ignoreCase = true))
        }.sortedWith(
            compareByDescending<ModelEntry> { it.lane == ChannelLane.COMBO }
                .thenByDescending { it.id in state.settings.favoriteModelIds }
                .thenBy { if (it.lane == ChannelLane.KILO_FREE) 0 else 1 }
        )
    }

    val kiloCount = state.freeModels.count { it.lane == ChannelLane.KILO_FREE }
    val ocCount = state.freeModels.count { it.lane == ChannelLane.OPENCODE_FREE }
    val aggCount = state.allModels.count { it.lane == ChannelLane.AGGREGATE }

    Column(modifier = Modifier.fillMaxSize()) {
        // Header Summary & Actions
        Surface(tonalElevation = 2.dp, modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(14.dp)) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = if (isAr) "كتالوج النماذج المجانية النشطة" else "Live Free Models Catalog",
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold
                        )
                        Text(
                            text = if (isAr) {
                                "\u2066$kiloCount Kilo\u2069 · \u2066$ocCount OpenCode\u2069 · $aggCount مجمّع"
                            } else {
                                "Kilo: $kiloCount · OpenCode: $ocCount · Aggregate: $aggCount"
                            },
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    OutlinedButton(
                        onClick = { onProbeVisible(filtered) },
                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp)
                    ) {
                        Icon(Icons.Default.NetworkCheck, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(4.dp))
                        Text(
                            text = if (isAr) "فحص ذكي" else "Probe",
                            style = MaterialTheme.typography.labelMedium,
                            maxLines = 1,
                            softWrap = false
                        )
                    }
                    Spacer(Modifier.width(6.dp))
                    Button(
                        onClick = onRefreshCatalog,
                        enabled = !state.isRefreshingCatalog,
                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp)
                    ) {
                        if (state.isRefreshingCatalog) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(16.dp),
                                strokeWidth = 2.dp,
                                color = MaterialTheme.colorScheme.onPrimary
                            )
                        } else {
                            Icon(Icons.Default.Refresh, contentDescription = null, modifier = Modifier.size(16.dp))
                        }
                        Spacer(Modifier.width(4.dp))
                        Text(
                            text = if (isAr) "تحديث" else "Sync",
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
                            text = if (isAr) "ابحث عن نموذج بالاسم أو المعرّف..."
                            else "Search by model name or ID...",
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    },
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth()
                )

                Spacer(Modifier.height(8.dp))
                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    item {
                        FilterChip(
                            selected = laneFilter == null,
                            onClick = { laneFilter = null },
                            label = {
                                Text(
                                    text = if (isAr) "الكل (${state.allModels.size})" else "All (${state.allModels.size})",
                                    maxLines = 1,
                                    softWrap = false
                                )
                            }
                        )
                    }
                    items(ChannelLane.entries) { lane ->
                        FilterChip(
                            selected = laneFilter == lane,
                            onClick = { laneFilter = if (laneFilter == lane) null else lane },
                            label = {
                                Text(
                                    text = laneShortLabel(lane, isAr),
                                    maxLines = 1,
                                    softWrap = false
                                )
                            }
                        )
                    }
                    item {
                        FilterChip(
                            selected = onlyFavorites,
                            onClick = { onlyFavorites = !onlyFavorites },
                            label = {
                                Text(
                                    text = if (isAr) "المفضلة ★" else "Favorites ★",
                                    maxLines = 1,
                                    softWrap = false
                                )
                            }
                        )
                    }
                    item {
                        FilterChip(
                            selected = onlyVision,
                            onClick = { onlyVision = !onlyVision },
                            label = {
                                Text(
                                    text = if (isAr) "رؤية VL" else "Vision",
                                    maxLines = 1,
                                    softWrap = false
                                )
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
            items(filtered, key = { it.id }) { model ->
                ModelCard(
                    model = model,
                    isFavorite = model.id in state.settings.favoriteModelIds,
                    isProbing = model.id in state.probingModelIds,
                    isAr = isAr,
                    onToggleFavorite = { onToggleFavorite(model.id) },
                    onProbe = { onProbeModel(model.id) },
                    onChat = { onStartChatWithModel(model.id) }
                )
            }
        }
    }
}

@Composable
private fun ModelCard(
    model: ModelEntry,
    isFavorite: Boolean,
    isProbing: Boolean,
    isAr: Boolean,
    onToggleFavorite: () -> Unit,
    onProbe: () -> Unit,
    onChat: () -> Unit
) {
    Card(
        shape = RoundedCornerShape(16.dp),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f)
        ),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(modifier = Modifier.padding(14.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                LaneBadgeDot(model.lane)
                Spacer(Modifier.width(8.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = model.name,
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
                        Text(
                            text = model.id,
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }
                ProbeStatusBadge(model.probeStatus, model.ttftMs ?: model.latencyMs, isAr)
                IconButton(onClick = onToggleFavorite, modifier = Modifier.size(34.dp)) {
                    Icon(
                        if (isFavorite) Icons.Default.Star else Icons.Default.StarBorder,
                        contentDescription = "Favorite",
                        tint = if (isFavorite) Color(0xFFFFCA28) else MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }

            Spacer(Modifier.height(8.dp))
            LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                item {
                    SpecTag(text = "\u2066${model.contextWindow / 1000}K\u2069 ${if (isAr) "سياق" else "ctx"}")
                }
                item {
                    SpecTag(text = "\u2066${model.maxOutput / 1000}K\u2069 ${if (isAr) "مخرج" else "out"}")
                }
                item {
                    SpecTag(text = laneShortLabel(model.lane, isAr))
                }
                if (model.vision) {
                    item { SpecTag(text = if (isAr) "رؤية VL" else "Vision") }
                }
                if (model.efforts.isNotEmpty()) {
                    item {
                        SpecTag(text = "${model.efforts.size} ${if (isAr) "مستويات تفكير" else "efforts"}")
                    }
                }
            }

            if (!model.probeDetail.isNullOrBlank() && model.probeStatus != ProbeStatus.AVAILABLE) {
                Spacer(Modifier.height(6.dp))
                Text(
                    text = model.probeDetail,
                    style = MaterialTheme.typography.labelSmall,
                    color = Color(0xFFFFCA28),
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )
            }

            Spacer(Modifier.height(10.dp))
            Row(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.fillMaxWidth()
            ) {
                if (model.lane != ChannelLane.COMBO) {
                    OutlinedButton(
                        onClick = onProbe,
                        enabled = !isProbing,
                        modifier = Modifier
                            .weight(1f)
                            .height(40.dp),
                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp)
                    ) {
                        if (isProbing) {
                            CircularProgressIndicator(modifier = Modifier.size(14.dp), strokeWidth = 2.dp)
                        } else {
                            Icon(Icons.Default.Bolt, contentDescription = null, modifier = Modifier.size(16.dp))
                        }
                        Spacer(Modifier.width(4.dp))
                        Text(
                            text = if (isAr) "فحص" else "Probe",
                            style = MaterialTheme.typography.labelMedium,
                            maxLines = 1,
                            softWrap = false
                        )
                    }
                }
                Button(
                    onClick = onChat,
                    modifier = Modifier
                        .weight(1.35f)
                        .height(40.dp),
                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp)
                ) {
                    Icon(Icons.Default.ChatBubbleOutline, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(6.dp))
                    Text(
                        text = if (isAr) "تحدث الآن" else "Chat Now",
                        style = MaterialTheme.typography.labelMedium,
                        maxLines = 1,
                        softWrap = false
                    )
                }
            }
        }
    }
}

@Composable
private fun SpecTag(text: String) {
    Surface(
        shape = RoundedCornerShape(8.dp),
        color = MaterialTheme.colorScheme.surface
    ) {
        Text(
            text = text,
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            maxLines = 1,
            softWrap = false,
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
        )
    }
}

@Composable
private fun ProbeStatusBadge(status: ProbeStatus, ms: Long?, isAr: Boolean) {
    val (label, bg, fg) = when (status) {
        ProbeStatus.AVAILABLE -> Triple(
            if (ms != null) "\u2066${ms}ms\u2069" else if (isAr) "متاح" else "OK",
            Color(0xFF00C896).copy(alpha = 0.18f),
            Color(0xFF00C896)
        )
        ProbeStatus.THROTTLED -> Triple(
            if (isAr) "ضغط مؤقت" else "429",
            Color(0xFFFFB300).copy(alpha = 0.2f),
            Color(0xFFFFB300)
        )
        ProbeStatus.REGION_BLOCKED -> Triple(
            if (isAr) "محجوب جغرافياً" else "Region",
            Color(0xFFFF5252).copy(alpha = 0.2f),
            Color(0xFFFF5252)
        )
        ProbeStatus.UNAVAILABLE -> Triple(
            if (isAr) "متوقف" else "Down",
            Color(0xFFFF5252).copy(alpha = 0.2f),
            Color(0xFFFF5252)
        )
        ProbeStatus.UNKNOWN -> return
    }
    Surface(shape = RoundedCornerShape(8.dp), color = bg) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall,
            color = fg,
            fontWeight = FontWeight.SemiBold,
            maxLines = 1,
            softWrap = false,
            modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp)
        )
    }
}
