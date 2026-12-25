import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  cuerpoBusquedaAcsEvent,
  esEventoDeAcceso,
  instanteEvento,
  normalizarIdentificador,
  parsearAcsEvent,
  parsearPush,
  tipoDesdeAttendanceStatus,
} from './hikvision';

const jsonPush = JSON.stringify({
  ipAddress: '192.168.1.64',
  dateTime: '2026-12-21T07:01:02-04:00',
  eventType: 'AccessControllerEvent',
  eventState: 'active',
  AccessControllerEvent: {
    majorEventType: 5,
    subEventType: 75,
    name: 'Prueba',
    employeeNoString: '12345678',
    currentVerifyMode: 'face',
    attendanceStatus: 'checkIn',
    serialNo: 321,
  },
});

const xmlPush = `<?xml version="1.0" encoding="UTF-8"?>
<EventNotificationAlert version="2.0" xmlns="http://www.isapi.org/ver20/XMLSchema">
  <ipAddress>192.168.1.64</ipAddress>
  <dateTime>2026-12-21T16:05:00-04:00</dateTime>
  <eventType>AccessControllerEvent</eventType>
  <AccessControllerEvent>
    <majorEventType>5</majorEventType>
    <subEventType>75</subEventType>
    <employeeNoString>V-12.345.678</employeeNoString>
    <attendanceStatus>checkOut</attendanceStatus>
    <serialNo>322</serialNo>
  </AccessControllerEvent>
</EventNotificationAlert>`;

describe('hikvision ISAPI', () => {
  it('push JSON', () => {
    const r = parsearPush(Buffer.from(jsonPush), 'application/json');
    assert.equal(r.eventos.length, 1);
    const e = r.eventos[0];
    assert.equal(e.employeeNo, '12345678');
    assert.equal(e.major, 5);
    assert.equal(esEventoDeAcceso(e), true);
    assert.equal(tipoDesdeAttendanceStatus(e.attendanceStatus), 'entrada');
    assert.equal(instanteEvento(e.tiempo), '2026-12-21T11:01:02.000Z');
  });

  it('push XML', () => {
    const r = parsearPush(Buffer.from(xmlPush), 'application/xml');
    assert.equal(r.eventos[0].employeeNo, 'V-12.345.678');
    assert.equal(tipoDesdeAttendanceStatus(r.eventos[0].attendanceStatus), 'salida');
    assert.equal(normalizarIdentificador(r.eventos[0].employeeNo), '12345678');
  });

  it('push multipart con foto', () => {
    const b = 'MIME_boundary';
    const foto = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
    const body = Buffer.concat([
      Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="event_log"\r\nContent-Type: application/json\r\n\r\n${jsonPush}\r\n`),
      Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="Picture"\r\nContent-Type: image/jpeg\r\n\r\n`),
      foto,
      Buffer.from(`\r\n--${b}--\r\n`),
    ]);
    const r = parsearPush(body, `multipart/form-data; boundary=${b}`);
    assert.equal(r.eventos.length, 1);
    assert.equal(r.foto?.length, 4);
  });

  it('evento sin persona se ignora', () => {
    const r = parsearPush(Buffer.from(JSON.stringify({ eventType: 'AccessControllerEvent', AccessControllerEvent: { majorEventType: 5, subEventType: 21 } })), 'application/json');
    assert.equal(r.eventos.length, 1);
    assert.equal(esEventoDeAcceso(r.eventos[0]), false);
  });

  it('hora sin zona usa UTC-4', () => {
    assert.equal(instanteEvento('2026-12-21T07:00:00'), '2026-12-21T11:00:00.000Z');
  });

  it('pull AcsEvent', () => {
    const r = parsearAcsEvent({
      AcsEvent: {
        searchID: '1',
        responseStatusStrg: 'MORE',
        numOfMatches: 1,
        totalMatches: 2,
        InfoList: [{ major: 5, minor: 75, time: '2026-12-21T07:00:00-04:00', employeeNoString: '99', serialNo: 5 }],
      },
    });
    assert.equal(r.eventos[0].employeeNo, '99');
    assert.equal(r.masResultados, true);
    const body = cuerpoBusquedaAcsEvent({ searchId: '1', posicion: 0, desde: 'a', hasta: 'b' }) as { AcsEventCond: { major: number } };
    assert.equal(body.AcsEventCond.major, 5);
  });
});
