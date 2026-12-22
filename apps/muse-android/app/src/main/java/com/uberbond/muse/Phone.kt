package com.uberbond.muse

import org.json.JSONObject

/** The agent's hands on the phone. Android implements it; tests use fakes. */
interface Phone {
    /** Phone actions: apps, alarms, messages, calendar, clipboard, device info, notifications… */
    suspend fun act(action: String, args: JSONObject): String
    /** Screen control through Accessibility: read the current screen, tap, type, scroll, navigate. */
    suspend fun screen(action: String, args: JSONObject): String
    /** Price of one image with [model] in USD (0 when unknown). */
    fun imagePrice(model: String): Double = 0.0
    /** Generate an image; returns the saved file path or an error starting with "Error". */
    suspend fun image(prompt: String, model: String, width: Int, height: Int): String = "Error: image generation is not available"
    val screenReady: Boolean
}

object PhoneSpec {
    val ACTIONS = listOf(
        "open_app {name}", "list_apps {query?}", "open_url {url}", "set_alarm {hour, minute, label?, days?}", "set_timer {seconds, label?}",
        "clipboard_get", "clipboard_set {text}", "sms {to, text}", "email {to, subject, body}", "whatsapp {text, to?}", "share {text}",
        "call {number}", "calendar_add {title, start, end?, location?, description?}", "maps {query}", "device_info", "notify {title, text}",
        "flashlight {on}", "media {command: play|pause|next|previous}", "volume {level 0-100}", "settings {page?: wifi|bluetooth|battery|display|apps|location}",
    )
    const val NOTE = "sms/email/whatsapp/call open the app with everything filled in; he presses send/call himself. Dates are ISO like 2026-12-05T15:00."
}
