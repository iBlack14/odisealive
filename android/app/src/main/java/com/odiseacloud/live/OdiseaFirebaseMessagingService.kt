package com.odiseacloud.live

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

class OdiseaFirebaseMessagingService : FirebaseMessagingService() {

    override fun onMessageReceived(message: RemoteMessage) {
        val roomCode = message.data["roomCode"] ?: ""
        val title = message.notification?.title ?: "Invitación a Odisea Live"
        val body = message.notification?.body ?: "Toca para unirte a la sala $roomCode"

        val intent = Intent(this, MainActivity::class.java).apply {
            putExtra("roomCode", roomCode)
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP
        }
        val pi = PendingIntent.getActivity(this, 1, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)

        val nm = getSystemService(NotificationManager::class.java)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            nm.createNotificationChannel(
                NotificationChannel("odisea_invites", "Invitaciones", NotificationManager.IMPORTANCE_HIGH)
            )
        }

        val notif = NotificationCompat.Builder(this, "odisea_invites")
            .setContentTitle(title)
            .setContentText(body)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setAutoCancel(true)
            .setContentIntent(pi)
            .build()

        nm.notify(System.currentTimeMillis().toInt(), notif)
    }
}
