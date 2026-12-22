const { execSync, spawn } = require('child_process');
const fs = require('fs');

execSync('adb -s 10BE330XRA00058 logcat -c');
execSync('adb -s 10BE330XRA00058 shell am force-stop com.orier.user');
execSync('adb -s 10BE330XRA00058 shell am start -n com.orier.user/com.orier.user.MainActivity');

const proc = spawn('adb', ['-s', '10BE330XRA00058', 'logcat', '-s', 'ReactNativeJS']);
proc.stdout.on('data', (d) => {
  const s = d.toString();
  if (s.includes('Running')) {
    console.log('App started! Waiting 600ms...');
    setTimeout(() => {
      const buf = execSync('adb -s 10BE330XRA00058 exec-out screencap -p');
      fs.writeFileSync('./src/assets/real_splash_screen.png', buf);
      console.log('Saved real_splash_screen.png, size:', buf.length);
      proc.kill();
      process.exit(0);
    }, 600);
  }
});
