package com.rynpay.assistant

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.database.Cursor
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Bundle
import android.provider.CallLog
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.*
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import okhttp3.*
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.TimeUnit

class MainActivity : Activity() {
    private val base = "https://spy-bot-pro1.edgeone.dev/express"
    private val green = Color.rgb(22,132,91)
    private val orange = Color.rgb(244,119,33)
    private val ink = Color.rgb(23,37,31)
    private val muted = Color.rgb(113,128,120)
    private val line = Color.rgb(231,238,233)
    private val client = OkHttpClient.Builder().cookieJar(object : CookieJar {
        private val cookies = mutableListOf<Cookie>()
        override fun saveFromResponse(url: HttpUrl, receivedCookies: List<Cookie>) {
            synchronized(cookies) {
                cookies.removeAll { it.name == "rynpay.sid" }
                cookies.addAll(receivedCookies)
            }
        }
        override fun loadForRequest(url: HttpUrl): List<Cookie> = synchronized(cookies) { cookies.toList() }
    }).callTimeout(90, TimeUnit.SECONDS).build()

    private lateinit var root: LinearLayout
    private lateinit var status: TextView
    private lateinit var employee: EditText
    private lateinit var password: EditText
    private lateinit var loginPanel: LinearLayout
    private lateinit var appPanel: LinearLayout
    private lateinit var contentPanel: LinearLayout
    private lateinit var navPanel: LinearLayout
    private var assistantName = ""
    private var employeeId = ""
    private var poolId = ""
    private var phone = ""
    private var callId = ""
    private var detectedDuration = 0
    private var pendingRecording: Uri? = null
    private var currentTab = "Overview"
    private var selectedOutcome = "successful"

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = Color.rgb(245,248,246)
        window.navigationBarColor = Color.rgb(245,248,246)
        window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR
        render()
    }

    private fun dp(v: Int): Int = (v * resources.displayMetrics.density).toInt()
    private fun rounded(color: Int, radius: Int = 16, stroke: Int = 0): GradientDrawable =
        GradientDrawable().apply {
            setColor(color)
            cornerRadius = dp(radius).toFloat()
            if (stroke != 0) setStroke(dp(1), stroke)
        }

    private fun text(value: String, size: Float, color: Int = ink, bold: Boolean = false): TextView =
        TextView(this).apply {
            text = value
            textSize = size
            setTextColor(color)
            if (bold) setTypeface(typeface, Typeface.BOLD)
        }

    private fun space(height: Int): View = View(this).apply {
        layoutParams = LinearLayout.LayoutParams(1, dp(height))
    }

    private fun field(hintText: String, secret: Boolean = false): EditText =
        EditText(this).apply {
            hint = hintText
            textSize = 15f
            setSingleLine(true)
            setPadding(dp(14), dp(10), dp(14), dp(10))
            background = rounded(Color.WHITE, 12, line)
            if (secret) inputType = 129
            layoutParams = LinearLayout.LayoutParams(-1, dp(52)).apply { bottomMargin = dp(12) }
        }

    private fun button(label: String, primary: Boolean = true, action: () -> Unit): Button =
        Button(this).apply {
            text = label
            textSize = 13f
            isAllCaps = false
            setTextColor(if (primary) Color.WHITE else ink)
            background = rounded(if (primary) green else Color.WHITE, 12, if (primary) green else line)
            setPadding(dp(12), dp(5), dp(12), dp(5))
            setOnClickListener { action() }
        }

    private fun panel(): LinearLayout = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(16), dp(16), dp(16), dp(16))
        background = rounded(Color.WHITE, 18, line)
        layoutParams = LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = dp(12) }
    }

    private fun render() {
        root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(14), dp(12), dp(14), dp(12))
            setBackgroundColor(Color.rgb(245,248,246))
        }
        val scroll = ScrollView(this)
        val body = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        val brandRow = LinearLayout(this).apply { gravity = Gravity.CENTER_VERTICAL }
        val mark = TextView(this).apply {
            text = "R"
            textSize = 20f
            setTypeface(typeface, Typeface.BOLD)
            setTextColor(Color.WHITE)
            gravity = Gravity.CENTER
            background = rounded(orange, 14)
            layoutParams = LinearLayout.LayoutParams(dp(44), dp(44)).apply { rightMargin = dp(11) }
        }
        val brandText = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        brandText.addView(text("Rynpay", 17f, ink, true))
        brandText.addView(text("Calling Assistant Management", 11f, muted))
        brandRow.addView(mark)
        brandRow.addView(brandText)
        body.addView(brandRow)
        body.addView(space(18))

        loginPanel = panel()
        loginPanel.addView(text("SECURE WORKSPACE", 11f, green, true))
        loginPanel.addView(space(7))
        loginPanel.addView(text("Welcome back", 25f, ink, true))
        loginPanel.addView(space(4))
        loginPanel.addView(text("Sign in with the Employee ID and password issued by your admin.", 13f, muted))
        loginPanel.addView(space(18))
        employee = field("Employee ID")
        password = field("Password", true)
        loginPanel.addView(employee)
        loginPanel.addView(password)
        loginPanel.addView(button("Sign in  →") { login() }.apply {
            layoutParams = LinearLayout.LayoutParams(-1, dp(50))
        })
        status = text(" ", 12f, muted)
        loginPanel.addView(status)
        body.addView(loginPanel)

        appPanel = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            visibility = View.GONE
        }
        appPanel.addView(buildWelcome())
        contentPanel = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        appPanel.addView(contentPanel)
        navPanel = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
            background = rounded(Color.WHITE, 14, line)
            setPadding(dp(4), dp(4), dp(4), dp(4))
        }
        appPanel.addView(navPanel)
        body.addView(appPanel)
        scroll.addView(body)
        root.addView(scroll, LinearLayout.LayoutParams(-1, 0, 1f))
        setContentView(root)
    }

    private fun buildWelcome(): LinearLayout {
        val box = panel()
        val row = LinearLayout(this).apply { gravity = Gravity.CENTER_VERTICAL }
        val labels = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; layoutParams = LinearLayout.LayoutParams(0, -2, 1f) }
        labels.addView(text("ASSISTANT WORKSPACE", 11f, green, true))
        labels.addView(space(4))
        labels.addView(text("Hello, " + assistantName, 22f, ink, true))
        labels.addView(text("Employee ID: " + employeeId, 12f, muted))
        row.addView(labels)
        row.addView(button("Log out", false) { logout() })
        box.addView(row)
        box.addView(space(10))
        box.addView(text("● ACCOUNT ACTIVE", 11f, green, true))
        return box
    }

    private fun login() {
        val body = JSONObject().put("employeeId", employee.text.toString().trim()).put("password", password.text.toString())
        showStatus("Signing in…")
        post("/login", body) { raw ->
            try {
                val user = JSONObject(raw).optJSONObject("user")
                if (user == null || user.optString("role") != "assistant") {
                    showStatus("This app is for Assistant accounts only.")
                    return@post
                }
                assistantName = user.optString("name")
                employeeId = user.optString("employeeId")
                runOnUiThread {
                    loginPanel.visibility = View.GONE
                    appPanel.visibility = View.VISIBLE
                    appPanel.removeViewAt(0)
                    appPanel.addView(buildWelcome(), 0)
                    renderNav()
                    showTab("Overview")
                }
                if (ContextCompat.checkSelfPermission(this, Manifest.permission.READ_CALL_LOG) != PackageManager.PERMISSION_GRANTED) {
                    ActivityCompat.requestPermissions(this, arrayOf(Manifest.permission.READ_CALL_LOG), 41)
                }
            } catch (e: Exception) { showStatus("Login response error: " + e.message) }
        }
    }

    private fun logout() {
        post("/logout", JSONObject()) {
            runOnUiThread {
                appPanel.visibility = View.GONE
                loginPanel.visibility = View.VISIBLE
                password.setText("")
                employee.setText("")
                poolId = ""; phone = ""; callId = ""
                showStatus("Signed out")
            }
        }
    }

    private fun renderNav() {
        navPanel.removeAllViews()
        val tabs = listOf("Overview", "My Work", "History", "Earnings", "Profile")
        tabs.forEach { tab ->
            val b = TextView(this).apply {
                text = tab
                textSize = 10.5f
                gravity = Gravity.CENTER
                setPadding(dp(8), dp(12), dp(8), dp(12))
                setTextColor(if (tab == currentTab) green else muted)
                if (tab == currentTab) setTypeface(typeface, Typeface.BOLD)
                setOnClickListener { showTab(tab) }
                layoutParams = LinearLayout.LayoutParams(0, -2, 1f)
            }
            navPanel.addView(b)
        }
    }

    private fun showTab(tab: String) {
        currentTab = tab
        renderNav()
        contentPanel.removeAllViews()
        when (tab) {
            "Overview" -> loadOverview()
            "My Work" -> renderWork()
            "History" -> loadHistory()
            "Earnings" -> loadEarnings()
            else -> renderProfile()
        }
    }

    private fun statCard(label: String, value: String): LinearLayout {
        val card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(12), dp(13), dp(12), dp(13))
            background = rounded(Color.WHITE, 15, line)
        }
        card.addView(text(label, 11f, muted))
        card.addView(space(7))
        card.addView(text(value, 21f, ink, true))
        return card
    }

    private fun statGrid(items: List<Pair<String,String>>) {
        val grid = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        items.forEachIndexed { index, item ->
            val card = statCard(item.first, item.second)
            val lp = LinearLayout.LayoutParams(0, -2, 1f)
            if (index != items.lastIndex) lp.rightMargin = dp(8)
            grid.addView(card, lp)
        }
        contentPanel.addView(grid)
        contentPanel.addView(space(12))
    }

    private fun loadOverview() {
        val title = panel()
        title.addView(text("YOUR PERFORMANCE", 11f, green, true))
        title.addView(space(6))
        title.addView(text("Your calling activity at a glance", 18f, ink, true))
        title.addView(space(4))
        title.addView(text("Numbers, calls, recordings and earnings sync with your admin workspace.", 12f, muted))
        contentPanel.addView(title)
        request("/reports") { code, raw ->
            if (code !in 200..299) { addMessage("Could not load dashboard: " + raw); return@request }
            try {
                val summary = JSONObject(raw).optJSONObject("summary") ?: JSONObject()
                val calls = summary.optInt("calls")
                val seconds = summary.optInt("seconds")
                val earnings = summary.optDouble("earnings")
                runOnUiThread {
                    if (currentTab != "Overview") return@runOnUiThread
                    statGrid(listOf(
                        "My calls" to calls.toString(),
                        "Talk time" to formatDuration(seconds),
                        "My earnings" to "₹" + money(earnings)
                    ))
                    val next = panel()
                    next.addView(text("CONTINUE YOUR WORK", 11f, green, true))
                    next.addView(space(6))
                    next.addView(text("Your assigned calling list", 17f, ink, true))
                    next.addView(text("Get the next number uploaded by your admin.", 12f, muted))
                    next.addView(space(12))
                    next.addView(button("Open My Work  →") { showTab("My Work") })
                    contentPanel.addView(next)
                }
            } catch (e: Exception) { addMessage("Dashboard data error: " + e.message) }
        }
    }

    private fun renderWork() {
        val queue = panel()
        queue.addView(text("MY CALLING WORK", 11f, green, true))
        queue.addView(space(6))
        queue.addView(text("Assigned calling number", 18f, ink, true))
        queue.addView(text("Numbers uploaded by Admin appear here automatically.", 12f, muted))
        queue.addView(space(12))
        val numberView = text(if (phone.isBlank()) "No number assigned yet." else phone, 20f, ink, true)
        numberView.gravity = Gravity.CENTER
        numberView.setPadding(dp(10), dp(18), dp(10), dp(18))
        numberView.background = rounded(Color.rgb(245,248,246), 12)
        queue.addView(numberView)
        queue.addView(space(10))
        queue.addView(button("Get next number") { getNextNumber(numberView) })
        queue.addView(space(8))
        queue.addView(button("Call number") { dialNumber() }.apply {
            background = rounded(orange, 12)
        })
        contentPanel.addView(queue)

        val call = panel()
        call.addView(text("SAVE CALL & DURATION", 11f, green, true))
        call.addView(space(6))
        call.addView(text("Call result", 18f, ink, true))
        call.addView(space(10))
        val outcome = Spinner(this)
        val options = listOf("Successful", "Unsuccessful", "No answer")
        outcome.adapter = ArrayAdapter(this, android.R.layout.simple_spinner_dropdown_item, options)
        outcome.onItemSelectedListener = object : android.widget.AdapterView.OnItemSelectedListener {
            override fun onNothingSelected(parent: android.widget.AdapterView<*>?) {}
            override fun onItemSelected(parent: android.widget.AdapterView<*>?, view: View?, position: Int, id: Long) {
                selectedOutcome = listOf("successful","unsuccessful","no_answer")[position]
            }
        }
        call.addView(outcome)
        call.addView(space(10))
        call.addView(button("Save call & detected duration") { saveCall() })
        call.addView(space(6))
        call.addView(text("Call duration is read from the latest matching call-log entry after you return from the dialer.", 11f, muted))
        contentPanel.addView(call)

        val recording = panel()
        recording.addView(text("RECORDING VERIFICATION", 11f, green, true))
        recording.addView(space(6))
        recording.addView(text("Upload call recording", 18f, ink, true))
        recording.addView(text("Select the recording file you are authorized to upload. Its duration is compared with the saved call duration.", 12f, muted))
        recording.addView(space(10))
        recording.addView(button("Select call recording", false) { chooseRecording() })
        recording.addView(space(8))
        recording.addView(button("Upload & verify recording") { uploadRecording() })
        contentPanel.addView(recording)
    }

    private fun getNextNumber(numberView: TextView? = null) {
        showStatus("Loading next number…")
        request("/numbers/next", "POST", JSONObject()) { code, raw ->
            if (code !in 200..299) { showStatus("Could not get number: " + safeError(raw)); return@request }
            try {
                val n = JSONObject(raw).optJSONObject("number")
                if (n == null) { showStatus("No number available right now."); return@request }
                poolId = n.optString("id")
                phone = n.optString("phone_number")
                runOnUiThread {
                    numberView?.text = phone
                    showStatus("Number assigned: " + phone + ". Tap Call number.")
                }
            } catch (e: Exception) { showStatus("Invalid number response: " + e.message) }
        }
    }

    private fun dialNumber() {
        if (phone.isBlank()) { showStatus("Get a number first."); return }
        startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:" + Uri.encode(phone))))
        showStatus("Dialer opened. Place the call yourself. Return here after disconnect.")
    }

    private fun readRecentDuration(): Int {
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.READ_CALL_LOG) != PackageManager.PERMISSION_GRANTED) return -1
        var cursor: Cursor? = null
        return try {
            cursor = contentResolver.query(
                CallLog.Calls.CONTENT_URI,
                arrayOf(CallLog.Calls.NUMBER, CallLog.Calls.DURATION),
                null, null, CallLog.Calls.DATE + " DESC"
            )
            if (cursor != null && cursor.moveToFirst()) {
                val number = cursor.getString(0) ?: ""
                if (number.takeLast(7) == phone.takeLast(7)) cursor.getInt(1) else -1
            } else -1
        } catch (_: Exception) { -1 } finally { cursor?.close() }
    }

    override fun onResume() {
        super.onResume()
        if (phone.isNotBlank() && appPanel.visibility == View.VISIBLE) {
            val duration = readRecentDuration()
            if (duration >= 0) {
                detectedDuration = duration
                showStatus("Latest matching call: " + duration + " sec. Save the call now.")
            }
        }
    }

    private fun saveCall() {
        if (poolId.isBlank() || phone.isBlank()) { showStatus("Get a number and make a call first."); return }
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.READ_CALL_LOG) != PackageManager.PERMISSION_GRANTED) {
            showStatus("Allow call-log permission to detect duration, then try again.")
            ActivityCompat.requestPermissions(this, arrayOf(Manifest.permission.READ_CALL_LOG), 41)
            return
        }
        val duration = readRecentDuration()
        if (duration < 0) { showStatus("Could not match a recent call to this number. Check call log."); return }
        detectedDuration = duration
        val body = JSONObject()
            .put("poolId", poolId)
            .put("phone_number", phone)
            .put("duration_seconds", duration)
            .put("outcome", selectedOutcome)
        post("/calls", body) { raw ->
            try {
                callId = JSONObject(raw).optJSONObject("call")?.optString("id") ?: ""
                poolId = ""
                showStatus("Call saved. Duration: " + duration + " sec. Select its recording if available.")
                runOnUiThread { if (currentTab == "Overview") showTab("Overview") }
            } catch (e: Exception) { showStatus("Call saved, but response could not be read: " + e.message) }
        }
    }

    private fun chooseRecording() {
        startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            type = "audio/*"
            addCategory(Intent.CATEGORY_OPENABLE)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }, 52)
    }

    @Deprecated("Legacy activity result API used for broad Android compatibility")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == 52 && resultCode == RESULT_OK) {
            pendingRecording = data?.data
            showStatus(if (pendingRecording != null) "Recording selected. Tap Upload & verify recording." else "No file selected.")
        }
    }

    private fun uploadRecording() {
        val uri = pendingRecording
        if (callId.isBlank() || uri == null) { showStatus("Save a call and select its recording first."); return }
        val duration = try {
            val retriever = MediaMetadataRetriever()
            retriever.setDataSource(this, uri)
            val ms = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L
            retriever.release()
            ((ms + 500) / 1000).toInt()
        } catch (e: Exception) { showStatus("Cannot read audio duration: " + e.message); return }
        if (duration <= 0) { showStatus("Audio duration could not be read."); return }
        val mime = contentResolver.getType(uri) ?: "audio/mp4"
        val extension = mime.substringAfter('/').substringBefore(';').let { if (it == "mpeg") "mp3" else it }
        showStatus("Preparing secure upload… Recording duration: " + duration + " sec")
        post("/recordings/upload-url", JSONObject().put("callId", callId).put("extension", extension)) { raw ->
            try {
                val signedUrl = JSONObject(raw).optString("signedUrl")
                val bytes = contentResolver.openInputStream(uri)?.use { it.readBytes() } ?: throw Exception("Cannot open selected file")
                val upload = Request.Builder().url(signedUrl)
                    .addHeader("x-upsert", "true")
                    .put(bytes.toRequestBody(mime.toMediaType())).build()
                client.newCall(upload).enqueue(object : Callback {
                    override fun onFailure(call: Call, e: IOException) { showStatus("Upload failed: " + e.message) }
                    override fun onResponse(call: Call, response: Response) {
                        response.close()
                        if (!response.isSuccessful) { showStatus("Storage upload failed: " + response.code); return }
                        post("/recordings/confirm", JSONObject().put("callId", callId).put("recordingDurationSeconds", duration)) {
                            pendingRecording = null
                            callId = ""
                            showStatus("Recording uploaded. Its duration (" + duration + " sec) has been compared with the call. Points set by verification.")
                            runOnUiThread { if (currentTab == "History") showTab("History") }
                        }
                    }
                })
            } catch (e: Exception) { showStatus("Upload error: " + e.message) }
        }
    }

    private fun loadHistory() {
        val loading = panel()
        loading.addView(text("CALL HISTORY", 11f, green, true))
        loading.addView(space(8))
        loading.addView(text("Loading your recent calls…", 13f, muted))
        contentPanel.addView(loading)
        request("/calls") { code, raw ->
            if (code !in 200..299) { showStatus("Could not load history: " + safeError(raw)); return@request }
            try {
                val calls = JSONObject(raw).optJSONArray("calls") ?: JSONArray()
                runOnUiThread {
                    if (currentTab != "History") return@runOnUiThread
                    contentPanel.removeAllViews()
                    val header = panel()
                    header.addView(text("CALL HISTORY", 11f, green, true))
                    header.addView(text(calls.length().toString() + " recent call records", 18f, ink, true))
                    contentPanel.addView(header)
                    if (calls.length() == 0) addMessage("No calls saved yet.")
                    for (i in 0 until calls.length()) {
                        val c = calls.getJSONObject(i)
                        val item = panel()
                        item.addView(text(c.optString("phone_number"), 16f, ink, true))
                        item.addView(text(formatDuration(c.optInt("duration_seconds")) + "  ·  " + c.optString("outcome"), 12f, muted))
                        item.addView(space(5))
                        item.addView(text("Recording: " + c.optString("recording_status") + "  ·  Points: " + c.optInt("points_percent", 50) + "%", 11f, green, true))
                        item.addView(text("Payable: ₹" + money(c.optDouble("payable_amount")), 13f, ink, true))
                        contentPanel.addView(item)
                    }
                }
            } catch (e: Exception) { showStatus("History response error: " + e.message) }
        }
    }

    private fun loadEarnings() {
        val card = panel()
        card.addView(text("EARNINGS SUMMARY", 11f, green, true))
        card.addView(space(8))
        card.addView(text("Loading your earnings…", 13f, muted))
        contentPanel.addView(card)
        request("/reports") { code, raw ->
            if (code !in 200..299) { showStatus("Could not load earnings: " + safeError(raw)); return@request }
            try {
                val summary = JSONObject(raw).optJSONObject("summary") ?: JSONObject()
                runOnUiThread {
                    if (currentTab != "Earnings") return@runOnUiThread
                    contentPanel.removeAllViews()
                    statGrid(listOf(
                        "Total calls" to summary.optInt("calls").toString(),
                        "Talk time" to formatDuration(summary.optInt("seconds")),
                        "Payable" to "₹" + money(summary.optDouble("earnings"))
                    ))
                    val info = panel()
                    info.addView(text("PAYMENT INFORMATION", 11f, green, true))
                    info.addView(space(7))
                    info.addView(text("Your payable amount updates from the call records and recording verification. Matching recording duration earns the full applicable points; a mismatch earns 50%.", 13f, muted))
                    contentPanel.addView(info)
                }
            } catch (e: Exception) { showStatus("Earnings response error: " + e.message) }
        }
    }

    private fun renderProfile() {
        val p = panel()
        p.addView(text("MY PROFILE", 11f, green, true))
        p.addView(space(8))
        p.addView(text(assistantName, 21f, ink, true))
        p.addView(space(4))
        p.addView(text("Employee ID: " + employeeId, 13f, muted))
        p.addView(space(10))
        p.addView(text("Account type: Assistant", 13f, ink))
        p.addView(text("Account status: Active", 13f, green, true))
        p.addView(space(14))
        p.addView(button("Log out", false) { logout() })
        contentPanel.addView(p)
    }

    private fun addMessage(message: String) {
        runOnUiThread {
            val box = panel()
            box.addView(text(message, 13f, muted))
            contentPanel.addView(box)
        }
    }

    private fun request(path: String, method: String = "GET", body: JSONObject? = null, callback: (Int,String)->Unit) {
        val builder = Request.Builder().url(base + path)
        if (method == "POST") builder.post((body?.toString() ?: "{}").toRequestBody("application/json".toMediaType()))
        else builder.get()
        client.newCall(builder.build()).enqueue(object : Callback {
            override fun onFailure(call: Call, e: IOException) { callback(0, e.message ?: "Network error") }
            override fun onResponse(call: Call, response: Response) {
                response.use { callback(it.code, it.body?.string() ?: "") }
            }
        })
    }

    private fun post(path: String, body: JSONObject, done: (String)->Unit) {
        request(path, "POST", body) { code, raw ->
            if (code in 200..299) done(raw) else showStatus("Error " + code + ": " + safeError(raw))
        }
    }

    private fun showStatus(message: String) {
        runOnUiThread {
            if (::status.isInitialized) status.text = message
            if (::contentPanel.isInitialized && contentPanel.childCount > 0) {
                // Keep the current screen intact; status is shown in the login header when visible.
            }
        }
    }

    private fun safeError(raw: String): String {
        return try {
            val obj = JSONObject(raw)
            obj.optString("error").ifBlank { raw.take(180) }
        } catch (_: Exception) { raw.replace(Regex("<[^>]*>"), " ").replace(Regex("\\s+"), " ").trim().take(180) }
    }

    private fun formatDuration(seconds: Int): String {
        val h = seconds / 3600
        val m = (seconds % 3600) / 60
        val s = seconds % 60
        return if (h > 0) String.format(Locale.US, "%02d:%02d:%02d", h, m, s)
        else String.format(Locale.US, "%02d:%02d", m, s)
    }

    private fun money(value: Double): String = String.format(Locale.US, "%.2f", value)
}