package com.zainaxes.tafarrus.widgets.engine.tasbih

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.zainaxes.tafarrus.R
import com.zainaxes.tafarrus.widgets.core.theme.WidgetPalette

@Composable
fun ConfigHairline(palette: WidgetPalette) {
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .height(1.dp)
            .background(palette.ruleColor)
    )
}

@Composable
fun ConfigHeader(
    title: String,
    palette: WidgetPalette,
    onClose: () -> Unit,
    onSave: () -> Unit
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .height(56.dp)
            .padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Icon(
            painter = painterResource(id = R.drawable.ic_solar_linear_close),
            contentDescription = "Cancel",
            tint = palette.inkSecondaryColor,
            modifier = Modifier
                .size(28.dp)
                .clickable(onClick = onClose)
                .padding(4.dp)
        )
        Spacer(modifier = Modifier.width(12.dp))
        Text(
            text = title,
            color = palette.inkPrimaryColor,
            fontSize = 16.sp,
            fontWeight = FontWeight.SemiBold,
            modifier = Modifier.weight(1f)
        )
        Text(
            text = "Save",
            color = palette.inkPrimaryColor,
            fontSize = 14.sp,
            fontWeight = FontWeight.Bold,
            modifier = Modifier
                .clickable(onClick = onSave)
                .padding(vertical = 8.dp, horizontal = 4.dp)
        )
    }
    ConfigHairline(palette)
}

@Composable
fun ConfigSectionLabel(text: String, palette: WidgetPalette) {
    Text(
        text = text.uppercase(),
        color = palette.inkMutedColor,
        fontSize = 11.sp,
        fontWeight = FontWeight.Medium,
        letterSpacing = 1.sp,
        modifier = Modifier
            .fillMaxWidth()
            .padding(start = 16.dp, end = 16.dp, top = 20.dp, bottom = 8.dp)
    )
}

@Composable
fun ConfigChoiceRow(
    label: String,
    meta: String? = null,
    selected: Boolean,
    palette: WidgetPalette,
    onClick: () -> Unit
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .height(48.dp)
            .clickable(onClick = onClick)
            .padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = label,
                color = if (selected) palette.inkPrimaryColor else palette.inkSecondaryColor,
                fontSize = 14.sp,
                fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
                maxLines = 1
            )
            if (!meta.isNullOrBlank()) {
                Text(
                    text = meta,
                    color = palette.inkMutedColor,
                    fontSize = 11.sp,
                    style = TextStyle(fontFeatureSettings = "tnum"),
                    maxLines = 1
                )
            }
        }
        if (selected) {
            Icon(
                painter = painterResource(id = R.drawable.ic_solar_linear_check_read),
                contentDescription = "Selected",
                tint = palette.inkPrimaryColor,
                modifier = Modifier.size(18.dp)
            )
        }
    }
    ConfigHairline(palette)
}

@Composable
fun ConfigInlineSelectorRow(
    label: String,
    options: List<Pair<String, String>>,
    selectedKey: String,
    palette: WidgetPalette,
    onSelect: (String) -> Unit
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .height(48.dp)
            .padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(
            text = label,
            color = palette.inkPrimaryColor,
            fontSize = 14.sp,
            modifier = Modifier.weight(1f)
        )
        Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            options.forEach { (key, display) ->
                val isSelected = key == selectedKey
                Text(
                    text = display,
                    color = if (isSelected) palette.inkPrimaryColor else palette.inkMutedColor,
                    fontSize = 13.sp,
                    fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Normal,
                    modifier = Modifier
                        .clickable { onSelect(key) }
                        .padding(vertical = 8.dp)
                )
            }
        }
    }
    ConfigHairline(palette)
}

@Composable
fun ConfigToggleRow(
    label: String,
    enabled: Boolean,
    palette: WidgetPalette,
    onToggle: () -> Unit
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .height(48.dp)
            .clickable(onClick = onToggle)
            .padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween
    ) {
        Text(
            text = label,
            color = palette.inkPrimaryColor,
            fontSize = 14.sp
        )
        Text(
            text = if (enabled) "On" else "Off",
            color = if (enabled) palette.inkPrimaryColor else palette.inkMutedColor,
            fontSize = 13.sp,
            fontWeight = if (enabled) FontWeight.Bold else FontWeight.Normal
        )
    }
    ConfigHairline(palette)
}

fun configBg(palette: WidgetPalette): Color = palette.surfaceColor
