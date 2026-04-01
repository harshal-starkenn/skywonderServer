const { startTcpServer } = require("./src/tcp-server");
const { startMqttServer } = require("./src/mqtt-server");
const { startFtpServer } = require("./src/ftp-server");
const { LOGS_DIR } = require("./src/logger");
const { FTP_ROOT } = require("./src/ftp-server");

// Configuration (override with environment variables)
const TCP_PORT = parseInt(process.env.TCP_PORT || "5001");
const MQTT_PORT = parseInt(process.env.MQTT_PORT || "1883");
const FTP_PORT = parseInt(process.env.FTP_PORT || "2121");
const FTP_PASSIVE_RANGE = process.env.FTP_PASSIVE_RANGE || "30000-30100";

console.log("=".repeat(60));
console.log("  ChinaSkyWoner - JT/T 808/1078 Device Server");
console.log("=".repeat(60));
console.log();
console.log("Starting services:");
console.log(`  TCP  (JT/T 808) : port ${TCP_PORT}`);
console.log(`  MQTT (Broker)   : port ${MQTT_PORT}`);
console.log(`  FTP  (Videos)   : port ${FTP_PORT}`);
console.log();
console.log(`Logs directory    : ${LOGS_DIR}`);
console.log(`FTP files         : ${FTP_ROOT}`);
console.log("=".repeat(60));
console.log();

// Start all servers
const tcpServer = startTcpServer(TCP_PORT);
const mqttServer = startMqttServer(MQTT_PORT);
const ftpServer = startFtpServer(FTP_PORT, FTP_PASSIVE_RANGE);

// Graceful shutdown
process.on("SIGINT", () => {
  console.log("\nShutting down...");
  tcpServer.close();
  mqttServer.close();
  process.exit(0);
});

process.on("SIGTERM", () => {
  console.log("\nShutting down...");
  tcpServer.close();
  mqttServer.close();
  process.exit(0);
});
