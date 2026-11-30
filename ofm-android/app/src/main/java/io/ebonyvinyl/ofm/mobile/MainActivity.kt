package io.ebonyvinyl.ofm.mobile

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Analytics
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.Chat
import androidx.compose.material.icons.filled.Dns
import androidx.compose.material.icons.filled.Hub
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextOverflow
import androidx.core.content.ContextCompat
import androidx.lifecycle.viewmodel.compose.viewModel
import io.ebonyvinyl.ofm.mobile.ui.ChatScreen
import io.ebonyvinyl.ofm.mobile.ui.DashboardSettingsScreen
import io.ebonyvinyl.ofm.mobile.ui.GatewayScreen
import io.ebonyvinyl.ofm.mobile.ui.ModelsScreen
import io.ebonyvinyl.ofm.mobile.ui.OfmViewModel
import io.ebonyvinyl.ofm.mobile.ui.RoutingProvidersScreen
import io.ebonyvinyl.ofm.mobile.ui.theme.OfmMobileTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            val vm: OfmViewModel = viewModel()
            OfmMobileApp(vm)
        }
    }
}

@Composable
fun OfmMobileApp(vm: OfmViewModel) {
    val state by vm.uiState.collectAsState()
    val isAr = state.settings.language == "ar"
    var selectedTab by rememberSaveable { mutableIntStateOf(0) }
    val context = LocalContext.current

    val notifPermissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission()
    ) { _ ->
        vm.startGateway()
    }

    OfmMobileTheme(
        themeMode = state.settings.themeMode,
        language = state.settings.language
    ) {
        Scaffold(
            modifier = Modifier.fillMaxSize(),
            bottomBar = {
                NavigationBar {
                    val items = listOf(
                        Triple(0, Icons.Default.Chat, if (isAr) "المحادثة" else "Chat"),
                        Triple(1, Icons.Default.AutoAwesome, if (isAr) "النماذج" else "Models"),
                        Triple(2, Icons.Default.Hub, if (isAr) "التوجيه" else "Routing"),
                        Triple(3, Icons.Default.Dns, if (isAr) "البوابة" else "Gateway"),
                        Triple(4, Icons.Default.Analytics, if (isAr) "الإعدادات" else "Settings")
                    )
                    items.forEach { (idx, icon, label) ->
                        NavigationBarItem(
                            selected = selectedTab == idx,
                            onClick = { selectedTab = idx },
                            icon = { Icon(icon, contentDescription = label) },
                            label = {
                                Text(
                                    text = label,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                        )
                    }
                }
            }
        ) { innerPadding ->
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding)
            ) {
                when (selectedTab) {
                    0 -> ChatScreen(
                        state = state,
                        onSendMessage = vm::sendUserMessage,
                        onStopGeneration = vm::stopActiveGeneration,
                        onNewChat = { vm.createNewConversation() },
                        onSelectConversation = vm::selectConversation,
                        onDeleteConversation = vm::deleteConversation,
                        onSelectModel = vm::updateActiveConversationModel,
                        onSelectEffort = vm::updateActiveConversationEffort,
                        onUpdateSystemPrompt = vm::updateActiveSystemPrompt
                    )

                    1 -> ModelsScreen(
                        state = state,
                        onRefreshCatalog = vm::refreshCatalog,
                        onProbeModel = vm::probeSingleModel,
                        onToggleFavorite = vm::toggleFavoriteModel,
                        onChatWithModel = { modelId ->
                            vm.updateActiveConversationModel(modelId)
                            selectedTab = 0
                        }
                    )

                    2 -> RoutingProvidersScreen(
                        state = state,
                        onSaveCombo = vm::saveCombo,
                        onDeleteCombo = vm::deleteCombo,
                        onSaveProvider = vm::saveProviderConfig,
                        onDiscoverProviderModels = vm::discoverModelsForProvider,
                        onAddCustomProvider = vm::addCustomProvider,
                        onChatWithCombo = { comboId ->
                            vm.updateActiveConversationModel(comboId)
                            selectedTab = 0
                        }
                    )

                    3 -> GatewayScreen(
                        state = state,
                        onStartGateway = {
                            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                                ContextCompat.checkSelfPermission(
                                    context,
                                    Manifest.permission.POST_NOTIFICATIONS
                                ) != PackageManager.PERMISSION_GRANTED
                            ) {
                                notifPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                            } else {
                                vm.startGateway()
                            }
                        },
                        onStopGateway = vm::stopGateway,
                        onRotateKey = vm::rotateGatewayKey,
                        onUpdateSettings = vm::updateSettings
                    )

                    4 -> DashboardSettingsScreen(
                        state = state,
                        onUpdateSettings = vm::updateSettings,
                        onClearUsage = vm::clearUsageHistory
                    )
                }
            }
        }
    }
}
