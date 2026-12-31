/** Message d'erreur (role="alert") ou de succès (role="status") ; rien n'est affiché sans texte. */
export default function Notice({ kind = 'error', children }) {
  if (!children) return null
  const isError = kind === 'error'
  return (
    <p
      role={isError ? 'alert' : 'status'}
      className={`rounded-xl px-4 py-3 text-sm font-semibold ring-1 ${
        isError ? 'bg-red-50 text-red-900 ring-red-200' : 'bg-emerald-50 text-emerald-900 ring-emerald-200'
      }`}
    >
      {children}
    </p>
  )
}
