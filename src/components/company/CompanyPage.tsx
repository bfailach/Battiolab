import React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import CompanySettings from './CompanySettings';
import UsersPage from './UsersPage';
import BackupPage from './BackupPage';

const CompanyPage = () => (
  <Routes>
    <Route index element={<Navigate to="settings" replace />} />
    <Route path="settings" element={<CompanySettings />} />
    <Route path="users" element={<UsersPage />} />
    <Route path="backup" element={<BackupPage />} />
    <Route path="*" element={<Navigate to="settings" replace />} />
  </Routes>
);

export default CompanyPage;
