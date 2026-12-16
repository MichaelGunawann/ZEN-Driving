package com.zendriving.app

import android.app.NotificationManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.PendingIntent
import android.app.PictureInPictureParams
import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Color
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.MediaPlayer
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.provider.Settings
import android.speech.RecognizerIntent
import android.util.Rational
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.BaseActivityEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.io.File
import java.io.FileOutputStream

class ZenDndModule(private val reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {
  override fun getName(): String = "ZenDnd"

  companion object {
    @Volatile
    var autoPictureInPictureEnabled: Boolean = false
    @Volatile
    var suppressAutoPictureInPictureUntil: Long = 0L

    fun suppressAutoPictureInPicture(durationMs: Long) {
      suppressAutoPictureInPictureUntil = System.currentTimeMillis() + durationMs
    }

    fun canAutoEnterPictureInPicture(activity: Activity): Boolean {
      if (!autoPictureInPictureEnabled) return false
      if (System.currentTimeMillis() < suppressAutoPictureInPictureUntil) return false
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && activity.isInPictureInPictureMode) return false
      return true
    }

    fun onPictureInPictureModeChanged(isInPictureInPictureMode: Boolean) {
      if (!isInPictureInPictureMode) {
        autoPictureInPictureEnabled = false
        suppressAutoPictureInPicture(5000L)
      }
    }

    fun enterPictureInPicture(activity: Activity): Boolean {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return false
      return try {
        val params = PictureInPictureParams.Builder()
          .setAspectRatio(Rational(16, 9))
          .build()
        activity.enterPictureInPictureMode(params)
      } catch (_: Exception) {
        false
      }
    }
  }

  private var alertPlayer: MediaPlayer? = null
  private val alertHandler = Handler(Looper.getMainLooper())
  private var alertVolume = 1.0f
  private val maxAlertVolume = 1.0f
  private val focusChannelId = "zen_family_focus"
  private val maintenanceChannelId = "zen_vehicle_maintenance"
  private val newsChannelId = "zen_news_updates"
  private val imagePickerRequestCode = 260527
  private val imageCaptureRequestCode = 260529
  private val speechRequestCode = 260531
  private var imagePickerPromise: Promise? = null
  private var imageCapturePromise: Promise? = null
  private var speechPromise: Promise? = null
  private var previousAlarmVolume: Int? = null

  private val activityEventListener: ActivityEventListener = object : BaseActivityEventListener() {
    override fun onActivityResult(activity: Activity?, requestCode: Int, resultCode: Int, data: Intent?) {
      if (requestCode == imagePickerRequestCode) {
        val promise = imagePickerPromise ?: return
        imagePickerPromise = null
        if (resultCode != Activity.RESULT_OK || data?.data == null) {
          promise.resolve(null)
          return
        }
        try {
          val uri = data.data ?: throw IllegalStateException("No image uri")
          promise.resolve(copyPickedImage(uri))
        } catch (e: Exception) {
          promise.reject("PROFILE_IMAGE_COPY_FAILED", e)
        }
        return
      }

      if (requestCode == imageCaptureRequestCode) {
        val promise = imageCapturePromise ?: return
        imageCapturePromise = null
        if (resultCode != Activity.RESULT_OK) {
          promise.resolve(null)
          return
        }
        try {
          val bitmap = data?.extras?.get("data") as? Bitmap
            ?: throw IllegalStateException("No camera image")
          promise.resolve(saveBitmapImage(bitmap))
        } catch (e: Exception) {
          promise.reject("PROFILE_IMAGE_CAPTURE_FAILED", e)
        }
        return
      }

      if (requestCode == speechRequestCode) {
        val promise = speechPromise ?: return
        speechPromise = null
        if (resultCode != Activity.RESULT_OK) {
          promise.resolve(null)
          return
        }
        val results = data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)
        promise.resolve(results?.firstOrNull())
      }
    }
  }

  init {
    reactContext.addActivityEventListener(activityEventListener)
  }

  private val volumeRamp = object : Runnable {
    override fun run() {
      val player = alertPlayer ?: return
      alertVolume = (alertVolume + 0.04f).coerceAtMost(maxAlertVolume)
      player.setVolume(alertVolume, alertVolume)
      if (alertVolume < maxAlertVolume) {
        alertHandler.postDelayed(this, 1400)
      }
    }
  }

  private fun manager(): NotificationManager =
    reactContext.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

  @ReactMethod
  fun hasPolicyAccess(promise: Promise) {
    promise.resolve(manager().isNotificationPolicyAccessGranted)
  }

  @ReactMethod
  fun openPolicyAccessSettings() {
    val intent = Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS).apply {
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }
    reactContext.startActivity(intent)
  }

  @ReactMethod
  fun setDndEnabled(enabled: Boolean, promise: Promise) {
    val notificationManager = manager()
    if (!notificationManager.isNotificationPolicyAccessGranted) {
      promise.resolve(false)
      return
    }

    notificationManager.setInterruptionFilter(
      if (enabled) NotificationManager.INTERRUPTION_FILTER_NONE
      else NotificationManager.INTERRUPTION_FILTER_ALL
    )
    promise.resolve(true)
  }

  @ReactMethod
  fun playSafetyAlert(promise: Promise) {
    try {
      playSafetyAlertInternal(loop = true, resourceId = R.raw.safety_alert)
      promise.resolve(alertPlayer != null)
    } catch (e: Exception) {
      stopSafetyAlertInternal()
      promise.reject("SAFETY_ALERT_PLAY_FAILED", e)
    }
  }

  @ReactMethod
  fun playSafetyAlertOnce(promise: Promise) {
    try {
      playSafetyAlertInternal(loop = false, resourceId = R.raw.safety_alert)
      promise.resolve(alertPlayer != null)
    } catch (e: Exception) {
      stopSafetyAlertInternal()
      promise.reject("SAFETY_ALERT_PLAY_ONCE_FAILED", e)
    }
  }

  @ReactMethod
  fun playDrivingVoiceAlert(type: String, language: String, loop: Boolean, promise: Promise) {
    try {
      playSafetyAlertInternal(loop = loop, resourceId = drivingVoiceResource(type, language))
      promise.resolve(alertPlayer != null)
    } catch (e: Exception) {
      stopSafetyAlertInternal()
      promise.reject("DRIVING_VOICE_ALERT_PLAY_FAILED", e)
    }
  }

  @ReactMethod
  fun stopSafetyAlert(promise: Promise) {
    stopSafetyAlertInternal()
    promise.resolve(true)
  }

  @ReactMethod
  fun enterPictureInPicture(promise: Promise) {
    val activity = currentActivity
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || activity == null) {
      promise.resolve(false)
      return
    }

    promise.resolve(enterPictureInPicture(activity))
  }

  @ReactMethod
  fun setAutoPictureInPicture(enabled: Boolean, promise: Promise) {
    autoPictureInPictureEnabled = enabled
    promise.resolve(true)
  }

  @ReactMethod
  fun suppressAutoPictureInPicture(durationMs: Double, promise: Promise) {
    ZenDndModule.suppressAutoPictureInPicture(durationMs.toLong())
    promise.resolve(true)
  }

  @ReactMethod
  fun pickProfileImage(promise: Promise) {
    val activity = currentActivity
    if (activity == null) {
      promise.resolve(null)
      return
    }
    if (imagePickerPromise != null) {
      promise.reject("IMAGE_PICKER_BUSY", "Image picker is already open")
      return
    }
    imagePickerPromise = promise
    try {
      val intent = Intent(Intent.ACTION_GET_CONTENT).apply {
        type = "image/*"
        addCategory(Intent.CATEGORY_OPENABLE)
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      }
      activity.startActivityForResult(Intent.createChooser(intent, "Choose profile photo"), imagePickerRequestCode)
    } catch (e: Exception) {
      imagePickerPromise = null
      promise.reject("PROFILE_IMAGE_PICK_FAILED", e)
    }
  }

  @ReactMethod
  fun takeProfilePhoto(promise: Promise) {
    val activity = currentActivity
    if (activity == null) {
      promise.resolve(null)
      return
    }
    if (imageCapturePromise != null) {
      promise.reject("IMAGE_CAPTURE_BUSY", "Camera is already open")
      return
    }
    imageCapturePromise = promise
    try {
      val intent = Intent(MediaStore.ACTION_IMAGE_CAPTURE)
      activity.startActivityForResult(intent, imageCaptureRequestCode)
    } catch (e: Exception) {
      imageCapturePromise = null
      promise.reject("PROFILE_IMAGE_CAPTURE_OPEN_FAILED", e)
    }
  }

  @ReactMethod
  fun startSpeechRecognition(language: String, promise: Promise) {
    val activity = currentActivity
    if (activity == null) {
      promise.resolve(null)
      return
    }
    if (speechPromise != null) {
      promise.reject("SPEECH_RECOGNIZER_BUSY", "Speech recognizer is already open")
      return
    }
    speechPromise = promise
    try {
      val prompt = if (language.lowercase().startsWith("id")) "Cari tujuan" else "Search destination"
      val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
        putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
        putExtra(RecognizerIntent.EXTRA_LANGUAGE, language)
        putExtra(RecognizerIntent.EXTRA_PROMPT, prompt)
      }
      activity.startActivityForResult(intent, speechRequestCode)
    } catch (e: Exception) {
      speechPromise = null
      promise.reject("SPEECH_RECOGNIZER_OPEN_FAILED", e)
    }
  }

  @ReactMethod
  fun copyText(text: String, promise: Promise) {
    try {
      val clipboard = reactContext.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
      clipboard.setPrimaryClip(ClipData.newPlainText("ZEN Driving", text))
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("COPY_TEXT_FAILED", e)
    }
  }

  @ReactMethod
  fun showFamilyDrivingReminder(language: String, promise: Promise) {
    try {
      val title = if (language == "id") "Keluarga" else "Family"
      val message = if (language == "id")
        "Kami menunggu Anda di rumah. Tolong jangan gunakan HP saat berkendara."
      else
        "We are waiting for you at home. Please don't use your phone while driving."

      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        val channel = NotificationChannel(
          focusChannelId,
          "ZEN Focus",
          NotificationManager.IMPORTANCE_HIGH
        ).apply {
          description = "Driving focus reminders"
          enableVibration(true)
          lightColor = Color.rgb(15, 118, 110)
        }
        manager().createNotificationChannel(channel)
      }

      val intent = Intent(reactContext, MainActivity::class.java).apply {
        flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
      }
      val pendingIntent = PendingIntent.getActivity(
        reactContext,
        260526,
        intent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )

      val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        Notification.Builder(reactContext, focusChannelId)
      } else {
        @Suppress("DEPRECATION")
        Notification.Builder(reactContext)
      }

      val notification = builder
        .setSmallIcon(R.mipmap.ic_launcher)
        .setContentTitle(title)
        .setContentText(message)
        .setStyle(Notification.BigTextStyle().bigText(message))
        .setContentIntent(pendingIntent)
        .setAutoCancel(true)
        .setCategory(Notification.CATEGORY_REMINDER)
        .setVisibility(Notification.VISIBILITY_PUBLIC)
        .setPriority(Notification.PRIORITY_HIGH)
        .build()

      manager().notify(260526, notification)
      promise.resolve(true)
    } catch (_: SecurityException) {
      promise.resolve(false)
    } catch (e: Exception) {
      promise.reject("FAMILY_REMINDER_FAILED", e)
    }
  }

  @ReactMethod
  fun showVehicleMaintenanceReminder(language: String, vehicleName: String, detail: String, promise: Promise) {
    try {
      val title = if (language == "id") "Perawatan kendaraan" else "Vehicle maintenance"
      val message = if (language == "id")
        "$vehicleName perlu perhatian: $detail"
      else
        "$vehicleName needs attention: $detail"

      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        val channel = NotificationChannel(
          maintenanceChannelId,
          "ZEN Vehicle",
          NotificationManager.IMPORTANCE_HIGH
        ).apply {
          description = "Vehicle maintenance reminders"
          enableVibration(true)
          lightColor = Color.rgb(245, 158, 11)
        }
        manager().createNotificationChannel(channel)
      }

      val intent = Intent(reactContext, MainActivity::class.java).apply {
        flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
      }
      val pendingIntent = PendingIntent.getActivity(
        reactContext,
        260528,
        intent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )

      val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        Notification.Builder(reactContext, maintenanceChannelId)
      } else {
        @Suppress("DEPRECATION")
        Notification.Builder(reactContext)
      }

      val notification = builder
        .setSmallIcon(R.mipmap.ic_launcher)
        .setContentTitle(title)
        .setContentText(message)
        .setStyle(Notification.BigTextStyle().bigText(message))
        .setContentIntent(pendingIntent)
        .setAutoCancel(true)
        .setCategory(Notification.CATEGORY_REMINDER)
        .setVisibility(Notification.VISIBILITY_PUBLIC)
        .setPriority(Notification.PRIORITY_HIGH)
        .build()

      manager().notify(260528, notification)
      promise.resolve(true)
    } catch (_: SecurityException) {
      promise.resolve(false)
    } catch (e: Exception) {
      promise.reject("VEHICLE_MAINTENANCE_REMINDER_FAILED", e)
    }
  }

  @ReactMethod
  fun showNewsUpdateNotification(language: String, title: String, detail: String, promise: Promise) {
    try {
      val notificationTitle = if (language == "id") "Berita terbaru" else "Latest news"
      val message = if (detail.isNotBlank()) "$title - $detail" else title

      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        val channel = NotificationChannel(
          newsChannelId,
          "ZEN News",
          NotificationManager.IMPORTANCE_DEFAULT
        ).apply {
          description = "Toll-road and vehicle-care news updates"
          enableVibration(true)
          lightColor = Color.rgb(37, 99, 235)
        }
        manager().createNotificationChannel(channel)
      }

      val intent = Intent(reactContext, MainActivity::class.java).apply {
        flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
      }
      val pendingIntent = PendingIntent.getActivity(
        reactContext,
        260529,
        intent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )

      val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        Notification.Builder(reactContext, newsChannelId)
      } else {
        @Suppress("DEPRECATION")
        Notification.Builder(reactContext)
      }

      val notification = builder
        .setSmallIcon(R.mipmap.ic_launcher)
        .setContentTitle(notificationTitle)
        .setContentText(message)
        .setStyle(Notification.BigTextStyle().bigText(message))
        .setContentIntent(pendingIntent)
        .setAutoCancel(true)
        .setCategory(Notification.CATEGORY_STATUS)
        .setVisibility(Notification.VISIBILITY_PUBLIC)
        .setPriority(Notification.PRIORITY_DEFAULT)
        .build()

      manager().notify(260529 + kotlin.math.abs(title.hashCode() % 97), notification)
      promise.resolve(true)
    } catch (_: SecurityException) {
      promise.resolve(false)
    } catch (e: Exception) {
      promise.reject("NEWS_UPDATE_NOTIFICATION_FAILED", e)
    }
  }

  private fun stopSafetyAlertInternal() {
    alertHandler.removeCallbacks(volumeRamp)
    alertPlayer?.let { player ->
      try {
        if (player.isPlaying) player.stop()
      } catch (_: Exception) {}
      try {
        player.release()
      } catch (_: Exception) {}
    }
    alertPlayer = null
    previousAlarmVolume?.let { volume ->
      try {
        val audioManager = reactContext.getSystemService(Context.AUDIO_SERVICE) as AudioManager
        audioManager.setStreamVolume(AudioManager.STREAM_ALARM, volume, 0)
        @Suppress("DEPRECATION")
        audioManager.abandonAudioFocus(null)
      } catch (_: Exception) {}
    }
    previousAlarmVolume = null
  }

  private fun drivingVoiceResource(type: String, language: String): Int {
    val isIndonesian = language.lowercase().startsWith("id")
    val isAggressive = type.lowercase() == "aggressive"
    return when {
      isIndonesian && isAggressive -> R.raw.aggressive_id
      isIndonesian -> R.raw.overspeed_id
      isAggressive -> R.raw.aggressive_en
      else -> R.raw.overspeed_en
    }
  }

  private fun playSafetyAlertInternal(loop: Boolean, resourceId: Int) {
    stopSafetyAlertInternal()
    alertVolume = 1.0f
    val audioManager = reactContext.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    previousAlarmVolume = audioManager.getStreamVolume(AudioManager.STREAM_ALARM)
    val maxAlarmVolume = audioManager.getStreamMaxVolume(AudioManager.STREAM_ALARM)
    @Suppress("DEPRECATION")
    audioManager.requestAudioFocus(null, AudioManager.STREAM_ALARM, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
    audioManager.setStreamVolume(AudioManager.STREAM_ALARM, maxAlarmVolume, 0)

    val descriptor = reactContext.resources.openRawResourceFd(resourceId)
    alertPlayer = MediaPlayer().apply {
      setAudioAttributes(
        AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_ALARM)
          .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
          .build()
      )
      setDataSource(descriptor.fileDescriptor, descriptor.startOffset, descriptor.length)
      descriptor.close()
      isLooping = loop
      setVolume(alertVolume, alertVolume)
      setOnCompletionListener {
        if (!loop) stopSafetyAlertInternal()
      }
      prepare()
      start()
    }

    if (loop) {
      alertHandler.postDelayed(volumeRamp, 1400)
    }
  }

  private fun copyPickedImage(uri: Uri): String {
    val input = reactContext.contentResolver.openInputStream(uri)
      ?: throw IllegalStateException("Cannot open selected image")
    val file = File(reactContext.filesDir, "zen_profile_${System.currentTimeMillis()}.jpg")
    input.use { source ->
      FileOutputStream(file).use { target ->
        source.copyTo(target)
      }
    }
    return Uri.fromFile(file).toString()
  }

  private fun saveBitmapImage(bitmap: Bitmap): String {
    val file = File(reactContext.filesDir, "zen_profile_${System.currentTimeMillis()}.jpg")
    FileOutputStream(file).use { target ->
      bitmap.compress(Bitmap.CompressFormat.JPEG, 92, target)
    }
    return Uri.fromFile(file).toString()
  }
}
