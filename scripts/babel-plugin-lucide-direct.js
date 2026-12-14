const fs = require('fs');
const path = require('path');

const ICONS_DIR = path.resolve(__dirname, '../node_modules/lucide-react/dist/esm/icons');

function toKebabCase(name) {
  return name
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1-$2')
    .replace(/([a-zA-Z])([0-9]+)/g, '$1-$2')
    .toLowerCase();
}

/**
 * Rewrites barrel `import { Compass, X } from 'lucide-react'` into per-icon
 * `import Compass from 'lucide-react/dist/esm/icons/compass.mjs'` imports so
 * Metro only bundles the ~70 icons actually used instead of all 1,500+ icons (~2 MB).
 */
module.exports = function babelPluginLucideDirect({ types: t }) {
  return {
    name: 'lucide-react-direct-imports',
    visitor: {
      ImportDeclaration(nodePath) {
        if (nodePath.node.source.value !== 'lucide-react') return;
        if (nodePath.node.importKind === 'type') return;

        const replacements = [];
        const remaining = [];

        for (const spec of nodePath.node.specifiers) {
          if (
            t.isImportSpecifier(spec) &&
            spec.importKind !== 'type' &&
            t.isIdentifier(spec.imported)
          ) {
            const importedName = spec.imported.name;
            const kebab = toKebabCase(importedName);
            const iconPath = path.join(ICONS_DIR, `${kebab}.mjs`);
            if (fs.existsSync(iconPath)) {
              replacements.push(
                t.importDeclaration(
                  [t.importDefaultSpecifier(t.identifier(spec.local.name))],
                  t.stringLiteral(`lucide-react/dist/esm/icons/${kebab}.mjs`)
                )
              );
              continue;
            }
          }
          remaining.push(spec);
        }

        if (replacements.length === 0) return;
        if (remaining.length > 0) {
          replacements.push(
            t.importDeclaration(remaining, t.stringLiteral('lucide-react'))
          );
        }
        nodePath.replaceWithMultiple(replacements);
      },
    },
  };
};
