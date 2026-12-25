package com.rynpay.assistant

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.database.Cursor
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Bundle
import android.provider.CallLog
import android.view.ViewGroup
import android.widget.*
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import org.json.JSONObject
import okhttp3.*
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.IOException
import java.util.concurrent.TimeUnit

class MainActivity : Activity() {
    private val base = "https://spy-bot-pro1.edgeone.dev/express"
    private val client = OkHttpClient.Builder().cookieJar(object : CookieJar {
        private val cookies = mutableListOf<Cookie>()
        override fun saveFromResponse(url: HttpUrl, receivedCookies: List<Cookie>) { synchronized(cookies) { cookies.removeAll { it.name == "rynpay.sid" }; cookies.addAll(receivedCookies) } }
        override fun loadForRequest(url: HttpUrl): List<Cookie> = synchronized(cookies) { cookies.toList() }
    }).callTimeout(60, TimeUnit.SECONDS).build()
    private lateinit var status: TextView
    private lateinit var employee: EditText
    private lateinit var password: EditText
    private lateinit var loginPanel: LinearLayout
    private lateinit var workPanel: LinearLayout
    private var poolId = ""
    private var phone = ""
    private var callId = ""
    private var detectedDuration = 0
    private var pendingRecording: Uri? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        render()
    }
    private fun render() {
        val root = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(28, 32, 28, 24); layoutParams = ViewGroup.LayoutParams(-1,-1) }
        root.addView(TextView(this).apply { text = "CALLING TEAM"; textSize = 25f })
        root.addView(TextView(this).apply { text = "Assistant App · Admin website unchanged"; textSize = 14f })
        status = TextView(this).apply { text = "Sign in with your Employee ID"; setPadding(0,24,0,20) }
        root.addView(status)
        loginPanel = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        employee = EditText(this).apply { hint = "Employee ID"; setSingleLine(true) }
        password = EditText(this).apply { hint = "Password"; setSingleLine(true); inputType = 129 }
        loginPanel.addView(employee); loginPanel.addView(password)
        loginPanel.addView(button("LOGIN") { login() })
        root.addView(loginPanel)
        workPanel = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; visibility = android.view.View.GONE }
        workPanel.addView(button("GET NEXT NUMBER") { getNextNumber() })
        workPanel.addView(button("CALL NUMBER") { dialNumber() })
        workPanel.addView(button("SAVE CALL & DURATION") { saveCall() })
        workPanel.addView(button("SELECT CALL RECORDING") { chooseRecording() })
        workPanel.addView(button("UPLOAD & VERIFY RECORDING") { uploadRecording() })
        workPanel.addView(button("LOG OUT") { post("/logout", JSONObject()) { loginPanel.visibility=android.view.View.VISIBLE; workPanel.visibility=android.view.View.GONE; status.text="Signed out" } })
        root.addView(workPanel)
        setContentView(ScrollView(this).apply { addView(root) })
    }
    private fun button(label: String, action: () -> Unit) = Button(this).apply { text=label; setOnClickListener { action() } }
    private fun show(message: String) { runOnUiThread { status.text = message } }
    private fun request(path: String, method: String = "GET", body: JSONObject? = null, callback: (Int,String)->Unit) {
        val builder=Request.Builder().url(base+path)
        if(method=="POST") builder.post((body?.toString() ?: "{}").toRequestBody("application/json".toMediaType())) else builder.get()
        client.newCall(builder.build()).enqueue(object: Callback {
            override fun onFailure(call: Call,e: IOException) { callback(0,e.message ?: "Network error") }
            override fun onResponse(call: Call,response: Response) { response.use { callback(it.code,it.body?.string() ?: "") } }
        })
    }
    private fun post(path:String, body:JSONObject, done:(String)->Unit) {
        request(path,"POST",body) { code,text -> if(code in 200..299) done(text) else show("Error $code: $text") }
    }
    private fun login() {
        val b=JSONObject().put("employeeId",employee.text.toString().trim()).put("password",password.text.toString())
        show("Signing in…")
        post("/login",b) { raw ->
            val user=JSONObject(raw).optJSONObject("user")
            if(user?.optString("role")!="assistant") { show("This APK is for Assistant accounts only."); return@post }
            runOnUiThread { loginPanel.visibility=android.view.View.GONE; workPanel.visibility=android.view.View.VISIBLE; status.text="Welcome "+user.optString("name") }
            if(ContextCompat.checkSelfPermission(this,Manifest.permission.READ_CALL_LOG)!=PackageManager.PERMISSION_GRANTED)
                ActivityCompat.requestPermissions(this,arrayOf(Manifest.permission.READ_CALL_LOG),41)
        }
    }
    private fun getNextNumber() {
        show("Loading next number…")
        request("/numbers/next") { code,raw ->
            if(code !in 200..299) { show("Could not get number: $raw"); return@request }
            val n=JSONObject(raw).optJSONObject("number")
            if(n==null) { show("No numbers currently available."); return@request }
            poolId=n.optString("id"); phone=n.optString("phone_number")
            show("Assigned number: $phone\nTap CALL NUMBER. Call-log permission is used only to read the latest call record.")
        }
    }
    private fun dialNumber() {
        if(phone.isBlank()) { show("Get a number first."); return }
        startActivity(Intent(Intent.ACTION_DIAL,Uri.parse("tel:"+Uri.encode(phone))))
        show("Dialer opened. Place the call yourself. After disconnect, return here and save the detected duration.")
    }
    private fun readRecentDuration(): Int {
        if(ContextCompat.checkSelfPermission(this,Manifest.permission.READ_CALL_LOG)!=PackageManager.PERMISSION_GRANTED) return -1
        var c: Cursor?=null
        return try {
            c=contentResolver.query(CallLog.Calls.CONTENT_URI,arrayOf(CallLog.Calls.NUMBER,CallLog.Calls.DURATION),null,null,CallLog.Calls.DATE+" DESC")
            if(c!=null && c.moveToFirst()) {
                val n=c.getString(0) ?: ""
                if(n.takeLast(7)==phone.takeLast(7)) c.getInt(1) else -1
            } else -1
        } catch(_:Exception) { -1 } finally { c?.close() }
    }
    override fun onResume() { super.onResume(); if(phone.isNotBlank()) { val d=readRecentDuration(); if(d>=0) { detectedDuration=d; show("Latest call duration detected: $d seconds. Tap SAVE CALL & DURATION.") } } }
    private fun saveCall() {
        if(poolId.isBlank()||phone.isBlank()) { show("Get a number and make a call first."); return }
        if(ContextCompat.checkSelfPermission(this,Manifest.permission.READ_CALL_LOG)!=PackageManager.PERMISSION_GRANTED) { show("Call-log permission is needed to read duration. You can still cancel permission and use the admin website."); return }
        val d=readRecentDuration()
        if(d<0) { show("Could not match a recent call to this number. Check call log and try again."); return }
        detectedDuration=d
        val b=JSONObject().put("poolId",poolId).put("phone_number",phone).put("duration_seconds",d).put("outcome",if(d>0) "successful" else "no_answer")
        post("/calls",b) { raw ->
            callId=JSONObject(raw).optJSONObject("call")?.optString("id") ?: ""
            show("Call saved. Duration: $d sec. Now select the recording (if available).")
        }
    }
    private fun chooseRecording() { startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply { type="audio/*"; addCategory(Intent.CATEGORY_OPENABLE); addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION) },52) }
    @Deprecated("Legacy activity result API used for broad Android compatibility")
    override fun onActivityResult(requestCode:Int,resultCode:Int,data:Intent?) {
        super.onActivityResult(requestCode,resultCode,data)
        if(requestCode==52 && resultCode==RESULT_OK) { pendingRecording=data?.data; show(if(pendingRecording!=null) "Recording selected. Tap UPLOAD & VERIFY RECORDING." else "No file selected.") }
    }
    private fun uploadRecording() {
        val uri=pendingRecording
        if(callId.isBlank()||uri==null) { show("Save a call and select its recording first."); return }
        val duration=try {
            val mmr=MediaMetadataRetriever(); mmr.setDataSource(this,uri)
            val ms=mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L
            mmr.release(); ((ms+500)/1000).toInt()
        } catch(e:Exception) { show("Cannot read audio duration: "+e.message); return }
        if(duration<=0) { show("Audio duration could not be read."); return }
        val ext=(contentResolver.getType(uri) ?: "audio/mp4").substringAfter('/').substringBefore(';').let { if(it=="mpeg") "mp3" else it }
        show("Preparing secure upload… Audio duration: $duration sec")
        post("/recordings/upload-url",JSONObject().put("callId",callId).put("extension",ext)) { raw ->
            try {
                val signed=JSONObject(raw).optString("signedUrl")
                val bytes=contentResolver.openInputStream(uri)?.use { it.readBytes() } ?: throw Exception("Cannot open selected file")
                val req=Request.Builder().url(signed).addHeader("x-upsert","true").put(bytes.toRequestBody((contentResolver.getType(uri) ?: "application/octet-stream").toMediaType())).build()
                client.newCall(req).enqueue(object:Callback {
                    override fun onFailure(call:Call,e:IOException) { show("Upload failed: "+e.message) }
                    override fun onResponse(call:Call,response:Response) { response.close(); if(!response.isSuccessful) { show("Storage upload failed: "+response.code); return }; post("/recordings/confirm",JSONObject().put("callId",callId).put("recordingDurationSeconds",duration)) { show("Recording uploaded. Audio: $duration sec. Duration comparison sent for verification.") } }
                })
            } catch(e:Exception) { show("Upload error: "+e.message) }
        }
    }
}
