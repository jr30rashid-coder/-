package io.ebonyvinyl.ofm.mobile.ui

import android.graphics.BitmapFactory
import android.net.Uri
import android.util.Base64
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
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
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.AddPhotoAlternate
import androidx.compose.material.icons.filled.AttachFile
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.DeleteOutline
import androidx.compose.material.icons.filled.Description
import androidx.compose.material.icons.filled.ExpandLess
import androidx.compose.material.icons.filled.ExpandMore
import androidx.compose.material.icons.filled.Forum
import androidx.compose.material.icons.filled.Language
import androidx.compose.material.icons.filled.Psychology
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Stop
import androidx.compose.material.icons.filled.SwapHoriz
import androidx.compose.material.icons.filled.Tune
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.AssistChip
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledIconButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.ebonyvinyl.ofm.mobile.model.ChannelLane
import io.ebonyvinyl.ofm.mobile.model.ChatAttachment
import io.ebonyvinyl.ofm.mobile.model.ChatMessage
import io.ebonyvinyl.ofm.mobile.model.ModelEntry
import io.ebonyvinyl.ofm.mobile.model.ProbeStatus
import java.util.Locale

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ChatScreen(
    state: OfmUiState,
    onSendMessage: (String) -> Unit,
    onStopStreaming: () -> Unit,
    onRetryLastMessage: () -> Unit,
    onAttachUris: (List<Uri>, Boolean) -> Unit,
    onRemovePendingAttachment: (String) -> Unit,
    onToggleWebSearch: () -> Unit,
    onSelectModel: (String) -> Unit,
    onSelectEffort: (String) -> Unit,
    onUpdateSystemPrompt: (String) -> Unit,
    onNewConversation: () -> Unit,
    onSelectConversation: (String) -> Unit,
    onDeleteConversation: (String) -> Unit,
    onClearOpenCodeCooldown: () -> Unit
) {
    val isAr = state.settings.language == "ar"
    val activeConv = state.activeConversation
    val messages = activeConv?.messages.orEmpty()
    val selectedModel = state.allModels.firstOrNull { it.id == activeConv?.selectedModelId }
        ?: state.allModels.firstOrNull()

    var inputText by rememberSaveable { mutableStateOf("") }
    var showModelSheet by remember { mutableStateOf(false) }
    var showHistorySheet by remember { mutableStateOf(false) }
    var showSystemDialog by remember { mutableStateOf(false) }

    val imagePicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.GetMultipleContents()
    ) { uris ->
        if (uris.isNotEmpty()) onAttachUris(uris, true)
    }

    val filePicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.GetMultipleContents()
    ) { uris ->
        if (uris.isNotEmpty()) onAttachUris(uris, false)
    }

    val listState = rememberLazyListState()
    LaunchedEffect(messages.size, messages.lastOrNull()?.content?.length) {
        if (messages.isNotEmpty()) {
            listState.animateScrollToItem(messages.lastIndex)
        }
    }

    val openCodeCooling = state.openCodeCooldownUntilMs > System.currentTimeMillis()

    Column(modifier = Modifier.fillMaxSize()) {
        // Top Chat Header Bar
        Surface(
            tonalElevation = 2.dp,
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp)) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    IconButton(onClick = { showHistorySheet = true }) {
                        Icon(
                            Icons.Default.Forum,
                            contentDescription = if (isAr) "المحادثات" else "Chats"
                        )
                    }

                    // Active Model Selector Pill
                    Surface(
                        shape = RoundedCornerShape(20.dp),
                        color = MaterialTheme.colorScheme.secondaryContainer,
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(20.dp))
                            .clickable { showModelSheet = true }
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp)
                        ) {
                            LaneBadgeDot(selectedModel?.lane ?: ChannelLane.KILO_FREE)
                            Spacer(Modifier.width(8.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = selectedModel?.name ?: "Select Model",
                                    style = MaterialTheme.typography.labelLarge,
                                    fontWeight = FontWeight.SemiBold,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                                Text(
                                    text = laneShortLabel(selectedModel?.lane, isAr),
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSecondaryContainer.copy(alpha = 0.72f),
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                            Icon(
                                Icons.Default.ExpandMore,
                                contentDescription = null,
                                modifier = Modifier.size(18.dp)
                            )
                        }
                    }

                    IconButton(onClick = { showSystemDialog = true }) {
                        Icon(
                            Icons.Default.Tune,
                            contentDescription = if (isAr) "تعليمات النظام" else "System Prompt"
                        )
                    }
                    IconButton(onClick = onNewConversation) {
                        Icon(
                            Icons.Default.Add,
                            contentDescription = if (isAr) "محادثة جديدة" else "New Chat"
                        )
                    }
                }

                // Reasoning Effort Selector Row (when supported by selected model)
                val efforts = selectedModel?.efforts.orEmpty()
                if (efforts.isNotEmpty()) {
                    LazyRow(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        contentPadding = PaddingValues(top = 4.dp)
                    ) {
                        val allOpts = listOf("auto") + efforts
                        items(allOpts) { opt ->
                            val isSelected = (activeConv?.effort ?: "auto") == opt
                            FilterChip(
                                selected = isSelected,
                                onClick = { onSelectEffort(opt) },
                                label = {
                                    Text(
                                        text = effortLabel(opt, isAr),
                                        style = MaterialTheme.typography.labelSmall,
                                        maxLines = 1,
                                        softWrap = false
                                    )
                                }
                            )
                        }
                    }
                }
            }
        }

        // OpenCode Cooldown Notice Strip
        if (openCodeCooling) {
            Surface(
                color = Color(0xFF3A2A10),
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp)
                ) {
                    Icon(
                        Icons.Default.SwapHoriz,
                        contentDescription = null,
                        tint = Color(0xFFFFCA28),
                        modifier = Modifier.size(16.dp)
                    )
                    Spacer(Modifier.width(8.dp))
                    Text(
                        text = if (isAr) {
                            "مسار OpenCode في تهدئة مؤقتة (429) — يتم التوجيه تلقائياً عبر نماذج Kilo المجانية دون توقف"
                        } else {
                            "OpenCode lane cooling down (429) — auto-routing via Kilo Free models"
                        },
                        style = MaterialTheme.typography.labelSmall,
                        color = Color(0xFFFFE082),
                        modifier = Modifier.weight(1f)
                    )
                    TextButton(
                        onClick = onClearOpenCodeCooldown,
                        contentPadding = PaddingValues(horizontal = 8.dp, vertical = 0.dp)
                    ) {
                        Text(
                            text = if (isAr) "تصفير" else "Reset",
                            style = MaterialTheme.typography.labelSmall,
                            color = Color(0xFF4FD8EB),
                            maxLines = 1,
                            softWrap = false
                        )
                    }
                }
            }
        }

        // Messages Area or Starter Welcome
        if (messages.isEmpty()) {
            Box(modifier = Modifier.weight(1f)) {
                EmptyChatHero(
                    isAr = isAr,
                    modelCount = state.allModels.size,
                    activeExtensionsCount = state.extensions.count { it.installed && it.enabled },
                    onPromptSelected = { prompt -> onSendMessage(prompt) }
                )
            }
        } else {
            LazyColumn(
                state = listState,
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth(),
                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 12.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                items(messages, key = { it.id }) { msg ->
                    val isLastAssistant = msg.id == messages.lastOrNull()?.id && msg.role == "assistant"
                    MessageBubble(
                        message = msg,
                        isAr = isAr,
                        canRetry = isLastAssistant && !state.isStreamingChat,
                        onRetry = onRetryLastMessage,
                        onSwitchToSmartComboAndRetry = {
                            onSelectModel("combo:smart-free")
                            onRetryLastMessage()
                        }
                    )
                }
            }
        }

        // Composer Bar with Attachments Preview + Quick Add-on Chips
        Surface(
            tonalElevation = 4.dp,
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 10.dp, vertical = 6.dp)
            ) {
                // Pending Attachments Preview Row
                if (state.pendingAttachments.isNotEmpty()) {
                    LazyRow(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        contentPadding = PaddingValues(bottom = 6.dp)
                    ) {
                        items(state.pendingAttachments, key = { it.id }) { att ->
                            PendingAttachmentChip(
                                attachment = att,
                                onRemove = { onRemovePendingAttachment(att.id) }
                            )
                        }
                    }
                }

                // Quick Attachment & Web Search Add-on Strip
                LazyRow(
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    contentPadding = PaddingValues(bottom = 4.dp)
                ) {
                    item {
                        AssistChip(
                            onClick = { imagePicker.launch("image/*") },
                            leadingIcon = {
                                Icon(
                                    Icons.Default.AddPhotoAlternate,
                                    contentDescription = null,
                                    modifier = Modifier.size(16.dp)
                                )
                            },
                            label = {
                                Text(
                                    text = if (isAr) "إرفاق صورة (VL)" else "Photo",
                                    style = MaterialTheme.typography.labelSmall,
                                    maxLines = 1,
                                    softWrap = false
                                )
                            }
                        )
                    }
                    item {
                        AssistChip(
                            onClick = { filePicker.launch("*/*") },
                            leadingIcon = {
                                Icon(
                                    Icons.Default.AttachFile,
                                    contentDescription = null,
                                    modifier = Modifier.size(16.dp)
                                )
                            },
                            label = {
                                Text(
                                    text = if (isAr) "إرفاق ملف/كود" else "File",
                                    style = MaterialTheme.typography.labelSmall,
                                    maxLines = 1,
                                    softWrap = false
                                )
                            }
                        )
                    }
                    item {
                        FilterChip(
                            selected = state.webSearchNextTurn,
                            onClick = onToggleWebSearch,
                            leadingIcon = {
                                Icon(
                                    Icons.Default.Language,
                                    contentDescription = null,
                                    modifier = Modifier.size(16.dp)
                                )
                            },
                            label = {
                                Text(
                                    text = if (isAr) "بحث ويب مباشر" else "Web Search",
                                    style = MaterialTheme.typography.labelSmall,
                                    maxLines = 1,
                                    softWrap = false
                                )
                            }
                        )
                    }
                }

                Row(
                    verticalAlignment = Alignment.Bottom,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    OutlinedTextField(
                        value = inputText,
                        onValueChange = { inputText = it },
                        modifier = Modifier
                            .weight(1f)
                            .heightIn(min = 48.dp, max = 140.dp),
                        placeholder = {
                            Text(
                                if (isAr) "اكتب رسالتك أو أرفق صورة/ملف..."
                                else "Message or attach image/file..."
                            )
                        },
                        shape = RoundedCornerShape(22.dp)
                    )
                    Spacer(Modifier.width(8.dp))
                    if (state.isStreamingChat) {
                        FilledIconButton(
                            onClick = onStopStreaming,
                            colors = IconButtonDefaults.filledIconButtonColors(
                                containerColor = MaterialTheme.colorScheme.error
                            ),
                            modifier = Modifier.size(48.dp)
                        ) {
                            Icon(Icons.Default.Stop, contentDescription = "Stop")
                        }
                    } else {
                        val canSend = inputText.isNotBlank() || state.pendingAttachments.isNotEmpty()
                        FilledIconButton(
                            onClick = {
                                val toSend = inputText.trim()
                                inputText = ""
                                onSendMessage(toSend)
                            },
                            enabled = canSend,
                            modifier = Modifier.size(48.dp)
                        ) {
                            Icon(Icons.AutoMirrored.Filled.Send, contentDescription = "Send")
                        }
                    }
                }
            }
        }
    }

    // Model Picker Bottom Sheet
    if (showModelSheet) {
        ModelPickerBottomSheet(
            models = state.allModels,
            favoriteIds = state.settings.favoriteModelIds,
            selectedModelId = selectedModel?.id.orEmpty(),
            isAr = isAr,
            onSelect = { id ->
                onSelectModel(id)
                showModelSheet = false
            },
            onDismiss = { showModelSheet = false }
        )
    }

    // Conversation History Bottom Sheet
    if (showHistorySheet) {
        ModalBottomSheet(onDismissRequest = { showHistorySheet = false }) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 8.dp)
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        text = if (isAr) "سجل المحادثات" else "Conversations",
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier.weight(1f)
                    )
                    TextButton(onClick = {
                        onNewConversation()
                        showHistorySheet = false
                    }) {
                        Icon(Icons.Default.Add, contentDescription = null)
                        Spacer(Modifier.width(4.dp))
                        Text(if (isAr) "جديدة" else "New")
                    }
                }
                Spacer(Modifier.height(8.dp))
                LazyColumn(
                    modifier = Modifier.heightIn(max = 420.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    items(state.conversations, key = { it.id }) { conv ->
                        val active = conv.id == activeConv?.id
                        Card(
                            colors = CardDefaults.cardColors(
                                containerColor = if (active) MaterialTheme.colorScheme.secondaryContainer
                                else MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f)
                            ),
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable {
                                    onSelectConversation(conv.id)
                                    showHistorySheet = false
                                }
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp)
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = conv.title,
                                        style = MaterialTheme.typography.bodyMedium,
                                        fontWeight = if (active) FontWeight.Bold else FontWeight.Normal,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    Text(
                                        text = "\u2066${conv.selectedModelId}\u2069 · ${conv.messages.size} ${if (isAr) "رسالة" else "msgs"}",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                                IconButton(onClick = { onDeleteConversation(conv.id) }) {
                                    Icon(
                                        Icons.Default.DeleteOutline,
                                        contentDescription = "Delete",
                                        tint = MaterialTheme.colorScheme.error
                                    )
                                }
                            }
                        }
                    }
                }
                Spacer(Modifier.height(20.dp))
            }
        }
    }

    // System Prompt Dialog
    if (showSystemDialog) {
        var draftPrompt by remember(activeConv?.id) { mutableStateOf(activeConv?.systemPrompt.orEmpty()) }
        AlertDialog(
            onDismissRequest = { showSystemDialog = false },
            title = { Text(if (isAr) "تعليمات النظام للمحادثة" else "Conversation System Prompt") },
            text = {
                OutlinedTextField(
                    value = draftPrompt,
                    onValueChange = { draftPrompt = it },
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(150.dp),
                    placeholder = {
                        Text(
                            if (isAr) "مثال: أجب باللغة العربية بأسلوب تقني مختصر ومنظم..."
                            else "Example: Reply concisely with clean code examples..."
                        )
                    }
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    onUpdateSystemPrompt(draftPrompt)
                    showSystemDialog = false
                }) {
                    Text(if (isAr) "حفظ" else "Save")
                }
            },
            dismissButton = {
                TextButton(onClick = { showSystemDialog = false }) {
                    Text(if (isAr) "إلغاء" else "Cancel")
                }
            }
        )
    }
}

@Composable
private fun PendingAttachmentChip(
    attachment: ChatAttachment,
    onRemove: () -> Unit
) {
    Surface(
        shape = RoundedCornerShape(12.dp),
        color = MaterialTheme.colorScheme.surfaceVariant
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 6.dp)
        ) {
            if (attachment.kind == "image" && attachment.base64Data.isNotBlank()) {
                val bmp = remember(attachment.id) {
                    runCatching {
                        val bytes = Base64.decode(attachment.base64Data, Base64.DEFAULT)
                        BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.asImageBitmap()
                    }.getOrNull()
                }
                if (bmp != null) {
                    Image(
                        bitmap = bmp,
                        contentDescription = attachment.name,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier
                            .size(36.dp)
                            .clip(RoundedCornerShape(8.dp))
                    )
                    Spacer(Modifier.width(6.dp))
                }
            } else {
                Icon(
                    Icons.Default.Description,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.size(20.dp)
                )
                Spacer(Modifier.width(6.dp))
            }
            Column(modifier = Modifier.widthIn(max = 140.dp)) {
                Text(
                    text = attachment.name,
                    style = MaterialTheme.typography.labelSmall,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
                    Text(
                        text = "${(attachment.sizeBytes / 1024).coerceAtLeast(1)} KB",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }
            IconButton(onClick = onRemove, modifier = Modifier.size(24.dp)) {
                Icon(Icons.Default.Close, contentDescription = "Remove", modifier = Modifier.size(14.dp))
            }
        }
    }
}

@Composable
private fun EmptyChatHero(
    isAr: Boolean,
    modelCount: Int,
    activeExtensionsCount: Int,
    onPromptSelected: (String) -> Unit
) {
    val suggestions = if (isAr) {
        listOf(
            "اشرح لي بنية تطبيق أندرويد نظيف بلغة Kotlin مع أمثلة عملية",
            "قارن بين خوارزميات التوجيه الذكي في الطائرات المُسيّرة",
            "اكتب سكربت Python لتحليل البيانات وتصدير تقرير منظم",
            "لخّص أهم مبادئ أمن الشبكات وتطبيقات الويب الحديثة"
        )
    } else {
        listOf(
            "Design a clean Kotlin Coroutines architecture for Android",
            "Compare path-planning algorithms for autonomous 3D drones",
            "Write a Python script to benchmark REST endpoints",
            "Summarize modern mobile security best practices"
        )
    }

    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
        modifier = Modifier
            .fillMaxWidth()
            .padding(20.dp)
    ) {
        Surface(
            shape = CircleShape,
            color = MaterialTheme.colorScheme.primaryContainer,
            modifier = Modifier.size(60.dp)
        ) {
            Box(contentAlignment = Alignment.Center) {
                Icon(
                    Icons.Default.AutoAwesome,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.onPrimaryContainer,
                    modifier = Modifier.size(30.dp)
                )
            }
        }
        Spacer(Modifier.height(10.dp))
        Text(
            text = "Our Free Model · Mobile",
            style = MaterialTheme.typography.titleLarge,
            fontWeight = FontWeight.Bold
        )
        Text(
            text = if (isAr) {
                "$modelCount نموذج مجاني · $activeExtensionsCount ملحق نشط · يدعم الصور والملفات والبحث"
            } else {
                "$modelCount free models · $activeExtensionsCount active extensions · Vision, Files & Search"
            },
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )
        Spacer(Modifier.height(16.dp))
        suggestions.forEach { prompt ->
            AssistChip(
                onClick = { onPromptSelected(prompt) },
                label = {
                    Text(
                        text = prompt,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.padding(vertical = 4.dp)
                    )
                },
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(vertical = 3.dp)
            )
        }
    }
}

@Composable
private fun MessageBubble(
    message: ChatMessage,
    isAr: Boolean,
    canRetry: Boolean,
    onRetry: () -> Unit,
    onSwitchToSmartComboAndRetry: () -> Unit
) {
    val isUser = message.role == "user"
    val clipboard = LocalClipboardManager.current
    var showReasoning by rememberSaveable(message.id) { mutableStateOf(false) }

    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = if (isUser) Arrangement.End else Arrangement.Start
    ) {
        Card(
            shape = RoundedCornerShape(
                topStart = 18.dp,
                topEnd = 18.dp,
                bottomStart = if (isUser) 18.dp else 4.dp,
                bottomEnd = if (isUser) 4.dp else 18.dp
            ),
            colors = CardDefaults.cardColors(
                containerColor = if (isUser) MaterialTheme.colorScheme.primaryContainer
                else MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.72f)
            ),
            modifier = Modifier.widthIn(max = 345.dp)
        ) {
            Column(modifier = Modifier.padding(12.dp)) {
                if (!isUser) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
                            Text(
                                text = message.modelId.ifEmpty { "Assistant" },
                                style = MaterialTheme.typography.labelSmall,
                                fontWeight = FontWeight.Bold,
                                color = MaterialTheme.colorScheme.primary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f)
                            )
                        }
                        if (message.recovered) {
                            Spacer(Modifier.width(6.dp))
                            Surface(
                                shape = RoundedCornerShape(8.dp),
                                color = MaterialTheme.colorScheme.tertiaryContainer
                            ) {
                                Text(
                                    text = if (isAr) "تم الاسترداد" else "Recovered",
                                    style = MaterialTheme.typography.labelSmall,
                                    modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp)
                                )
                            }
                        }
                    }

                    if (!message.switchedFromModelId.isNullOrBlank()) {
                        Spacer(Modifier.height(4.dp))
                        Surface(
                            shape = RoundedCornerShape(8.dp),
                            color = Color(0xFF00C896).copy(alpha = 0.14f)
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
                            ) {
                                Icon(
                                    Icons.Default.SwapHoriz,
                                    contentDescription = null,
                                    tint = Color(0xFF00C896),
                                    modifier = Modifier.size(13.dp)
                                )
                                Spacer(Modifier.width(4.dp))
                                Text(
                                    text = if (isAr) {
                                        "تم التحويل تلقائياً من \u2066${message.switchedFromModelId}\u2069"
                                    } else {
                                        "Auto-switched from ${message.switchedFromModelId}"
                                    },
                                    style = MaterialTheme.typography.labelSmall,
                                    color = Color(0xFF00C896)
                                )
                            }
                        }
                    }
                    Spacer(Modifier.height(4.dp))
                }

                // Render Attached Images & Files inside the bubble
                if (message.attachments.isNotEmpty()) {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        for (att in message.attachments) {
                            if (att.kind == "image" && att.base64Data.isNotBlank()) {
                                val bmp = remember(att.id) {
                                    runCatching {
                                        val bytes = Base64.decode(att.base64Data, Base64.DEFAULT)
                                        BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.asImageBitmap()
                                    }.getOrNull()
                                }
                                if (bmp != null) {
                                    Image(
                                        bitmap = bmp,
                                        contentDescription = att.name,
                                        contentScale = ContentScale.Crop,
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .heightIn(max = 190.dp)
                                            .clip(RoundedCornerShape(12.dp))
                                    )
                                }
                            } else {
                                Surface(
                                    shape = RoundedCornerShape(8.dp),
                                    color = MaterialTheme.colorScheme.surface.copy(alpha = 0.55f)
                                ) {
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 5.dp)
                                    ) {
                                        Icon(
                                            Icons.Default.Description,
                                            contentDescription = null,
                                            modifier = Modifier.size(15.dp)
                                        )
                                        Spacer(Modifier.width(6.dp))
                                        Text(
                                            text = att.name,
                                            style = MaterialTheme.typography.labelSmall,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                    }
                                }
                            }
                        }
                    }
                    Spacer(Modifier.height(6.dp))
                }

                // Expandable Thinking / Reasoning Block
                if (message.reasoning.isNotBlank()) {
                    Surface(
                        shape = RoundedCornerShape(10.dp),
                        color = MaterialTheme.colorScheme.surface.copy(alpha = 0.65f),
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .clickable { showReasoning = !showReasoning }
                    ) {
                        Column(modifier = Modifier.padding(8.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Icon(
                                    Icons.Default.Psychology,
                                    contentDescription = null,
                                    modifier = Modifier.size(16.dp),
                                    tint = MaterialTheme.colorScheme.secondary
                                )
                                Spacer(Modifier.width(6.dp))
                                Text(
                                    text = if (isAr) {
                                        "التفكير التحليلي (${message.reasoning.length} حرف)"
                                    } else {
                                        "Thinking (${message.reasoning.length} chars)"
                                    },
                                    style = MaterialTheme.typography.labelSmall,
                                    fontWeight = FontWeight.SemiBold,
                                    modifier = Modifier.weight(1f)
                                )
                                Icon(
                                    if (showReasoning) Icons.Default.ExpandLess else Icons.Default.ExpandMore,
                                    contentDescription = null,
                                    modifier = Modifier.size(16.dp)
                                )
                            }
                            AnimatedVisibility(visible = showReasoning) {
                                SelectionContainer {
                                    Text(
                                        text = message.reasoning,
                                        style = MaterialTheme.typography.bodySmall.copy(
                                            fontFamily = FontFamily.Monospace,
                                            fontSize = 11.5.sp
                                        ),
                                        color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.78f),
                                        modifier = Modifier.padding(top = 6.dp)
                                    )
                                }
                            }
                        }
                    }
                    Spacer(Modifier.height(8.dp))
                }

                // Main Content
                if (message.content.isNotEmpty()) {
                    SelectionContainer {
                        Text(
                            text = message.content,
                            style = MaterialTheme.typography.bodyMedium,
                            lineHeight = 22.sp
                        )
                    }
                } else if (message.isStreaming) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        CircularProgressIndicator(modifier = Modifier.size(16.dp), strokeWidth = 2.dp)
                        Spacer(Modifier.width(8.dp))
                        Text(
                            text = if (isAr) "جاري التوليد..." else "Generating...",
                            style = MaterialTheme.typography.bodySmall
                        )
                    }
                }

                // Error Banner with Inline Retry & Smart Switch Actions
                if (!message.error.isNullOrBlank()) {
                    Spacer(Modifier.height(6.dp))
                    Surface(
                        shape = RoundedCornerShape(10.dp),
                        color = MaterialTheme.colorScheme.errorContainer
                    ) {
                        Column(modifier = Modifier.padding(10.dp)) {
                            Text(
                                text = message.error,
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onErrorContainer
                            )
                            if (canRetry) {
                                Spacer(Modifier.height(8.dp))
                                Row(
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Button(
                                        onClick = onRetry,
                                        colors = ButtonDefaults.buttonColors(
                                            containerColor = MaterialTheme.colorScheme.error,
                                            contentColor = MaterialTheme.colorScheme.onError
                                        ),
                                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp)
                                    ) {
                                        Icon(
                                            Icons.Default.Refresh,
                                            contentDescription = null,
                                            modifier = Modifier.size(15.dp)
                                        )
                                        Spacer(Modifier.width(4.dp))
                                        Text(
                                            text = if (isAr) "إعادة المحاولة" else "Retry",
                                            style = MaterialTheme.typography.labelSmall,
                                            maxLines = 1,
                                            softWrap = false
                                        )
                                    }
                                    OutlinedButton(
                                        onClick = onSwitchToSmartComboAndRetry,
                                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp)
                                    ) {
                                        Text(
                                            text = if (isAr) "تبديل ذكي (Kilo)" else "Smart Combo",
                                            style = MaterialTheme.typography.labelSmall,
                                            maxLines = 1,
                                            softWrap = false
                                        )
                                    }
                                }
                            }
                        }
                    }
                }

                // Assistant Footer Metrics & Copy (LTR-isolated)
                if (!isUser && !message.isStreaming && message.content.isNotEmpty()) {
                    Spacer(Modifier.height(6.dp))
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        val statsText = buildList {
                            message.ttftMs?.let {
                                val sec = String.format(Locale.US, "%.1fs", it / 1000.0)
                                add("TTFT $sec")
                            }
                            message.tokensPerSec?.let {
                                if (it.isFinite()) add(String.format(Locale.US, "%.1f tok/s", it))
                            }
                            if (message.outputTokens > 0) {
                                add("${message.outputTokens} tok")
                            }
                        }.joinToString(" · ")

                        CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
                            Text(
                                text = statsText,
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.7f),
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f)
                            )
                        }
                        IconButton(
                            onClick = { clipboard.setText(AnnotatedString(message.content)) },
                            modifier = Modifier.size(26.dp)
                        ) {
                            Icon(
                                Icons.Default.ContentCopy,
                                contentDescription = "Copy",
                                modifier = Modifier.size(14.dp)
                            )
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ModelPickerBottomSheet(
    models: List<ModelEntry>,
    favoriteIds: Set<String>,
    selectedModelId: String,
    isAr: Boolean,
    onSelect: (String) -> Unit,
    onDismiss: () -> Unit
) {
    var search by remember { mutableStateOf("") }
    var laneFilter by remember { mutableStateOf<ChannelLane?>(null) }

    val filtered = models.filter { m ->
        (laneFilter == null || m.lane == laneFilter) &&
            (search.isBlank() ||
                m.name.contains(search, ignoreCase = true) ||
                m.id.contains(search, ignoreCase = true))
    }.sortedWith(
        compareByDescending<ModelEntry> { it.lane == ChannelLane.COMBO }
            .thenByDescending { it.id in favoriteIds }
            .thenBy { if (it.probeStatus == ProbeStatus.THROTTLED) 1 else 0 }
    )

    ModalBottomSheet(onDismissRequest = onDismiss) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp)
        ) {
            Text(
                text = if (isAr) "اختر النموذج أو سلسلة التبديل الذكية" else "Choose Model or Fallback Chain",
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold
            )
            Spacer(Modifier.height(8.dp))
            OutlinedTextField(
                value = search,
                onValueChange = { search = it },
                placeholder = { Text(if (isAr) "ابحث عن نموذج بالاسم أو المعرّف..." else "Search model...") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(14.dp)
            )
            Spacer(Modifier.height(8.dp))
            LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                item {
                    FilterChip(
                        selected = laneFilter == null,
                        onClick = { laneFilter = null },
                        label = { Text(if (isAr) "الكل (${models.size})" else "All (${models.size})") }
                    )
                }
                items(ChannelLane.entries) { lane ->
                    FilterChip(
                        selected = laneFilter == lane,
                        onClick = { laneFilter = if (laneFilter == lane) null else lane },
                        label = { Text(laneShortLabel(lane, isAr)) }
                    )
                }
            }
            HorizontalDivider(modifier = Modifier.padding(vertical = 8.dp))
            LazyColumn(
                modifier = Modifier.heightIn(max = 420.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                items(filtered, key = { it.id }) { m ->
                    val active = m.id == selectedModelId
                    Card(
                        colors = CardDefaults.cardColors(
                            containerColor = if (active) MaterialTheme.colorScheme.secondaryContainer
                            else MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.4f)
                        ),
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { onSelect(m.id) }
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp)
                        ) {
                            LaneBadgeDot(m.lane)
                            Spacer(Modifier.width(10.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = m.name,
                                    style = MaterialTheme.typography.bodyMedium,
                                    fontWeight = FontWeight.SemiBold,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                                CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
                                    Text(
                                        text = "${m.id} · ${m.contextWindow / 1000}K ctx",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                }
                            }
                            if (m.lane == ChannelLane.COMBO) {
                                Surface(
                                    shape = RoundedCornerShape(8.dp),
                                    color = Color(0xFFFFB300).copy(alpha = 0.2f)
                                ) {
                                    Text(
                                        text = if (isAr) "موصى به" else "Recommended",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = Color(0xFFFFCA28),
                                        modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp)
                                    )
                                }
                            } else if (m.probeStatus == ProbeStatus.THROTTLED) {
                                Text(
                                    text = if (isAr) "ضغط مؤقت" else "429",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = Color(0xFFFFB300)
                                )
                            } else if (m.vision) {
                                Text(
                                    text = "VL",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.tertiary
                                )
                            }
                        }
                    }
                }
            }
            Spacer(Modifier.height(16.dp))
        }
    }
}

@Composable
fun LaneBadgeDot(lane: ChannelLane) {
    val color = when (lane) {
        ChannelLane.KILO_FREE -> Color(0xFF00C896)
        ChannelLane.OPENCODE_FREE -> Color(0xFF4FD8EB)
        ChannelLane.AGGREGATE -> Color(0xFFB388FF)
        ChannelLane.EXTENSION -> Color(0xFFFF8A65)
        ChannelLane.COMBO -> Color(0xFFFFB300)
    }
    Box(
        modifier = Modifier
            .size(10.dp)
            .clip(CircleShape)
            .background(color)
    )
}

fun laneShortLabel(lane: ChannelLane?, isAr: Boolean): String {
    return when (lane) {
        ChannelLane.KILO_FREE -> if (isAr) "مجاني · Kilo" else "Free · Kilo"
        ChannelLane.OPENCODE_FREE -> if (isAr) "مجاني · OpenCode" else "Free · OpenCode"
        ChannelLane.AGGREGATE -> if (isAr) "مزوّد مجمّع" else "Aggregate"
        ChannelLane.EXTENSION -> if (isAr) "ملحق قناة" else "Extension"
        ChannelLane.COMBO -> if (isAr) "سلسلة تبديل ذكية" else "Fallback Combo"
        null -> ""
    }
}

fun effortLabel(effort: String, isAr: Boolean): String {
    if (!isAr) return if (effort == "auto") "Effort: Auto" else effort.replaceFirstChar { it.uppercase() }
    return when (effort) {
        "auto" -> "تفكير: تلقائي سريع"
        "disabled" -> "بدون تفكير"
        "minimal" -> "أدنى"
        "low" -> "خفيف"
        "medium" -> "متوسط"
        "high" -> "عالي"
        "xhigh" -> "فائق"
        "max" -> "أقصى"
        else -> effort
    }
}
