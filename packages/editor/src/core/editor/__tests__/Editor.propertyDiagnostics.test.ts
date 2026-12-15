// packages/editor/src/core/editor/__tests__/Editor.propertyDiagnostics.test.ts
import { createObjectStage } from '@kazo-ca/timeline-runtime';
import type { ITargetPropertyDiagnostic, ITargetPropertyInfo, TimelinePropertyValue } from '@kazo-ca/timeline-runtime';
import { createEditor } from '../createEditor';
import type { IEditor } from '../types';
import type { PropertyTimelineMutationResult } from '../propertyTimelineTypes';
import { createDoc, layer } from '../../../model/spans/__tests__/fixtures';
import { cleanBody, createContainer } from './fixtures';

const number = (value: number): TimelinePropertyValue => ({ kind: 'number', value });
const text = (value: string): TimelinePropertyValue => ({ kind: 'text', value });
const editors: IEditor[] = [];

function setup(properties: readonly ITargetPropertyInfo[]): IEditor {
  const objectStage = createObjectStage({ id: 'objects', unscoped: true, objects: [{ id: 'target', label: 'Cible', object: {} }], apply: () => {} });
  const stage = { ...objectStage, targets: { ...objectStage.targets,
    list: () => objectStage.targets?.list() ?? [],
    describe: () => ({ target: { ref: 'target' }, label: 'Cible', properties }) } };
  const editor = createEditor(createContainer(), { stage, defaultPlugins: false, data: createDoc([
    layer('logo', [], { target: { ref: 'target' }, propertyTimelines: {
      opacity: { initialValue: number(1), keys: [{ frame: 10, value: number(0.9) }, { frame: 50, value: number(0.8) }, { frame: 100, value: number(0.6) }] },
      caption: { initialValue: text(''), keys: [{ frame: 10, value: text('a') }, { frame: 50, value: text('b') }] }
    } })
  ], 100) });
  editors.push(editor);
  return editor;
}
afterEach(() => { editors.splice(0).forEach((editor) => editor.destroy()); cleanBody(); });

function refused(result: PropertyTimelineMutationResult) {
  if (result.status !== 'refused') throw new Error(`Expected a refusal, got ${result.status}`);
  return result;
}

it('reports a non-consecutive transition with its frames and keeps the French reason', () => {
  const editor = setup([{ name: 'opacity' }]);
  const result = refused(editor.propertyTimelines.createTransition('logo', 'opacity', [100, 10]));
  expect(result.reason).toBe('Une interpolation exige deux clés consécutives de la même propriété.');
  expect(result.diagnostics).toEqual([{ severity: 'error', source: 'editor', code: 'transition-non-consecutive',
    message: result.reason, layerId: 'logo', property: 'opacity', fromFrame: 10, toFrame: 100 }]);
  expect(result.reason).toBe(result.diagnostics[0].message);
});

it('reports a transition on a text property as not interpolable', () => {
  const editor = setup([{ name: 'caption' }]);
  const result = refused(editor.propertyTimelines.createTransition('logo', 'caption', [10, 50]));
  expect(result.diagnostics[0]).toMatchObject({ code: 'property-not-interpolable', layerId: 'logo', property: 'caption', source: 'editor',
    message: 'Cette propriété ne permet pas une interpolation ; ses clés conservent leur valeur.' });
});

it('reports a host capability that forbids interpolation with the first transition frames', () => {
  const editor = setup([{ name: 'opacity', interpolable: false, reason: 'Les valeurs ne peuvent pas être interpolées.' }]);
  const result = refused(editor.propertyTimelines.createTransition('logo', 'opacity', [10, 50]));
  expect(result.reason).toBe('Les valeurs ne peuvent pas être interpolées.');
  expect(result.diagnostics).toEqual([{ severity: 'error', source: 'editor', code: 'property-not-interpolable',
    message: result.reason, layerId: 'logo', property: 'opacity', fromFrame: 10, toFrame: 50 }]);
});

it('flags interpolable:false with the transition frames when a transition already exists', () => {
  let interpolable = true;
  const editor = setup([{ name: 'opacity', get interpolable() { return interpolable; }, reason: 'Les valeurs ne peuvent pas être interpolées.' }]);
  expect(editor.propertyTimelines.createTransition('logo', 'opacity', [10, 50])).toEqual({ status: 'changed' });
  interpolable = false;
  const result = refused(editor.propertyTimelines.set('logo', 'opacity', number(0.5), { frame: 100 }));
  expect(result.reason).toBe('Les valeurs ne peuvent pas être interpolées.');
  expect(result.diagnostics).toEqual([expect.objectContaining({ code: 'property-not-interpolable', source: 'editor',
    layerId: 'logo', property: 'opacity', fromFrame: 10, toFrame: 50, message: result.reason })]);
});

it('keeps every host error with its fields, drops warnings and ignores forged or unknown fields', () => {
  const validate = () => [
    { severity: 'error', message: 'Première erreur', code: 'mine', frame: 12, fromFrame: 10, toFrame: 50, layerId: 'forged', source: 'editor', secret: 1 },
    { severity: 'warning', message: 'Avertissement' },
    { severity: 'error', message: 'Seconde erreur', property: 'opacity' }
  ] as unknown as ReturnType<NonNullable<ITargetPropertyInfo['validate']>>;
  const editor = setup([{ name: 'opacity', validate }]);
  const result = refused(editor.propertyTimelines.set('logo', 'opacity', number(0.5), { frame: 20 }));
  expect(result.reason).toBe('Première erreur');
  expect(result.diagnostics).toEqual([
    { severity: 'error', message: 'Première erreur', code: 'mine', frame: 12, fromFrame: 10, toFrame: 50, source: 'host', layerId: 'logo', property: 'opacity' },
    { severity: 'error', message: 'Seconde erreur', code: 'host-validation', source: 'host', layerId: 'logo', property: 'opacity' }
  ]);
  expect(result.diagnostics[0]).not.toHaveProperty('secret');
});

it('reports a throwing host validation as host-exception with the French message', () => {
  const editor = setup([{ name: 'opacity', validate: () => { throw new Error('boom'); } }]);
  const result = refused(editor.propertyTimelines.set('logo', 'opacity', number(0.5), { frame: 20 }));
  expect(result.reason).toBe('La validation de la propriété est indisponible : boom');
  expect(result.diagnostics).toEqual([expect.objectContaining({ code: 'host-exception', source: 'editor', layerId: 'logo', property: 'opacity', message: result.reason })]);
});

it('reports a non-array host validation result as host-exception', () => {
  const validate = (() => 'nope') as unknown as NonNullable<ITargetPropertyInfo['validate']>;
  const editor = setup([{ name: 'opacity', validate }]);
  const result = refused(editor.propertyTimelines.set('logo', 'opacity', number(0.5), { frame: 20 }));
  expect(result.diagnostics[0]).toMatchObject({ code: 'host-exception' });
});

it('synthesizes one diagnostic for a refusal raised outside the model operation', () => {
  const editor = setup([{ name: 'opacity' }]);
  const result = refused(editor.propertyTimelines.guarded(() => false).set('logo', 'opacity', number(0.5), { frame: 20 }));
  expect(result.reason).toBe('Le contexte a changé : la modification a été annulée.');
  expect(result.diagnostics).toEqual([{ severity: 'error', source: 'editor', message: result.reason, layerId: 'logo', property: 'opacity' }]);
});

it('returns exactly the changed status on success', () => {
  const editor = setup([{ name: 'opacity' }]);
  expect(editor.propertyTimelines.set('logo', 'opacity', number(0.5), { frame: 20 })).toStrictEqual({ status: 'changed' });
});

it('freezes the refusal result, its diagnostics array and each diagnostic', () => {
  const editor = setup([{ name: 'opacity' }]);
  const result = refused(editor.propertyTimelines.createTransition('logo', 'opacity', [10, 100]));
  expect(Object.isFrozen(result)).toBe(true);
  expect(Object.isFrozen(result.diagnostics)).toBe(true);
  expect(Object.isFrozen(result.diagnostics[0])).toBe(true);
  expect(result.diagnostics.length).toBeGreaterThan(0);
});

it('fails closed as host-exception when a host warning is malformed next to a valid error', () => {
  const validate = (): readonly ITargetPropertyDiagnostic[] => [
    { severity: 'error', message: 'Erreur hôte.' },
    { severity: 'notice', message: 'Mal formé.' } as unknown as ITargetPropertyDiagnostic];
  const editor = setup([{ name: 'opacity', validate }]);
  const result = refused(editor.propertyTimelines.set('logo', 'opacity', number(0.5), { frame: 30 }));
  expect(result.diagnostics).toHaveLength(1);
  expect(result.diagnostics[0]).toMatchObject({ code: 'host-exception', source: 'editor', layerId: 'logo', property: 'opacity' });
  expect(result.reason).toMatch(/^La validation de la propriété est indisponible : /);
});
