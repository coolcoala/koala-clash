import { lazy } from 'react'
import { Navigate } from 'react-router-dom'
import Home from '@renderer/pages/home'

// Hidden windows and users who stay on Home need no other page bundles.
const Proxies = lazy(() => import('@renderer/pages/proxies'))
const Rules = lazy(() => import('@renderer/pages/rules'))
const Resources = lazy(() => import('@renderer/pages/resources'))
const Logs = lazy(() => import('@renderer/pages/logs'))
const Connections = lazy(() => import('@renderer/pages/connections'))
const Profiles = lazy(() => import('@renderer/pages/profiles'))
const Settings = lazy(() => import('@renderer/pages/settings'))

const routes = [
  // the core, system proxy and TUN pages became sections of the settings page
  {
    path: '/mihomo',
    element: <Navigate to="/settings/core" replace />
  },
  {
    path: '/sysproxy',
    element: <Navigate to="/settings/connection" replace />
  },
  {
    path: '/tun',
    element: <Navigate to="/settings/connection" replace />
  },
  {
    path: '/proxies',
    element: <Proxies />
  },
  {
    path: '/rules',
    element: <Rules />
  },
  {
    path: '/resources',
    element: <Resources />
  },
  {
    path: '/logs',
    element: <Logs />
  },
  {
    path: '/connections',
    element: <Connections />
  },
  {
    path: '/profiles',
    element: <Profiles />
  },
  {
    path: '/settings/:section?',
    element: <Settings />
  },
  {
    path: '/',
    element: <Navigate to="/home" />
  },
  {
    path: '/home',
    element: <Home />
  }
]

export default routes
