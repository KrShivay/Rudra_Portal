package dev.rd.kit.camera

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.media.ExifInterface
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * Handles app-private session storage (`filesDir/rd-kit/<session>/`),
 * EXIF orientation normalization, EXIF GPS stripping (unless stamped),
 * downscaling, compression, rotation, and cleanup.
 */
object ImageProcessor {

    fun sessionDir(context: Context, sessionId: String): File =
        File(File(context.applicationContext.filesDir, "rd-kit"), sessionId).apply { mkdirs() }

    fun newSessionFile(context: Context, sessionId: String, index: Int): File =
        File(sessionDir(context, sessionId), "capture_${index}_${System.currentTimeMillis()}.jpg")

    fun deleteSessionFiles(context: Context, sessionId: String) {
        val dir = File(File(context.applicationContext.filesDir, "rd-kit"), sessionId)
        if (dir.exists()) dir.deleteRecursively()
    }

    fun processImage(
        sourceFile: File,
        targetFile: File,
        compression: CompressionConfig,
        stamp: LocationStamp? = null,
        extraRotationDegrees: Int = 0,
    ): CapturedFile {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(sourceFile.absolutePath, bounds)
        val maxDim = compression.maxDimension.coerceAtLeast(256)
        val sampleSize = computeInSampleSize(bounds.outWidth, bounds.outHeight, maxDim)

        val decodeOpts = BitmapFactory.Options().apply { inSampleSize = sampleSize }
        var bitmap = BitmapFactory.decodeFile(sourceFile.absolutePath, decodeOpts)
            ?: throw IllegalStateException("Unable to decode captured image")

        val exifRotation = readExifRotation(sourceFile)
        val totalRotation = (exifRotation + extraRotationDegrees) % 360
        if (totalRotation != 0) {
            val matrix = Matrix().apply { postRotate(totalRotation.toFloat()) }
            val rotated = Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, bitmap.height, matrix, true)
            if (rotated != bitmap) bitmap.recycle()
            bitmap = rotated
        }

        val scale = max(bitmap.width, bitmap.height).let { largest ->
            if (largest > maxDim) maxDim.toFloat() / largest.toFloat() else 1f
        }
        if (scale < 1f) {
            val w = (bitmap.width * scale).roundToInt().coerceAtLeast(1)
            val h = (bitmap.height * scale).roundToInt().coerceAtLeast(1)
            val scaled = Bitmap.createScaledBitmap(bitmap, w, h, true)
            if (scaled != bitmap) bitmap.recycle()
            bitmap = scaled
        }

        if (stamp != null) {
            bitmap = drawWatermark(bitmap, stamp)
        }

        targetFile.parentFile?.mkdirs()
        var quality = compression.quality.coerceIn(20, 95)
        var bytes: ByteArray
        do {
            val out = ByteArrayOutputStream()
            bitmap.compress(Bitmap.CompressFormat.JPEG, quality, out)
            bytes = out.toByteArray()
            quality -= 10
        } while (bytes.size > compression.maxBytes && quality >= 30)

        FileOutputStream(targetFile).use { it.write(bytes) }
        stripGpsAndNormalizeExif(targetFile, keepGps = stamp != null, stamp = stamp)

        val finalW = bitmap.width
        val finalH = bitmap.height
        bitmap.recycle()

        return CapturedFile(
            path = targetFile.absolutePath,
            mimeType = "image/jpeg",
            sizeBytes = targetFile.length(),
            width = finalW,
            height = finalH,
        )
    }

    private fun computeInSampleSize(width: Int, height: Int, maxDim: Int): Int {
        var inSampleSize = 1
        if (width <= 0 || height <= 0) return 1
        var halfW = width / 2
        var halfH = height / 2
        while ((halfW / inSampleSize) >= maxDim && (halfH / inSampleSize) >= maxDim) {
            inSampleSize *= 2
        }
        return inSampleSize
    }

    private fun readExifRotation(file: File): Int = runCatching {
        val exif = ExifInterface(file.absolutePath)
        when (exif.getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)) {
            ExifInterface.ORIENTATION_ROTATE_90 -> 90
            ExifInterface.ORIENTATION_ROTATE_180 -> 180
            ExifInterface.ORIENTATION_ROTATE_270 -> 270
            else -> 0
        }
    }.getOrDefault(0)

    private fun stripGpsAndNormalizeExif(file: File, keepGps: Boolean, stamp: LocationStamp?) {
        runCatching {
            val exif = ExifInterface(file.absolutePath)
            exif.setAttribute(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL.toString())
            if (!keepGps) {
                exif.setAttribute(ExifInterface.TAG_GPS_LATITUDE, null)
                exif.setAttribute(ExifInterface.TAG_GPS_LATITUDE_REF, null)
                exif.setAttribute(ExifInterface.TAG_GPS_LONGITUDE, null)
                exif.setAttribute(ExifInterface.TAG_GPS_LONGITUDE_REF, null)
                exif.setAttribute(ExifInterface.TAG_GPS_TIMESTAMP, null)
                exif.setAttribute(ExifInterface.TAG_GPS_DATESTAMP, null)
            } else if (stamp?.lat != null && stamp.lon != null) {
                exif.setAttribute(ExifInterface.TAG_GPS_LATITUDE, toExifDms(stamp.lat))
                exif.setAttribute(ExifInterface.TAG_GPS_LATITUDE_REF, if (stamp.lat >= 0) "N" else "S")
                exif.setAttribute(ExifInterface.TAG_GPS_LONGITUDE, toExifDms(stamp.lon))
                exif.setAttribute(ExifInterface.TAG_GPS_LONGITUDE_REF, if (stamp.lon >= 0) "E" else "W")
            }
            exif.saveAttributes()
        }
    }

    private fun toExifDms(coord: Double): String {
        val absVal = kotlin.math.abs(coord)
        val deg = absVal.toInt()
        val minFloat = (absVal - deg) * 60.0
        val min = minFloat.toInt()
        val sec = ((minFloat - min) * 60.0 * 1000.0).roundToInt()
        return "$deg/1,$min/1,$sec/1000"
    }

    private fun drawWatermark(source: Bitmap, stamp: LocationStamp): Bitmap {
        val mutable = source.copy(Bitmap.Config.ARGB_8888, true)
        if (mutable != source) source.recycle()
        val canvas = Canvas(mutable)
        val barHeight = (mutable.height * 0.08f).coerceAtLeast(48f)
        val bgPaint = Paint().apply { color = Color.argb(170, 0, 0, 0) }
        canvas.drawRect(0f, mutable.height - barHeight, mutable.width.toFloat(), mutable.height.toFloat(), bgPaint)

        val textPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.WHITE
            textSize = (barHeight * 0.36f).coerceIn(18f, 36f)
        }
        val label = listOfNotNull(stamp.text, stamp.timestampIso).joinToString(" • ")
        canvas.drawText(label, 16f, mutable.height - (barHeight * 0.35f), textPaint)
        return mutable
    }
}
