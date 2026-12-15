package com.application.rdagent.common.ui

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Rect
import android.graphics.RectF
import android.os.Bundle
import android.os.CancellationSignal
import android.os.ParcelFileDescriptor
import android.print.PageRange
import android.print.PrintAttributes
import android.print.PrintDocumentAdapter
import android.print.PrintDocumentInfo
import android.print.PrintManager
import android.print.pdf.PrintedPdfDocument
import java.io.FileOutputStream

/**
 * Launches Android's system print dialog (`PrintManager`) using the same receipt bitmap layout
 * as [createReceiptImageUri], scaled to fit the selected A4 or thermal paper width and sliced
 * across pages when tall.
 *
 * Returns `true` if the print job was handed to [PrintManager], `false` if [PrintManager] is
 * unavailable in [context].
 */
fun printReceipt(
    context: Context,
    receipt: ReceiptModel,
    strings: AgentMessageSet = AgentStrings.forLocale(),
    jobName: String = receipt.title.ifBlank { strings.printReceiptJobTitle },
): Boolean {
    val printManager = context.getSystemService(Context.PRINT_SERVICE) as? PrintManager ?: return false
    printManager.print(
        jobName,
        ReceiptBitmapPrintAdapter(
            context = context,
            jobName = jobName,
            receipt = receipt,
            strings = strings,
        ),
        null,
    )
    return true
}

internal class ReceiptBitmapPrintAdapter(
    private val context: Context,
    private val jobName: String,
    private val receipt: ReceiptModel,
    private val strings: AgentMessageSet,
) : PrintDocumentAdapter() {

    private var latestAttributes: PrintAttributes? = null

    override fun onLayout(
        oldAttributes: PrintAttributes?,
        newAttributes: PrintAttributes?,
        cancellationSignal: CancellationSignal?,
        callback: LayoutResultCallback?,
        extras: Bundle?,
    ) {
        if (cancellationSignal?.isCanceled == true) {
            callback?.onLayoutCancelled()
            return
        }

        latestAttributes = newAttributes
        val info = PrintDocumentInfo.Builder(jobName)
            .setContentType(PrintDocumentInfo.CONTENT_TYPE_PHOTO)
            .setPageCount(PrintDocumentInfo.PAGE_COUNT_UNKNOWN)
            .build()
        callback?.onLayoutFinished(info, true)
    }

    override fun onWrite(
        pages: Array<out PageRange>?,
        destination: ParcelFileDescriptor?,
        cancellationSignal: CancellationSignal?,
        callback: WriteResultCallback?,
    ) {
        val attrs = latestAttributes
        if (destination == null || attrs == null) {
            callback?.onWriteFailed(strings.printUnavailable)
            return
        }
        val cancellation = cancellationSignal
        if (cancellation?.isCanceled == true) {
            callback?.onWriteCancelled()
            return
        }

        try {
            val completed = writeReceiptPdf(
                context = context,
                attrs = attrs,
                receipt = receipt,
                strings = strings,
                destination = destination,
                cancellationSignal = cancellation,
            )
            if (completed) {
                callback?.onWriteFinished(arrayOf(PageRange.ALL_PAGES))
            } else {
                callback?.onWriteCancelled()
            }
        } catch (e: Exception) {
            callback?.onWriteFailed(e.message ?: strings.printUnavailable)
        }
    }
}

internal data class PrintPageSlice(
    val srcTop: Int,
    val srcBottom: Int,
    val destWidth: Float,
    val destHeight: Float,
    val margin: Float,
)

internal fun computePrintPageSlices(
    bitmapWidth: Int,
    bitmapHeight: Int,
    pageWidth: Float,
    pageHeight: Float,
): List<PrintPageSlice> {
    if (bitmapWidth <= 0 || bitmapHeight <= 0 || pageWidth <= 0f || pageHeight <= 0f) {
        return emptyList()
    }
    // Adaptive margin: ~30-36pt on A4, ~8pt on 58mm/80mm thermal rolls.
    val margin = (minOf(pageWidth, pageHeight) * 0.05f).coerceIn(8f, 36f)
    val availableW = (pageWidth - (margin * 2f)).coerceAtLeast(1f)
    val availableH = (pageHeight - (margin * 2f)).coerceAtLeast(1f)
    val scale = availableW / bitmapWidth.toFloat()
    val srcHeightPerPage = (availableH / scale).toInt().coerceAtLeast(1)

    val slices = mutableListOf<PrintPageSlice>()
    var srcTop = 0
    while (srcTop < bitmapHeight) {
        val srcBottom = (srcTop + srcHeightPerPage).coerceAtMost(bitmapHeight)
        val destH = (srcBottom - srcTop) * scale
        slices += PrintPageSlice(
            srcTop = srcTop,
            srcBottom = srcBottom,
            destWidth = availableW,
            destHeight = destH,
            margin = margin,
        )
        srcTop = srcBottom
    }
    return slices
}

internal fun writeReceiptPdf(
    context: Context,
    attrs: PrintAttributes,
    receipt: ReceiptModel,
    strings: AgentMessageSet,
    destination: ParcelFileDescriptor,
    cancellationSignal: CancellationSignal? = null,
): Boolean {
    val bitmap: Bitmap = renderReceiptBitmap(receipt, strings)
    val pdf = PrintedPdfDocument(context, attrs)
    try {
        val samplePage = pdf.startPage(0)
        val pageWidth = samplePage.info.pageWidth.toFloat()
        val pageHeight = samplePage.info.pageHeight.toFloat()
        val slices = computePrintPageSlices(bitmap.width, bitmap.height, pageWidth, pageHeight)

        slices.forEachIndexed { index, slice ->
            if (cancellationSignal?.isCanceled == true) {
                return false
            }
            val page = if (index == 0) samplePage else pdf.startPage(index)
            val srcRect = Rect(0, slice.srcTop, bitmap.width, slice.srcBottom)
            val destRect = RectF(
                slice.margin,
                slice.margin,
                slice.margin + slice.destWidth,
                slice.margin + slice.destHeight,
            )
            page.canvas.drawBitmap(bitmap, srcRect, destRect, null)
            pdf.finishPage(page)
        }

        if (slices.isEmpty()) {
            pdf.finishPage(samplePage)
        }

        FileOutputStream(destination.fileDescriptor).use { out ->
            pdf.writeTo(out)
        }
        return true
    } finally {
        pdf.close()
        bitmap.recycle()
    }
}
