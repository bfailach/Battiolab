import React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { Alert } from '@mui/material';
import EmployeeList from './EmployeeList';
import EmployeesByDepartment from './EmployeesByDepartment';
import EmployeeReports from './EmployeeReports';
import EmployeeSettings from './EmployeeSettings';
import { PageHeader } from '../shared/Page';
import { useAuth } from '../../contexts/AuthContext';

const EmployeesPage = () => {
  const { isAdmin } = useAuth();
  if (!isAdmin) {
    return (
      <>
        <PageHeader title="Empleados" />
        <Alert severity="info">Los salarios y los datos del personal solo los ven los administradores.</Alert>
      </>
    );
  }
  return (
    <Routes>
      <Route index element={<Navigate to="list" replace />} />
      <Route path="list" element={<EmployeeList />} />
      <Route path="departments" element={<EmployeesByDepartment />} />
      <Route path="reports" element={<EmployeeReports />} />
      <Route path="settings" element={<EmployeeSettings />} />
      <Route path="*" element={<Navigate to="list" replace />} />
    </Routes>
  );
};

export default EmployeesPage;
