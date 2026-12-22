import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  esBucketRrhhPrivado,
  necesitaUrlFirmada,
  parseRefStorage,
  refStorageATexto,
} from '@/lib/storage/signedUrlRrhh';

describe('parseRefStorage', () => {
  it('lee URL pública de talento-firmas', () => {
    const u =
      'https://mibxmhiruhrbbwcjdvks.supabase.co/storage/v1/object/public/talento-firmas/abc-uuid/firma.png';
    assert.deepEqual(parseRefStorage(u), { bucket: 'talento-firmas', path: 'abc-uuid/firma.png' });
    assert.equal(necesitaUrlFirmada(u), true);
  });

  it('lee URL pública de talento-public con query', () => {
    const u =
      'https://x.supabase.co/storage/v1/object/public/talento-public/postulaciones/n1/s1/cedula.jpg?t=1';
    assert.deepEqual(parseRefStorage(u), {
      bucket: 'talento-public',
      path: 'postulaciones/n1/s1/cedula.jpg',
    });
  });

  it('lee storage:// y bucket/path', () => {
    assert.deepEqual(parseRefStorage('storage://worker-docs/captacion/e1/cedula.pdf'), {
      bucket: 'worker-docs',
      path: 'captacion/e1/cedula.pdf',
    });
    assert.deepEqual(parseRefStorage('documentos_rrhh/gacetas/a.pdf'), {
      bucket: 'documentos_rrhh',
      path: 'gacetas/a.pdf',
    });
    assert.equal(refStorageATexto({ bucket: 'ci-talento-media', path: 'x/y' }), 'storage://ci-talento-media/x/y');
  });

  it('no trata URLs ajenas ni buckets de almacén', () => {
    assert.equal(parseRefStorage('https://example.com/foto.jpg'), null);
    assert.equal(necesitaUrlFirmada('https://example.com/foto.jpg'), false);
    assert.equal(parseRefStorage('ci-proyectos-media/foo.jpg'), null);
    assert.equal(esBucketRrhhPrivado('talento-firmas'), true);
    assert.equal(esBucketRrhhPrivado('flota'), false);
  });

  it('vacío o basura', () => {
    assert.equal(parseRefStorage(''), null);
    assert.equal(parseRefStorage(null), null);
    assert.equal(necesitaUrlFirmada('   '), false);
  });
});
