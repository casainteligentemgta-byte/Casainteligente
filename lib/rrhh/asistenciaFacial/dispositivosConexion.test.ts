import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cifrarSecreto, descifrarSecreto } from './cifradoDispositivo';
import { hostPermitido, hostValido } from './hikvisionConexion';

describe('cifrado de contraseña de terminal', () => {
  it('cifra y recupera la contraseña sin guardarla en claro', () => {
    process.env.ASISTENCIA_DISPOSITIVOS_KEY = 'clave-de-prueba';
    const c = cifrarSecreto('secreto-terminal');
    assert.ok(c);
    assert.equal(c!.includes('secreto-terminal'), false);
    assert.equal(descifrarSecreto(c), 'secreto-terminal');
  });

  it('rechaza un texto alterado', () => {
    process.env.ASISTENCIA_DISPOSITIVOS_KEY = 'clave-de-prueba';
    const c = cifrarSecreto('abc')!;
    assert.equal(descifrarSecreto(c.slice(0, -2) + 'zz'), null);
  });
});

describe('host de terminal', () => {
  it('acepta IP y nombre', () => {
    assert.equal(hostValido('192.168.1.64'), true);
    assert.equal(hostValido('terminal.obra.local'), true);
  });
  it('rechaza URL y metadatos', () => {
    assert.equal(hostValido('http://192.168.1.64'), false);
    assert.equal(hostPermitido('169.254.169.254'), false);
  });
});
