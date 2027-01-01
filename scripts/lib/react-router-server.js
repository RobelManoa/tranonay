// vite-react-ssg importe encore « react-router-dom/server.js », supprimé dans react-router 7 : ces trois exports
// vivent désormais dans « react-router ». Redirection posée par scripts/register-router-shim.mjs (voir `npm run build`).
export { StaticRouterProvider, createStaticHandler, createStaticRouter } from 'react-router'
