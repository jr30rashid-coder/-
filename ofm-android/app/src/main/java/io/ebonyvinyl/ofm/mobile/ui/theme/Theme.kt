package io.ebonyvinyl.ofm.mobile.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.unit.LayoutDirection

private val OfmDarkColors = darkColorScheme(
    primary = Color(0xFF6EE094),
    onPrimary = Color(0xFF072913),
    primaryContainer = Color(0xFF1A3E27),
    onPrimaryContainer = Color(0xFFA9F5C0),
    secondary = Color(0xFFA8CBB3),
    onSecondary = Color(0xFF14291B),
    secondaryContainer = Color(0xFF24392B),
    onSecondaryContainer = Color(0xFFCDEBD6),
    tertiary = Color(0xFF7EC8E8),
    background = Color(0xFF0E1410),
    onBackground = Color(0xFFE5ECE6),
    surface = Color(0xFF141C17),
    onSurface = Color(0xFFE5ECE6),
    surfaceVariant = Color(0xFF1E2922),
    onSurfaceVariant = Color(0xFFB5C4B9),
    error = Color(0xFFFF897D)
)

private val OfmLightColors = lightColorScheme(
    primary = Color(0xFF236B42),
    onPrimary = Color(0xFFFFFFFF),
    primaryContainer = Color(0xFFD8EFE0),
    onPrimaryContainer = Color(0xFF0B2E19),
    secondary = Color(0xFF476351),
    onSecondary = Color(0xFFFFFFFF),
    secondaryContainer = Color(0xFFDCE8DF),
    onSecondaryContainer = Color(0xFF14261B),
    tertiary = Color(0xFF2A627C),
    background = Color(0xFFF6F7F2),
    onBackground = Color(0xFF191D19),
    surface = Color(0xFFFFFFFF),
    onSurface = Color(0xFF191D19),
    surfaceVariant = Color(0xFFEAEEE7),
    onSurfaceVariant = Color(0xFF424D45),
    error = Color(0xFFBA1A1A)
)

@Composable
fun OfmMobileTheme(
    themeMode: String,
    language: String,
    content: @Composable () -> Unit
) {
    val useDark = when (themeMode) {
        "dark" -> true
        "light" -> false
        else -> isSystemInDarkTheme()
    }
    val direction = if (language == "ar") LayoutDirection.Rtl else LayoutDirection.Ltr

    CompositionLocalProvider(LocalLayoutDirection provides direction) {
        MaterialTheme(
            colorScheme = if (useDark) OfmDarkColors else OfmLightColors,
            content = content
        )
    }
}

fun formatContextCount(tokens: Int): String {
    return when {
        tokens >= 1_000_000 -> "${tokens / 1_000_000}M"
        tokens >= 1_000 -> "${tokens / 1_000}K"
        else -> tokens.toString()
    }
}
