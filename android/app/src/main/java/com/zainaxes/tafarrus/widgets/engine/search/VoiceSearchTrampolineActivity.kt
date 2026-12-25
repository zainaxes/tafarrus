package com.zainaxes.tafarrus.widgets.engine.search

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import com.zainaxes.tafarrus.widgets.core.routing.WidgetIntentFactory
import com.zainaxes.tafarrus.widgets.core.routing.WidgetRoute
import java.util.Locale

/**
 * Transparent trampoline Activity launched from the Search Bar widget's mic button.
 * 1. Verifies RECORD_AUDIO permission before starting recognition.
 * 2. Checks Speech Services availability via PackageManager (requires <queries> on API 30+).
 * 3. Uses RecognizerIntent.ACTION_RECOGNIZE_SPEECH first, with SpeechRecognizer fallback
 *    and full handling for all SpeechRecognizer error codes.
 * 4. Submits the recognized transcript directly to Taffarus Search results.
 */
class VoiceSearchTrampolineActivity : ComponentActivity() {
    companion object {
        const val ACTION_TRIGGER_VOICE = "com.zainaxes.tafarrus.ACTION_WIDGET_VOICE_SEARCH"
    }

    private var speechRecognizer: SpeechRecognizer? = null

    private val micPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) {
            beginRecognitionFlow()
        } else {
            Toast.makeText(
                this,
                "Microphone permission is needed for voice search",
                Toast.LENGTH_SHORT
            ).show()
            // Route cleanly into Search screen so user can grant permission or type
            openSearch(query = null, focus = true, voice = false)
        }
    }

    private val recognizerIntentLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        if (result.resultCode == Activity.RESULT_OK && result.data != null) {
            val matches = result.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)
            val spoken = matches?.firstOrNull()?.trim().orEmpty()
            if (spoken.isNotEmpty()) {
                openSearch(query = spoken, focus = false, voice = false)
                return@registerForActivityResult
            }
        }
        // Cancelled or empty — open focused Search cleanly instead of dropping the tap
        openSearch(query = null, focus = true, voice = false)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO)
            == PackageManager.PERMISSION_GRANTED
        ) {
            beginRecognitionFlow()
        } else {
            micPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
        }
    }

    private fun beginRecognitionFlow() {
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.getDefault())
            putExtra(RecognizerIntent.EXTRA_PROMPT, "Search Quran, Hadith, books...")
            putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
        }

        val canHandleIntent = packageManager.resolveActivity(intent, PackageManager.MATCH_DEFAULT_ONLY) != null
        if (canHandleIntent) {
            try {
                recognizerIntentLauncher.launch(intent)
                return
            } catch (_: Exception) {
                // Fall through to SpeechRecognizer fallback
            }
        }

        if (SpeechRecognizer.isRecognitionAvailable(this)) {
            startInlineSpeechRecognizer(intent)
            return
        }

        // Device lacks Google Speech Services / RecognitionService — fall back to in-app voice STT
        Toast.makeText(
            this,
            "Opening in-app voice search...",
            Toast.LENGTH_SHORT
        ).show()
        openSearch(query = null, focus = false, voice = true)
    }

    private fun startInlineSpeechRecognizer(intent: Intent) {
        try {
            val sr = SpeechRecognizer.createSpeechRecognizer(this)
            speechRecognizer = sr
            sr.setRecognitionListener(object : RecognitionListener {
                override fun onReadyForSpeech(params: Bundle?) {}
                override fun onBeginningOfSpeech() {}
                override fun onRmsChanged(rmsdB: Float) {}
                override fun onBufferReceived(buffer: ByteArray?) {}
                override fun onEndOfSpeech() {}

                override fun onError(error: Int) {
                    val message = when (error) {
                        SpeechRecognizer.ERROR_NO_MATCH -> "No speech recognized. Please try again."
                        SpeechRecognizer.ERROR_NETWORK,
                        SpeechRecognizer.ERROR_NETWORK_TIMEOUT -> "Network error during voice search."
                        SpeechRecognizer.ERROR_AUDIO -> "Audio recording error. Check microphone."
                        SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "Didn't hear anything. Please try again."
                        SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "Microphone permission required."
                        else -> "Voice search unavailable. Opening search..."
                    }
                    Toast.makeText(this@VoiceSearchTrampolineActivity, message, Toast.LENGTH_SHORT).show()
                    destroyRecognizer()
                    val routeToVoice = error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS
                    openSearch(query = null, focus = !routeToVoice, voice = routeToVoice)
                }

                override fun onResults(results: Bundle?) {
                    val matches = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                    val spoken = matches?.firstOrNull()?.trim().orEmpty()
                    destroyRecognizer()
                    if (spoken.isNotEmpty()) {
                        openSearch(query = spoken, focus = false, voice = false)
                    } else {
                        openSearch(query = null, focus = true, voice = false)
                    }
                }

                override fun onPartialResults(partialResults: Bundle?) {}
                override fun onEvent(eventType: Int, params: Bundle?) {}
            })
            sr.startListening(intent)
        } catch (_: Exception) {
            destroyRecognizer()
            openSearch(query = null, focus = false, voice = true)
        }
    }

    private fun openSearch(query: String?, focus: Boolean, voice: Boolean) {
        val route = WidgetRoute.Search(query = query, focus = focus, voice = voice)
        val launch = WidgetIntentFactory.createMainActivityIntent(this, route)
        startActivity(launch)
        finish()
        overridePendingTransition(0, 0)
    }

    private fun destroyRecognizer() {
        speechRecognizer?.let { sr ->
            runCatching { sr.destroy() }
        }
        speechRecognizer = null
    }

    override fun onDestroy() {
        destroyRecognizer()
        super.onDestroy()
    }
}
