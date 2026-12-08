// packages/editor/src/model/propertyTimelines/diagnostics.ts
import type { ITargetPropertyDiagnostic } from '@kazo-ca/timeline-runtime';

/** Optional fields an editor rule may attach to its own diagnostic. */
export type EditorDiagnosticExtra = Partial<Pick<ITargetPropertyDiagnostic, 'code' | 'layerId' | 'property' | 'frame' | 'fromFrame' | 'toFrame'>>;

/** Host diagnostics kept per refusal; the rest are dropped so a host cannot flood results and events. */
export const MAX_HOST_DIAGNOSTICS = 100;

/** Copies only the known optional fields that are defined, so absent fields stay absent. */
function optionalFields(fields: EditorDiagnosticExtra): EditorDiagnosticExtra {
  return {
    ...(fields.code === undefined ? {} : { code: fields.code }),
    ...(fields.layerId === undefined ? {} : { layerId: fields.layerId }),
    ...(fields.property === undefined ? {} : { property: fields.property }),
    ...(fields.frame === undefined ? {} : { frame: fields.frame }),
    ...(fields.fromFrame === undefined ? {} : { fromFrame: fields.fromFrame }),
    ...(fields.toFrame === undefined ? {} : { toFrame: fields.toFrame })
  };
}

/** A frozen error raised by an editor rule (never by the host). Severity, message and source always win. */
export function editorDiagnostic(message: string, extra: EditorDiagnosticExtra = {}): ITargetPropertyDiagnostic {
  return Object.freeze({ ...optionalFields(extra), severity: 'error' as const, message, source: 'editor' as const });
}

const isFrame = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value);
const isText = (value: unknown): value is string => typeof value === 'string';

/** A host-supplied explanation is used only when it is a string; the caller reads it once. */
export function hostReason(value: unknown, fallback: string): string {
  return isText(value) ? value : fallback;
}

/** Message of an unknown thrown value; never throws, even for a hostile value. */
export function errorDetail(error: unknown): string {
  try {
    return error instanceof Error ? String(error.message) : String(error);
  } catch {
    return 'erreur inconnue';
  }
}

function sanitizeOne(raw: unknown, defaultCode: string): ITargetPropertyDiagnostic {
  if (typeof raw !== 'object' || raw === null) throw new TypeError('Un diagnostic de l’hôte est invalide.');
  // Each field is read exactly once so a getter cannot answer differently for validation and copy.
  const { severity, message, property, code, frame, fromFrame, toFrame } = raw as Partial<Record<keyof ITargetPropertyDiagnostic, unknown>>;
  if (severity !== 'error' && severity !== 'warning') throw new TypeError('La gravité d’un diagnostic de l’hôte est invalide.');
  if (!isText(message)) throw new TypeError('Le message d’un diagnostic de l’hôte est invalide.');
  const fields = optionalFields({
    code: isText(code) ? code : defaultCode,
    property: isText(property) ? property : undefined,
    frame: isFrame(frame) ? frame : undefined,
    fromFrame: isFrame(fromFrame) ? fromFrame : undefined,
    toFrame: isFrame(toFrame) ? toFrame : undefined
  });
  return Object.freeze({ ...fields, severity, message, source: 'host' as const });
}

/**
 * Copies untrusted host diagnostics into owned frozen objects: known fields only, source forced to
 * `host`, `layerId` dropped, at most MAX_HOST_DIAGNOSTICS kept. Malformed input throws so the caller
 * can fail closed. Host codes are free text: consumers must key trust on `source`, not on `code`.
 */
export function sanitizeHostDiagnostics(raw: unknown, defaultCode: string): readonly ITargetPropertyDiagnostic[] {
  if (!Array.isArray(raw)) throw new TypeError('La validation de l’hôte doit retourner un tableau de diagnostics.');
  const items = (raw as readonly unknown[]).slice(0, MAX_HOST_DIAGNOSTICS);
  return Object.freeze(Array.from(items, (item) => sanitizeOne(item, defaultCode)));
}

/** Completes missing `layerId` and `property` from the refused operation, without mutating the input. */
export function withOperation(
  diagnostics: readonly ITargetPropertyDiagnostic[], operation: { readonly layerId: string; readonly property: string }
): readonly ITargetPropertyDiagnostic[] {
  return Object.freeze(diagnostics.map((diagnostic): ITargetPropertyDiagnostic => Object.freeze({
    ...diagnostic,
    layerId: diagnostic.layerId ?? operation.layerId,
    property: diagnostic.property ?? operation.property
  })));
}
