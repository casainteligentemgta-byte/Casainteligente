import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { SupabaseClient } from '@supabase/supabase-js';
import { botonesDe, capturarTelegram, crearFakeSupabase } from '@/lib/telegram/testing/fakeSupabase';
import { enviarMenuIngreso } from '@/lib/telegram/menuCargaTelegram';
import { procesarComandoTelegram } from '@/lib/telegram/commands';
import {
  esCallbackCamionGranel,
  manejarComandoCamionGranelTelegram,
} from '@/lib/telegram/camionGranelTelegram';

const CHAT = '900';
const OBRA = 'e45497e0-5c4f-41dc-bc68-aa2274b1e100';
const ALM = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1';

describe('comando /camion y botón en /ingreso', () => {
  let telegram: ReturnType<typeof capturarTelegram>;
  beforeEach(() => {
    telegram = capturarTelegram();
  });
  afterEach(() => telegram.restaurar());

  it('reconoce /camion', () => {
    const r = procesarComandoTelegram('/camion');
    assert.equal(r.handled, true);
    assert.equal(r.comandoCamion, true);
    assert.equal(esCallbackCamionGranel('cmg:ok'), true);
    assert.equal(esCallbackCamionGranel('cg:camion'), false);
  });

  it('el menú /ingreso incluye Camión a granel', async () => {
    const db = crearFakeSupabase();
    await enviarMenuIngreso(db as unknown as SupabaseClient, CHAT);
    const textos = botonesDe(telegram.enviados.at(-1));
    assert.ok(textos.includes('🚛 Camión a granel'));
  });

  it('si hay un solo almacén de la obra, lo elige y pide la foto de placa', async () => {
    const db = crearFakeSupabase({
      ci_telegram_estados: [],
      ci_proyectos: [{ id: OBRA, nombre: 'Rancho Flamboyant', entidad_id: 'ent-1' }],
      inv_ubicaciones: [
        {
          id: ALM,
          ci_proyecto_id: OBRA,
          nombre: 'Almacén Rancho',
          activo: true,
          tipo: 'almacen_central',
        },
      ],
      ci_proyecto_nomina: [{ telegram_chat_id: CHAT, rol: 'depositario', activo: true, proyecto_id: OBRA }],
      ci_usuarios_sistema_telegram: [],
    });
    await manejarComandoCamionGranelTelegram(db as unknown as SupabaseClient, CHAT);
    const textos = telegram.enviados.map((e) => String(e.text ?? '')).join('\n');
    assert.match(textos, /foto de la placa/i);
    const estado = db.tablas.ci_telegram_estados[0];
    assert.equal(estado.contexto, 'camion_granel');
    assert.equal(estado.proyecto_id, OBRA);
  });
});
