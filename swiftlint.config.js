const base = require('@ionic/swiftlint-config');

module.exports = {
  ...base,
  disabled_rules: ['file_length', 'type_body_length'],
  // x and y are the usual names of coordinates.
  identifier_name: { excluded: ['id', 'x', 'y'] },
  // Keep this list the same for every package and for the repo root:
  // node-swiftlint writes the config of every package to the same temp file.
  excluded: [
    `${__dirname}/packages/*/.build`,
    `${__dirname}/packages/*/build`,
    `${__dirname}/packages/*/example*`,
    `${__dirname}/packages/*/ios/Pods`,
    `${__dirname}/packages/*/node_modules`,
  ],
};
