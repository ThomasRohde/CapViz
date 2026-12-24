// The package was `capviz` until version 1.1.0, and it is `@trohde/capviz` on npm. The frozen file
// tools/verify-auto.mjs imports the first name and cannot change, so this hook finds the package for it.
import { registerHooks } from 'node:module'

registerHooks({
  resolve: (name, context, next) => next(/^capviz(\/|$)/.test(name) ? '@trohde/' + name : name, context),
})
