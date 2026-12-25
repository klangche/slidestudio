const js = require('@eslint/js');
const globals = require('globals');

module.exports = [
    // scripts/ is installed by Control Room.
    { ignores: ['node_modules/', 'scripts/', 'desktop/app/', 'desktop/dist/', 'desktop/node_modules/'] },
    js.configs.recommended,
    {
        files: ['js/**/*.js'],
        languageOptions: {
            sourceType: 'module',
            globals: {
                ...globals.browser,
                // window.* bridges set by image-transform.js and ui-helpers.js.
                SSImage: 'readonly',
                SSText: 'readonly',
                setupImageResizeHandlers: 'readonly',
                setupTextResizeHandlers: 'readonly',
                importImageToCanvas: 'readonly',
                // Optional globals: never defined today; every call is behind a typeof guard.
                selectAllText: 'readonly',
                updateFontSizeInputForSelectedText: 'readonly'
            }
        },
        // Existing code has these; none is a bug. Warn until they are cleaned up.
        rules: {
            'no-unused-vars': 'warn',
            'no-empty': 'warn',
            'no-useless-assignment': 'warn',
            'no-dupe-keys': 'warn'
        }
    },
    {
        files: ['sw.js'],
        languageOptions: { sourceType: 'script', globals: globals.serviceworker }
    },
    {
        files: ['tests/**/*.mjs'],
        languageOptions: { globals: { ...globals.node, ...globals.browser } }
    },
    {
        files: ['desktop/main.js'],
        languageOptions: { sourceType: 'commonjs', globals: globals.node }
    },
    {
        files: ['desktop/*.mjs'],
        languageOptions: { globals: { ...globals.node, ...globals.browser } }
    },
    {
        files: ['eslint.config.js'],
        languageOptions: { sourceType: 'commonjs', globals: globals.node }
    }
];
