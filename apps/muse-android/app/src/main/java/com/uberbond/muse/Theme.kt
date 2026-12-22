package com.uberbond.muse

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

/** Warm, quiet reading palette (paper in light, charcoal in dark) with one copper accent. */
private val Dark = darkColorScheme(
    primary = Color(0xFFE0956A), onPrimary = Color(0xFF2B160B), primaryContainer = Color(0xFF5B3322), onPrimaryContainer = Color(0xFFFFDCCB),
    secondary = Color(0xFFCFC4B6), onSecondary = Color(0xFF2B2722), secondaryContainer = Color(0xFF3A3631), onSecondaryContainer = Color(0xFFEDE6DC),
    tertiary = Color(0xFFD9B98A), tertiaryContainer = Color(0xFF4A3D2B), onTertiaryContainer = Color(0xFFF5E1C2),
    background = Color(0xFF1E1D1B), onBackground = Color(0xFFECE9E3), surface = Color(0xFF1E1D1B), onSurface = Color(0xFFECE9E3),
    surfaceVariant = Color(0xFF34322E), onSurfaceVariant = Color(0xFFA9A49A), outline = Color(0xFF5F5B53), outlineVariant = Color(0xFF3D3B37),
    surfaceContainerLowest = Color(0xFF191817), surfaceContainerLow = Color(0xFF232220), surfaceContainer = Color(0xFF282725),
    surfaceContainerHigh = Color(0xFF2F2E2B), surfaceContainerHighest = Color(0xFF373532),
    error = Color(0xFFF2A79B), errorContainer = Color(0xFF5C2A23), onErrorContainer = Color(0xFFFFDAD4),
)

private val Light = lightColorScheme(
    primary = Color(0xFFB4592F), onPrimary = Color.White, primaryContainer = Color(0xFFF6DCCD), onPrimaryContainer = Color(0xFF3B1607),
    secondary = Color(0xFF6E655A), onSecondary = Color.White, secondaryContainer = Color(0xFFEAE3D8), onSecondaryContainer = Color(0xFF2A251F),
    tertiary = Color(0xFF7D6440), tertiaryContainer = Color(0xFFF3E4CB), onTertiaryContainer = Color(0xFF2E2210),
    background = Color(0xFFF8F6F1), onBackground = Color(0xFF23211E), surface = Color(0xFFF8F6F1), onSurface = Color(0xFF23211E),
    surfaceVariant = Color(0xFFE9E5DC), onSurfaceVariant = Color(0xFF6A655C), outline = Color(0xFFC6C0B5), outlineVariant = Color(0xFFDDD8CE),
    surfaceContainerLowest = Color(0xFFFFFFFF), surfaceContainerLow = Color(0xFFF3F0EA), surfaceContainer = Color(0xFFEFEBE4),
    surfaceContainerHigh = Color(0xFFE9E5DD), surfaceContainerHighest = Color(0xFFE3DED5),
    error = Color(0xFFB3261E), errorContainer = Color(0xFFF9DEDA), onErrorContainer = Color(0xFF410E0B),
)

/** Serif for the big greeting and titles, like a well-set page; sans everywhere else. */
val Display = TextStyle(fontFamily = FontFamily.Serif, fontWeight = FontWeight.Normal, fontSize = 30.sp, lineHeight = 38.sp)

@Composable
fun MuseTheme(dark: Boolean = isSystemInDarkTheme(), content: @Composable () -> Unit) {
    val base = Typography()
    MaterialTheme(colorScheme = if (dark) Dark else Light, typography = base.copy(
        bodyLarge = base.bodyLarge.copy(fontSize = 16.sp, lineHeight = 25.sp),
        bodyMedium = base.bodyMedium.copy(lineHeight = 22.sp),
        titleLarge = base.titleLarge.copy(fontFamily = FontFamily.Serif),
    ), content = content)
}
