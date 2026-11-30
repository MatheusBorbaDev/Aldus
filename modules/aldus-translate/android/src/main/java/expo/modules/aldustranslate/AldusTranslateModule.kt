package expo.modules.aldustranslate

import com.google.android.gms.tasks.Task
import com.google.mlkit.common.model.DownloadConditions
import com.google.mlkit.common.model.RemoteModelManager
import com.google.mlkit.nl.translate.TranslateLanguage
import com.google.mlkit.nl.translate.TranslateRemoteModel
import com.google.mlkit.nl.translate.Translation
import com.google.mlkit.nl.translate.Translator
import com.google.mlkit.nl.translate.TranslatorOptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

/**
 * On-device translation of the selected text (30/11/2026) with ML Kit: free, no key, and the text stays on the phone. Language models
 * are downloaded only by `download`, which the app calls after the reader agrees; `translate` refuses to run without them. English is
 * built into ML Kit. Never logs the text.
 */
class AldusTranslateModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("AldusTranslate")

    AsyncFunction("isReady") Coroutine { source: String, target: String -> isReady(source, target) }

    AsyncFunction("download") Coroutine { source: String, target: String ->
      withTranslator(source, target) { it.downloadModelIfNeeded(DownloadConditions.Builder().build()).awaitDone() }
      isReady(source, target)
    }

    AsyncFunction("translate") Coroutine { text: String, source: String, target: String ->
      if (text.length > MAX_CHARS) throw IllegalArgumentException("Trecho longo demais para traduzir.")
      if (!isReady(source, target)) throw IllegalStateException("O idioma ainda não foi baixado.")
      var result = ""
      withTranslator(source, target) { result = it.translate(text).awaitResult() }
      result
    }
  }

  private fun language(tag: String): String = when (tag) {
    "pt" -> TranslateLanguage.PORTUGUESE
    "en" -> TranslateLanguage.ENGLISH
    "es" -> TranslateLanguage.SPANISH
    else -> throw IllegalArgumentException("Idioma não disponível.")
  }

  private suspend fun isReady(source: String, target: String): Boolean {
    val manager = RemoteModelManager.getInstance()
    for (tag in listOf(language(source), language(target))) {
      if (tag == TranslateLanguage.ENGLISH) continue
      if (!manager.isModelDownloaded(TranslateRemoteModel.Builder(tag).build()).awaitResult()) return false
    }
    return true
  }

  private suspend fun withTranslator(source: String, target: String, block: suspend (Translator) -> Unit) {
    val translator = Translation.getClient(
      TranslatorOptions.Builder().setSourceLanguage(language(source)).setTargetLanguage(language(target)).build()
    )
    try {
      block(translator)
    } finally {
      translator.close()
    }
  }

  private suspend fun <T> Task<T>.awaitResult(): T = suspendCancellableCoroutine { continuation ->
    addOnSuccessListener { value -> if (continuation.isActive) continuation.resume(value) }
    addOnFailureListener { error -> if (continuation.isActive) continuation.resumeWithException(error) }
    addOnCanceledListener { if (continuation.isActive) continuation.cancel() }
  }

  // Task<Void> succeeds with null, which the non-null result above cannot carry.
  private suspend fun Task<Void>.awaitDone(): Unit = suspendCancellableCoroutine { continuation ->
    addOnSuccessListener { if (continuation.isActive) continuation.resume(Unit) }
    addOnFailureListener { error -> if (continuation.isActive) continuation.resumeWithException(error) }
    addOnCanceledListener { if (continuation.isActive) continuation.cancel() }
  }

  private companion object {
    const val MAX_CHARS = 300
  }
}
