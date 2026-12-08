// packages/editor/src/core/editor/__tests__/Editor.hostTransactionDiagnostics.test.ts
import { createObjectStage } from '@kazo-ca/timeline-runtime';
import type { ITargetPropertyDiagnostic, ITargetPropertyInfo } from '@kazo-ca/timeline-runtime';
import type { CommandRefusedEvent } from '../../commands/commandEvents';
import { createDoc, layer } from '../../../model/spans/__tests__/fixtures';
import { setupHost, cleanupHosts, attributeEffect, number } from './hostTransactionFixtures';

afterEach(cleanupHosts);

const HOST_ERROR: ITargetPropertyDiagnostic = { severity: 'error', message: 'Valeur refusée par l’hôte.', code: 'host-rule', frame: 50 };

function setup(validate: () => readonly ITargetPropertyDiagnostic[]) {
  const objectStage = createObjectStage({ id: 'objects', unscoped: true, objects: [{ id: 'target', label: 'Cible', object: {} }], apply: () => {} });
  const property: ITargetPropertyInfo = { name: 'x', validate };
  const stage = { ...objectStage, targets: { ...objectStage.targets, list: () => objectStage.targets?.list() ?? [],
    describe: () => ({ target: { ref: 'target' }, label: 'Cible', properties: [property] }) } };
  const fixture = setupHost({ stage, data: createDoc([layer('objectLayer', [], { target: { ref: 'target' } })], 100) });
  const refusals: CommandRefusedEvent[] = [];
  fixture.editor.on('command:refused', (event) => refusals.push(event));
  return { ...fixture, refusals, host: attributeEffect(fixture.element) };
}
const request = (host: ReturnType<typeof attributeEffect>) => ({ label: 'Move and tag',
  properties: [{ kind: 'set' as const, layerId: 'objectLayer', property: 'x', frame: 50, value: number(10), initialValue: number(0) }], effect: host.effect });

it('returns the host diagnostics in the refused result of an atomic execution', () => {
  const { editor, host } = setup(() => [HOST_ERROR]);
  const result = editor.transactions.execute(request(host));
  expect(result).toEqual({ status: 'refused', reason: HOST_ERROR.message, diagnostics: [
    { ...HOST_ERROR, source: 'host', layerId: 'objectLayer', property: 'x' }] });
});

it('forwards diagnostics through command:refused when a mixed undo is refused by revalidation', () => {
  let errors: readonly ITargetPropertyDiagnostic[] = [];
  const { editor, host, refusals } = setup(() => errors);
  expect(editor.transactions.execute(request(host))).toMatchObject({ status: 'changed' });
  errors = [HOST_ERROR];
  expect(editor.undo()).toBe(false);
  expect(refusals).toHaveLength(1);
  expect(refusals[0].reason).toBe(HOST_ERROR.message);
  expect(refusals[0].diagnostics).toEqual([{ ...HOST_ERROR, source: 'host', layerId: 'objectLayer', property: 'x' }]);
});

it('wraps a throwing host validation as host-exception on the atomic path', () => {
  const { editor, host } = setup(() => { throw new Error('Hôte indisponible'); });
  const result = editor.transactions.execute(request(host));
  expect(result).toMatchObject({ status: 'refused', reason: 'La validation de la propriété est indisponible : Hôte indisponible' });
  if (result.status !== 'refused') return;
  expect(result.diagnostics?.[0]).toMatchObject({ code: 'host-exception', source: 'editor', layerId: 'objectLayer', property: 'x' });
});
