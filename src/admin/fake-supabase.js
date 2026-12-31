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
    rpc: async (name, args) => {
      calls.push({ rpc: name, args })
      const response = rpc[name] ?? { data: null, error: null }
      return typeof response === 'function' ? response(args) : response
    },
  }
}
