/**
 * Test script: sends real JT808 packets (from device log) to the TCP server
 */
const net = require('net');
const { parseMessage, extractFrames } = require('./src/jt808-parser');

const TCP_PORT = parseInt(process.env.TCP_PORT || '5001');

// Real packets captured from device log
const testPackets = [
  // Terminal Auth (0x0102) - from jt2013_M1
  '7E 01 02 00 0D 07 70 76 77 91 67 00 03 38 33 30 37 37 30 37 36 37 37 39 31 36 B9 7E',
  // Location Report (0x0200) - with GPS data
  '7E 02 00 00 28 07 70 76 77 91 67 00 09 00 00 00 00 00 0C 00 03 01 1B 1B BC 04 66 32 B3 01 F4 00 00 00 00 23 01 01 10 01 24 25 04 00 00 00 00 30 01 16 31 01 06 21 7E',
  // Heartbeat (0x0002)
  '7E 00 02 00 00 07 70 76 77 91 67 00 06 84 7E',
  // Bulk Location (0x0704)
  '7E 07 04 00 2D 07 70 76 77 91 67 00 07 00 01 01 00 28 00 00 00 00 00 0C 00 0D 00 00 00 00 00 00 00 00 00 00 00 00 00 00 23 01 01 10 00 25 25 04 00 00 00 00 30 01 00 31 01 00 B6 7E',
];

// First: test the parser standalone
console.log('=== Parser Test ===\n');
for (const hex of testPackets) {
  const buf = Buffer.from(hex.replace(/\s/g, ''), 'hex');
  const { frames } = extractFrames(buf);
  for (const frame of frames) {
    const parsed = parseMessage(frame);
    console.log(`${parsed.messageName} (${parsed.messageId}) from ${parsed.terminalPhone}:`);
    if (parsed.data) console.log('  Data:', JSON.stringify(parsed.data, null, 4));
    console.log(`  Checksum valid: ${parsed.checksumValid}`);
    console.log();
  }
}

// Then: send to TCP server if it's running
console.log('=== Sending to TCP server on port', TCP_PORT, '===\n');
const client = net.createConnection({ port: TCP_PORT, host: '127.0.0.1' }, () => {
  console.log('Connected to TCP server');

  let i = 0;
  function sendNext() {
    if (i >= testPackets.length) {
      console.log('\nAll packets sent. Waiting for responses...');
      setTimeout(() => {
        client.end();
        console.log('Done.');
      }, 2000);
      return;
    }

    const buf = Buffer.from(testPackets[i].replace(/\s/g, ''), 'hex');
    console.log(`Sending: ${testPackets[i].substring(0, 50)}...`);
    client.write(buf);
    i++;
    setTimeout(sendNext, 500);
  }

  sendNext();
});

client.on('data', (data) => {
  console.log(`Received response: ${data.toString('hex')}`);
  const { frames } = extractFrames(data);
  for (const frame of frames) {
    const parsed = parseMessage(frame);
    console.log(`  -> ${parsed.messageName} result=${parsed.data?.result || 'N/A'}`);
  }
});

client.on('error', (err) => {
  if (err.code === 'ECONNREFUSED') {
    console.log('TCP server not running. Start it with: npm start');
  } else {
    console.error('Connection error:', err.message);
  }
});
