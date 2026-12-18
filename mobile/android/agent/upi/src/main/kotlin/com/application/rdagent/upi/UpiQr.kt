package com.application.rdagent.upi

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.google.zxing.BarcodeFormat
import com.google.zxing.EncodeHintType
import com.google.zxing.common.BitMatrix
import com.google.zxing.qrcode.QRCodeWriter
import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel

/** QR modules for a UPI payload, or null when it cannot be encoded. Pure, unit-tested. */
internal fun encodeUpiQr(payload: String): BitMatrix? = runCatching {
    QRCodeWriter().encode(
        payload,
        BarcodeFormat.QR_CODE,
        0,
        0,
        mapOf(EncodeHintType.ERROR_CORRECTION to ErrorCorrectionLevel.M, EncodeHintType.MARGIN to 0),
    )
}.getOrNull()

/**
 * Scannable QR for the customer's UPI app. Always dark modules on a white quiet zone, in light
 * and dark theme alike: scanners need that contrast, so theme tokens are deliberately not used.
 */
@Composable
internal fun UpiQrCode(payload: String, modifier: Modifier = Modifier, size: Dp = 240.dp) {
    val matrix = remember(payload) { encodeUpiQr(payload) } ?: return
    val qrStrings = rememberUpiStrings()
    Canvas(
        modifier = modifier
            .background(Color.White)
            .padding(16.dp)
            .size(size)
            .semantics { contentDescription = qrStrings.qrScreenTitle },
    ) {
        val cell = this.size.minDimension / matrix.width
        for (y in 0 until matrix.height) {
            for (x in 0 until matrix.width) {
                if (matrix[x, y]) {
                    drawRect(Color.Black, topLeft = Offset(x * cell, y * cell), size = Size(cell, cell))
                }
            }
        }
    }
}
