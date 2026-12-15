// packages/editor/src/model/propertyTimelines/__tests__/diagnostics.test.ts
import { editorDiagnostic, errorDetail, hostReason, MAX_HOST_DIAGNOSTICS, sanitizeHostDiagnostics, withOperation } from '../diagnostics';
import type { EditorDiagnosticExtra } from '../diagnostics';

describe('editorDiagnostic', () => {
  it('builds a frozen error diagnostic sourced from the editor', () => {
    const diagnostic = editorDiagnostic('Refus', { code: 'transition-exists', fromFrame: 1, toFrame: 2 });
    expect(diagnostic).toEqual({ severity: 'error', message: 'Refus', source: 'editor', code: 'transition-exists', fromFrame: 1, toFrame: 2 });
    expect(Object.isFrozen(diagnostic)).toBe(true);
  });

  it('omits absent optional fields', () => {
    expect(Object.keys(editorDiagnostic('Refus'))).toEqual(['severity', 'message', 'source']);
  });
});

describe('sanitizeHostDiagnostics', () => {
  it('copies known fields only, forces the host source and drops a host-supplied layerId', () => {
    const raw = [{ severity: 'error', message: 'Non', property: 'x', code: 'mine', frame: 3, fromFrame: 1, toFrame: 2,
      layerId: 'spoofed', source: 'editor', extra: 'secret' }];
    const [item] = sanitizeHostDiagnostics(raw, 'host-validation');
    expect(item).toEqual({ severity: 'error', message: 'Non', property: 'x', code: 'mine', frame: 3, fromFrame: 1, toFrame: 2, source: 'host' });
    expect(item).not.toHaveProperty('layerId');
    expect(item).not.toHaveProperty('extra');
  });

  it('applies the default code when the host gives none or a non-string one', () => {
    const items = sanitizeHostDiagnostics([{ severity: 'error', message: 'a' }, { severity: 'warning', message: 'b', code: 4 }], 'host-validation');
    expect(items.map((item) => item.code)).toEqual(['host-validation', 'host-validation']);
  });

  it('drops invalid optional fields instead of copying them', () => {
    const [item] = sanitizeHostDiagnostics([{ severity: 'error', message: 'a', property: 7, frame: 1.5, fromFrame: NaN, toFrame: Infinity }], 'c');
    expect(item).toEqual({ severity: 'error', message: 'a', code: 'c', source: 'host' });
  });

  it('freezes the array and every item', () => {
    const items = sanitizeHostDiagnostics([{ severity: 'warning', message: 'a' }], 'c');
    expect(Object.isFrozen(items)).toBe(true);
    expect(Object.isFrozen(items[0])).toBe(true);
  });

  it('reads each getter once', () => {
    let reads = 0;
    const entry = { severity: 'error', get message() { reads++; return 'a'; } };
    sanitizeHostDiagnostics([entry], 'c');
    expect(reads).toBe(1);
  });

  it.each([
    ['a non-array value', 'nope'],
    ['null', null],
    ['an item that is not an object', [3]],
    ['an unknown severity', [{ severity: 'fatal', message: 'a' }]],
    ['a non-string message', [{ severity: 'error', message: 4 }]],
    ['a throwing getter', [{ severity: 'error', get message(): string { throw new Error('boom'); } }]]
  ])('rejects %s', (_name, raw) => {
    expect(() => sanitizeHostDiagnostics(raw, 'c')).toThrow();
  });
});

describe('withOperation', () => {
  it('fills the missing layerId and property without overriding present ones', () => {
    const result = withOperation([editorDiagnostic('a'), editorDiagnostic('b', { property: 'own' })], { layerId: 'logo', property: 'x' });
    expect(result).toEqual([
      { severity: 'error', message: 'a', source: 'editor', layerId: 'logo', property: 'x' },
      { severity: 'error', message: 'b', source: 'editor', layerId: 'logo', property: 'own' }
    ]);
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result[0])).toBe(true);
  });

  it('does not mutate its input', () => {
    const input = [editorDiagnostic('a')];
    withOperation(input, { layerId: 'l', property: 'p' });
    expect(input[0]).not.toHaveProperty('layerId');
  });
});

describe('host input limits', () => {
  it('keeps at most MAX_HOST_DIAGNOSTICS host diagnostics', () => {
    const raw = Array.from({ length: MAX_HOST_DIAGNOSTICS + 5 }, (_, index) => ({ severity: 'error', message: `m${index}` }));
    const result = sanitizeHostDiagnostics(raw, 'c');
    expect(result).toHaveLength(MAX_HOST_DIAGNOSTICS);
    expect(result[0].message).toBe('m0');
  });

  it('drops frames outside the safe integer range', () => {
    const [result] = sanitizeHostDiagnostics([{ severity: 'error', message: 'a', frame: 2 ** 60, fromFrame: 1.5, toFrame: 7 }], 'c');
    expect(result).not.toHaveProperty('frame');
    expect(result).not.toHaveProperty('fromFrame');
    expect(result.toFrame).toBe(7);
  });

  it('never lets editor extras override severity, message or source', () => {
    const extra = { code: 'c', source: 'host', severity: 'warning', message: 'forged' } as unknown as EditorDiagnosticExtra;
    expect(editorDiagnostic('real', extra)).toEqual({ severity: 'error', message: 'real', source: 'editor', code: 'c' });
  });
});

describe('hostReason and errorDetail', () => {
  it('uses a host reason only when it is a string', () => {
    expect(hostReason('Raison', 'Défaut')).toBe('Raison');
    expect(hostReason({ toString: () => 'x' }, 'Défaut')).toBe('Défaut');
    expect(hostReason(undefined, 'Défaut')).toBe('Défaut');
  });

  it('describes a hostile thrown value without throwing', () => {
    const hostile = { toString(): string { throw new Error('nope'); } };
    expect(errorDetail(new Error('boom'))).toBe('boom');
    expect(errorDetail('plain')).toBe('plain');
    expect(errorDetail(hostile)).toBe('erreur inconnue');
  });
});
