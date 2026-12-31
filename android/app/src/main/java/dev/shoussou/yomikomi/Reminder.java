package dev.shoussou.yomikomi;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

/** Says once that words are ready for review. The page decides when; nothing is sent over the internet. */
public class Reminder extends BroadcastReceiver {
    private static final String STORE = "reminder", CHANNEL = "reviews";

    static void set(Context c, long at, String text) {
        SharedPreferences s = c.getSharedPreferences(STORE, Context.MODE_PRIVATE);
        s.edit().putLong("at", at).putString("text", text).apply();
        AlarmManager alarms = c.getSystemService(AlarmManager.class);
        PendingIntent p = PendingIntent.getBroadcast(c, 0, new Intent(c, Reminder.class), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        if (at > 0) alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, p); else alarms.cancel(p);
    }

    @Override public void onReceive(Context c, Intent i) {
        SharedPreferences s = c.getSharedPreferences(STORE, Context.MODE_PRIVATE);
        long at = s.getLong("at", 0); String text = s.getString("text", "");
        if (at == 0) return;
        if (Intent.ACTION_BOOT_COMPLETED.equals(i.getAction()) && at > System.currentTimeMillis()) { set(c, at, text); return; } // alarms are lost when the device restarts
        s.edit().putLong("at", 0).apply();
        NotificationManager n = c.getSystemService(NotificationManager.class);
        n.createNotificationChannel(new NotificationChannel(CHANNEL, "Word reviews", NotificationManager.IMPORTANCE_DEFAULT));
        PendingIntent open = PendingIntent.getActivity(c, 1, new Intent(c, MainActivity.class), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        n.notify(1, new Notification.Builder(c, CHANNEL).setSmallIcon(android.R.drawable.ic_popup_reminder).setContentTitle("Yomikomi").setContentText(text).setContentIntent(open).setAutoCancel(true).build());
    }
}
