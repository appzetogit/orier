// Imported first in index.js: release builds drop log/info/debug noise (rn-webrtc force-enables
// its DEBUG logger and binds console.log at import time). Warnings and errors still go through.
if (!__DEV__) console.log = console.info = console.debug = () => {};
