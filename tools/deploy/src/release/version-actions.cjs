// nx release loads this file (nx.json release.version.versionActions). @nx/js is CommonJS; re-exporting it from
// CommonJS keeps its default export the class (an ES module re-export hands Nx the whole module object instead:
// "VersionActionsClass is not a constructor"; spec 009 research R12). Only the root may hold nx itself, so the
// dependency lives here, in tools-deploy.
module.exports = require('@nx/js/src/release/version-actions');
