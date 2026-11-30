package io.ebonyvinyl.ofm.mobile.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ArrowDropDown
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.DeleteOutline
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.Psychology
import androidx.compose.material.icons.filled.Send
import androidx.compose.material.icons.filled.Stop
import androidx.compose.material.icons.filled.Tune
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.AssistChip
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilledIconButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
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
import io.ebonyvinyl.ofm.mobile.model.ChatMessage
import io.ebonyvinyl.ofm.mobile.model.ModelEntry
import io.ebonyvinyl.ofm.mobile.ui.theme.formatContextCount

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ChatScreen(
    state: OfmUiState,
    onSendMessage: (String) -> Unit,
    onStopGeneration: () -> Unit,
    onNewChat: () -> Unit,
    onSelectConversation: (String) -> Unit,
    onDeleteConversation: (String) -> Unit,
    onSelectModel: (String) -> Unit,
    onSelectEffort: (String) -> Unit,
    onUpdateSystemPrompt: (String) -> Unit
) {
    val isAr = state.settings.language == "ar"
    val activeConv = state.activeConversation
    val activeModel = state.allModels.firstOrNull { it.id == activeConv?.selectedModelId }
        ?: state.allModels.firstOrNull()

    var inputText by rememberSaveable { mutableStateOf("") }
    var showModelSheet by remember { mutableStateOf(false) }
    var showHistorySheet by remember { mutableStateOf(false) }
    var showSystemPromptDialog by remember { mutableStateOf(false) }

    val listState = rememberLazyListState()
    val messages = activeConv?.messages.orEmpty()

    LaunchedEffect(messages.size, messages.lastOrNull()?.content?.length) {
        if (messages.isNotEmpty()) {
            listState.animateScrollToItem(messages.lastIndex)
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .imePadding()
    ) {
        // Top Header Bar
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
                            Icons.Default.History,
                            contentDescription = if (isAr) "سجل المحادثات" else "Chat history"
                        )
                    }

                    // Model Picker Pill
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
                            horizontalArrangement = Arrangement.Center,
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp)
                        ) {
                            Text(
                                text = activeModel?.name ?: (if (isAr) "اختر نموذجاً" else "Select Model"),
                                style = MaterialTheme.typography.labelLarge,
                                fontWeight = FontWeight.SemiBold,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f, fill = false)
                            )
                            Icon(
                                Icons.Default.ArrowDropDown,
                                contentDescription = null,
                                modifier = Modifier.size(18.dp)
                            )
                        }
                    }

                    IconButton(onClick = { showSystemPromptDialog = true }) {
                        Icon(
                            Icons.Default.Tune,
                            contentDescription = if (isAr) "تعليمات النظام" else "System prompt"
                        )
                    }

                    IconButton(onClick = onNewChat) {
                        Icon(
                            Icons.Default.Add,
                            contentDescription = if (isAr) "محادثة جديدة" else "New chat"
                        )
                    }
                }

                // Thinking effort row when model declares reasoning efforts
                if (activeModel != null && activeModel.efforts.isNotEmpty()) {
                    val options = listOf("auto") + activeModel.efforts
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState())
                            .padding(top = 4.dp)
                    ) {
                        Icon(
                            Icons.Default.Psychology,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.size(16.dp)
                        )
                        Text(
                            text = if (isAr) "عمق التفكير:" else "Thinking:",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        options.forEach { lvl ->
                            val selected = (activeConv?.effort ?: "auto") == lvl
                            FilterChip(
                                selected = selected,
                                onClick = { onSelectEffort(lvl) },
                                label = {
                                    Text(
                                        text = localizeEffort(lvl, isAr),
                                        style = MaterialTheme.typography.labelSmall
                                    )
                                }
                            )
                        }
                    }
                }
            }
        }

        // Chat Body
        if (messages.isEmpty()) {
            EmptyChatWelcome(
                isAr = isAr,
                activeModel = activeModel,
                onQuickPrompt = { prompt -> onSendMessage(prompt) },
                modifier = Modifier.weight(1f)
            )
        } else {
            LazyColumn(
                state = listState,
                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 12.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
                modifier = Modifier.weight(1f)
            ) {
                items(messages, key = { it.id }) { msg ->
                    ChatMessageBubble(message = msg, isAr = isAr)
                }
            }
        }

        // Composer Bar
        Surface(
            tonalElevation = 4.dp,
            modifier = Modifier.fillMaxWidth()
        ) {
            Row(
                verticalAlignment = Alignment.Bottom,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 12.dp, vertical = 8.dp)
            ) {
                OutlinedTextField(
                    value = inputText,
                    onValueChange = { inputText = it },
                    placeholder = {
                        Text(
                            if (isAr) "اكتب رسالتك هنا للنموذج المجاني..."
                            else "Message the free model..."
                        )
                    },
                    maxLines = 5,
                    shape = RoundedCornerShape(22.dp),
                    modifier = Modifier.weight(1f)
                )
                Spacer(modifier = Modifier.width(8.dp))
                if (state.isStreamingChat) {
                    FilledIconButton(
                        onClick = onStopGeneration,
                        colors = IconButtonDefaults.filledIconButtonColors(
                            containerColor = MaterialTheme.colorScheme.errorContainer,
                            contentColor = MaterialTheme.colorScheme.onErrorContainer
                        ),
                        modifier = Modifier.size(48.dp)
                    ) {
                        Icon(Icons.Default.Stop, contentDescription = "Stop")
                    }
                } else {
                    FilledIconButton(
                        onClick = {
                            if (inputText.isNotBlank()) {
                                val toSend = inputText
                                inputText = ""
                                onSendMessage(toSend)
                            }
                        },
                        enabled = inputText.isNotBlank(),
                        modifier = Modifier.size(48.dp)
                    ) {
                        Icon(Icons.Default.Send, contentDescription = "Send")
                    }
                }
            }
        }
    }

    // Model Picker Bottom Sheet
    if (showModelSheet) {
        ModelPickerSheet(
            models = state.allModels,
            selectedModelId = activeModel?.id.orEmpty(),
            isAr = isAr,
            onDismiss = { showModelSheet = false },
            onChoose = { id ->
                onSelectModel(id)
                showModelSheet = false
            }
        )
    }

    // History Bottom Sheet
    if (showHistorySheet) {
        ModalBottomSheet(onDismissRequest = { showHistorySheet = false }) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 8.dp)
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        text = if (isAr) "سجل المحادثات" else "Conversations",
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold
                    )
                    TextButton(onClick = {
                        onNewChat()
                        showHistorySheet = false
                    }) {
                        Icon(Icons.Default.Add, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(4.dp))
                        Text(if (isAr) "محادثة جديدة" else "New Chat")
                    }
                }
                HorizontalDivider(modifier = Modifier.padding(vertical = 8.dp))
                LazyColumn(
                    modifier = Modifier.heightIn(max = 420.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    items(state.conversations, key = { it.id }) { conv ->
                        val isCurrent = conv.id == state.activeConversationId
                        Card(
                            colors = CardDefaults.cardColors(
                                containerColor = if (isCurrent) {
                                    MaterialTheme.colorScheme.primaryContainer
                                } else {
                                    MaterialTheme.colorScheme.surfaceVariant
                                }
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
                                        fontWeight = FontWeight.SemiBold,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    Text(
                                        text = "${conv.messages.size} ${if (isAr) "رسائل" else "msgs"} · ${conv.selectedModelId}",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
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
    if (showSystemPromptDialog) {
        var draftPrompt by remember(activeConv?.id) { mutableStateOf(activeConv?.systemPrompt.orEmpty()) }
        AlertDialog(
            onDismissRequest = { showSystemPromptDialog = false },
            title = { Text(if (isAr) "تعليمات النظام (System Prompt)" else "System Instructions") },
            text = {
                OutlinedTextField(
                    value = draftPrompt,
                    onValueChange = { draftPrompt = it },
                    placeholder = {
                        Text(
                            if (isAr) "مثال: أجب دائماً بالعربية الفصحى وبأسلوب هندسي منظم..."
                            else "e.g. Always answer concisely with clean code examples..."
                        )
                    },
                    minLines = 4,
                    maxLines = 8,
                    modifier = Modifier.fillMaxWidth()
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    onUpdateSystemPrompt(draftPrompt)
                    showSystemPromptDialog = false
                }) {
                    Text(if (isAr) "حفظ" else "Save")
                }
            },
            dismissButton = {
                TextButton(onClick = { showSystemPromptDialog = false }) {
                    Text(if (isAr) "إلغاء" else "Cancel")
                }
            }
        )
    }
}

@Composable
private fun EmptyChatWelcome(
    isAr: Boolean,
    activeModel: ModelEntry?,
    onQuickPrompt: (String) -> Unit,
    modifier: Modifier = Modifier
) {
    val suggestions = if (isAr) {
        listOf(
            "اشرح لي كيف تعمل بنيات الذكاء الاصطناعي الحديثة باختصار",
            "اكتب كود Python لخادم FastAPI مع شرح الخطوات",
            "لخّص أهم نصائح تحسين أداء تطبيقات الهواتف الذكية"
        )
    } else {
        listOf(
            "Explain modern LLM reasoning architectures concisely",
            "Write a clean Kotlin coroutine retry helper with exponential backoff",
            "Give me a 5-step checklist to audit API security"
        )
    }

    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
        modifier = modifier
            .fillMaxWidth()
            .padding(24.dp)
    ) {
        Surface(
            shape = CircleShape,
            color = MaterialTheme.colorScheme.primaryContainer,
            modifier = Modifier.size(64.dp)
        ) {
            Box(contentAlignment = Alignment.Center) {
                Text(
                    text = "ofm.",
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.ExtraBold,
                    color = MaterialTheme.colorScheme.onPrimaryContainer
                )
            }
        }
        Spacer(Modifier.height(14.dp))
        Text(
            text = if (isAr) "كل شيء يبدأ من هاتفك مجاناً" else "Free Frontier Models on Your Phone",
            style = MaterialTheme.typography.titleLarge,
            fontWeight = FontWeight.Bold
        )
        Spacer(Modifier.height(6.dp))
        Text(
            text = if (isAr) {
                "متصل مباشرة بمسارات Kilo و OpenCode المجانية دون الحاجة لمفتاح API أو تسجيل حساب.\nالنموذج المحدد: ${activeModel?.name ?: "—"}"
            } else {
                "Connected directly to keyless Kilo & OpenCode free lanes — no login or API key needed.\nActive: ${activeModel?.name ?: "—"}"
            },
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )
        Spacer(Modifier.height(20.dp))
        suggestions.forEach { item ->
            AssistChip(
                onClick = { onQuickPrompt(item) },
                label = {
                    Text(
                        text = item,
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
private fun ChatMessageBubble(message: ChatMessage, isAr: Boolean) {
    val isUser = message.role == "user"
    val clipboard = LocalClipboardManager.current
    var showReasoning by rememberSaveable(message.id) { mutableStateOf(false) }

    Row(
        horizontalArrangement = if (isUser) Arrangement.End else Arrangement.Start,
        modifier = Modifier.fillMaxWidth()
    ) {
        Card(
            shape = RoundedCornerShape(
                topStart = 18.dp,
                topEnd = 18.dp,
                bottomStart = if (isUser) 18.dp else 4.dp,
                bottomEnd = if (isUser) 4.dp else 18.dp
            ),
            colors = CardDefaults.cardColors(
                containerColor = if (isUser) {
                    MaterialTheme.colorScheme.primaryContainer
                } else {
                    MaterialTheme.colorScheme.surfaceVariant
                }
            ),
            modifier = Modifier.widthIn(max = 340.dp)
        ) {
            Column(modifier = Modifier.padding(12.dp)) {
                if (!isUser && message.modelId.isNotBlank()) {
                    Text(
                        text = message.modelId,
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.primary,
                        fontWeight = FontWeight.SemiBold
                    )
                    Spacer(Modifier.height(4.dp))
                }

                // Collapsible Thinking / Reasoning Section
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
                                    tint = MaterialTheme.colorScheme.primary,
                                    modifier = Modifier.size(16.dp)
                                )
                                Spacer(Modifier.width(6.dp))
                                Text(
                                    text = if (message.isStreaming && message.content.isEmpty()) {
                                        if (isAr) "جارٍ التفكير العميق..." else "Thinking..."
                                    } else {
                                        if (isAr) "عملية التفكير (${if (showReasoning) "إخفاء" else "عرض"})"
                                        else "Reasoning (${if (showReasoning) "Hide" else "Show"})"
                                    },
                                    style = MaterialTheme.typography.labelMedium,
                                    fontWeight = FontWeight.Medium
                                )
                            }
                            AnimatedVisibility(visible = showReasoning || (message.isStreaming && message.content.isEmpty())) {
                                SelectionContainer {
                                    Text(
                                        text = message.reasoning,
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        modifier = Modifier.padding(top = 6.dp)
                                    )
                                }
                            }
                        }
                    }
                    Spacer(Modifier.height(8.dp))
                }

                // Content with fenced code block rendering
                if (message.content.isNotBlank()) {
                    FormattedMessageContent(text = message.content, isAr = isAr)
                } else if (message.isStreaming && message.reasoning.isBlank()) {
                    Text(
                        text = if (isAr) "يتصل بالنموذج..." else "Connecting...",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }

                if (!message.error.isNullOrBlank()) {
                    Spacer(Modifier.height(6.dp))
                    Text(
                        text = "⚠️ ${message.error}",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.error
                    )
                }

                // Footer metrics & Copy button for assistant turns
                if (!isUser && !message.isStreaming) {
                    Spacer(Modifier.height(6.dp))
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        val metrics = buildList {
                            message.ttftMs?.let { add("TTFT ${it}ms") }
                            message.tokensPerSec?.let { add("%.1f tok/s".format(it)) }
                            if (message.outputTokens > 0) add("${message.outputTokens} tok")
                            if (message.recovered) add(if (isAr) "مستأنف" else "Recovered")
                        }.joinToString(" · ")

                        Text(
                            text = metrics,
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.weight(1f)
                        )
                        if (message.content.isNotBlank()) {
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
}

private sealed interface ContentSegment {
    data class Prose(val text: String) : ContentSegment
    data class CodeBlock(val language: String, val code: String) : ContentSegment
}

private fun splitCodeSegments(raw: String): List<ContentSegment> {
    val regex = Regex("```([a-zA-Z0-9_+\\-.]*)\\n([\\s\\S]*?)```")
    val segments = ArrayList<ContentSegment>()
    var lastIndex = 0
    for (match in regex.findAll(raw)) {
        if (match.range.first > lastIndex) {
            val prose = raw.substring(lastIndex, match.range.first).trim('\n')
            if (prose.isNotBlank()) segments.add(ContentSegment.Prose(prose))
        }
        segments.add(
            ContentSegment.CodeBlock(
                language = match.groupValues[1].ifBlank { "code" },
                code = match.groupValues[2].trimEnd()
            )
        )
        lastIndex = match.range.last + 1
    }
    if (lastIndex < raw.length) {
        val tail = raw.substring(lastIndex).trim('\n')
        if (tail.isNotBlank()) segments.add(ContentSegment.Prose(tail))
    }
    return segments.ifEmpty { listOf(ContentSegment.Prose(raw)) }
}

@Composable
private fun FormattedMessageContent(text: String, isAr: Boolean) {
    val segments = remember(text) { splitCodeSegments(text) }
    val clipboard = LocalClipboardManager.current

    SelectionContainer {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            segments.forEach { seg ->
                when (seg) {
                    is ContentSegment.Prose -> {
                        Text(
                            text = seg.text,
                            style = MaterialTheme.typography.bodyMedium,
                            lineHeight = 22.sp
                        )
                    }
                    is ContentSegment.CodeBlock -> {
                        CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
                            Surface(
                                shape = RoundedCornerShape(10.dp),
                                color = MaterialTheme.colorScheme.background.copy(alpha = 0.85f),
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Column {
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .background(MaterialTheme.colorScheme.surface.copy(alpha = 0.6f))
                                            .padding(horizontal = 10.dp, vertical = 4.dp)
                                    ) {
                                        Text(
                                            text = seg.language,
                                            style = MaterialTheme.typography.labelSmall,
                                            color = MaterialTheme.colorScheme.primary
                                        )
                                        TextButton(
                                            onClick = { clipboard.setText(AnnotatedString(seg.code)) },
                                            contentPadding = PaddingValues(horizontal = 6.dp, vertical = 0.dp)
                                        ) {
                                            Text(
                                                text = if (isAr) "نسخ الكود" else "Copy",
                                                style = MaterialTheme.typography.labelSmall
                                            )
                                        }
                                    }
                                    Text(
                                        text = seg.code,
                                        fontFamily = FontFamily.Monospace,
                                        fontSize = 12.sp,
                                        lineHeight = 18.sp,
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .horizontalScroll(rememberScrollState())
                                            .padding(10.dp)
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ModelPickerSheet(
    models: List<ModelEntry>,
    selectedModelId: String,
    isAr: Boolean,
    onDismiss: () -> Unit,
    onChoose: (String) -> Unit
) {
    var query by remember { mutableStateOf("") }
    val filtered = remember(models, query) {
        if (query.isBlank()) models
        else models.filter {
            it.name.contains(query, ignoreCase = true) || it.id.contains(query, ignoreCase = true)
        }
    }

    ModalBottomSheet(onDismissRequest = onDismiss) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp)
        ) {
            Text(
                text = if (isAr) "اختر النموذج أو سلسلة التبديل" else "Select Model or Fallback Chain",
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold
            )
            Spacer(Modifier.height(8.dp))
            OutlinedTextField(
                value = query,
                onValueChange = { query = it },
                placeholder = { Text(if (isAr) "ابحث بالاسم أو المعرّف..." else "Search model name or ID...") },
                singleLine = true,
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier.fillMaxWidth()
            )
            Spacer(Modifier.height(10.dp))
            LazyColumn(
                modifier = Modifier.heightIn(max = 440.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                items(filtered, key = { "${it.lane}:${it.id}" }) { m ->
                    val isSelected = m.id == selectedModelId
                    Card(
                        colors = CardDefaults.cardColors(
                            containerColor = if (isSelected) {
                                MaterialTheme.colorScheme.primaryContainer
                            } else {
                                MaterialTheme.colorScheme.surfaceVariant
                            }
                        ),
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { onChoose(m.id) }
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier.padding(12.dp)
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = m.name,
                                    style = MaterialTheme.typography.bodyMedium,
                                    fontWeight = FontWeight.Bold
                                )
                                Text(
                                    text = "${laneBadgeLabel(m.lane, isAr)} · ${formatContextCount(m.contextWindow)} ctx · ${m.id}",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                            if (m.vision) {
                                Text("👁️", modifier = Modifier.padding(start = 4.dp))
                            }
                            if (m.reasoning) {
                                Text("🧠", modifier = Modifier.padding(start = 4.dp))
                            }
                        }
                    }
                }
            }
            Spacer(Modifier.height(20.dp))
        }
    }
}

fun laneBadgeLabel(lane: ChannelLane, isAr: Boolean): String = when (lane) {
    ChannelLane.KILO_FREE -> if (isAr) "Kilo مجاني" else "Kilo Free"
    ChannelLane.OPENCODE_FREE -> if (isAr) "OpenCode مجاني" else "OpenCode Free"
    ChannelLane.AGGREGATE -> if (isAr) "مزود خارجي" else "Aggregate"
    ChannelLane.COMBO -> if (isAr) "سلسلة تبديل" else "Fallback Chain"
}

private fun localizeEffort(effort: String, isAr: Boolean): String {
    if (!isAr) return effort.replaceFirstChar { it.uppercase() }
    return when (effort) {
        "auto" -> "تلقائي"
        "disabled", "none" -> "إيقاف"
        "minimal" -> "أدنى"
        "low" -> "منخفض"
        "medium" -> "متوسط"
        "high" -> "عالي"
        "xhigh" -> "فائق"
        "max" -> "أقصى"
        else -> effort
    }
}
