package io.ebonyvinyl.ofm.mobile

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccountTree
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.Chat
import androidx.compose.material.icons.filled.Extension
import androidx.compose.material.icons.filled.Router
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Snackbar
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import io.ebonyvinyl.ofm.mobile.model.FallbackCombo
import io.ebonyvinyl.ofm.mobile.ui.ChatScreen
import io.ebonyvinyl.ofm.mobile.ui.ExtensionsScreen
import io.ebonyvinyl.ofm.mobile.ui.GatewayAndStatsScreen
import io.ebonyvinyl.ofm.mobile.ui.ModelsScreen
import io.ebonyvinyl.ofm.mobile.ui.OfmViewModel
import io.ebonyvinyl.ofm.mobile.ui.RoutingProvidersScreen
import java.util.UUID

private val OfmDarkColors = darkColorScheme(
    primary = Color(0xFF4FD8EB),
    onPrimary = Color(0xFF00363D),
    primaryContainer = Color(0xFF004F58),
    onPrimaryContainer = Color(0xFF97F0FF),
    secondary = Color(0xFF80CBC4),
    onSecondary = Color(0xFF003733),
    secondaryContainer = Color(0xFF1A3840),
    onSecondaryContainer = Color(0xFFB2DFDB),
    tertiary = Color(0xFFFFCA28),
    background = Color(0xFF0D1317),
    surface = Color(0xFF141C22),
    surfaceVariant = Color(0xFF202B33)
)

private val OfmLightColors = lightColorScheme(
    primary = Color(0xFF006874),
    onPrimary = Color.White,
    primaryContainer = Color(0xFF97F0FF),
    onPrimaryContainer = Color(0xFF001F24),
    secondary = Color(0xFF00695C),
    secondaryContainer = Color(0xFFCCE8E4),
    onSecondaryContainer = Color(0xFF05201D)
)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (BuildConfig.DEBUG) {
            // Debug-only visibility into main-thread disk/network work and leaked closeables.
            android.os.StrictMode.setThreadPolicy(
                android.os.StrictMode.ThreadPolicy.Builder().detectAll().penaltyLog().build()
            )
            android.os.StrictMode.setVmPolicy(
                android.os.StrictMode.VmPolicy.Builder().detectAll().penaltyLog().build()
            )
        }
        enableEdgeToEdge()
        setContent {
            val vm: OfmViewModel = viewModel()
            OfmMobileRoot(vm)
        }
    }
}

@Composable
fun OfmMobileRoot(vm: OfmViewModel) {
    val state by vm.uiState.collectAsState()
    val darkTheme = when (state.settings.themeMode) {
        "dark" -> true
        "light" -> false
        else -> isSystemInDarkTheme()
    }
    val isAr = io.ebonyvinyl.ofm.mobile.ui.UiLocale.normalize(state.settings.language) == "ar"
    val layoutDirection =
        if (io.ebonyvinyl.ofm.mobile.ui.UiLocale.isRtl(state.settings.language)) LayoutDirection.Rtl
        else LayoutDirection.Ltr

    var currentTab by rememberSaveable { mutableIntStateOf(0) }

    CompositionLocalProvider(LocalLayoutDirection provides layoutDirection) {
        MaterialTheme(colorScheme = if (darkTheme) OfmDarkColors else OfmLightColors) {
            Scaffold(
                bottomBar = {
                    NavigationBar {
                        NavigationBarItem(
                            selected = currentTab == 0,
                            onClick = { currentTab = 0 },
                            icon = { Icon(Icons.Default.Chat, contentDescription = null) },
                            label = {
                                Text(
                                    text = if (isAr) "المحادثة" else "Chat",
                                    maxLines = 1,
                                    softWrap = false
                                )
                            }
                        )
                        NavigationBarItem(
                            selected = currentTab == 1,
                            onClick = { currentTab = 1 },
                            icon = { Icon(Icons.Default.AutoAwesome, contentDescription = null) },
                            label = {
                                Text(
                                    text = if (isAr) "النماذج" else "Models",
                                    maxLines = 1,
                                    softWrap = false
                                )
                            }
                        )
                        NavigationBarItem(
                            selected = currentTab == 2,
                            onClick = { currentTab = 2 },
                            icon = { Icon(Icons.Default.Extension, contentDescription = null) },
                            label = {
                                Text(
                                    text = if (isAr) "الملحقات" else "Add-ons",
                                    maxLines = 1,
                                    softWrap = false
                                )
                            }
                        )
                        NavigationBarItem(
                            selected = currentTab == 3,
                            onClick = { currentTab = 3 },
                            icon = { Icon(Icons.Default.AccountTree, contentDescription = null) },
                            label = {
                                Text(
                                    text = if (isAr) "التوجيه" else "Routing",
                                    maxLines = 1,
                                    softWrap = false
                                )
                            }
                        )
                        NavigationBarItem(
                            selected = currentTab == 4,
                            onClick = { currentTab = 4 },
                            icon = { Icon(Icons.Default.Router, contentDescription = null) },
                            label = {
                                Text(
                                    text = if (isAr) "البوابة" else "Gateway",
                                    maxLines = 1,
                                    softWrap = false
                                )
                            }
                        )
                    }
                }
            ) { innerPadding ->
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(innerPadding)
                ) {
                    when (currentTab) {
                        0 -> ChatScreen(
                            state = state,
                            onSendMessage = vm::sendUserMessage,
                            onStopStreaming = vm::stopStreaming,
                            onRetryLastMessage = vm::retryLastMessage,
                            onAttachUris = vm::attachFromUris,
                            onRemovePendingAttachment = vm::removePendingAttachment,
                            onToggleWebSearch = vm::toggleWebSearchNextTurn,
                            onSelectModel = vm::updateActiveConversationModel,
                            onSelectEffort = vm::updateActiveConversationEffort,
                            onUpdateSystemPrompt = vm::updateActiveConversationSystemPrompt,
                            onNewConversation = { vm.createNewConversation() },
                            onSelectConversation = vm::selectConversation,
                            onDeleteConversation = vm::deleteConversation,
                            onClearOpenCodeCooldown = vm::clearOpenCodeCooldown
                        )
                        1 -> ModelsScreen(
                            state = state,
                            onRefreshCatalog = { vm.refreshCatalog(silent = false) },
                            onProbeModel = vm::probeSingleModel,
                            onProbeVisible = vm::probeAllVisibleModels,
                            onToggleFavorite = vm::toggleFavoriteModel,
                            onStartChatWithModel = { modelId ->
                                vm.updateActiveConversationModel(modelId)
                                currentTab = 0
                            }
                        )
                        2 -> ExtensionsScreen(
                            state = state,
                            onSyncMarketplace = vm::syncExtensionsMarketplace,
                            onImportTgzUri = vm::importTgzFromUri,
                            onStartCopilotAuth = vm::startCopilotDeviceSignIn,
                            onCancelCopilotAuth = vm::cancelCopilotDeviceSignIn,
                            onToggleEnabled = vm::toggleExtensionEnabled,
                            onInstallOrRemove = vm::installOrRemoveExtension,
                            onSaveExtensionSettings = vm::saveExtensionSettings
                        )
                        3 -> RoutingProvidersScreen(
                            state = state,
                            onSaveCombo = { name, modelIds, existingId ->
                                vm.saveCombo(
                                    FallbackCombo(
                                        id = existingId ?: UUID.randomUUID().toString(),
                                        name = name.trim(),
                                        modelIds = modelIds,
                                        enabled = true
                                    )
                                )
                            },
                            onDeleteCombo = vm::deleteCombo,
                            onSaveProvider = vm::saveProviderConfig,
                            onDiscoverProviderModels = { providerId, onResult ->
                                vm.discoverModelsForProvider(providerId, onResult)
                            },
                            onAddCustomProvider = vm::addCustomProvider,
                            onChatWithCombo = { comboModelId ->
                                vm.updateActiveConversationModel(comboModelId)
                                currentTab = 0
                            }
                        )
                        4 -> GatewayAndStatsScreen(
                            state = state,
                            onSetGatewayRunning = vm::setGatewayRunning,
                            onRegenerateKey = vm::regenerateGatewayKey,
                            onUpdateSettings = vm::updateSettings,
                            onClearOpenCodeCooldown = vm::clearOpenCodeCooldown,
                            onClearUsage = vm::clearUsageHistory
                        )
                    }

                    // Transient status banner
                    val banner = state.statusBanner
                    if (!banner.isNullOrBlank()) {
                        Snackbar(
                            modifier = Modifier
                                .align(Alignment.BottomCenter)
                                .padding(12.dp),
                            action = {
                                TextButton(onClick = vm::dismissBanner) {
                                    Text(if (isAr) "حسناً" else "OK")
                                }
                            }
                        ) {
                            Text(banner)
                        }
                    }
                }
            }
        }
    }
}
