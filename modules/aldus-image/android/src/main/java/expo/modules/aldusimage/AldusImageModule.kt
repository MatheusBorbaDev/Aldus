package expo.modules.aldusimage

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.util.Base64
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import kotlin.math.max

/**
 * Converts one comic page that PDF cannot hold (WebP, GIF, BMP, AVIF) to JPEG with the Android decoders, off the JS thread
 * (30/11/2026). Transparent areas become white, like paper. Nothing is written to disk, sent or logged.
 */
class AldusImageModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("AldusImage")

    AsyncFunction("toJpeg") Coroutine { base64: String ->
      withContext(Dispatchers.Default) { toJpeg(base64) }
    }
  }

  private fun toJpeg(base64: String): String {
    val data = Base64.decode(base64, Base64.DEFAULT)
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(data, 0, data.size, bounds)
    if (bounds.outWidth <= 0 || bounds.outHeight <= 0) throw IllegalArgumentException("Imagem inválida.")
    // Very large scans are halved until they fit: a full decode could exhaust the memory of the phone.
    var sample = 1
    while (max(bounds.outWidth, bounds.outHeight) / sample > MAX_SIDE) sample *= 2
    val source = BitmapFactory.decodeByteArray(data, 0, data.size, BitmapFactory.Options().apply { inSampleSize = sample })
      ?: throw IllegalArgumentException("Imagem inválida.")
    var flat: Bitmap? = null
    try {
      flat = Bitmap.createBitmap(source.width, source.height, Bitmap.Config.ARGB_8888)
      Canvas(flat).apply {
        drawColor(Color.WHITE)
        drawBitmap(source, 0f, 0f, null)
      }
      val output = ByteArrayOutputStream()
      if (!flat.compress(Bitmap.CompressFormat.JPEG, QUALITY, output)) throw IllegalStateException("Falha ao converter a imagem.")
      return Base64.encodeToString(output.toByteArray(), Base64.NO_WRAP)
    } finally {
      source.recycle()
      flat?.recycle()
    }
  }

  private companion object {
    const val MAX_SIDE = 4096
    const val QUALITY = 90
  }
}
