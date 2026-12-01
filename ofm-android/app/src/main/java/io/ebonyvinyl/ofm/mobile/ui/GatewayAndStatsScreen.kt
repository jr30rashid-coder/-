package io.ebonyvinyl.ofm.mobile.ui

import android.content.Intent
import android.content.pm.ShortcutInfo
import android.content.pm.ShortcutManager
import android.graphics.drawable.Icon as AndroidIcon
import android.os.Build
import android.widget.Toast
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
import androidx.compose.material.icons.filled.AddToHomeScreen
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.DeleteSweep
import androidx.compose.material.icons.filled.PowerSettingsNew
import androidx.compose.material.icons.filled.Refresh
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
import androidx.compose.material3.Slider
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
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

@Composable
fun GatewayScreen(
    state: OfmUiState,
    onStartGateway: () -> Unit,
    onStopGateway: () -> Unit,
    onRotateKey: (Boolean) -> Unit,
    onUpdateSettings: (AppSettings) -> Unit
) {
    val isAr = state.settings.language == "ar"
    val clipboard = LocalClipboardManager.current
    var showKey by rememberSaveable { mutableStateOf(false) }
    var showLanKey by rememberSaveable { mutableStateOf(false) }

    val port = state.gatewayBoundPort ?: state.settings.gatewayPort
    val loopbackUrl = "http://127.0.0.1:$port/v1"
    val sampleModel = state.allModels.firstOrNull()?.id ?: "kilo-auto/free"

    LazyColumn(
        contentPadding = PaddingValues(14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
        modifier = Modifier.fillMaxSize()
    ) {
        item {
            Text(
                text = if (isAr) "بوابة OpenAI / Anthropic المحلية" else "Local OpenAI & Anthropic Gateway",
                style = MaterialTheme.typography.titleLarge,
                fontWeight = FontWeight.Bold
            )
            Text(
                text = if (isAr) {
                    "تشغّل خادماً محلياً على هاتفك لتوصيل تطبيقات خارجية (مثل Termux، Claude Code، ChatterUI، Maid) بالنماذج المجانية."
                } else {
                    "Runs an on-device OpenAI/Anthropic compatible server on 127.0.0.1 so other apps on your phone can use free models."
                },
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }

        // Main Loopback Status Card
        item {
            Card(
                colors = CardDefaults.cardColors(
                    containerColor = if (state.gatewayRunning) {
                        MaterialTheme.colorScheme.primaryContainer
                    } else {
                        MaterialTheme.colorScheme.surfaceVariant
                    }
                ),
                shape = RoundedCornerShape(18.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(16.dp)) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = if (state.gatewayRunning) {
                                    if (isAr) "● البوابة المحلية نشطة الآن" else "● Gateway Running"
                                } else {
                                    if (isAr) "○ البوابة متوقفة" else "○ Gateway Stopped"
                                },
                                style = MaterialTheme.typography.titleMedium,
                                fontWeight = FontWeight.Bold
                            )
                            CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
                                Text(
                                    text = loopbackUrl,
                                    fontFamily = FontFamily.Monospace,
                                    style = MaterialTheme.typography.bodyMedium
                                )
                            }
                        }
                        Button(
                            onClick = { if (state.gatewayRunning) onStopGateway() else onStartGateway() }
                        ) {
                            Icon(Icons.Default.PowerSettingsNew, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(Modifier.width(6.dp))
                            Text(
                                if (state.gatewayRunning) {
                                    if (isAr) "إيقاف" else "Stop"
                                } else {
                                    if (isAr) "تشغيل" else "Start"
                                }
                            )
                        }
                    }

                    if (!state.gatewayError.isNullOrBlank()) {
                        Spacer(Modifier.height(8.dp))
                        Text(
                            text = "⚠️ ${state.gatewayError}",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.error
                        )
                    }

                    Spacer(Modifier.height(12.dp))
                    HorizontalDivider()
                    Spacer(Modifier.height(10.dp))

                    Text(
                        text = if (isAr) "مفتاح البوابة المحلية (Bearer / x-api-key):" else "Local Gateway API Key:",
                        style = MaterialTheme.typography.labelMedium
                    )
                    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text(
                                text = if (showKey) state.settings.gatewayKey else "ofm-••••••••••••••••••••••••",
                                fontFamily = FontFamily.Monospace,
                                fontSize = 13.sp,
                                modifier = Modifier.weight(1f)
                            )
                            IconButton(onClick = { showKey = !showKey }) {
                                Icon(
                                    if (showKey) Icons.Default.VisibilityOff else Icons.Default.Visibility,
                                    contentDescription = "Toggle key"
                                )
                            }
                            IconButton(onClick = { clipboard.setText(AnnotatedString(state.settings.gatewayKey)) }) {
                                Icon(Icons.Default.ContentCopy, contentDescription = "Copy key")
                            }
                            IconButton(onClick = { onRotateKey(false) }) {
                                Icon(Icons.Default.Refresh, contentDescription = "Rotate key")
                            }
                        }
                    }

                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedButton(
                            onClick = { clipboard.setText(AnnotatedString(loopbackUrl)) },
                            modifier = Modifier.weight(1f)
                        ) {
                            Icon(Icons.Default.ContentCopy, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(6.dp))
                            Text(if (isAr) "نسخ الرابط" else "Copy Base URL")
                        }
                    }
                }
            }
        }

        // LAN Relay Card
        item {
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
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = if (isAr) "مُرحّل الشبكة المحلية Wi-Fi (LAN Relay)" else "Wi-Fi LAN Relay",
                                style = MaterialTheme.typography.titleSmall,
                                fontWeight = FontWeight.Bold
                            )
                            Text(
                                text = if (isAr) {
                                    "يسمح لحاسوبك على نفس شبكة الواي فاي باستخدام بوابة الهاتف عبر مفتاح LAN مستقل."
                                } else {
                                    "Lets your PC/tablet on the same Wi-Fi connect using a separate LAN key."
                                },
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                        Switch(
                            checked = state.settings.lanRelayEnabled,
                            onCheckedChange = { enabled ->
                                onUpdateSettings(state.settings.copy(lanRelayEnabled = enabled))
                            }
                        )
                    }

                    if (state.settings.lanRelayEnabled) {
                        Spacer(Modifier.height(10.dp))
                        val lanPort = state.gatewayLanPort ?: state.settings.lanPort
                        CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
                            if (state.lanAddresses.isEmpty()) {
                                Text(
                                    text = if (isAr) "اتصل بشبكة Wi-Fi لعرض عنوان الشبكة المحلية" else "Connect to Wi-Fi to view LAN endpoint",
                                    fontFamily = FontFamily.Monospace,
                                    fontSize = 12.sp
                                )
                            } else {
                                state.lanAddresses.forEach { ip ->
                                    Text(
                                        text = "http://$ip:$lanPort/v1",
                                        fontFamily = FontFamily.Monospace,
                                        fontSize = 12.sp,
                                        color = MaterialTheme.colorScheme.primary
                                    )
                                }
                            }
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Text(
                                    text = if (showLanKey) state.settings.lanKey else "ofm-lan-••••••••••••••••••",
                                    fontFamily = FontFamily.Monospace,
                                    fontSize = 12.sp,
                                    modifier = Modifier.weight(1f)
                                )
                                IconButton(onClick = { showLanKey = !showLanKey }) {
                                    Icon(
                                        if (showLanKey) Icons.Default.VisibilityOff else Icons.Default.Visibility,
                                        contentDescription = null
                                    )
                                }
                                IconButton(onClick = { clipboard.setText(AnnotatedString(state.settings.lanKey)) }) {
                                    Icon(Icons.Default.ContentCopy, contentDescription = null)
                                }
                                IconButton(onClick = { onRotateKey(true) }) {
                                    Icon(Icons.Default.Refresh, contentDescription = null)
                                }
                            }
                        }
                    }
                }
            }
        }

        // Quick cURL / Client Recipe
        item {
            val curlCmd = """
                curl $loopbackUrl/chat/completions \
                  -H "Authorization: Bearer ${state.settings.gatewayKey}" \
                  -H "Content-Type: application/json" \
                  -d '{"model":"$sampleModel","messages":[{"role":"user","content":"Hello!"}]}'
            """.trimIndent()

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
                            text = if (isAr) "مثال الربط السريع (Termux / cURL)" else "Quick Connect Recipe (cURL)",
                            style = MaterialTheme.typography.titleSmall,
                            fontWeight = FontWeight.Bold
                        )
                        OutlinedButton(onClick = { clipboard.setText(AnnotatedString(curlCmd)) }) {
                            Text(if (isAr) "نسخ الأمر" else "Copy")
                        }
                    }
                    Spacer(Modifier.height(8.dp))
                    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
                        Surface(
                            shape = RoundedCornerShape(10.dp),
                            color = MaterialTheme.colorScheme.background,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text(
                                text = curlCmd,
                                fontFamily = FontFamily.Monospace,
                                fontSize = 11.sp,
                                modifier = Modifier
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

@Composable
fun DashboardSettingsScreen(
    state: OfmUiState,
    onUpdateSettings: (AppSettings) -> Unit,
    onClearUsage: () -> Unit
) {
    val context = LocalContext.current
    val isAr = state.settings.language == "ar"
    val totalTurns = state.usageRecords.size
    val successTurns = state.usageRecords.count { it.success }
    val recoveredTurns = state.usageRecords.count { it.recovered }
    val totalTokens = state.usageRecords.sumOf { it.inputTokens + it.outputTokens }

    var proxyDraft by remember(state.settings.proxyUrl) { mutableStateOf(state.settings.proxyUrl) }

    LazyColumn(
        contentPadding = PaddingValues(14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
        modifier = Modifier.fillMaxSize()
    ) {
        item {
            Text(
                text = if (isAr) "لوحة الاستخدام والإعدادات" else "Usage Dashboard & Settings",
                style = MaterialTheme.typography.titleLarge,
                fontWeight = FontWeight.Bold
            )
            Spacer(Modifier.height(8.dp))
            Button(
                onClick = {
                    val launchIntent = Intent(context, MainActivity::class.java).apply {
                        action = Intent.ACTION_MAIN
                        addCategory(Intent.CATEGORY_LAUNCHER)
                    }
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        val sm = context.getSystemService(ShortcutManager::class.java)
                        if (sm != null && sm.isRequestPinShortcutSupported) {
                            val info = ShortcutInfo.Builder(context, "ofm_home_pin")
                                .setShortLabel(if (isAr) "OFM نماذجنا" else "OFM AI")
                                .setLongLabel(if (isAr) "OFM — نماذجنا المجانية" else "OFM — Our Free Model")
                                .setIcon(AndroidIcon.createWithResource(context, R.mipmap.ic_launcher))
                                .setIntent(launchIntent)
                                .build()
                            sm.requestPinShortcut(info, null)
                        } else {
                            Toast.makeText(
                                context,
                                if (isAr) "التطبيق موجود في درج التطبيقات باسم OFM" else "Find OFM in your App Drawer",
                                Toast.LENGTH_LONG
                            ).show()
                        }
                    } else {
                        @Suppress("DEPRECATION")
                        val addIntent = Intent("com.android.launcher.action.INSTALL_SHORTCUT").apply {
                            putExtra(Intent.EXTRA_SHORTCUT_INTENT, launchIntent)
                            putExtra(Intent.EXTRA_SHORTCUT_NAME, if (isAr) "OFM نماذجنا" else "OFM AI")
                            putExtra(
                                Intent.EXTRA_SHORTCUT_ICON_RESOURCE,
                                Intent.ShortcutIconResource.fromContext(context, R.mipmap.ic_launcher)
                            )
                        }
                        context.sendBroadcast(addIntent)
                        Toast.makeText(
                            context,
                            if (isAr) "تم إرسال اختصار الشاشة الرئيسية" else "Home screen shortcut requested",
                            Toast.LENGTH_SHORT
                        ).show()
                    }
                },
                modifier = Modifier.fillMaxWidth()
            ) {
                Icon(Icons.Default.AddToHomeScreen, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(8.dp))
                Text(
                    if (isAr) "إضافة أيقونة التطبيق للشاشة الرئيسية" else "Add App Icon to Home Screen"
                )
            }
        }

        // Stats Grid
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                StatTile(
                    label = if (isAr) "إجمالي الجولات" else "Total Turns",
                    value = totalTurns.toString(),
                    modifier = Modifier.weight(1f)
                )
                StatTile(
                    label = if (isAr) "إجمالي الـ Tokens" else "Total Tokens",
                    value = totalTokens.toString(),
                    modifier = Modifier.weight(1f)
                )
            }
            Spacer(Modifier.height(8.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                val rate = if (totalTurns > 0) "${(successTurns * 100) / totalTurns}%" else "—"
                StatTile(
                    label = if (isAr) "نسبة النجاح" else "Success Rate",
                    value = rate,
                    modifier = Modifier.weight(1f)
                )
                StatTile(
                    label = if (isAr) "جولات مستأنفة" else "Recovered",
                    value = recoveredTurns.toString(),
                    modifier = Modifier.weight(1f)
                )
            }
        }

        // Core Settings Card
        item {
            Card(
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant),
                shape = RoundedCornerShape(16.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                    modifier = Modifier.padding(14.dp)
                ) {
                    Text(
                        text = if (isAr) "الإعدادات العامة والمحرك" else "Appearance & Engine Settings",
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold
                    )

                    // Language Switcher
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text(if (isAr) "لغة الواجهة" else "Language")
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            FilterChip(
                                selected = state.settings.language == "ar",
                                onClick = { onUpdateSettings(state.settings.copy(language = "ar")) },
                                label = { Text("العربية") }
                            )
                            FilterChip(
                                selected = state.settings.language == "en",
                                onClick = { onUpdateSettings(state.settings.copy(language = "en")) },
                                label = { Text("English") }
                            )
                        }
                    }

                    // Theme Mode
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text(if (isAr) "المظهر" else "Theme")
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            listOf(
                                "dark" to (if (isAr) "داكن" else "Dark"),
                                "light" to (if (isAr) "فاتح" else "Light"),
                                "system" to (if (isAr) "تلقائي" else "System")
                            ).forEach { (mode, label) ->
                                FilterChip(
                                    selected = state.settings.themeMode == mode,
                                    onClick = { onUpdateSettings(state.settings.copy(themeMode = mode)) },
                                    label = { Text(label) }
                                )
                            }
                        }
                    }

                    HorizontalDivider()

                    // Stream Recovery
                    SettingToggleRow(
                        title = if (isAr) "الاستئناف التلقائي عند انقطاع التفكير" else "Long-Thinking Stream Recovery",
                        subtitle = if (isAr) {
                            "يكمل الإجابة تلقائياً إذا انقطع البث بعد انتهاء التفكير (Issue #12)"
                        } else {
                            "Recovers turns that cut off after reasoning with empty content"
                        },
                        checked = state.settings.streamRecoveryEnabled,
                        onCheckedChange = {
                            onUpdateSettings(state.settings.copy(streamRecoveryEnabled = it))
                        }
                    )

                    // Token Saver
                    SettingToggleRow(
                        title = if (isAr) "موفر الـ Tokens (ضغط النصوص الطويلة)" else "Token Saver Compaction",
                        subtitle = if (isAr) {
                            "يزيل التكرار والفراغات الزائدة من السجلات الطويلة قبل الإرسال"
                        } else {
                            "Trims redundant blank lines and log noise before sending"
                        },
                        checked = state.settings.tokenSaverEnabled,
                        onCheckedChange = {
                            onUpdateSettings(state.settings.copy(tokenSaverEnabled = it))
                        }
                    )

                    SettingToggleRow(
                        title = if (isAr) "وضع الإيجاز المباشر" else "Concise Answer Hint",
                        subtitle = if (isAr) {
                            "يطلب من النموذج الإجابة بوضوح وإيجاز لتسريع الاستجابة"
                        } else {
                            "Adds a concise system instruction to reduce token latency"
                        },
                        checked = state.settings.tokenSaverConcisePrompt,
                        onCheckedChange = {
                            onUpdateSettings(state.settings.copy(tokenSaverConcisePrompt = it))
                        }
                    )

                    // Max Output Ceiling
                    Column {
                        Text(
                            text = if (isAr) {
                                "الحد الأقصى لمخرجات الإجابة: ${state.settings.maxOutputTokens} Token"
                            } else {
                                "Max Output Ceiling: ${state.settings.maxOutputTokens} tokens"
                            },
                            style = MaterialTheme.typography.bodyMedium
                        )
                        Slider(
                            value = state.settings.maxOutputTokens.toFloat(),
                            onValueChange = {
                                onUpdateSettings(state.settings.copy(maxOutputTokens = it.toInt()))
                            },
                            valueRange = 1024f..32768f,
                            steps = 14
                        )
                    }

                    // Optional Proxy
                    OutlinedTextField(
                        value = proxyDraft,
                        onValueChange = { proxyDraft = it },
                        label = {
                            Text(if (isAr) "وكيل الشبكة Proxy (اختياري http:// أو socks5://)" else "Optional HTTP/SOCKS Proxy")
                        },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    if (proxyDraft != state.settings.proxyUrl) {
                        Button(
                            onClick = { onUpdateSettings(state.settings.copy(proxyUrl = proxyDraft.trim())) }
                        ) {
                            Text(if (isAr) "تطبيق الوكيل" else "Apply Proxy")
                        }
                    }
                }
            }
        }

        // Privacy & Upstream Notice
        item {
            Card(
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant),
                shape = RoundedCornerShape(16.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(14.dp)) {
                    Text(
                        text = if (isAr) "تنبيه الخصوصية والمصادر (مطابق للمستودع الأصلي)" else "Privacy & Upstream Boundaries",
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold
                    )
                    Spacer(Modifier.height(4.dp))
                    Text(
                        text = if (isAr) {
                            "• هذا التطبيق عميل مباشر يتصل ببوابات Kilo و OpenCode والمزودين الذين تفعلهم.\n• تنص بطاقات نماذج Kilo المجانية على أن موفر الخدمة قد يسجل المدخلات لتحسين خدماته — لا ترسل كلمات مرور أو بيانات حساسة عبر القنوات المجانية."
                        } else {
                            "• OFM Mobile talks directly to Kilo, OpenCode, and providers you enable.\n• Kilo's free pool states prompts may be logged upstream — never send secrets or passwords on free lanes."
                        },
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }
        }

        // Recent Request Logs
        if (state.usageRecords.isNotEmpty()) {
            item {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        text = if (isAr) "سجل الطلبات الأخيرة" else "Recent Request Log",
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold
                    )
                    OutlinedButton(onClick = onClearUsage) {
                        Icon(Icons.Default.DeleteSweep, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(4.dp))
                        Text(if (isAr) "مسح" else "Clear")
                    }
                }
            }

            items(state.usageRecords.take(30), key = { it.id }) { rec ->
                Card(
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant),
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.padding(10.dp)) {
                        Row(
                            horizontalArrangement = Arrangement.SpaceBetween,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text(
                                text = "${if (rec.success) "✓" else "✗"} ${rec.modelId}",
                                style = MaterialTheme.typography.bodySmall,
                                fontWeight = FontWeight.SemiBold
                            )
                            Text(
                                text = "${rec.durationMs}ms",
                                style = MaterialTheme.typography.labelSmall
                            )
                        }
                        Text(
                            text = "${rec.lane} · in=${rec.inputTokens} out=${rec.outputTokens} · TTFT=${rec.ttftMs ?: "—"}ms",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        if (!rec.errorSummary.isNullOrBlank()) {
                            Text(
                                text = rec.errorSummary,
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.error
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun StatTile(label: String, value: String, modifier: Modifier = Modifier) {
    Card(
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant),
        shape = RoundedCornerShape(14.dp),
        modifier = modifier
    ) {
        Column(modifier = Modifier.padding(12.dp)) {
            Text(
                text = label,
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            Spacer(Modifier.height(4.dp))
            Text(
                text = value,
                style = MaterialTheme.typography.headlineSmall,
                fontWeight = FontWeight.Bold,
                color = MaterialTheme.colorScheme.primary
            )
        }
    }
}

@Composable
private fun SettingToggleRow(
    title: String,
    subtitle: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit
) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(text = title, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium)
            Text(text = subtitle, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Spacer(Modifier.width(8.dp))
        Switch(checked = checked, onCheckedChange = onCheckedChange)
    }
}
