const FtpSrv = require('ftp-srv');
const path = require('path');
const fs = require('fs');
const { logMessage } = require('./logger');

const FTP_ROOT = path.join(__dirname, '..', 'ftp-files');

// Ensure FTP root exists
if (!fs.existsSync(FTP_ROOT)) {
  fs.mkdirSync(FTP_ROOT, { recursive: true });
}

/**
 * Start FTP server for receiving video/media files from devices
 *
 * Devices typically upload alarm videos, event recordings, etc.
 * All uploads are saved to ./ftp-files/ and logged.
 */
function startFtpServer(port = 21, passivePortRange = '30000-30100') {
  const hostname = '0.0.0.0';
  const url = `ftp://${hostname}:${port}`;

  const ftpServer = new FtpSrv({
    url,
    pasv_url: hostname,
    pasv_min: parseInt(passivePortRange.split('-')[0]),
    pasv_max: parseInt(passivePortRange.split('-')[1]),
    anonymous: true, // Allow anonymous access (devices may not send credentials)
  });

  ftpServer.on('login', ({ connection, username, password }, resolve, reject) => {
    console.log(`[FTP] Login: ${username} from ${connection.ip}`);

    logMessage('ftp', {
      event: 'LOGIN',
      username,
      ip: connection.ip,
    });

    // Create a directory per device/user
    const userDir = path.join(FTP_ROOT, username || 'anonymous');
    if (!fs.existsSync(userDir)) {
      fs.mkdirSync(userDir, { recursive: true });
    }

    // Accept all logins, set their root to the user directory
    resolve({ root: userDir });

    // Track file uploads
    connection.on('STOR', (error, filePath) => {
      if (error) {
        logMessage('ftp', {
          event: 'UPLOAD_ERROR',
          username,
          ip: connection.ip,
          error: error.message,
          filePath,
        });
        return;
      }

      const fullPath = filePath;
      const stats = fs.existsSync(fullPath) ? fs.statSync(fullPath) : null;

      console.log(`[FTP] File uploaded: ${filePath} (${stats ? stats.size : '?'} bytes) by ${username}`);

      logMessage('ftp', {
        event: 'FILE_UPLOADED',
        username,
        ip: connection.ip,
        filePath: fullPath,
        fileName: path.basename(fullPath),
        fileSize: stats ? stats.size : null,
        fileExtension: path.extname(fullPath).toLowerCase(),
      });
    });

    connection.on('RETR', (error, filePath) => {
      logMessage('ftp', {
        event: 'FILE_DOWNLOADED',
        username,
        ip: connection.ip,
        filePath,
        error: error ? error.message : null,
      });
    });

    connection.on('RNTO', (error, filePath) => {
      logMessage('ftp', {
        event: 'FILE_RENAMED',
        username,
        ip: connection.ip,
        filePath,
      });
    });

    connection.on('DELE', (error, filePath) => {
      logMessage('ftp', {
        event: 'FILE_DELETED',
        username,
        ip: connection.ip,
        filePath,
      });
    });

    connection.on('MKD', (error, dirPath) => {
      logMessage('ftp', {
        event: 'DIR_CREATED',
        username,
        ip: connection.ip,
        dirPath,
      });
    });
  });

  ftpServer.on('client-error', ({ context, error }) => {
    console.error(`[FTP] Client error: ${error.message}`);
    logMessage('ftp', {
      event: 'CLIENT_ERROR',
      error: error.message,
    });
  });

  ftpServer.listen()
    .then(() => {
      console.log(`[FTP] Server listening on port ${port} (passive: ${passivePortRange})`);
    })
    .catch((err) => {
      if (err.code === 'EACCES') {
        console.error(`[FTP] Port ${port} requires root/sudo. Trying port 2121...`);
        // Retry on non-privileged port
        return startFtpServer(2121, passivePortRange);
      }
      console.error(`[FTP] Failed to start: ${err.message}`);
    });

  return ftpServer;
}

module.exports = { startFtpServer, FTP_ROOT };
