// packages/editor/src/core/commands/__tests__/CommandRefusedError.test.ts
/**
 * Tests de CommandRefusedError : champs, nom, message en français et
 * `instanceof`.
 */

import { CommandRefusedError } from '../CommandRefusedError';

describe('CommandRefusedError', () => {
  it('carries the reason and the command label', () => {
    // Arrange / Act
    const error = new CommandRefusedError('Déplacer', 'calque verrouillé');

    // Assert
    expect(error.reason).toBe('calque verrouillé');
    expect(error.commandLabel).toBe('Déplacer');
    expect(error.name).toBe('CommandRefusedError');
    expect(error.message).toBe('La commande « Déplacer » a été refusée : calque verrouillé');
  });

  it('is an instance of both CommandRefusedError and Error', () => {
    // Arrange / Act
    const error: unknown = new CommandRefusedError('Déplacer', 'verrou');

    // Assert
    expect(error).toBeInstanceOf(CommandRefusedError);
    expect(error).toBeInstanceOf(Error);
  });

  it('has no diagnostics with the two-argument constructor', () => {
    const error = new CommandRefusedError('Déplacer', 'verrou');
    expect(error.diagnostics).toBeUndefined();
  });

  it('carries the diagnostics given as third argument', () => {
    const diagnostics = [{ severity: 'error' as const, message: 'verrou', code: 'x' }];
    const error = new CommandRefusedError('Déplacer', 'verrou', diagnostics);
    expect(error.diagnostics).toEqual(diagnostics);
    expect(error.reason).toBe('verrou');
  });
});

describe('CommandRefusedError diagnostics ownership', () => {
  it('stores a frozen copy of the diagnostics', () => {
    const diagnostics = [{ severity: 'error' as const, message: 'verrou' }];
    const error = new CommandRefusedError('Déplacer', 'verrou', diagnostics);
    diagnostics.push({ severity: 'error', message: 'ajout' });
    expect(error.diagnostics).toHaveLength(1);
    expect(Object.isFrozen(error.diagnostics)).toBe(true);
  });

  it('treats an empty list as no diagnostics', () => {
    expect(new CommandRefusedError('Déplacer', 'verrou', []).diagnostics).toBeUndefined();
  });
});
