package expo.modules.aldusfolders

import android.app.Activity
import android.content.ContentResolver
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.DocumentsContract
import android.provider.DocumentsContract.Document
import android.provider.OpenableColumns
import expo.modules.kotlin.activityresult.AppContextActivityResultContract
import expo.modules.kotlin.activityresult.AppContextActivityResultLauncher
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.io.FileOutputStream
import java.io.Serializable
import java.security.MessageDigest
import java.util.concurrent.ConcurrentHashMap

internal class FolderAccessException :
  CodedException("ERR_FOLDER_ACCESS", "O Aldus não tem mais acesso a esta pasta ou arquivo.", null)

internal class OperationCancelledException : CodedException("ERR_FOLDER_CANCELLED", "Operação cancelada.", null)

/** The request and the result must be serializable, so the URI travels as text. */
internal class FolderRequest : Serializable
internal data class FolderResult(val uri: String?) : Serializable

/** System folder picker. Only read access is asked for. */
internal class PickFolderContract : AppContextActivityResultContract<FolderRequest, FolderResult> {
  override fun createIntent(context: Context, input: FolderRequest): Intent =
    Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).addFlags(
      Intent.FLAG_GRANT_READ_URI_PERMISSION or
        Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION or
        Intent.FLAG_GRANT_PREFIX_URI_PERMISSION
    )

  override fun parseResult(input: FolderRequest, resultCode: Int, intent: Intent?): FolderResult =
    FolderResult(if (resultCode == Activity.RESULT_OK) intent?.data?.toString() else null)
}

/**
 * Folders chosen by the person in the Android system picker (30/11/2026): no broad storage permission. Only READ access is kept
 * after a restart. The search and the copy run off the JS thread and can be cancelled. Nothing is ever written to the folder;
 * names, paths and contents are never logged or sent.
 */
class AldusFoldersModule : Module() {
  private lateinit var picker: AppContextActivityResultLauncher<FolderRequest, FolderResult>
  private val cancelledOperations = ConcurrentHashMap.newKeySet<Int>()

  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.AppContextLost()
  private val resolver: ContentResolver
    get() = context.contentResolver

  override fun definition() = ModuleDefinition {
    Name("AldusFolders")

    RegisterActivityContracts {
      picker = registerForActivityResult(PickFolderContract())
    }

    AsyncFunction("pickFolder") Coroutine { ->
      val chosen = picker.launch(FolderRequest()).uri
      if (chosen == null) null else withContext(Dispatchers.IO) { keep(Uri.parse(chosen)) }
    }

    AsyncFunction("scanFolder") Coroutine { uri: String, suffixes: List<String>, operationId: Int ->
      withContext(Dispatchers.IO) {
        try {
          scan(Uri.parse(uri), suffixes.map { it.lowercase() }, operationId)
        } finally {
          cancelledOperations.remove(operationId)
        }
      }
    }

    AsyncFunction("copyFile") Coroutine { uri: String, destination: String, operationId: Int ->
      withContext(Dispatchers.IO) {
        try {
          copy(Uri.parse(uri), destination, operationId)
        } finally {
          cancelledOperations.remove(operationId)
        }
      }
    }

    AsyncFunction("describeFile") Coroutine { uri: String ->
      withContext(Dispatchers.IO) { describe(Uri.parse(uri)) }
    }

    AsyncFunction("releaseFolder") Coroutine { uri: String ->
      withContext(Dispatchers.IO) { release(Uri.parse(uri)) }
    }

    AsyncFunction("cancelOperation") { operationId: Int ->
      cancelledOperations.add(operationId)
    }
  }

  /** Name and type of a file received from another app ("Open with"). The content is not read; only content:// is accepted. */
  private fun describe(file: Uri): Map<String, String?> {
    if (file.scheme != ContentResolver.SCHEME_CONTENT) throw FolderAccessException()
    val type = try {
      resolver.getType(file)
    } catch (_: Exception) {
      null
    }
    val name = try {
      resolver.query(file, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use {
        if (it.moveToFirst() && !it.isNull(0)) it.getString(0) else null
      }
    } catch (_: Exception) {
      null
    }
    return mapOf("name" to name, "type" to type)
  }

  private fun check(operationId: Int) {
    if (cancelledOperations.contains(operationId)) throw OperationCancelledException()
  }

  private fun keep(tree: Uri): Map<String, Any> {
    try {
      resolver.takePersistableUriPermission(tree, Intent.FLAG_GRANT_READ_URI_PERMISSION)
    } catch (_: SecurityException) {
      throw FolderAccessException()
    }
    return mapOf("uri" to tree.toString(), "name" to folderName(tree))
  }

  private fun release(tree: Uri) {
    try {
      resolver.releasePersistableUriPermission(tree, Intent.FLAG_GRANT_READ_URI_PERMISSION)
    } catch (_: SecurityException) {
      // Already released by the system or by the person.
    }
  }

  private fun folderName(tree: Uri): String {
    val name = try {
      val root = DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree))
      resolver.query(root, arrayOf(Document.COLUMN_DISPLAY_NAME), null, null, null)?.use {
        if (it.moveToFirst()) it.getString(0) else null
      }
    } catch (_: Exception) {
      null
    }
    return name ?: "Pasta"
  }

  private class Folder(val id: String, val path: String, val depth: Int)

  private fun scan(tree: Uri, suffixes: List<String>, operationId: Int): Map<String, Any> {
    val rootId = try {
      DocumentsContract.getTreeDocumentId(tree)
    } catch (_: IllegalArgumentException) {
      throw FolderAccessException()
    }
    val files = ArrayList<Map<String, Any>>()
    val visited = hashSetOf(rootId)
    val pending = ArrayDeque<Folder>()
    pending.addLast(Folder(rootId, "", 0))
    var truncated = false
    var unreadable = 0
    var full = false
    while (pending.isNotEmpty() && !full) {
      check(operationId)
      val folder = pending.removeFirst()
      try {
        val children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, folder.id)
        val cursor = resolver.query(children, COLUMNS, null, null, null) ?: throw IllegalStateException("No answer")
        cursor.use {
          while (it.moveToNext()) {
            check(operationId)
            val id = it.getString(0) ?: continue
            val name = it.getString(1) ?: continue
            if (name.startsWith(".")) continue
            if (it.getString(2) == Document.MIME_TYPE_DIR) {
              if (folder.depth >= MAX_DEPTH || visited.size >= MAX_FOLDERS) {
                truncated = true
              } else if (visited.add(id)) {
                pending.addLast(Folder(id, if (folder.path.isEmpty()) name else folder.path + "/" + name, folder.depth + 1))
              }
              continue
            }
            val lower = name.lowercase()
            if (suffixes.none { suffix -> lower.endsWith(suffix) }) continue
            if (files.size >= MAX_FILES) {
              truncated = true
              full = true
              break
            }
            files.add(
              mapOf(
                "uri" to DocumentsContract.buildDocumentUriUsingTree(tree, id).toString(),
                "name" to name,
                "path" to folder.path,
                "size" to (if (it.isNull(3)) 0.0 else it.getLong(3).toDouble()),
                "modified" to (if (it.isNull(4)) 0.0 else it.getLong(4).toDouble())
              )
            )
          }
        }
      } catch (error: OperationCancelledException) {
        throw error
      } catch (_: Exception) {
        // The chosen folder itself was moved, deleted or lost access. A subfolder is only counted, and the search goes on.
        if (folder.depth == 0) throw FolderAccessException()
        unreadable++
      }
    }
    return mapOf("files" to files, "truncated" to truncated, "unreadable" to unreadable)
  }

  private fun copy(source: Uri, destination: String, operationId: Int): Map<String, Any> {
    if (source.scheme != ContentResolver.SCHEME_CONTENT) throw IllegalArgumentException("A cópia requer um arquivo escolhido.")
    val target = File(requireNotNull(Uri.parse(destination).path)).canonicalFile
    if (!target.path.startsWith(context.cacheDir.canonicalPath + File.separator)) throw IllegalArgumentException("Destino inválido.")
    var complete = false
    try {
      val input = try {
        resolver.openInputStream(source)
      } catch (_: SecurityException) {
        null
      } catch (_: java.io.FileNotFoundException) {
        null
      } ?: throw FolderAccessException()
      val digest = MessageDigest.getInstance("SHA-256")
      val buffer = ByteArray(1 shl 20)
      var size = 0L
      input.use {
        target.parentFile?.mkdirs()
        FileOutputStream(target).use { output ->
          while (true) {
            check(operationId)
            val read = it.read(buffer)
            if (read < 0) break
            output.write(buffer, 0, read)
            digest.update(buffer, 0, read)
            size += read
          }
        }
      }
      complete = true
      val hex = StringBuilder(64)
      for (byte in digest.digest()) {
        val value = byte.toInt() and 0xff
        hex.append(HEX[value ushr 4]).append(HEX[value and 0x0f])
      }
      return mapOf("hash" to hex.toString(), "size" to size.toDouble())
    } finally {
      if (!complete) target.delete()
    }
  }

  private companion object {
    const val MAX_FILES = 5000
    const val MAX_FOLDERS = 5000
    const val MAX_DEPTH = 24
    val HEX = "0123456789abcdef".toCharArray()
    val COLUMNS = arrayOf(
      Document.COLUMN_DOCUMENT_ID,
      Document.COLUMN_DISPLAY_NAME,
      Document.COLUMN_MIME_TYPE,
      Document.COLUMN_SIZE,
      Document.COLUMN_LAST_MODIFIED
    )
  }
}
