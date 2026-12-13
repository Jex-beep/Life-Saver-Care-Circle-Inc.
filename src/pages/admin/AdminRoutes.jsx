import { createContext, useContext, useState } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { adminApi, getAdminSession, setAdminSession } from '../../api.js'
import AdminLogin from './AdminLogin.jsx'
import AdminLayout from './AdminLayout.jsx'
import Dashboard from './Dashboard.jsx'
import AdminBookings from './AdminBookings.jsx'
import AdminOrders from './AdminOrders.jsx'
import Capacity from './Capacity.jsx'
import Inventory from './Inventory.jsx'
import Announcements from './Announcements.jsx'
import Inquiries from './Inquiries.jsx'
import Schedule from './Schedule.jsx'
import Settings from './Settings.jsx'
import Manage from './Manage.jsx'
import Reports from './Reports.jsx'
import Activity from './Activity.jsx'
import ChangePassword from './ChangePassword.jsx'
import '../../admin.css'

const AdminContext = createContext(null)
export const useAdmin = () => useContext(AdminContext)

export default function AdminRoutes() {
  const [session, setSession] = useState(getAdminSession())

  const login = async (username, password) => {
    const data = await adminApi.login(username, password)
    setAdminSession(data)
    setSession(data)
  }

  const logout = () => {
    setAdminSession(null)
    setSession(null)
  }

  const role = session?.admin?.role
  const value = {
    session,
    admin: session?.admin,
    login,
    logout,
    /* After a password change the server issues a fresh session. */
    replaceSession: setSession,
    isSuper: role === 'super',
    /* Managers own what the branch carries; handlers work the counter. */
    isManager: role === 'manager' || role === 'super',
    isHandler: role === 'handler',
  }

  return (
    <AdminContext.Provider value={value}>
      {!session ? (
        <AdminLogin />
      ) : session.admin?.must_change_password ? (
        <ChangePassword forced />
      ) : (
        <Routes>
          <Route element={<AdminLayout />}>
            <Route index element={<Dashboard />} />
            <Route path="bookings" element={<AdminBookings />} />
            <Route path="orders" element={<AdminOrders />} />
            <Route path="capacity" element={<Capacity />} />
            <Route path="inventory" element={<Inventory />} />
            <Route path="schedule" element={<Schedule />} />
            <Route path="activity" element={value.isManager ? <Activity /> : <Navigate to="/admin" replace />} />
            <Route path="account" element={<ChangePassword />} />
            <Route path="reports" element={value.isManager ? <Reports /> : <Navigate to="/admin" replace />} />
            <Route path="settings" element={value.isManager ? <Settings /> : <Navigate to="/admin" replace />} />
            <Route path="announcements" element={value.isSuper ? <Announcements /> : <Navigate to="/admin" replace />} />
            <Route path="inquiries" element={value.isSuper ? <Inquiries /> : <Navigate to="/admin" replace />} />
            <Route path="manage"element={value.isSuper ? <Manage /> : <Navigate to="/admin" replace />} />
            <Route path="*" element={<Navigate to="/admin" replace />} />
          </Route>
        </Routes>
      )}
    </AdminContext.Provider>
  )
}
