const { Aedes } = require("aedes");
const aedes = new Aedes();
const net = require("net");
const { logMessage } = require("./logger");
const { parseMessage, extractFrames } = require("./jt808-parser");

/**
 * Start MQTT broker for devices that send data over MQTT
 *
 * Devices can publish to any topic. All messages are logged.
 * If a device publishes raw JT808 hex data, it will be parsed.
 */
function startMqttServer(port = 1883) {
  const server = net.createServer(aedes.handle);

  aedes.on("client", (client) => {
    console.log(`[MQTT] Client connected: ${client.id}`);
    logMessage("mqtt", {
      event: "CLIENT_CONNECTED",
      clientId: client.id,
    });
  });

  aedes.on("clientDisconnect", (client) => {
    console.log(`[MQTT] Client disconnected: ${client.id}`);
    logMessage("mqtt", {
      event: "CLIENT_DISCONNECTED",
      clientId: client.id,
    });
  });

  aedes.on("publish", (packet, client) => {
    // Ignore internal MQTT system messages
    if (!client || packet.topic.startsWith("$SYS")) return;

    const payload = packet.payload;
    const topic = packet.topic;
    const clientId = client ? client.id : "unknown";

    let logEntry = {
      event: "PUBLISH",
      clientId,
      topic,
      qos: packet.qos,
      payloadLength: payload.length,
    };

    // Try to parse as JT808 binary if it starts with 0x7E
    if (payload.length > 0 && payload[0] === 0x7e) {
      try {
        const { frames } = extractFrames(payload);
        if (frames.length > 0) {
          logEntry.jt808Messages = frames.map((f) => parseMessage(f));
          logEntry.payloadType = "JT808_BINARY";
        }
      } catch {
        // Not JT808, treat as raw
      }
    }

    // Try to parse as JSON
    if (!logEntry.payloadType) {
      try {
        logEntry.payloadJson = JSON.parse(payload.toString("utf8"));
        logEntry.payloadType = "JSON";
      } catch {
        // Not JSON
      }
    }

    // Try as hex string representing JT808
    if (!logEntry.payloadType) {
      const str = payload.toString("utf8").trim();
      if (/^[0-9a-fA-F\s]+$/.test(str) && str.length > 10) {
        try {
          const hexBuf = Buffer.from(str.replace(/\s/g, ""), "hex");
          if (hexBuf[0] === 0x7e) {
            const { frames } = extractFrames(hexBuf);
            if (frames.length > 0) {
              logEntry.jt808Messages = frames.map((f) => parseMessage(f));
              logEntry.payloadType = "JT808_HEX_STRING";
            }
          }
        } catch {
          // Not valid hex
        }
      }
    }

    // Fallback: log as text/binary
    if (!logEntry.payloadType) {
      if (payload.every((b) => b >= 0x20 && b < 0x7f)) {
        logEntry.payloadText = payload.toString("utf8");
        logEntry.payloadType = "TEXT";
      } else {
        logEntry.payloadHex = payload.toString("hex");
        logEntry.payloadType = "BINARY";
      }
    }

    logMessage("mqtt", logEntry);
  });

  aedes.on("subscribe", (subscriptions, client) => {
    if (client) {
      logMessage("mqtt", {
        event: "SUBSCRIBE",
        clientId: client.id,
        topics: subscriptions.map((s) => ({ topic: s.topic, qos: s.qos })),
      });
    }
  });

  server.listen(port, "0.0.0.0", () => {
    console.log(`[MQTT] Broker listening on port ${port}`);
  });

  server.on("error", (err) => {
    console.error(`[MQTT] Server error: ${err.message}`);
  });

  return server;
}

module.exports = { startMqttServer };
