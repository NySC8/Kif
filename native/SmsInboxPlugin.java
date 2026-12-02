package ir.kifnet.app;

import android.Manifest;
import android.database.Cursor;
import android.net.Uri;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/**
 * Reads the device SMS inbox (Android only). iOS has no public API for this.
 * JS: registerPlugin('SmsInbox').readInbox({ limit: 300, since: <ms epoch> })
 */
@CapacitorPlugin(
    name = "SmsInbox",
    permissions = { @Permission(alias = "sms", strings = { Manifest.permission.READ_SMS }) }
)
public class SmsInboxPlugin extends Plugin {

    @PluginMethod
    public void readInbox(PluginCall call) {
        if (getPermissionState("sms") != PermissionState.GRANTED) {
            requestPermissionForAlias("sms", call, "smsPermissionCallback");
            return;
        }
        doRead(call);
    }

    @PermissionCallback
    private void smsPermissionCallback(PluginCall call) {
        if (getPermissionState("sms") == PermissionState.GRANTED) {
            doRead(call);
        } else {
            call.reject("permission_denied");
        }
    }

    private void doRead(PluginCall call) {
        int limit = call.getInt("limit", 300);
        long since = 0L;
        Long sinceArg = call.getLong("since");
        if (sinceArg != null) since = sinceArg;

        Cursor cursor = null;
        try {
            cursor = getContext().getContentResolver().query(
                Uri.parse("content://sms/inbox"),
                new String[] { "_id", "address", "body", "date" },
                "date > ?",
                new String[] { String.valueOf(since) },
                "date DESC"
            );
            JSArray list = new JSArray();
            if (cursor != null) {
                int idCol = cursor.getColumnIndex("_id");
                int addrCol = cursor.getColumnIndex("address");
                int bodyCol = cursor.getColumnIndex("body");
                int dateCol = cursor.getColumnIndex("date");
                int count = 0;
                while (cursor.moveToNext() && count < limit) {
                    JSObject o = new JSObject();
                    o.put("id", cursor.getString(idCol));
                    o.put("address", cursor.getString(addrCol));
                    o.put("body", cursor.getString(bodyCol));
                    o.put("date", cursor.getLong(dateCol));
                    list.put(o);
                    count++;
                }
            }
            JSObject res = new JSObject();
            res.put("messages", list);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("read_failed: " + e.getMessage());
        } finally {
            if (cursor != null) cursor.close();
        }
    }
}
