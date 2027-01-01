// Faux client Supabase pour les tests : enregistre les appels et renvoie des réponses prévues.
export function fakeSupabase({ tables = {}, rpc = {} } = {}) {
  const calls = []
  const builder = (table) => {
    const response = tables[table] ?? { data: [], error: null }
    const entry = { table, ops: [] }
    calls.push(entry)
    const chain = new Proxy(
      {},
      {
        get(_target, prop) {
          if (prop === 'then') {
            const result = typeof response === 'function' ? response(entry) : response
            return (resolve, reject) => Promise.resolve(result).then(resolve, reject)
          }
          return (...args) => {
            entry.ops.push([prop, ...args])
            return chain
          }
        },
      },
    )
    return chain
  }
  return {
    calls,
    from: builder,
    // Comme supabase-js : le résultat d'un rpc s'attend directement ou se complète (`.order()`, `.range()`).
    rpc: (name, args) => {
      const entry = { rpc: name, args }
      calls.push(entry)
      const response = rpc[name] ?? { data: null, error: null }
      const chain = new Proxy(
        {},
        {
          get(_target, prop) {
            if (prop === 'then') {
              return (resolve, reject) => new Promise((done) => done(typeof response === 'function' ? response(args) : response)).then(resolve, reject)
            }
            return (...rest) => {
              entry.ops ??= []
              entry.ops.push([prop, ...rest])
              return chain
            }
          },
        },
      )
      return chain
    },
  }
}
