/**
 * JT/T 808 Protocol Parser
 *
 * Message structure: 0x7E | Header | Body | Checksum | 0x7E
 *
 * Escape rules:
 *   0x7E <-> 0x7D 0x02
 *   0x7D <-> 0x7D 0x01
 *
 * Header (12 or 16 bytes):
 *   - Message ID:        2 bytes (WORD)
 *   - Body Attributes:   2 bytes (WORD)
 *   - Terminal Phone:    6 bytes (BCD)
 *   - Sequence Number:   2 bytes (WORD)
 *   - [Sub-package info: 4 bytes if bit 13 of attributes is set]
 *
 * Checksum: XOR of all bytes from header through body
 */

const MESSAGE_IDS = {
  // Terminal -> Platform
  0x0001: 'TERMINAL_GENERAL_RESPONSE',
  0x0002: 'TERMINAL_HEARTBEAT',
  0x0100: 'TERMINAL_REGISTER',
  0x0102: 'TERMINAL_AUTH',
  0x0104: 'QUERY_PARAMS_RESPONSE',
  0x0200: 'LOCATION_REPORT',
  0x0201: 'LOCATION_QUERY_RESPONSE',
  0x0704: 'BULK_LOCATION_UPLOAD',
  0x0800: 'MULTIMEDIA_EVENT_UPLOAD',
  0x0801: 'MULTIMEDIA_DATA_UPLOAD',
  0x0802: 'STORED_MEDIA_RETRIEVAL_RESPONSE',
  0x0900: 'DATA_UPLINK_TRANSPARENT',
  0x1003: 'TERMINAL_AV_ATTRIBUTES',
  0x1205: 'TERMINAL_AV_RESOURCE_LIST',
  0x1206: 'FILE_UPLOAD_COMPLETE',
  0x1210: 'ALARM_ATTACHMENT_INFO',
  0x1211: 'FILE_INFO_UPLOAD',
  0x1212: 'FILE_UPLOAD_COMPLETE_MSG',

  // Platform -> Terminal
  0x8001: 'PLATFORM_GENERAL_RESPONSE',
  0x8100: 'TERMINAL_REGISTER_RESPONSE',
  0x8103: 'SET_TERMINAL_PARAMS',
  0x8104: 'QUERY_TERMINAL_PARAMS',
  0x8105: 'TERMINAL_CONTROL',
  0x8201: 'LOCATION_QUERY',
  0x8300: 'TEXT_MESSAGE_DELIVERY',
  0x8800: 'MULTIMEDIA_DATA_UPLOAD_RESPONSE',
  0x8801: 'CAMERA_SHOOT_COMMAND',
  0x8802: 'STORED_MEDIA_RETRIEVAL',
  0x8803: 'STORED_MEDIA_UPLOAD_COMMAND',
  0x8900: 'DATA_DOWNLINK_TRANSPARENT',
  0x9101: 'REALTIME_VIDEO_REQUEST',
  0x9102: 'AV_REALTIME_CONTROL',
  0x9105: 'AV_TRANSMISSION_STATUS',
  0x9201: 'REMOTE_PLAYBACK_REQUEST',
  0x9202: 'REMOTE_PLAYBACK_CONTROL',
  0x9205: 'QUERY_RESOURCE_LIST',
  0x9206: 'FILE_UPLOAD_INSTRUCTION',
  0x9207: 'FILE_UPLOAD_CONTROL',
  0x9208: 'ALARM_ATTACHMENT_UPLOAD_INSTRUCTION',
  0x9212: 'FILE_UPLOAD_COMPLETE_RESPONSE',
};

const ALARM_FLAGS = {
  0: 'EMERGENCY',
  1: 'OVERSPEED',
  2: 'FATIGUE_DRIVING',
  3: 'DANGER_AHEAD',
  4: 'GNSS_FAULT',
  5: 'GNSS_ANTENNA_OPEN',
  6: 'GNSS_ANTENNA_SHORT',
  7: 'MAIN_POWER_UNDERVOLTAGE',
  8: 'MAIN_POWER_OFF',
  9: 'LCD_FAULT',
  10: 'TTS_FAULT',
  11: 'CAMERA_FAULT',
  18: 'CUMULATIVE_DRIVING_OVERTIME',
  19: 'PARKING_OVERTIME',
  20: 'ENTER_AREA',
  21: 'LEAVE_AREA',
  22: 'ENTER_ROUTE',
  23: 'LEAVE_ROUTE',
  24: 'ROUTE_TRAVEL_TIME_INSUFFICIENT',
  25: 'ROUTE_TRAVEL_TIME_EXCEEDED',
  26: 'VSS_FAULT',
  27: 'FUEL_ABNORMAL',
  28: 'VEHICLE_STOLEN',
  29: 'ILLEGAL_IGNITION',
  30: 'ILLEGAL_DISPLACEMENT',
  31: 'COLLISION_ALARM',
};

const STATUS_FLAGS = {
  0: 'ACC_ON',
  1: 'POSITIONED',
  2: 'SOUTH_LATITUDE',
  3: 'WEST_LONGITUDE',
  4: 'STOPPED',
  10: 'OIL_CUT',
  11: 'CIRCUIT_CUT',
  12: 'DOOR_LOCKED',
  13: 'FRONT_DOOR_OPEN',
  14: 'MIDDLE_DOOR_OPEN',
  15: 'REAR_DOOR_OPEN',
  16: 'DRIVER_DOOR_OPEN',
  17: 'OTHER_DOOR_OPEN',
  18: 'GPS_POSITIONING',
  19: 'BEIDOU_POSITIONING',
  20: 'GLONASS_POSITIONING',
  21: 'GALILEO_POSITIONING',
};

/**
 * Unescape a JT808 frame (remove 0x7E markers and reverse escape sequences)
 */
function unescape(buf) {
  const result = [];
  let i = 0;
  while (i < buf.length) {
    if (buf[i] === 0x7d && i + 1 < buf.length) {
      if (buf[i + 1] === 0x02) {
        result.push(0x7e);
        i += 2;
      } else if (buf[i + 1] === 0x01) {
        result.push(0x7d);
        i += 2;
      } else {
        result.push(buf[i]);
        i++;
      }
    } else {
      result.push(buf[i]);
      i++;
    }
  }
  return Buffer.from(result);
}

/**
 * Escape data for sending (add escape sequences)
 */
function escape(buf) {
  const result = [];
  for (let i = 0; i < buf.length; i++) {
    if (buf[i] === 0x7e) {
      result.push(0x7d, 0x02);
    } else if (buf[i] === 0x7d) {
      result.push(0x7d, 0x01);
    } else {
      result.push(buf[i]);
    }
  }
  return Buffer.from(result);
}

/**
 * Calculate XOR checksum
 */
function calcChecksum(buf) {
  let cs = 0;
  for (let i = 0; i < buf.length; i++) {
    cs ^= buf[i];
  }
  return cs;
}

/**
 * Decode BCD-encoded phone number
 */
function decodeBCD(buf) {
  let result = '';
  for (let i = 0; i < buf.length; i++) {
    result += ((buf[i] >> 4) & 0x0f).toString(16);
    result += (buf[i] & 0x0f).toString(16);
  }
  return result.replace(/^0+/, '') || '0';
}

/**
 * Encode phone number to BCD
 */
function encodeBCD(phone, len) {
  phone = phone.padStart(len * 2, '0');
  const buf = Buffer.alloc(len);
  for (let i = 0; i < len; i++) {
    const hi = parseInt(phone[i * 2], 16);
    const lo = parseInt(phone[i * 2 + 1], 16);
    buf[i] = (hi << 4) | lo;
  }
  return buf;
}

/**
 * Extract all complete frames from a buffer (split on 0x7E boundaries)
 */
function extractFrames(data) {
  const frames = [];
  let start = -1;

  for (let i = 0; i < data.length; i++) {
    if (data[i] === 0x7e) {
      if (start === -1) {
        start = i;
      } else {
        // Found end marker - extract frame content (between the 0x7E markers)
        if (i - start > 1) {
          frames.push(data.slice(start + 1, i));
        }
        start = i; // This 0x7E could be the start of the next frame
      }
    }
  }

  // Return remaining unprocessed bytes
  const remaining = start === -1 ? data : data.slice(start);
  return { frames, remaining };
}

/**
 * Parse a single JT808 message (already stripped of 0x7E markers)
 */
function parseMessage(rawFrame) {
  const frame = unescape(rawFrame);

  if (frame.length < 13) {
    return { error: 'Frame too short', raw: rawFrame.toString('hex') };
  }

  // Verify checksum (last byte)
  const checksum = frame[frame.length - 1];
  const calculated = calcChecksum(frame.slice(0, frame.length - 1));
  const checksumValid = checksum === calculated;

  // Parse header
  const messageId = frame.readUInt16BE(0);
  const bodyAttributes = frame.readUInt16BE(2);
  const terminalPhone = decodeBCD(frame.slice(4, 10));
  const sequenceNumber = frame.readUInt16BE(10);

  const bodyLength = bodyAttributes & 0x03ff;
  const hasSubPackage = (bodyAttributes >> 13) & 1;

  let headerLen = 12;
  let totalPackets = 0;
  let packetIndex = 0;

  if (hasSubPackage) {
    totalPackets = frame.readUInt16BE(12);
    packetIndex = frame.readUInt16BE(14);
    headerLen = 16;
  }

  const body = frame.slice(headerLen, headerLen + bodyLength);
  const messageName = MESSAGE_IDS[messageId] || `UNKNOWN_0x${messageId.toString(16).padStart(4, '0')}`;

  const parsed = {
    messageId: `0x${messageId.toString(16).padStart(4, '0')}`,
    messageIdNum: messageId,
    messageName,
    terminalPhone,
    sequenceNumber,
    bodyLength,
    checksumValid,
    hasSubPackage,
    ...(hasSubPackage && { totalPackets, packetIndex }),
    raw: rawFrame.toString('hex'),
  };

  // Parse body based on message type
  try {
    const bodyData = parseBody(messageId, body);
    if (bodyData) parsed.data = bodyData;
  } catch (e) {
    parsed.bodyParseError = e.message;
    parsed.bodyHex = body.toString('hex');
  }

  if (!parsed.data && body.length > 0) {
    parsed.bodyHex = body.toString('hex');
  }

  return parsed;
}

/**
 * Parse message body based on message ID
 */
function parseBody(messageId, body) {
  switch (messageId) {
    case 0x0001: return parseTerminalGeneralResponse(body);
    case 0x0002: return { type: 'heartbeat' };
    case 0x0100: return parseTerminalRegister(body);
    case 0x0102: return parseTerminalAuth(body);
    case 0x0200: return parseLocationReport(body);
    case 0x0704: return parseBulkLocationUpload(body);
    case 0x0800: return parseMultimediaEvent(body);
    case 0x0801: return parseMultimediaDataUpload(body);
    case 0x8001: return parsePlatformGeneralResponse(body);
    case 0x8100: return parseTerminalRegisterResponse(body);
    default: return null;
  }
}

function parseTerminalGeneralResponse(body) {
  if (body.length < 5) return null;
  const resultMap = { 0: 'SUCCESS', 1: 'FAILURE', 2: 'MESSAGE_ERROR', 3: 'NOT_SUPPORTED' };
  return {
    responseSeq: body.readUInt16BE(0),
    responseId: `0x${body.readUInt16BE(2).toString(16).padStart(4, '0')}`,
    result: resultMap[body[4]] || body[4],
  };
}

function parsePlatformGeneralResponse(body) {
  if (body.length < 5) return null;
  const resultMap = { 0: 'SUCCESS', 1: 'FAILURE', 2: 'MESSAGE_ERROR', 3: 'NOT_SUPPORTED', 4: 'ALARM_CONFIRMED' };
  return {
    responseSeq: body.readUInt16BE(0),
    responseId: `0x${body.readUInt16BE(2).toString(16).padStart(4, '0')}`,
    result: resultMap[body[4]] || body[4],
  };
}

function parseTerminalRegister(body) {
  if (body.length < 25) return null;
  const result = {
    provinceId: body.readUInt16BE(0),
    cityId: body.readUInt16BE(2),
    manufacturerId: body.slice(4, 9).toString('ascii').replace(/\0/g, ''),
    terminalModel: body.slice(9, 17).toString('ascii').replace(/\0/g, '').trim(),
    terminalId: body.slice(17, 24).toString('ascii').replace(/\0/g, '').trim(),
    plateColor: body[24],
  };
  if (body.length > 25) {
    result.plateNumber = body.slice(25).toString('utf8').replace(/\0/g, '');
  }
  return result;
}

function parseTerminalAuth(body) {
  return { authCode: body.toString('ascii').replace(/\0/g, '') };
}

function parseTerminalRegisterResponse(body) {
  if (body.length < 3) return null;
  const resultMap = {
    0: 'SUCCESS', 1: 'VEHICLE_ALREADY_REGISTERED',
    2: 'VEHICLE_NOT_IN_DB', 3: 'TERMINAL_ALREADY_REGISTERED', 4: 'VEHICLE_NOT_IN_DB',
  };
  const result = {
    responseSeq: body.readUInt16BE(0),
    result: resultMap[body[2]] || body[2],
  };
  if (body[2] === 0 && body.length > 3) {
    result.authCode = body.slice(3).toString('ascii');
  }
  return result;
}

function parseLocationReport(body) {
  if (body.length < 28) return null;

  const alarmFlags = body.readUInt32BE(0);
  const statusFlags = body.readUInt32BE(4);
  const latitude = body.readUInt32BE(8) / 1e6;
  const longitude = body.readUInt32BE(12) / 1e6;
  const altitude = body.readUInt16BE(16);
  const speed = body.readUInt16BE(18) / 10;
  const direction = body.readUInt16BE(20);

  // BCD timestamp: YYMMDDHHmmss
  const timeBuf = body.slice(22, 28);
  const timestamp = `20${decodeBCD(timeBuf.slice(0, 1))}` +
    `-${decodeBCD(timeBuf.slice(1, 2))}` +
    `-${decodeBCD(timeBuf.slice(2, 3))}` +
    ` ${decodeBCD(timeBuf.slice(3, 4))}` +
    `:${decodeBCD(timeBuf.slice(4, 5))}` +
    `:${decodeBCD(timeBuf.slice(5, 6))}`;

  // Decode active alarms
  const activeAlarms = [];
  for (let bit = 0; bit < 32; bit++) {
    if ((alarmFlags >> bit) & 1) {
      activeAlarms.push(ALARM_FLAGS[bit] || `BIT_${bit}`);
    }
  }

  // Decode status
  const activeStatus = [];
  for (let bit = 0; bit < 32; bit++) {
    if ((statusFlags >> bit) & 1) {
      activeStatus.push(STATUS_FLAGS[bit] || `BIT_${bit}`);
    }
  }

  const location = {
    alarmFlags: `0x${alarmFlags.toString(16).padStart(8, '0')}`,
    activeAlarms,
    statusFlags: `0x${statusFlags.toString(16).padStart(8, '0')}`,
    activeStatus,
    latitude: (statusFlags & 0x04) ? -latitude : latitude,
    longitude: (statusFlags & 0x08) ? -longitude : longitude,
    altitude,
    speed,
    direction,
    timestamp,
  };

  // Parse extra information (附加信息) after byte 28
  if (body.length > 28) {
    location.extras = parseLocationExtras(body.slice(28));
  }

  return location;
}

function parseLocationExtras(buf) {
  const extras = {};
  let i = 0;
  while (i + 2 <= buf.length) {
    const id = buf[i];
    const len = buf[i + 1];
    if (i + 2 + len > buf.length) break;
    const value = buf.slice(i + 2, i + 2 + len);

    switch (id) {
      case 0x01: extras.mileage = value.readUInt32BE(0) / 10; break; // km
      case 0x02: extras.fuel = value.readUInt16BE(0) / 10; break; // L
      case 0x03: extras.speed = value.readUInt16BE(0) / 10; break; // km/h (from recorder)
      case 0x04: extras.manualAlarmEventId = value.readUInt16BE(0); break;
      case 0x25: extras.extStatusFlags = `0x${value.readUInt32BE(0).toString(16)}`; break;
      case 0x2A: extras.ioStatus = `0x${value.readUInt16BE(0).toString(16)}`; break;
      case 0x2B: extras.analogInput = `0x${value.readUInt32BE(0).toString(16)}`; break;
      case 0x30: extras.signalStrength = value[0]; break;
      case 0x31: extras.gnssSatelliteCount = value[0]; break;
      default:
        extras[`extra_0x${id.toString(16)}`] = value.toString('hex');
    }
    i += 2 + len;
  }
  return extras;
}

function parseBulkLocationUpload(body) {
  if (body.length < 5) return null;
  const count = body.readUInt16BE(0);
  const type = body[2]; // 0=normal, 1=blind-area补传
  const locations = [];
  let offset = 3;

  for (let i = 0; i < count && offset < body.length; i++) {
    if (offset + 2 > body.length) break;
    const itemLen = body.readUInt16BE(offset);
    offset += 2;
    if (offset + itemLen > body.length) break;
    const locBody = body.slice(offset, offset + itemLen);
    const loc = parseLocationReport(locBody);
    if (loc) locations.push(loc);
    offset += itemLen;
  }

  return { count, type: type === 0 ? 'NORMAL' : 'BLIND_AREA_SUPPLEMENT', locations };
}

function parseMultimediaEvent(body) {
  if (body.length < 8) return null;
  const mediaTypeMap = { 0: 'IMAGE', 1: 'AUDIO', 2: 'VIDEO' };
  const eventMap = {
    0: 'PLATFORM_COMMAND', 1: 'TIMED_ACTION',
    2: 'THEFT_ALARM', 3: 'COLLISION_ALARM', 4: 'DOOR_OPEN',
  };
  return {
    mediaId: body.readUInt32BE(0),
    mediaType: mediaTypeMap[body[4]] || body[4],
    formatCode: body[5],
    eventCode: eventMap[body[6]] || body[6],
    channelId: body[7],
  };
}

function parseMultimediaDataUpload(body) {
  if (body.length < 36) return null;
  const mediaTypeMap = { 0: 'IMAGE', 1: 'AUDIO', 2: 'VIDEO' };
  const result = {
    mediaId: body.readUInt32BE(0),
    mediaType: mediaTypeMap[body[4]] || body[4],
    formatCode: body[5],
    eventCode: body[6],
    channelId: body[7],
  };
  // Location info is at bytes 8-35 (28 bytes)
  const locBody = body.slice(8, 36);
  result.location = parseLocationReport(locBody);
  // Media data follows
  if (body.length > 36) {
    result.mediaDataLength = body.length - 36;
    result.mediaDataHex = body.slice(36, Math.min(36 + 64, body.length)).toString('hex') + '...';
  }
  return result;
}

/**
 * Build a platform general response (0x8001)
 */
function buildPlatformResponse(terminalPhone, responseSeq, responseId, result) {
  const body = Buffer.alloc(5);
  body.writeUInt16BE(responseSeq, 0);
  body.writeUInt16BE(responseId, 2);
  body[4] = result; // 0=success

  return buildMessage(0x8001, terminalPhone, body);
}

/**
 * Build a terminal register response (0x8100)
 */
function buildRegisterResponse(terminalPhone, responseSeq, result, authCode) {
  const authBuf = authCode ? Buffer.from(authCode, 'ascii') : Buffer.alloc(0);
  const body = Buffer.alloc(3 + authBuf.length);
  body.writeUInt16BE(responseSeq, 0);
  body[2] = result;
  if (authBuf.length > 0) authBuf.copy(body, 3);

  return buildMessage(0x8100, terminalPhone, body);
}

// Shared sequence counter for platform messages
let platformSeq = 0;

/**
 * Build a complete JT808 message frame
 */
function buildMessage(messageId, terminalPhone, body) {
  const header = Buffer.alloc(12);
  header.writeUInt16BE(messageId, 0);
  header.writeUInt16BE(body.length, 2);
  encodeBCD(terminalPhone, 6).copy(header, 4);
  header.writeUInt16BE(platformSeq++ & 0xffff, 10);

  const payload = Buffer.concat([header, body]);
  const checksum = calcChecksum(payload);
  const withChecksum = Buffer.concat([payload, Buffer.from([checksum])]);
  const escaped = escape(withChecksum);

  return Buffer.concat([Buffer.from([0x7e]), escaped, Buffer.from([0x7e])]);
}

module.exports = {
  extractFrames,
  parseMessage,
  buildPlatformResponse,
  buildRegisterResponse,
  buildMessage,
  MESSAGE_IDS,
  decodeBCD,
  encodeBCD,
};
