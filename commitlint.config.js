export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'scope-enum': [
      1,
      'always',
      ['engine', 'schema', 'themes', 'web', 'db', 'functions', 'ci', 'docs', 'deps', 'release'],
    ],
  },
};
