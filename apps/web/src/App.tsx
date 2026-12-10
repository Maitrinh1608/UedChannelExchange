import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { PublicLayout } from './layout/PublicLayout';
import { AuthModal } from './components/auth/AuthModal';
import { HomePage } from './pages/public/HomePage';
import { ListingDetailPage } from './pages/public/ListingDetailPage';
import { PostListingPage } from './pages/student/PostListingPage';
import { MyListingsPage } from './pages/student/MyListingsPage';
import { MessagesPage } from './pages/student/MessagesPage';
import { MyReportsPage } from './pages/student/MyReportsPage';
import { ManagerPage } from './pages/manager/ManagerPage';
import { AdminPage } from './pages/admin/AdminPage';
import { ProfilePage } from './pages/student/ProfilePage';

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          {/* Khu vực Quản trị (Admin) - Layout & Sidebar riêng */}
          <Route path="/admin" element={<Navigate to="/admin/overview" replace />} />
          <Route path="/admin/overview" element={<AdminPage section="overview" />} />
          <Route path="/admin/listing-types" element={<AdminPage section="listing-types" />} />
          <Route path="/admin/categories" element={<AdminPage section="categories" />} />
          <Route path="/admin/item-conditions" element={<AdminPage section="item-conditions" />} />
          <Route path="/admin/pickup-areas" element={<AdminPage section="pickup-areas" />} />
          <Route path="/admin/managers" element={<AdminPage section="managers" />} />

          {/* Khu vực Quản lý (Manager) - Layout & Sidebar riêng */}
          <Route path="/manager" element={<Navigate to="/manager/listings" replace />} />
          <Route path="/manager/listings" element={<ManagerPage section="listings" />} />
          <Route path="/manager/students" element={<ManagerPage section="students" />} />
          <Route path="/manager/reports" element={<ManagerPage section="reports" />} />
          <Route path="/manager/listing-types" element={<ManagerPage section="listing-types" />} />
          <Route path="/manager/categories" element={<ManagerPage section="categories" />} />
          <Route path="/manager/item-conditions" element={<ManagerPage section="item-conditions" />} />
          <Route path="/manager/pickup-areas" element={<ManagerPage section="pickup-areas" />} />

          {/* Giao diện công khai & Sinh viên */}
          <Route
            path="*"
            element={
              <PublicLayout>
                <Routes>
                  <Route path="/" element={<HomePage />} />
                  <Route path="/login" element={<HomePage initialAuthTab="login" />} />
                  <Route path="/register" element={<HomePage initialAuthTab="register" />} />
                  <Route path="/listings/:id" element={<ListingDetailPage />} />
                  <Route path="/listings/:id/edit" element={<PostListingPage />} />
                  <Route path="/post" element={<PostListingPage />} />
                  <Route path="/my-listings" element={<MyListingsPage />} />
                  <Route path="/messages" element={<MessagesPage />} />
                  <Route path="/messages/:conversationId" element={<MessagesPage />} />
                  <Route path="/my-reports" element={<MyReportsPage />} />
                  <Route path="/profile" element={<ProfilePage />} />
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
              </PublicLayout>
            }
          />
        </Routes>
        <AuthModal />
      </AuthProvider>
    </BrowserRouter>
  );
}
