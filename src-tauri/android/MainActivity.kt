package io.github.nasus20202.keebswiper

import android.os.Bundle
import android.view.KeyEvent
import androidx.activity.enableEdgeToEdge

class MainActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
  }

  override fun dispatchKeyEvent(event: KeyEvent): Boolean {
    if (event.keyCode != KeyEvent.KEYCODE_BACK) return super.dispatchKeyEvent(event)
    when (event.action) {
      KeyEvent.ACTION_DOWN -> return true
      KeyEvent.ACTION_UP -> {
        if (!event.isCanceled) onBackPressedDispatcher.onBackPressed()
        return true
      }
      else -> return super.dispatchKeyEvent(event)
    }
  }
}
