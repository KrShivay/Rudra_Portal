package com.application.rdagent.common.ui

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import android.net.Uri
import android.text.Layout
import android.text.StaticLayout
import android.text.TextPaint
import androidx.core.content.FileProvider
import java.io.File
import java.io.FileOutputStream

private const val RECEIPTS_DIR = "receipts"
private const val ONE_DAY_MILLIS = 24L * 60L * 60L * 1000L
private const val IMAGE_WIDTH_PX = 1080
private const val PADDING_PX = 64

/**
 * Renders [receipt] (with Aadhaar/PID rows excluded) to a PNG under `cacheDir/receipts/`,
 * prunes receipt files older than 1 day, and returns a `content://` URI via [FileProvider].
 *
 * Uses Android `Canvas` + `StaticLayout` rather than Compose `GraphicsLayer` so rendering
 * works deterministically off-screen from any callback/coroutine, across `minSdk = 24`,
 * and inside Robolectric without hardware-accelerated GPU surfaces.
 */
fun createReceiptImageUri(
    context: Context,
    receipt: ReceiptModel,
    nowMillis: Long = System.currentTimeMillis(),
    strings: AgentMessageSet = AgentStrings.forLocale(),
): Uri {
    val dir = File(context.cacheDir, RECEIPTS_DIR).apply { mkdirs() }
    pruneOldReceipts(dir, nowMillis)

    val safeName = sanitizeFileName(receipt.reference ?: "receipt-${receipt.occurredAtMillis}")
    val file = File(dir, "$safeName.png")
    val bitmap = renderReceiptBitmap(receipt, strings)
    try {
        FileOutputStream(file).use { out ->
            bitmap.compress(Bitmap.CompressFormat.PNG, 100, out)
        }
    } finally {
        bitmap.recycle()
    }

    val authority = "${context.packageName}.rdagent.receipts"
    return FileProvider.getUriForFile(context, authority, file)
}

/**
 * Launches the Android share sheet for a receipt PNG `content://` URI.
 */
fun shareReceipt(
    context: Context,
    uri: Uri,
    chooserTitle: String = AgentStrings.shareReceiptChooser,
) {
    val sendIntent = Intent(Intent.ACTION_SEND).apply {
        type = "image/png"
        putExtra(Intent.EXTRA_STREAM, uri)
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    }
    val chooser = Intent.createChooser(sendIntent, chooserTitle).apply {
        if (context !is android.app.Activity) {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
    }
    context.startActivity(chooser)
}

internal fun pruneOldReceipts(dir: File, nowMillis: Long) {
    val cutoff = nowMillis - ONE_DAY_MILLIS
    dir.listFiles()?.forEach { file ->
        if (file.isFile && file.lastModified() < cutoff) {
            file.delete()
        }
    }
}

private fun sanitizeFileName(raw: String): String {
    val cleaned = raw.trim().replace(Regex("[^A-Za-z0-9._-]"), "_")
    return cleaned.take(64).ifBlank { "receipt" }
}

internal fun renderReceiptBitmap(
    receipt: ReceiptModel,
    strings: AgentMessageSet = AgentStrings.forLocale(),
): Bitmap {
    val contentWidth = IMAGE_WIDTH_PX - (PADDING_PX * 2)

    val titlePaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#0F172A")
        textSize = 44f
        typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
    }
    val statusPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
        color = when (receipt.status) {
            ReceiptStatus.SUCCESS -> Color.parseColor("#067647")
            ReceiptStatus.PENDING -> Color.parseColor("#B54708")
            ReceiptStatus.FAILED -> Color.parseColor("#B42318")
        }
        textSize = 28f
        typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
    }
    val amountPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#0F172A")
        textSize = 60f
        typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
    }
    val captionPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#475467")
        textSize = 28f
    }
    val labelPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#475467")
        textSize = 30f
    }
    val valuePaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#0F172A")
        textSize = 30f
        typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
    }
    val dividerPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#E6E8EC")
        strokeWidth = 2f
    }
    val borderPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#E6E8EC")
        style = Paint.Style.STROKE
        strokeWidth = 3f
    }

    val rows = buildList {
        receipt.customerRows().forEach { add(it.label to it.value) }
        receipt.displayReference()?.let { add(strings.receiptReferenceLabel to it) }
        add(strings.receiptOccurredLabel to formatIstDateTime(receipt.occurredAtMillis))
    }

    val titleLayout = buildLayout(receipt.title, titlePaint, contentWidth)
    val amountLayout = receipt.amountPaise?.let { buildLayout(formatRupees(it), amountPaint, contentWidth) }
    val lang = if (strings === AgentStrings.hi) "hi" else "en"
    val wordsLayout = receipt.amountPaise?.let { amountInWords(it, lang) }
        ?.takeIf { it.isNotEmpty() }
        ?.let { buildLayout(it, captionPaint, contentWidth) }
    val labelWidth = (contentWidth * 0.42f).toInt()
    val valueWidth = contentWidth - labelWidth - 24
    val rowLayouts = rows.map { (label, value) ->
        buildLayout(label, labelPaint, labelWidth) to buildLayout(value, valuePaint, valueWidth)
    }
    val messageLayout = receipt.message?.takeIf { it.isNotBlank() }?.let {
        buildLayout(it, captionPaint, contentWidth)
    }

    var totalHeight = PADDING_PX
    totalHeight += titleLayout.height + 16
    totalHeight += 40 // status text
    totalHeight += 32
    if (amountLayout != null) {
        totalHeight += amountLayout.height + 8
        if (wordsLayout != null) totalHeight += wordsLayout.height
        totalHeight += 28
    }
    totalHeight += 24 // divider
    rowLayouts.forEach { (l, v) ->
        totalHeight += maxOf(l.height, v.height) + 22
    }
    if (messageLayout != null) {
        totalHeight += 24 + messageLayout.height
    }
    totalHeight += PADDING_PX

    val bitmap = Bitmap.createBitmap(IMAGE_WIDTH_PX, totalHeight.coerceAtLeast(320), Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    canvas.drawColor(Color.WHITE)

    val cardRect = RectF(24f, 24f, (IMAGE_WIDTH_PX - 24).toFloat(), (bitmap.height - 24).toFloat())
    canvas.drawRoundRect(cardRect, 24f, 24f, borderPaint)

    var y = PADDING_PX.toFloat()
    canvas.drawLayoutAt(titleLayout, PADDING_PX.toFloat(), y)
    y += titleLayout.height + 16f

    canvas.drawText(receipt.status.defaultLabel(strings), PADDING_PX.toFloat(), y + 28f, statusPaint)
    y += 40f + 24f

    if (amountLayout != null) {
        canvas.drawLayoutAt(amountLayout, PADDING_PX.toFloat(), y)
        y += amountLayout.height + 8f
        if (wordsLayout != null) {
            canvas.drawLayoutAt(wordsLayout, PADDING_PX.toFloat(), y)
            y += wordsLayout.height
        }
        y += 28f
    }

    canvas.drawLine(PADDING_PX.toFloat(), y, (IMAGE_WIDTH_PX - PADDING_PX).toFloat(), y, dividerPaint)
    y += 24f

    rowLayouts.forEach { (labelLayout, valueLayout) ->
        canvas.drawLayoutAt(labelLayout, PADDING_PX.toFloat(), y)
        canvas.drawLayoutAt(valueLayout, (PADDING_PX + labelWidth + 24).toFloat(), y)
        y += maxOf(labelLayout.height, valueLayout.height) + 22f
    }

    if (messageLayout != null) {
        canvas.drawLine(PADDING_PX.toFloat(), y, (IMAGE_WIDTH_PX - PADDING_PX).toFloat(), y, dividerPaint)
        y += 24f
        canvas.drawLayoutAt(messageLayout, PADDING_PX.toFloat(), y)
    }

    return bitmap
}

@Suppress("DEPRECATION")
private fun buildLayout(text: String, paint: TextPaint, width: Int): StaticLayout =
    StaticLayout.Builder.obtain(text, 0, text.length, paint, width.coerceAtLeast(1))
        .setAlignment(Layout.Alignment.ALIGN_NORMAL)
        .setIncludePad(false)
        .build()

private fun Canvas.drawLayoutAt(layout: StaticLayout, x: Float, y: Float) {
    save()
    translate(x, y)
    layout.draw(this)
    restore()
}
