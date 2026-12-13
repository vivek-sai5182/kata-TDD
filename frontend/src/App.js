import { BrowserRouter, Routes, Route, Navigate,useLocation } from 'react-router-dom';
import Login from './pages/login.jsx';
import Register from './pages/register.jsx';
import AdminHome from './admin/adminHome.jsx';
import AdminEventPage from './admin/adminEventsPage.jsx'
import EventForm from './admin/eventForm.jsx';
import Home from './pages/home.jsx';
import EventPage from './pages/eventPage.jsx';
import SearchPage from './pages/search.jsx';
import Profile from './pages/profile.jsx';
import NavBar from './components/navbar.jsx';
import './components/navbar.css'

const AUTH_PATHS = ['/login', '/register'];

function Layout({ children }) {
  const { pathname } = useLocation();
  const hasNav = Boolean(localStorage.getItem('token')) && !AUTH_PATHS.includes(pathname);

  return (
    <div className={hasNav ? 'app-shell with-nav' : 'app-shell'}>
      {hasNav && <NavBar />}
      <main className="app-main">{children}</main>
    </div>
  );
}


function EditEventRoute() {
  const { state } = useLocation();
  if (!state?.event) return <Navigate to="/admin" replace />;
  return <EventForm event={state.event} />;
}

function App() {
  return (
    <BrowserRouter>
      <Layout>
          <Routes>
            <Route path="/" element={<Navigate to="/login" replace />} />
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route path="/home" element={<Home />} />
            <Route path="/search" element={<SearchPage />} />
            <Route path="/profile" element={<Profile />} />
            <Route path="/admin" element={<AdminHome />} />
            <Route path="/admin/events/new" element={<EventForm isNew />} />
            <Route path="/admin/events/:eventCode" element={<AdminEventPage />} />
            <Route path="/admin/events/:eventCode/edit" element={<EditEventRoute />} />
            <Route path="/events/:eventCode" element={<EventPage />} />
            <Route path="*" element={<Navigate to="/login" replace />} />
          </Routes>
        </Layout>
    </BrowserRouter>
  );
}

export default App;