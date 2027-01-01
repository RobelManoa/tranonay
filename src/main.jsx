import { ViteReactSSG } from 'vite-react-ssg'
import '@fontsource-variable/inter'
import '@fontsource-variable/fraunces'
import './index.css'
import { routes } from './routes.jsx'
import { createBrowserRouter } from 'react-router-dom'
import { withoutLoaders } from './lib/without-loaders.js'

export const createRoot = ViteReactSSG({
  routes,
  customCreateRouter: (dataRoutes, options) => createBrowserRouter(withoutLoaders(dataRoutes), options),
})
