// Local ESLint rules that enforce Hisabsar's architecture rules (docs/frontend/architecture.md).
// They live here, not in a package, because they encode *our* folder layout.

import path from 'node:path';

const SRC = path.resolve(import.meta.dirname, '..', 'src');
const FEATURES = path.join(SRC, 'features');

/** Which feature folder a file belongs to, or null when it is outside src/features. */
function featureOf(file) {
  const rel = path.relative(FEATURES, file);
  if (rel.startsWith('..') || path.isAbsolute(rel)) return null;
  return rel.split(path.sep)[0] ?? null;
}

/** Turn an import specifier into an absolute path when it points into src/ (alias or relative). */
function resolveSpecifier(specifier, fromFile) {
  if (specifier.startsWith('@/')) return path.join(SRC, specifier.slice(2));
  if (specifier.startsWith('.')) return path.resolve(path.dirname(fromFile), specifier);
  return null; // a package import — not our concern
}

/**
 * Features never import each other (plan §12.14). Shared code goes to components/ui or lib.
 * Without this, features grow hidden couplings and cannot be changed or deleted on their own.
 */
const featureBoundaries = {
  meta: {
    type: 'problem',
    docs: { description: 'A feature may not import another feature' },
    messages: {
      crossFeature:
        "Feature '{{from}}' imports feature '{{to}}'. Move the shared code to src/components/ui or src/lib.",
    },
    schema: [],
  },
  create(context) {
    const from = featureOf(context.filename);
    if (!from) return {};
    const check = (node) => {
      const target = resolveSpecifier(node.source.value, context.filename);
      const to = target && featureOf(target);
      if (to && to !== from)
        context.report({ node, messageId: 'crossFeature', data: { from, to } });
    };
    return {
      ImportDeclaration: check,
      ExportNamedDeclaration: (n) => n.source && check(n),
      ExportAllDeclaration: check,
    };
  },
};

const HEX = /#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})\b/i;
const PX = /\b\d+(?:\.\d+)?px\b/;

/**
 * No raw colours or pixel sizes in features and routes (plan §12.14). Colours come from `--hs-*`
 * tokens or Mantine colour names; sizes from Mantine size props or rem(). This is what keeps dark
 * mode and touch mode working everywhere without per-screen fixes.
 */
const noRawStyleValues = {
  meta: {
    type: 'problem',
    docs: { description: 'No raw hex colours or px values in feature code' },
    messages: {
      hex: "Raw colour '{{value}}'. Use a --hs-* token or a theme colour (see docs/frontend/theme-and-tokens.md).",
      px: "Raw pixel value '{{value}}'. Use a Mantine size, spacing token or rem().",
    },
    schema: [],
  },
  create(context) {
    const check = (node, text) => {
      if (typeof text !== 'string') return;
      const hex = HEX.exec(text);
      if (hex) context.report({ node, messageId: 'hex', data: { value: hex[0] } });
      const px = PX.exec(text);
      if (px) context.report({ node, messageId: 'px', data: { value: px[0] } });
    };
    return {
      Literal: (node) => check(node, node.value),
      TemplateElement: (node) => check(node, node.value.cooked),
    };
  },
};

export default {
  meta: { name: 'hisabsar' },
  rules: { 'feature-boundaries': featureBoundaries, 'no-raw-style-values': noRawStyleValues },
};
