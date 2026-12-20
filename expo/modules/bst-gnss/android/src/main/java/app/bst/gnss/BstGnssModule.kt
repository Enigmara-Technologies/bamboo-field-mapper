package app.bst.gnss

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.location.GnssStatus
import android.location.LocationManager
import android.os.Handler
import android.os.Looper
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Reports how many positioning satellites the phone sees and how many it is using for its position. */
class BstGnssModule : Module() {
  private var callback: GnssStatus.Callback? = null

  override fun definition() = ModuleDefinition {
    Name("BstGnss")

    Events("onSatellites")

    // True once the phone is reporting satellites. False without the location permission or a satellite receiver.
    Function("start") {
      startListening()
    }

    Function("stop") {
      stopListening()
    }

    OnDestroy {
      stopListening()
    }
  }

  private fun locationManager(): LocationManager? {
    val context = appContext.reactContext ?: return null
    return context.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
  }

  @SuppressLint("MissingPermission")
  private fun startListening(): Boolean {
    if (callback != null) return true
    val context = appContext.reactContext ?: return false
    if (context.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
      return false
    }
    val manager = locationManager() ?: return false
    val next = object : GnssStatus.Callback() {
      override fun onSatelliteStatusChanged(status: GnssStatus) {
        var used = 0
        for (i in 0 until status.satelliteCount) {
          if (status.usedInFix(i)) used += 1
        }
        sendEvent("onSatellites", mapOf("used" to used, "visible" to status.satelliteCount))
      }
    }
    return try {
      val registered = manager.registerGnssStatusCallback(next, Handler(Looper.getMainLooper()))
      if (registered) callback = next
      registered
    } catch (e: Exception) {
      false
    }
  }

  private fun stopListening(): Boolean {
    val current = callback ?: return false
    callback = null
    return try {
      locationManager()?.unregisterGnssStatusCallback(current)
      true
    } catch (e: Exception) {
      false
    }
  }
}
