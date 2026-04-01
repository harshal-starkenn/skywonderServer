const net = require('net');
const { extractFrames, parseMessage, buildPlatformResponse, buildRegisterResponse } = require('./jt808-parser');
const { logMessage } = require('./logger');

/**
 * Start the TCP server for JT/T 808 protocol devices
 */
function startTcpServer(port = 5001) {
  const server = net.createServer((socket) => {
    const remoteAddr = `${socket.remoteAddress}:${socket.remotePort}`;
    console.log(`[TCP] New connection from ${remoteAddr}`);

    let buffer = Buffer.alloc(0);
    let terminalPhone = null;

    socket.on('data', (data) => {
      buffer = Buffer.concat([buffer, data]);

      // Log raw hex for debugging
      logMessage('tcp', {
        event: 'RAW_DATA',
        remoteAddr,
        terminalPhone,
        hex: data.toString('hex'),
        length: data.length,
      });

      const { frames, remaining } = extractFrames(buffer);
      buffer = remaining;

      for (const frame of frames) {
        try {
          const parsed = parseMessage(frame);
          terminalPhone = parsed.terminalPhone || terminalPhone;

          // Log the parsed message
          logMessage('tcp', {
            event: 'MESSAGE',
            remoteAddr,
            ...parsed,
          });

          // Send appropriate responses
          const response = handleMessage(parsed, socket);
          if (response) {
            socket.write(response);
            logMessage('tcp', {
              event: 'RESPONSE_SENT',
              remoteAddr,
              terminalPhone,
              responseHex: response.toString('hex'),
            });
          }
        } catch (err) {
          logMessage('tcp', {
            event: 'PARSE_ERROR',
            remoteAddr,
            error: err.message,
            frameHex: frame.toString('hex'),
          });
        }
      }
    });

    socket.on('close', () => {
      console.log(`[TCP] Connection closed: ${remoteAddr} (terminal: ${terminalPhone || 'unknown'})`);
      logMessage('tcp', {
        event: 'DISCONNECT',
        remoteAddr,
        terminalPhone,
      });
    });

    socket.on('error', (err) => {
      console.error(`[TCP] Socket error from ${remoteAddr}: ${err.message}`);
      logMessage('tcp', {
        event: 'SOCKET_ERROR',
        remoteAddr,
        terminalPhone,
        error: err.message,
      });
    });
  });

  server.listen(port, '0.0.0.0', () => {
    console.log(`[TCP] JT/T 808 server listening on port ${port}`);
  });

  server.on('error', (err) => {
    console.error(`[TCP] Server error: ${err.message}`);
  });

  return server;
}

/**
 * Handle incoming messages and return appropriate response buffer (or null)
 */
function handleMessage(parsed, socket) {
  const phone = parsed.terminalPhone;
  const seq = parsed.sequenceNumber;
  const msgId = parsed.messageIdNum;

  switch (msgId) {
    case 0x0100: {
      // Terminal Register -> respond with Register Response (success + auth code)
      const authCode = phone; // Use phone as auth code for simplicity
      console.log(`[TCP] Terminal registered: ${phone}`);
      return buildRegisterResponse(phone, seq, 0, authCode);
    }

    case 0x0102: {
      // Terminal Auth -> respond with Platform General Response (success)
      console.log(`[TCP] Terminal authenticated: ${phone}`);
      return buildPlatformResponse(phone, seq, msgId, 0);
    }

    case 0x0002: {
      // Heartbeat -> respond with Platform General Response
      return buildPlatformResponse(phone, seq, msgId, 0);
    }

    case 0x0200: {
      // Location Report -> respond with Platform General Response
      if (parsed.data) {
        const d = parsed.data;
        console.log(`[TCP] Location: ${phone} | lat=${d.latitude} lng=${d.longitude} spd=${d.speed}km/h | ${d.timestamp}`);
      }
      return buildPlatformResponse(phone, seq, msgId, 0);
    }

    case 0x0704: {
      // Bulk Location Upload -> respond with Platform General Response
      if (parsed.data) {
        console.log(`[TCP] Bulk locations: ${phone} | count=${parsed.data.count}`);
      }
      return buildPlatformResponse(phone, seq, msgId, 0);
    }

    case 0x0800:
    case 0x0801: {
      // Multimedia event/data upload -> respond with Platform General Response
      console.log(`[TCP] Multimedia upload from ${phone}`);
      return buildPlatformResponse(phone, seq, msgId, 0);
    }

    case 0x0001: {
      // Terminal General Response - no response needed
      return null;
    }

    case 0x0900: {
      // Transparent data uplink
      return buildPlatformResponse(phone, seq, msgId, 0);
    }

    case 0x1210:
    case 0x1211:
    case 0x1212:
    case 0x1206: {
      // Alarm/file upload messages
      return buildPlatformResponse(phone, seq, msgId, 0);
    }

    default: {
      // Default: send Platform General Response for any unhandled terminal message
      if (msgId < 0x8000) {
        return buildPlatformResponse(phone, seq, msgId, 0);
      }
      return null;
    }
  }
}

module.exports = { startTcpServer };
