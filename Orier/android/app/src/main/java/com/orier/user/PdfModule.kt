package com.orier.user

import android.content.ContentValues
import android.content.Context
import android.os.Build
import android.os.CancellationSignal
import android.os.Environment
import android.os.ParcelFileDescriptor
import android.print.PageRange
import android.print.PrintAttributes
import android.print.PrintDocumentAdapter
import android.print.PrintDocumentInfo
import android.print.PrintManager
import android.provider.MediaStore
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.io.File

class PdfModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "PdfModule"

    @ReactMethod
    fun printHtml(htmlContent: String, jobName: String) {
        val activity = reactContext.currentActivity ?: return
        activity.runOnUiThread {
            val webView = WebView(activity)
            webView.webViewClient = object : WebViewClient() {
                override fun onPageFinished(view: WebView?, url: String?) {
                    val printManager = activity.getSystemService(Context.PRINT_SERVICE) as PrintManager
                    val printAdapter = webView.createPrintDocumentAdapter(jobName)
                    val attributes = PrintAttributes.Builder()
                        .setMediaSize(PrintAttributes.MediaSize.ISO_A4)
                        .build()
                    printManager.print(jobName, printAdapter, attributes)
                }
            }
            webView.loadDataWithBaseURL(null, htmlContent, "text/html", "UTF-8", null)
        }
    }

    @ReactMethod
    fun saveHtmlAsPdf(htmlContent: String, fileName: String, promise: Promise) {
        val activity = reactContext.currentActivity
        if (activity == null) {
            promise.reject("ACTIVITY_NULL", "Activity is null")
            return
        }

        activity.runOnUiThread {
            try {
                val webView = WebView(activity)
                webView.webViewClient = object : WebViewClient() {
                    override fun onPageFinished(view: WebView?, url: String?) {
                        try {
                            val printAdapter = webView.createPrintDocumentAdapter(fileName)
                            
                            val pfd = getOutputFileDescriptor(activity, fileName)
                            if (pfd == null) {
                                promise.reject("FILE_CREATE_FAILED", "Failed to create destination PDF file descriptor")
                                return
                            }

                            val attributes = PrintAttributes.Builder()
                                .setMediaSize(PrintAttributes.MediaSize.ISO_A4)
                                .setResolution(PrintAttributes.Resolution("id", "pdf", 600, 600))
                                .setMinMargins(PrintAttributes.Margins.NO_MARGINS)
                                .build()

                            android.print.PdfSaveHelper.savePdf(
                                printAdapter,
                                attributes,
                                pfd,
                                {
                                    try {
                                        pfd.close()
                                        activity.runOnUiThread {
                                            Toast.makeText(
                                                activity, 
                                                "Invoice downloaded successfully to Downloads folder", 
                                                Toast.LENGTH_LONG
                                            ).show()
                                        }
                                        promise.resolve("SUCCESS")
                                    } catch (e: Exception) {
                                        promise.reject("WRITE_CLOSE_ERROR", e.message, e)
                                    }
                                },
                                { error ->
                                    try {
                                        pfd.close()
                                    } catch (e: Exception) {}
                                    promise.reject("WRITE_FAILED", error)
                                }
                            )
                        } catch (e: Exception) {
                            promise.reject("PDF_GEN_ERROR", e.message, e)
                        }
                    }
                }
                webView.loadDataWithBaseURL(null, htmlContent, "text/html", "UTF-8", null)
            } catch (e: Exception) {
                promise.reject("WEBVIEW_ERROR", e.message, e)
            }
        }
    }

    private fun getOutputFileDescriptor(context: Context, fileName: String): ParcelFileDescriptor? {
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val resolver = context.contentResolver
                val contentValues = ContentValues().apply {
                    put(MediaStore.MediaColumns.DISPLAY_NAME, "$fileName.pdf")
                    put(MediaStore.MediaColumns.MIME_TYPE, "application/pdf")
                    put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
                }
                val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, contentValues)
                if (uri != null) {
                    resolver.openFileDescriptor(uri, "w")
                } else {
                    null
                }
            } else {
                val downloadsDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)
                if (!downloadsDir.exists()) {
                    downloadsDir.mkdirs()
                }
                val file = File(downloadsDir, "$fileName.pdf")
                ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_WRITE or ParcelFileDescriptor.MODE_CREATE)
            }
        } catch (e: Exception) {
            e.printStackTrace()
            null
        }
    }
}
