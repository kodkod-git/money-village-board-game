import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { SocketProvider } from './contexts/SocketContext'
import { AuthProvider } from './auth/AuthProvider'
import { ClassPassProvider } from './auth/ClassPassProvider'
import App from './App'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')).render(
  <BrowserRouter>
    <AuthProvider>
      <ClassPassProvider>
        <SocketProvider>
          <App />
        </SocketProvider>
      </ClassPassProvider>
    </AuthProvider>
  </BrowserRouter>
)
