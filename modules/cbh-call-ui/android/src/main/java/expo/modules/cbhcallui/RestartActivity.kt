package expo.modules.cbhcallui

import android.app.Activity
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.Process

/**
 * Runs in a dedicated `:restart` process so the app can kill its main process
 * cleanly and launch a fresh task from the foreground without being blocked by
 * Android 10+ Background Activity Launch (BAL) restrictions or AlarmManager.
 */
class RestartActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    disableTransition()

    val mainPid = intent?.getIntExtra(EXTRA_MAIN_PID, -1) ?: -1
    val relaunchIntent = extractRestartIntent() ?: defaultLaunchIntent()

    // Kill the old process while this translucent helper activity holds the foreground.
    if (mainPid > 0 && mainPid != Process.myPid()) {
      try {
        Process.killProcess(mainPid)
      } catch (_: Throwable) {
      }
    }

    // Brief pause lets the OS reap the old process and release SQLite/MMKV locks
    // before the fresh process starts and loads the new OTA bundle.
    Handler(Looper.getMainLooper()).postDelayed({
      try {
        if (relaunchIntent != null) {
          relaunchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)
          startActivity(relaunchIntent)
        }
      } catch (_: Throwable) {
      } finally {
        finish()
        disableTransition()
        Process.killProcess(Process.myPid())
      }
    }, 150L)
  }

  private fun extractRestartIntent(): Intent? {
    val incoming = intent ?: return null
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      incoming.getParcelableExtra(EXTRA_RESTART_INTENT, Intent::class.java)
    } else {
      @Suppress("DEPRECATION")
      incoming.getParcelableExtra(EXTRA_RESTART_INTENT)
    }
  }

  private fun defaultLaunchIntent(): Intent? {
    val launch = packageManager.getLaunchIntentForPackage(packageName) ?: return null
    val component = launch.component ?: return launch
    return Intent.makeRestartActivityTask(component)
  }

  private fun disableTransition() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
      overrideActivityTransition(OVERRIDE_TRANSITION_OPEN, 0, 0)
      overrideActivityTransition(OVERRIDE_TRANSITION_CLOSE, 0, 0)
    } else {
      @Suppress("DEPRECATION")
      overridePendingTransition(0, 0)
    }
  }

  companion object {
    const val EXTRA_RESTART_INTENT = "cbh_restart_intent"
    const val EXTRA_MAIN_PID = "cbh_main_pid"
  }
}
