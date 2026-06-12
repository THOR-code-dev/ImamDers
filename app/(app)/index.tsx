import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useAuth } from '../../context/AuthContext';
import SchoolAdminDashboard from './admin/SchoolAdminDashboard';
import SuperAdminDashboard from './admin/SuperAdminDashboard';
import TeacherDashboard from './TeacherDashboard';
import ParentDashboard from './parent/ParentDashboard';

export default function IndexScreen() {
  const { role, loading } = useAuth();

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator size="large" color="#2563eb" />
      </View>
    );
  }

  if (role === 'super_admin') return <SuperAdminDashboard />;
  if (role === 'school_admin') return <SchoolAdminDashboard />;
  if (role === 'parent') return <ParentDashboard />;
  return <TeacherDashboard />;
}
