package expo.modules.aldusexport

import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.DocumentsContract
import expo.modules.kotlin.activityresult.AppContextActivityResultContract
import expo.modules.kotlin.activityresult.AppContextActivityResultLauncher
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.io.Serializable

internal data class SaveRequest(val name: String, val mimeType: String) : Serializable
internal data class SaveResult(val uri: String?) : Serializable

/** System "save as" screen: the person chooses the place and the name. No storage permission. */
internal class CreateDocumentContract : AppContextActivityResultContract<SaveRequest, SaveResult> {
  override fun createIntent(context: Context, input: SaveRequest): Intent =
    Intent(Intent.ACTION_CREATE_DOCUMENT)
      .addCategory(Intent.CATEGORY_OPENABLE)
      .setType(input.mimeType)
      .putExtra(Intent.EXTRA_TITLE, input.name)

  override fun parseResult(input: SaveRequest, resultCode: Int, intent: Intent?): SaveResult =
    SaveResult(if (resultCode == Activity.RESULT_OK) intent?.data?.toString() else null)
}

/**
 * Saves a file the app prepared (highlights and notes, 30/11/2026) where the person chooses, and copies text. Only that one document
 * is written, and no lasting access is kept. Names and contents are never logged or sent.
 */
class AldusExportModule : Module() {
  private lateinit var creator: AppContextActivityResultLauncher<SaveRequest, SaveResult>

  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.AppContextLost()

  override fun definition() = ModuleDefinition {
    Name("AldusExport")

    RegisterActivityContracts {
      creator = registerForActivityResult(CreateDocumentContract())
    }

    AsyncFunction("saveFile") Coroutine { source: String, name: String, mimeType: String ->
      val file = cachedFile(source)
      val chosen = creator.launch(SaveRequest(name, mimeType)).uri
      if (chosen == null) {
        false
      } else {
        withContext(Dispatchers.IO) { write(file, Uri.parse(chosen)) }
        true
      }
    }

    AsyncFunction("copyText") Coroutine { label: String, text: String ->
      withContext(Dispatchers.Main) {
        val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        clipboard.setPrimaryClip(ClipData.newPlainText(label, text))
      }
    }
  }

  /** Only a file that the app itself prepared in its cache can be saved. */
  private fun cachedFile(source: String): File {
    val file = File(requireNotNull(Uri.parse(source).path)).canonicalFile
    if (!file.path.startsWith(context.cacheDir.canonicalPath + File.separator) || !file.isFile) {
      throw IllegalArgumentException("Arquivo inválido.")
    }
    return file
  }

  private fun write(file: File, target: Uri) {
    var complete = false
    try {
      val output = context.contentResolver.openOutputStream(target, "wt") ?: throw IllegalStateException("Não foi possível gravar o arquivo.")
      output.use { stream ->
        file.inputStream().use { it.copyTo(stream) }
        stream.flush()
      }
      complete = true
    } finally {
      // Never leave half a file that looks complete.
      if (!complete) {
        try {
          DocumentsContract.deleteDocument(context.contentResolver, target)
        } catch (_: Exception) {
          // The place does not allow removing it.
        }
      }
    }
  }
}
