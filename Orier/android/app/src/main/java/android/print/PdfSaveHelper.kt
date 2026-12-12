package android.print

import android.os.CancellationSignal
import android.os.ParcelFileDescriptor

class PdfSaveHelper {
    companion object {
        fun savePdf(
            printAdapter: PrintDocumentAdapter,
            attributes: PrintAttributes,
            pfd: ParcelFileDescriptor,
            onSuccess: () -> Unit,
            onError: (String) -> Unit
        ) {
            printAdapter.onLayout(
                null,
                attributes,
                CancellationSignal(),
                object : PrintDocumentAdapter.LayoutResultCallback() {
                    override fun onLayoutFinished(info: PrintDocumentInfo?, changed: Boolean) {
                        try {
                            printAdapter.onWrite(
                                arrayOf(PageRange.ALL_PAGES),
                                pfd,
                                CancellationSignal(),
                                object : PrintDocumentAdapter.WriteResultCallback() {
                                    override fun onWriteFinished(pages: Array<out PageRange>?) {
                                        onSuccess()
                                    }

                                    override fun onWriteFailed(error: CharSequence?) {
                                        onError(error?.toString() ?: "Write failed")
                                    }

                                    override fun onWriteCancelled() {
                                        onError("Write cancelled")
                                    }
                                }
                            )
                        } catch (e: Exception) {
                            onError(e.message ?: "Layout callback error")
                        }
                    }

                    override fun onLayoutFailed(error: CharSequence?) {
                        onError(error?.toString() ?: "Layout failed")
                    }

                    override fun onLayoutCancelled() {
                        onError("Layout cancelled")
                    }
                },
                null
            )
        }
    }
}
