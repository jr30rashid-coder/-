package io.ebonyvinyl.ofm.mobile.ui

import android.content.Intent
import android.content.pm.ShortcutInfo
import android.content.pm.ShortcutManager
import android.graphics.drawable.Icon as AndroidIcon
import android.os.Build
import android.widget.Toast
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AddToHomeScreen
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.DeleteSweep
import androidx.compose.material.icons.filled.PowerSettingsNew
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Router
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.VisibilityOff
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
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
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.ebonyvinyl.ofm.mobile.MainActivity
import io.ebonyvinyl.ofm.mobile.R
import io.ebonyvinyl.ofm.mobile.model.AppSettings
import io.ebonyvinyl.ofm.mobile.model.UsageRecord
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@Composable
fun GatewayAndStatsScreen(
    state: OfmUiState,
    onSetGatewayRunning: (Boolean) -> Unit,
    onRegenerateKey: (Boolean) -> Unit,
    onUpdateSettings: ((AppSettings) -> AppSettings) -> Unit,
    onClearOpenCodeCooldown: () -> Unit,
    onClearUsage: () -> Unit
) {
    val isAr = state.settings.language == "ar"
    var subTab by rememberSaveable { mutableIntStateOf(0) } // 0 = Gateway, 1 = Usage, 2 = Settings

    Column(modifier = Modifier.fillMaxSize()) {
        Surface(tonalElevation = 2.dp, modifier = Modifier.fillMaxWidth()) {
            Row(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp)
            ) {
                FilterChip(
                    selected = subTab == 0,
                    onClick = { subTab = 0 },
                    label = { Text(if (isAr) "البوابة المحلية API" else "Local API Gateway") }
                )
                FilterChip(
                    selected = subTab == 1,
                    onClick = { subTab = 1 },
                    label = { Text(if (isAr) "الإحصائيات" else "Telemetry") }
                )
                FilterChip(
                    selected = subTab == 2,
                    onClick = { subTab = 2 },
                    label = { Text(if (isAr) "الإعدادات" else "Settings") }
                )
            }
        }

        when (subTab) {
            0 -> LocalGatewayPanel(state, isAr, onSetGatewayRunning, onRegenerateKey, onUpdateSettings)
            1 -> UsageTelemetryPanel(state.usageRecords, isAr, onClearUsage)
            else -> AppSettingsPanel(state, isAr, onUpdateSettings, onClearOpenCodeCooldown)
        }
    }
}

@Composable
private fun LocalGatewayPanel(
    state: OfmUiState,
    isAr: Boolean,
    onSetGatewayRunning: (Boolean) -> Unit,
    onRegenerateKey: (Boolean) -> Unit,
    onUpdateSettings: ((AppSettings) -> AppSettings) -> Unit
) {
    val clipboard = LocalClipboardManager.current
    val context = LocalContext.current
    val localBaseUrl = "http://127.0.0.1:${state.gatewayLocalPort}/v1"
    val lanBaseUrl = "http://${state.deviceLanIp}:${state.gatewayLanPort ?: state.settings.lanPort}/v1"

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            Card(
                shape = RoundedCornerShape(16.dp),
                colors = CardDefaults.cardColors(
                    containerColor = if (state.gatewayRunning)
                        MaterialTheme.colorScheme.secondaryContainer.copy(alpha = 0.65f)
                    else MaterialTheme.colorScheme.surfaceVariant
                ),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(16.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(
                            Icons.Default.Router,
                            contentDescription = null,
                            tint = if (state.gatewayRunning) Color(0xFF00C896) else MaterialTheme.colorScheme.error
                        )
                        Spacer(Modifier.width(10.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = if (state.gatewayRunning) {
                                    if (isAr) "الخادم المحلي يعمل على الهاتف" else "Local Gateway Running on Phone"
                                } else {
                                    if (isAr) "الخادم المحلي متوقف" else "Local Gateway Stopped"
                                },
                                style = MaterialTheme.typography.titleMedium,
                                fontWeight = FontWeight.Bold
                            )
                            Text(
                                text = if (isAr) {
                                    "متوافق مع OpenAI (/v1/chat/completions) و Anthropic (/v1/messages) مع التبديل الذكي"
                                } else {
                                    "OpenAI & Anthropic compatible HTTP/SSE server with smart failover"
                                },
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                        Switch(
                            checked = state.gatewayRunning,
                            onCheckedChange = onSetGatewayRunning
                        )
                    }

                    Spacer(Modifier.height(12.dp))
                    EndpointCopyBox(
                        title = if (isAr) "عنوان الربط المحلي (Termux / تطبيقات الهاتف)" else "Loopback Base URL",
                        value = localBaseUrl,
                        onCopy = { clipboard.setText(AnnotatedString(localBaseUrl)) }
                    )
                    Spacer(Modifier.height(8.dp))
                    EndpointCopyBox(
                        title = if (isAr) "مفتاح الوصول المحلي (API Key)" else "Gateway API Key",
                        value = state.settings.gatewayKey,
                        onCopy = { SensitiveClipboard.copy(context, "OFM gateway key", state.settings.gatewayKey) },
                        onRefresh = { onRegenerateKey(false) },
                        secret = true
                    )
                }
            }
        }

        // Wi-Fi LAN Relay Card
        item {
            Card(shape = RoundedCornerShape(16.dp), modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(16.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = if (isAr) "مشاركة البوابة عبر شبكة الـ Wi-Fi (LAN Relay)"
                                else "Wi-Fi LAN Relay (Share with PC / IDE)",
                                style = MaterialTheme.typography.titleSmall,
                                fontWeight = FontWeight.Bold
                            )
                            Text(
                                text = if (isAr) {
                                    "استخدم هاتفك كبوابة نماذج مجانية لبرامج Cursor و VS Code و Claude Code على حاسوبك"
                                } else {
                                    "Point Cursor, Continue, OpenCode, or Claude Code on your PC to your phone's IP"
                                },
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                        Switch(
                            checked = state.settings.lanRelayEnabled,
                            onCheckedChange = { enabled ->
                                onUpdateSettings { it.copy(lanRelayEnabled = enabled) }
                            }
                        )
                    }

                    if (state.settings.lanRelayEnabled) {
                        Spacer(Modifier.height(10.dp))
                        EndpointCopyBox(
                            title = if (isAr) "عنوان الشبكة المحلية (LAN URL)" else "LAN Base URL",
                            value = lanBaseUrl,
                            onCopy = { clipboard.setText(AnnotatedString(lanBaseUrl)) }
                        )
                        Spacer(Modifier.height(8.dp))
                        EndpointCopyBox(
                            title = if (isAr) "مفتاح الشبكة المحلية المستقل (LAN Key)" else "LAN API Key",
                            value = state.settings.lanKey,
                            onCopy = { SensitiveClipboard.copy(context, "OFM LAN key", state.settings.lanKey) },
                            onRefresh = { onRegenerateKey(true) },
                            secret = true
                        )
                    }
                }
            }
        }

        // Ready-to-copy cURL snippet
        item {
            val curlSnippet = """
curl $localBaseUrl/chat/completions \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer ${state.settings.gatewayKey}" \
  -d '{
    "model": "combo:smart-free",
    "messages": [{"role": "user", "content": "Hello from Android!"}]
  }'
            """.trimIndent()

            Card(shape = RoundedCornerShape(16.dp), modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(14.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            text = if (isAr) "مثال اختبار سريع (cURL / Termux)" else "Quick Test Snippet (cURL)",
                            style = MaterialTheme.typography.titleSmall,
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier.weight(1f)
                        )
                        TextButton(onClick = { SensitiveClipboard.copy(context, "OFM curl", curlSnippet) }) {
                            Icon(Icons.Default.ContentCopy, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text(if (isAr) "نسخ" else "Copy")
                        }
                    }
                    Surface(
                        shape = RoundedCornerShape(10.dp),
                        color = MaterialTheme.colorScheme.surface
                    ) {
                        CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
                            SelectionContainer {
                                Text(
                                    text = curlSnippet,
                                    style = MaterialTheme.typography.bodySmall.copy(
                                        fontFamily = FontFamily.Monospace,
                                        fontSize = 11.sp
                                    ),
                                    modifier = Modifier
                                        .fillMaxWidth()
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

@Composable
private fun EndpointCopyBox(
    title: String,
    value: String,
    onCopy: () -> Unit,
    onRefresh: (() -> Unit)? = null,
    secret: Boolean = false
) {
    var revealed by rememberSaveable(value) { mutableStateOf(!secret) }
    val shownValue = if (!secret || revealed) {
        value
    } else {
        "•".repeat(value.length.coerceIn(8, 24))
    }
    Column {
        Text(
            text = title,
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )
        Spacer(Modifier.height(3.dp))
        Surface(
            shape = RoundedCornerShape(10.dp),
            color = MaterialTheme.colorScheme.surface
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 10.dp, vertical = 6.dp)
            ) {
                CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
                    Text(
                        text = shownValue,
                        style = MaterialTheme.typography.bodySmall.copy(fontFamily = FontFamily.Monospace),
                        modifier = Modifier.weight(1f)
                    )
                }
                if (secret) {
                    IconButton(onClick = { revealed = !revealed }, modifier = Modifier.size(30.dp)) {
                        Icon(
                            if (revealed) Icons.Default.VisibilityOff else Icons.Default.Visibility,
                            contentDescription = if (revealed) "Hide API key" else "Show API key",
                            modifier = Modifier.size(16.dp)
                        )
                    }
                }
                if (onRefresh != null) {
                    IconButton(onClick = onRefresh, modifier = Modifier.size(30.dp)) {
                        Icon(Icons.Default.Refresh, contentDescription = "Rotate", modifier = Modifier.size(16.dp))
                    }
                }
                IconButton(onClick = onCopy, modifier = Modifier.size(30.dp)) {
                    Icon(Icons.Default.ContentCopy, contentDescription = "Copy", modifier = Modifier.size(16.dp))
                }
            }
        }
    }
}

@Composable
private fun UsageTelemetryPanel(
    records: List<UsageRecord>,
    isAr: Boolean,
    onClear: () -> Unit
) {
    val totalReq = records.size
    val okReq = records.count { it.success }
    val recoveredReq = records.count { it.recovered }
    val totalTokens = records.sumOf { it.inputTokens + it.outputTokens }
    val timeFmt = remember { SimpleDateFormat("HH:mm:ss", Locale.US) }

    Column(modifier = Modifier.fillMaxSize()) {
        Row(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            modifier = Modifier
                .fillMaxWidth()
                .padding(12.dp)
        ) {
            StatBox(
                title = if (isAr) "الطلبات" else "Requests",
                value = "$totalReq",
                modifier = Modifier.weight(1f)
            )
            StatBox(
                title = if (isAr) "نسبة النجاح" else "Success",
                value = if (totalReq > 0) "${(okReq * 100) / totalReq}%" else "—",
                modifier = Modifier.weight(1f)
            )
            StatBox(
                title = if (isAr) "إجمالي الرموز" else "Tokens",
                value = "${totalTokens / 1000}K",
                modifier = Modifier.weight(1f)
            )
            StatBox(
                title = if (isAr) "الاسترداد" else "Recovered",
                value = "$recoveredReq",
                modifier = Modifier.weight(1f)
            )
        }

        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 14.dp)
        ) {
            Text(
                text = if (isAr) "آخر العمليات المسجّلة" else "Recent Requests",
                style = MaterialTheme.typography.titleSmall,
                fontWeight = FontWeight.Bold,
                modifier = Modifier.weight(1f)
            )
            if (records.isNotEmpty()) {
                TextButton(onClick = onClear) {
                    Icon(Icons.Default.DeleteSweep, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(4.dp))
                    Text(if (isAr) "مسح السجل" else "Clear")
                }
            }
        }

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(12.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            items(records, key = { it.id }) { rec ->
                Card(
                    colors = CardDefaults.cardColors(
                        containerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.4f)
                    ),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp)
                    ) {
                        Icon(
                            Icons.Default.PowerSettingsNew,
                            contentDescription = null,
                            tint = if (rec.success) Color(0xFF00C896) else MaterialTheme.colorScheme.error,
                            modifier = Modifier.size(16.dp)
                        )
                        Spacer(Modifier.width(8.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
                                Text(
                                    text = rec.modelId,
                                    style = MaterialTheme.typography.bodySmall,
                                    fontWeight = FontWeight.SemiBold
                                )
                            }
                            Text(
                                text = rec.errorSummary
                                    ?: "\u2066${rec.lane} · ${rec.durationMs}ms · in=${rec.inputTokens} out=${rec.outputTokens}\u2069",
                                style = MaterialTheme.typography.labelSmall,
                                color = if (rec.success) MaterialTheme.colorScheme.onSurfaceVariant
                                else MaterialTheme.colorScheme.error
                            )
                        }
                        CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
                            Text(
                                text = timeFmt.format(Date(rec.timestamp)),
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun StatBox(title: String, value: String, modifier: Modifier = Modifier) {
    Card(shape = RoundedCornerShape(12.dp), modifier = modifier) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            modifier = Modifier
                .fillMaxWidth()
                .padding(vertical = 10.dp, horizontal = 6.dp)
        ) {
            CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
                Text(
                    text = value,
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold,
                    color = MaterialTheme.colorScheme.primary
                )
            }
            Text(
                text = title,
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
    }
}

@Composable
private fun AppSettingsPanel(
    state: OfmUiState,
    isAr: Boolean,
    onUpdateSettings: ((AppSettings) -> AppSettings) -> Unit,
    onClearOpenCodeCooldown: () -> Unit
) {
    val settings = state.settings
    val context = LocalContext.current
    var proxyDraft by remember(settings.proxyUrl) { mutableStateOf(settings.proxyUrl) }
    var maxOutDraft by remember(settings.maxOutputTokens) { mutableStateOf(settings.maxOutputTokens.toString()) }
    var gwPortDraft by remember(settings.gatewayPort) { mutableStateOf(settings.gatewayPort.toString()) }
    val notifPermissionLauncher = androidx.activity.compose.rememberLauncherForActivityResult(
        androidx.activity.result.contract.ActivityResultContracts.RequestPermission()
    ) { }
    fun pickKeepAlive(mode: String) {
        onUpdateSettings { it.copy(keepAliveMode = mode) }
        if (mode != "off" && Build.VERSION.SDK_INT >= 33 &&
            androidx.core.content.ContextCompat.checkSelfPermission(
                context, android.Manifest.permission.POST_NOTIFICATIONS
            ) != android.content.pm.PackageManager.PERMISSION_GRANTED
        ) {
            notifPermissionLauncher.launch(android.Manifest.permission.POST_NOTIFICATIONS)
        }
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        // Background keep-alive (foreground service)
        item {
            Card(shape = RoundedCornerShape(16.dp), modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(14.dp)) {
                    Text(
                        text = if (isAr) "العمل في الخلفية" else "Background work",
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold
                    )
                    Text(
                        text = if (isAr) {
                            "يمنع النظام من إيقاف الرد الطويل أو البوابة عند إطفاء الشاشة (يظهر إشعار ثابت)"
                        } else {
                            "Stops Android from killing long replies or the gateway when the screen turns off (shows an ongoing notification)"
                        },
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Spacer(Modifier.height(8.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        FilterChip(
                            selected = settings.keepAliveMode == "off",
                            onClick = { pickKeepAlive("off") },
                            label = { Text(if (isAr) "إيقاف" else "Off") }
                        )
                        FilterChip(
                            selected = settings.keepAliveMode == "tasks",
                            onClick = { pickKeepAlive("tasks") },
                            label = { Text(if (isAr) "أثناء الردود" else "During replies") }
                        )
                        FilterChip(
                            selected = settings.keepAliveMode == "always",
                            onClick = { pickKeepAlive("always") },
                            label = { Text(if (isAr) "دائماً مع البوابة" else "Always + gateway") }
                        )
                    }
                }
            }
        }

        // Language & Theme
        item {
            Card(shape = RoundedCornerShape(16.dp), modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(14.dp)) {
                    Text(
                        text = if (isAr) "اللغة والمظهر" else "Language & Appearance",
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold
                    )
                    Spacer(Modifier.height(8.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        FilterChip(
                            selected = settings.language == "ar",
                            onClick = { onUpdateSettings { it.copy(language = "ar") } },
                            label = { Text("العربية") }
                        )
                        FilterChip(
                            selected = settings.language == "en",
                            onClick = { onUpdateSettings { it.copy(language = "en") } },
                            label = { Text("English") }
                        )
                    }
                    Spacer(Modifier.height(6.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        listOf(
                            "dark" to (if (isAr) "داكن" else "Dark"),
                            "light" to (if (isAr) "فاتح" else "Light"),
                            "system" to (if (isAr) "تلقائي" else "System")
                        ).forEach { (mode, label) ->
                            FilterChip(
                                selected = settings.themeMode == mode,
                                onClick = { onUpdateSettings { it.copy(themeMode = mode) } },
                                label = { Text(label) }
                            )
                        }
                    }
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        Spacer(Modifier.height(10.dp))
                        OutlinedButton(
                            onClick = {
                                val sm = context.getSystemService(ShortcutManager::class.java)
                                if (sm != null && sm.isRequestPinShortcutSupported) {
                                    val launchIntent = Intent(context, MainActivity::class.java).apply {
                                        action = Intent.ACTION_MAIN
                                    }
                                    val info = ShortcutInfo.Builder(context, "ofm-home-pin")
                                        .setShortLabel(if (isAr) "OFM نماذجنا" else "OFM Free AI")
                                        .setIcon(AndroidIcon.createWithResource(context, R.mipmap.ic_launcher))
                                        .setIntent(launchIntent)
                                        .build()
                                    sm.requestPinShortcut(info, null)
                                } else {
                                    Toast.makeText(
                                        context,
                                        if (isAr) "مشغّل الهاتف لا يدعم التثبيت المباشر" else "Launcher does not support pin shortcut",
                                        Toast.LENGTH_SHORT
                                    ).show()
                                }
                            },
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Icon(Icons.Default.AddToHomeScreen, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(6.dp))
                            Text(if (isAr) "إضافة أيقونة التطبيق للشاشة الرئيسية" else "Pin App Icon to Home Screen")
                        }
                    }
                }
            }
        }

        // Smart Auto-Failover, Stream Recovery & Token Saver
        item {
            Card(shape = RoundedCornerShape(16.dp), modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(14.dp)) {
                    SettingSwitchRow(
                        title = if (isAr) "التبديل الذكي التلقائي عند ضغط المسار (Auto-Failover)"
                        else "Smart Cross-Lane Auto-Failover",
                        subtitle = if (isAr) {
                            "يحوّل الطلب تلقائياً إلى نماذج Kilo المجانية عند ظهور خطأ 429 أو توقف نموذج، دون انقطاع المحادثة"
                        } else {
                            "Automatically fails over across Kilo Free & OpenCode models on 429 quota or retired models"
                        },
                        checked = settings.autoFailoverEnabled,
                        onCheckedChange = { v -> onUpdateSettings { it.copy(autoFailoverEnabled = v) } }
                    )
                    HorizontalDivider(modifier = Modifier.padding(vertical = 8.dp))
                    SettingSwitchRow(
                        title = if (isAr) "الاسترداد التلقائي للبث المقطوع (Stream Recovery)"
                        else "Automatic Stream Recovery",
                        subtitle = if (isAr) "يكمل الإجابة تلقائياً إذا انقطع البث بعد مرحلة التفكير"
                        else "Synthesizes the final answer if upstream closes after thinking",
                        checked = settings.streamRecoveryEnabled,
                        onCheckedChange = { v -> onUpdateSettings { it.copy(streamRecoveryEnabled = v) } }
                    )
                    HorizontalDivider(modifier = Modifier.padding(vertical = 8.dp))
                    SettingSwitchRow(
                        title = if (isAr) "ضغط السياق وتوفير الرموز (Token Saver)"
                        else "Token Saver Compaction",
                        subtitle = if (isAr) "تقليل استهلاك سياق المحادثات الطويلة دون المساس بالكود"
                        else "Compacts redundant whitespace on long prompts safely",
                        checked = settings.tokenSaverEnabled,
                        onCheckedChange = { v -> onUpdateSettings { it.copy(tokenSaverEnabled = v) } }
                    )
                    HorizontalDivider(modifier = Modifier.padding(vertical = 8.dp))
                    SettingSwitchRow(
                        title = if (isAr) "توجيه الإيجاز الإضافي" else "Concise System Hint",
                        subtitle = if (isAr) "يطلب من النموذج إجابات مباشرة ومختصرة لتسريع الاستجابة"
                        else "Appends a concise-answer hint to reduce output latency",
                        checked = settings.tokenSaverConcisePrompt,
                        onCheckedChange = { v -> onUpdateSettings { it.copy(tokenSaverConcisePrompt = v) } }
                    )

                    if (state.openCodeCooldownUntilMs > System.currentTimeMillis()) {
                        HorizontalDivider(modifier = Modifier.padding(vertical = 8.dp))
                        OutlinedButton(
                            onClick = onClearOpenCodeCooldown,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Icon(Icons.Default.Refresh, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(6.dp))
                            Text(
                                if (isAr) "تصفير تهدئة مسار OpenCode الآن"
                                else "Reset OpenCode Lane Cooldown Now"
                            )
                        }
                    }
                }
            }
        }

        // Network, Proxy & Limits
        item {
            Card(shape = RoundedCornerShape(16.dp), modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(14.dp)) {
                    Text(
                        text = if (isAr) "الشبكة والوكيل (Proxy) وحدود التوليد" else "Network, Proxy & Limits",
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold
                    )
                    Spacer(Modifier.height(8.dp))
                    OutlinedTextField(
                        value = proxyDraft,
                        onValueChange = { proxyDraft = it },
                        label = { Text(if (isAr) "خادم وكيل اختياري (HTTP / SOCKS5)" else "Optional Proxy URL (http:// or socks5://)") },
                        placeholder = { Text("socks5://127.0.0.1:1080") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    Spacer(Modifier.height(8.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(
                            value = maxOutDraft,
                            onValueChange = { maxOutDraft = it.filter(Char::isDigit) },
                            label = { Text(if (isAr) "أقصى رموز للمخرج" else "Max Output Tokens") },
                            singleLine = true,
                            modifier = Modifier.weight(1f)
                        )
                        OutlinedTextField(
                            value = gwPortDraft,
                            onValueChange = { gwPortDraft = it.filter(Char::isDigit) },
                            label = { Text(if (isAr) "منفذ البوابة" else "Gateway Port") },
                            singleLine = true,
                            modifier = Modifier.weight(1f)
                        )
                    }
                    Spacer(Modifier.height(10.dp))
                    Button(
                        onClick = {
                            onUpdateSettings { cur ->
                                cur.copy(
                                    proxyUrl = proxyDraft.trim(),
                                    maxOutputTokens = maxOutDraft.toIntOrNull()?.coerceIn(256, 131072) ?: cur.maxOutputTokens,
                                    gatewayPort = gwPortDraft.toIntOrNull()?.coerceIn(1024, 65535) ?: cur.gatewayPort
                                )
                            }
                        },
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text(if (isAr) "حفظ إعدادات الشبكة" else "Save Network Settings")
                    }
                }
            }
        }
    }
}

@Composable
private fun SettingSwitchRow(
    title: String,
    subtitle: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit
) {
    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.weight(1f)) {
            Text(text = title, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
            Text(
                text = subtitle,
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
        Spacer(Modifier.width(8.dp))
        Switch(checked = checked, onCheckedChange = onCheckedChange)
    }
}
